import { Request, Response } from 'express';
import mongoose from 'mongoose';
import GiftItem from '../models/GiftItem';
import GiftTransaction from '../models/GiftTransaction';
import GiftSettings from '../models/GiftSettings';
import User from '../models/User';
import Astrologer from '../models/Astrologer';
import Transaction from '../models/Transaction';
import { AuthRequest } from '../middleware/auth';
import { getSettingValue } from './systemSettingController';
import crypto from 'crypto';
import { getRazorpay, getRazorpayKeys, getRazorpayModeForUser, verifyRazorpaySignature } from '../utils/razorpayClient';
import GiftPaymentIntent from '../models/GiftPaymentIntent';
import { getIosProductId, verifySignedTransaction } from '../utils/appleIap';

// Helper: get or create gift settings
const getGiftSettings = async () => {
    let settings = await GiftSettings.findOne();
    if (!settings) {
        settings = await GiftSettings.create({ commissionPercent: 20 });
    }
    return settings;
};

// ─────────────────────────────────────────────
// PUBLIC / USER ENDPOINTS
// ─────────────────────────────────────────────

// GET /api/gifts/items  — all active gift items (public, no auth needed)
export const getGiftItems = async (req: Request, res: Response) => {
    try {
        const items = await GiftItem.find({ isActive: true }).sort({ sortOrder: 1, amount: 1 });
        const settings = await getGiftSettings();
        // iosProductId is always filled in so the iOS app knows which App Store product to buy.
        const data = items.map(item => ({ ...item.toObject(), iosProductId: getIosProductId(item) }));
        res.json({ success: true, data, commissionPercent: settings.commissionPercent });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to fetch gift items' });
    }
};

// POST /api/gifts/send  — user sends a gift to astrologer
export const sendGift = async (req: AuthRequest, res: Response) => {
    try {
        const userId = req.userId!;
        const { astrologerId, giftItemId, sessionId } = req.body;

        if (!astrologerId || !giftItemId) {
            return res.status(400).json({ success: false, message: 'astrologerId and giftItemId are required' });
        }

        // Validate gift item
        const giftItem = await GiftItem.findById(giftItemId);
        if (!giftItem || !giftItem.isActive) {
            return res.status(404).json({ success: false, message: 'Gift item not found or inactive' });
        }

        // Validate astrologer
        const astrologer = await Astrologer.findById(astrologerId);
        if (!astrologer) {
            return res.status(404).json({ success: false, message: 'Astrologer not found' });
        }

        // Re-fetch user with fresh balance using findOneAndUpdate with optimistic check
        // This prevents double-spend: only deduct if balance is sufficient
        const giftAmount = giftItem.amount;

        // Deduct ONLY from real wallet — bonus money NOT allowed for gifts
        const updatedUser = await User.findOneAndUpdate(
            { _id: userId, walletBalance: { $gte: giftAmount } },
            { $inc: { walletBalance: -giftAmount } },
            { new: true }
        );

        if (!updatedUser) {
            const user = await User.findById(userId);
            return res.status(400).json({
                success: false,
                message: 'Insufficient wallet balance. Gifts can only be sent using real money.',
                code: 'INSUFFICIENT_BALANCE',
                required: giftAmount,
                available: user?.walletBalance || 0,
            });
        }

        let deductFromReal = giftAmount;
        let deductFromBonus = 0;

        // Calculate commission
        const settings = await getGiftSettings();
        const commissionPercent = settings.commissionPercent;
        const commissionAmount = Math.round((giftAmount * commissionPercent) / 100);
        const astrologerAmount = giftAmount - commissionAmount;

        // Get current financial year start date for yearly gift earnings tracking
        const now = new Date();
        const currentFYStart = new Date(now.getFullYear(), 3, 1);
        if (now.getMonth() < 3) currentFYStart.setFullYear(now.getFullYear() - 1);

        // Fetch fresh astrologer data for yearly tracking
        const freshAstrologer = await Astrologer.findById(astrologerId);
        if (!freshAstrologer) {
            return res.status(404).json({ success: false, message: 'Astrologer not found' });
        }

        // Check if we need to reset yearly gift earnings (new financial year)
        let fyResetUpdate: any = {};
        if (!freshAstrologer.yearlyEarningsStartDate || new Date(freshAstrologer.yearlyEarningsStartDate) < currentFYStart) {
            fyResetUpdate = {
                yearlyEarningsStartDate: currentFYStart,
                yearlyGiftEarnings: 0
            };
        }

        // Credit astrologer gift earnings (NOT included in TDS calculation)
        await Astrologer.findByIdAndUpdate(astrologerId, {
            $inc: {
                giftEarnings: astrologerAmount,
                yearlyGiftEarnings: astrologerAmount
            },
            $set: {
                yearlyEarningsStartDate: fyResetUpdate.yearlyEarningsStartDate || freshAstrologer.yearlyEarningsStartDate
            }
        });

        // Record gift transaction
        const giftTx = await GiftTransaction.create({
            fromUser: userId,
            toAstrologer: astrologerId,
            giftItem: giftItemId,
            giftName: giftItem.name,
            giftEmoji: giftItem.emoji,
            amount: giftAmount,
            commissionPercent,
            commissionAmount,
            astrologerAmount,
            sessionId: sessionId || undefined,
        });

        // Record in Transaction history for user expense history (DEBIT)
        // Record debit in user's transaction history
        await Transaction.create({
            fromUser: userId,
            toAstrologer: astrologerId,
            amount: giftAmount,
            type: 'debit',
            status: 'success',
            description: `Gift sent: ${giftItem.emoji} ${giftItem.name} to ${astrologer.firstName} ${astrologer.lastName}`,
        });
        // Note: No separate credit Transaction for the astrologer — GiftTransaction already
        // records the full breakdown (astrologerAmount, commissionAmount). Creating a credit
        // Transaction with fromUser = userId would pollute the user's wallet history.

        // Verify the update actually happened
        const verifyAstrologer = await Astrologer.findById(astrologerId);
        if (!verifyAstrologer || verifyAstrologer.giftEarnings < astrologerAmount) {
            console.error(`[Gift] VERIFICATION FAILED: Gift earnings not properly credited for astrologer ${astrologerId}`);
        } else {
            console.log(`[Gift] VERIFIED: Astrologer ${astrologerId} now has giftEarnings: ₹${verifyAstrologer.giftEarnings}`);
        }

        res.json({
            success: true,
            message: `${giftItem.emoji} ${giftItem.name} sent successfully!`,
            data: {
                giftTransaction: giftTx,
                newWalletBalance: updatedUser.walletBalance || 0,
                newBonusBalance: updatedUser.bonusBalance || 0,
            }
        });

    } catch (error) {
        console.error('[Gift] sendGift error:', error);
        res.status(500).json({ success: false, message: 'Failed to send gift' });
    }
};

// GET /api/gifts/sent  — user's sent gift history
export const getSentGifts = async (req: AuthRequest, res: Response) => {
    try {
        const userId = req.userId!;
        const page = parseInt(req.query.page as string) || 1;
        const limit = parseInt(req.query.limit as string) || 20;

        const gifts = await GiftTransaction.find({ fromUser: userId })
            .populate('toAstrologer', 'firstName lastName profilePhoto')
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(limit);

        const total = await GiftTransaction.countDocuments({ fromUser: userId });

        // Summary stats
        const stats = await GiftTransaction.aggregate([
            { $match: { fromUser: new mongoose.Types.ObjectId(userId) } },
            {
                $group: {
                    _id: null,
                    totalSpent: { $sum: '$amount' },
                    totalGifts: { $sum: 1 },
                }
            }
        ]);

        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);
        const todayStats = await GiftTransaction.aggregate([
            {
                $match: {
                    fromUser: new mongoose.Types.ObjectId(userId),
                    createdAt: { $gte: todayStart }
                }
            },
            { $group: { _id: null, todaySpent: { $sum: '$amount' }, todayCount: { $sum: 1 } } }
        ]);

        res.json({
            success: true,
            data: {
                gifts,
                pagination: { page, limit, total, pages: Math.ceil(total / limit) },
                summary: {
                    totalSpent: stats[0]?.totalSpent || 0,
                    totalGifts: stats[0]?.totalGifts || 0,
                    todaySpent: todayStats[0]?.todaySpent || 0,
                    todayCount: todayStats[0]?.todayCount || 0,
                }
            }
        });
    } catch (error) {
        console.error('[Gift] getSentGifts error:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch gift history' });
    }
};

// ─────────────────────────────────────────────
// ASTROLOGER PANEL ENDPOINTS
// ─────────────────────────────────────────────

// GET /api/gifts/received  — astrologer's received gift history
export const getReceivedGifts = async (req: AuthRequest, res: Response) => {
    try {
        const astrologerId = req.userId!;
        const page = parseInt(req.query.page as string) || 1;
        const limit = parseInt(req.query.limit as string) || 20;

        const gifts = await GiftTransaction.find({ toAstrologer: astrologerId })
            .populate('fromUser', 'name mobile')
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(limit);

        const total = await GiftTransaction.countDocuments({ toAstrologer: astrologerId });

        // Summary
        const stats = await GiftTransaction.aggregate([
            { $match: { toAstrologer: new mongoose.Types.ObjectId(astrologerId) } },
            {
                $group: {
                    _id: null,
                    totalReceived: { $sum: '$amount' },
                    totalEarned: { $sum: '$astrologerAmount' },
                    totalGifts: { $sum: 1 },
                }
            }
        ]);

        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);
        const todayStats = await GiftTransaction.aggregate([
            {
                $match: {
                    toAstrologer: new mongoose.Types.ObjectId(astrologerId),
                    createdAt: { $gte: todayStart }
                }
            },
            {
                $group: {
                    _id: null,
                    todayReceived: { $sum: '$amount' },
                    todayEarned: { $sum: '$astrologerAmount' },
                    todayCount: { $sum: 1 },
                }
            }
        ]);

        res.json({
            success: true,
            data: {
                gifts,
                pagination: { page, limit, total, pages: Math.ceil(total / limit) },
                summary: {
                    totalReceived: stats[0]?.totalReceived || 0,
                    totalEarned: stats[0]?.totalEarned || 0,
                    totalGifts: stats[0]?.totalGifts || 0,
                    todayReceived: todayStats[0]?.todayReceived || 0,
                    todayEarned: todayStats[0]?.todayEarned || 0,
                    todayCount: todayStats[0]?.todayCount || 0,
                }
            }
        });
    } catch (error) {
        console.error('[Gift] getReceivedGifts error:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch received gifts' });
    }
};

// ─────────────────────────────────────────────
// ADMIN ENDPOINTS
// ─────────────────────────────────────────────

export const adminGetGiftItems = async (req: Request, res: Response) => {
    try {
        const items = await GiftItem.find().sort({ sortOrder: 1, amount: 1 });
        const settings = await getGiftSettings();
        res.json({ success: true, data: items, commissionPercent: settings.commissionPercent });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to fetch gift items' });
    }
};

export const adminCreateGiftItem = async (req: Request, res: Response) => {
    try {
        const { name, emoji, amount, isActive, sortOrder, iosProductId } = req.body;
        if (!name || !amount) {
            return res.status(400).json({ success: false, message: 'name and amount are required' });
        }
        const item = await GiftItem.create({ name, emoji: emoji || '🎁', amount, isActive: isActive !== false, sortOrder: sortOrder || 0, iosProductId: iosProductId || undefined });
        res.status(201).json({ success: true, data: item });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to create gift item' });
    }
};

export const adminUpdateGiftItem = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const item = await GiftItem.findByIdAndUpdate(id, req.body, { new: true });
        if (!item) return res.status(404).json({ success: false, message: 'Gift item not found' });
        res.json({ success: true, data: item });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to update gift item' });
    }
};

export const adminDeleteGiftItem = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        await GiftItem.findByIdAndDelete(id);
        res.json({ success: true, message: 'Gift item deleted' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to delete gift item' });
    }
};

export const adminGetGiftSettings = async (req: Request, res: Response) => {
    try {
        const settings = await getGiftSettings();
        res.json({ success: true, data: settings });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to fetch gift settings' });
    }
};

export const adminUpdateGiftSettings = async (req: Request, res: Response) => {
    try {
        const { commissionPercent } = req.body;
        if (commissionPercent === undefined || commissionPercent < 0 || commissionPercent > 100) {
            return res.status(400).json({ success: false, message: 'commissionPercent must be 0–100' });
        }
        let settings = await GiftSettings.findOne();
        if (!settings) {
            settings = await GiftSettings.create({ commissionPercent });
        } else {
            settings.commissionPercent = commissionPercent;
            await settings.save();
        }
        res.json({ success: true, data: settings });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to update gift settings' });
    }
};

export const adminGetGiftTransactions = async (req: Request, res: Response) => {
    try {
        const page = parseInt(req.query.page as string) || 1;
        const limit = parseInt(req.query.limit as string) || 30;

        const gifts = await GiftTransaction.find()
            .populate('fromUser', 'name mobile')
            .populate('toAstrologer', 'firstName lastName')
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(limit);

        const total = await GiftTransaction.countDocuments();

        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);

        const statsAgg = await GiftTransaction.aggregate([
            {
                $group: {
                    _id: null,
                    totalAmount: { $sum: '$amount' },
                    totalCommission: { $sum: '$commissionAmount' },
                    totalCount: { $sum: 1 },
                }
            }
        ]);

        const todayAgg = await GiftTransaction.aggregate([
            { $match: { createdAt: { $gte: todayStart } } },
            {
                $group: {
                    _id: null,
                    todayAmount: { $sum: '$amount' },
                    todayCommission: { $sum: '$commissionAmount' },
                    todayCount: { $sum: 1 },
                }
            }
        ]);

        res.json({
            success: true,
            data: {
                gifts,
                pagination: { page, limit, total, pages: Math.ceil(total / limit) },
                stats: {
                    totalAmount: statsAgg[0]?.totalAmount || 0,
                    totalCommission: statsAgg[0]?.totalCommission || 0,
                    totalCount: statsAgg[0]?.totalCount || 0,
                    todayAmount: todayAgg[0]?.todayAmount || 0,
                    todayCommission: todayAgg[0]?.todayCommission || 0,
                    todayCount: todayAgg[0]?.todayCount || 0,
                }
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to fetch gift transactions' });
    }
};

// POST /api/gifts/order - create Razorpay order for regular gift
export const createGiftOrder = async (req: AuthRequest, res: Response) => {
    try {
        const userId = req.userId!;
        const { astrologerId, giftItemId, sessionId } = req.body;

        if (!astrologerId || !giftItemId) {
            return res.status(400).json({ success: false, message: 'astrologerId and giftItemId are required' });
        }

        // Validate gift item
        const giftItem = await GiftItem.findById(giftItemId);
        if (!giftItem || !giftItem.isActive) {
            return res.status(404).json({ success: false, message: 'Gift item not found or inactive' });
        }

        // Validate astrologer
        const astrologer = await Astrologer.findById(astrologerId);
        if (!astrologer) {
            return res.status(404).json({ success: false, message: 'Astrologer not found' });
        }

        const options = {
            amount: Math.round(giftItem.amount * 100), // Convert to paise
            currency: 'INR',
            receipt: `g_${astrologerId.toString().substring(12)}_${Date.now()}`,
            notes: {
                userId: userId.toString(),
                astrologerId: astrologerId.toString(),
                giftItemId: giftItemId.toString(),
                sessionId: sessionId || '',
                type: 'direct_gift',
            }
        };

        // Test accounts (App Review / demo) pay with Razorpay test keys
        const mode = await getRazorpayModeForUser(userId);
        const order = await getRazorpay(mode).orders.create(options);

        res.json({
            success: true,
            orderId: order.id,
            amount: order.amount,
            currency: order.currency,
            key_id: getRazorpayKeys(mode).keyId
        });

    } catch (error: any) {
        console.error('[Gift] createGiftOrder error:', error);
        res.status(500).json({ success: false, message: 'Failed to create gift order', error: error.message });
    }
};

// ─────────────────────────────────────────────
// PAID GIFT CREDITING (shared by Razorpay and Apple In-App Purchase)
// ─────────────────────────────────────────────

type CreditPaidGiftResult =
    | { ok: true; alreadyProcessed: boolean; giftTx: any; message: string }
    | { ok: false; status: number; message: string };

/**
 * Credits the astrologer for a gift the user has already paid for externally.
 * Idempotent: GiftTransaction.paymentId is unique, so the same payment can never be credited twice.
 */
const creditPaidGift = async (params: {
    userId: string;
    astrologerId: string;
    giftItemId: string;
    sessionId?: string;
    paymentId: string;
    paymentProvider: 'razorpay' | 'apple';
}): Promise<CreditPaidGiftResult> => {
    const { userId, astrologerId, giftItemId, sessionId, paymentId, paymentProvider } = params;

    const existingTx = await GiftTransaction.findOne({ paymentId });
    if (existingTx) {
        return { ok: true, alreadyProcessed: true, giftTx: existingTx, message: 'Gift already processed' };
    }

    // The user has already paid, so an inactive gift item is still honoured here.
    const giftItem = await GiftItem.findById(giftItemId);
    if (!giftItem) {
        return { ok: false, status: 404, message: 'Gift item not found' };
    }

    const astrologer = await Astrologer.findById(astrologerId);
    if (!astrologer) {
        return { ok: false, status: 404, message: 'Astrologer not found' };
    }

    const giftAmount = giftItem.amount;

    // Calculate commission
    const settings = await getGiftSettings();
    const commissionPercent = settings.commissionPercent;
    const commissionAmount = Math.round((giftAmount * commissionPercent) / 100);
    const astrologerAmount = giftAmount - commissionAmount;

    // Record the gift first: the unique paymentId index makes a concurrent duplicate fail here,
    // before the astrologer is credited.
    let giftTx;
    try {
        giftTx = await GiftTransaction.create({
            fromUser: userId,
            toAstrologer: astrologerId,
            giftItem: giftItemId,
            giftName: giftItem.name,
            giftEmoji: giftItem.emoji,
            amount: giftAmount,
            commissionPercent,
            commissionAmount,
            astrologerAmount,
            sessionId: sessionId || undefined,
            paymentId,
            paymentProvider,
        });
    } catch (e: any) {
        if (e?.code === 11000) {
            const dup = await GiftTransaction.findOne({ paymentId });
            return { ok: true, alreadyProcessed: true, giftTx: dup, message: 'Gift already processed' };
        }
        throw e;
    }

    const now = new Date();
    const currentFYStart = new Date(now.getFullYear(), 3, 1);
    if (now.getMonth() < 3) currentFYStart.setFullYear(now.getFullYear() - 1);

    // Reset yearly gift earnings at the start of a new financial year
    const isNewFY = !astrologer.yearlyEarningsStartDate || new Date(astrologer.yearlyEarningsStartDate) < currentFYStart;

    if (isNewFY) {
        await Astrologer.findByIdAndUpdate(astrologerId, {
            $inc: { giftEarnings: astrologerAmount },
            $set: { yearlyEarningsStartDate: currentFYStart, yearlyGiftEarnings: astrologerAmount },
        });
    } else {
        await Astrologer.findByIdAndUpdate(astrologerId, {
            $inc: { giftEarnings: astrologerAmount, yearlyGiftEarnings: astrologerAmount },
        });
    }

    const gstRate = await getSettingValue('gstRate', 18);
    const baseAmount = giftAmount / (1 + gstRate / 100);
    const gstAmount = giftAmount - baseAmount;

    // Record in Transaction history for user expense history (DEBIT)
    const via = paymentProvider === 'apple' ? 'App Store' : 'Direct Paid';
    await Transaction.create({
        paymentId,
        fromUser: userId,
        toAstrologer: astrologerId,
        amount: baseAmount,
        gstAmount: gstAmount,
        totalPaid: giftAmount,
        type: 'debit',
        status: 'success',
        description: `Gift Service Purchase (${via}): ${giftItem.emoji} ${giftItem.name} to ${astrologer.firstName} ${astrologer.lastName} (Txn: ${paymentId})`,
    });

    return {
        ok: true,
        alreadyProcessed: false,
        giftTx,
        message: `${giftItem.emoji} ${giftItem.name} sent successfully!`,
    };
};

const sendCreditResult = async (res: Response, userId: string, result: CreditPaidGiftResult) => {
    if (!result.ok) {
        return res.status(result.status).json({ success: false, message: result.message });
    }
    const user = await User.findById(userId);
    return res.json({
        success: true,
        message: result.message,
        data: {
            giftTransaction: result.giftTx,
            newWalletBalance: user?.walletBalance || 0,
            newBonusBalance: user?.bonusBalance || 0,
        }
    });
};

// POST /api/gifts/verify - verify Razorpay payment and credit astrologer for regular gift
export const verifyGiftPayment = async (req: AuthRequest, res: Response) => {
    try {
        const userId = req.userId!;
        const {
            astrologerId,
            giftItemId,
            sessionId,
            razorpay_order_id,
            razorpay_payment_id,
            razorpay_signature
        } = req.body;

        if (!astrologerId || !giftItemId || !razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
            return res.status(400).json({ success: false, message: 'All payment verification details are required' });
        }

        // Verify Signature (with the same live/test keys the order was created with)
        const mode = await getRazorpayModeForUser(userId);
        if (!verifyRazorpaySignature(mode, razorpay_order_id, razorpay_payment_id, razorpay_signature)) {
            return res.status(400).json({ success: false, message: 'Invalid payment signature' });
        }

        const result = await creditPaidGift({
            userId: userId.toString(),
            astrologerId,
            giftItemId,
            sessionId,
            paymentId: razorpay_payment_id,
            paymentProvider: 'razorpay',
        });
        return sendCreditResult(res, userId.toString(), result);

    } catch (error: any) {
        console.error('[Gift] verifyGiftPayment error:', error);
        res.status(500).json({ success: false, message: 'Failed to verify payment and send gift', error: error.message });
    }
};

// ─────────────────────────────────────────────
// iOS — APPLE IN-APP PURCHASE
// Same 2-step shape as Razorpay: create intent (≈ order) → App Store sheet → verify.
// ─────────────────────────────────────────────

// POST /api/gifts/apple/intent - create a pending gift; its id is used as StoreKit appAccountToken
// Body: { giftItemId, astrologerId, sessionId? }            — profile / chat gift
//    or { giftItemId, liveSessionId }                      — live-stream gift (astrologer resolved server-side)
export const createAppleGiftIntent = async (req: AuthRequest, res: Response) => {
    try {
        const userId = req.userId!;
        const { astrologerId, giftItemId, sessionId, liveSessionId } = req.body;

        if (!giftItemId || (!astrologerId && !liveSessionId)) {
            return res.status(400).json({ success: false, message: 'giftItemId and astrologerId (or liveSessionId) are required' });
        }

        const giftItem = await GiftItem.findById(giftItemId);
        if (!giftItem || !giftItem.isActive) {
            return res.status(404).json({ success: false, message: 'Gift item not found or inactive' });
        }

        const astrologer = liveSessionId
            ? await Astrologer.findOne({ currentLiveSessionId: liveSessionId, isCurrentlyLive: true })
            : await Astrologer.findById(astrologerId);
        if (!astrologer) {
            return res.status(404).json({
                success: false,
                message: liveSessionId ? 'This live session has ended' : 'Astrologer not found',
            });
        }

        const intent = await GiftPaymentIntent.create({
            _id: crypto.randomUUID(),
            user: userId,
            astrologer: astrologer._id,
            giftItem: giftItemId,
            sessionId: liveSessionId || sessionId || undefined,
            productId: getIosProductId(giftItem),
        });

        res.json({
            success: true,
            appAccountToken: intent._id,
            productId: intent.productId,
        });
    } catch (error: any) {
        console.error('[Gift] createAppleGiftIntent error:', error);
        res.status(500).json({ success: false, message: 'Failed to initiate gift purchase', error: error.message });
    }
};

// POST /api/gifts/apple/verify - verify a StoreKit 2 signed transaction and credit the astrologer
// Body: { signedTransaction }  (the JWS from StoreKit — `purchaseToken` in expo-iap)
// Gift details are taken from the intent referenced by the transaction's appAccountToken,
// never from the request body, so they cannot be tampered with.
export const verifyAppleGiftPurchase = async (req: AuthRequest, res: Response) => {
    try {
        const userId = req.userId!.toString();
        const { signedTransaction } = req.body;

        if (!signedTransaction || typeof signedTransaction !== 'string') {
            return res.status(400).json({ success: false, message: 'signedTransaction is required' });
        }

        let tx;
        try {
            tx = await verifySignedTransaction(signedTransaction);
        } catch (e: any) {
            console.warn('[Gift] Apple JWS verification failed:', e?.message || e);
            return res.status(400).json({ success: false, message: 'Invalid App Store transaction' });
        }

        if (!tx.transactionId || !tx.appAccountToken) {
            return res.status(400).json({ success: false, message: 'Transaction is missing required fields' });
        }
        if (tx.revocationDate) {
            return res.status(400).json({ success: false, message: 'This purchase was refunded or revoked' });
        }

        // Intent ids are lower-case UUIDs; Apple may echo the token back upper-cased.
        const intent = await GiftPaymentIntent.findById(tx.appAccountToken.toLowerCase());
        if (!intent || intent.user.toString() !== userId) {
            return res.status(404).json({ success: false, message: 'Gift purchase not found for this user' });
        }
        if (intent.productId !== tx.productId) {
            return res.status(400).json({ success: false, message: 'Purchased product does not match the selected gift' });
        }

        const result = await creditPaidGift({
            userId,
            astrologerId: intent.astrologer.toString(),
            giftItemId: intent.giftItem.toString(),
            sessionId: intent.sessionId,
            paymentId: `apple_${tx.transactionId}`,
            paymentProvider: 'apple',
        });

        if (result.ok) {
            await GiftPaymentIntent.updateOne(
                { _id: intent._id },
                { $set: { status: 'completed', transactionId: tx.transactionId } }
            );
        }
        return sendCreditResult(res, userId, result);

    } catch (error: any) {
        console.error('[Gift] verifyAppleGiftPurchase error:', error);
        res.status(500).json({ success: false, message: 'Failed to verify purchase and send gift', error: error.message });
    }
};
