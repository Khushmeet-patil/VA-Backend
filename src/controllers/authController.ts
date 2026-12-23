import { Request, Response } from 'express';
import User from '../models/User';
import Astrologer from '../models/Astrologer';
import axios from 'axios';
import { sendSmsOtp } from '../services/smsService';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { uploadBase64ToR2, deleteFromR2, getKeyFromUrl } from '../services/r2Service';
import ChatSession from '../models/ChatSession';
import Transaction from '../models/Transaction';
import geoService from '../services/geoService';
import astrologyService from '../services/astrologyService';
import { getSettingValue } from './systemSettingController';
import notificationService from '../services/notificationService';
import KundliPdfRequest from '../models/KundliPdfRequest';
import { generateKundliPdf, sendPdfEmail, generateNumerologyPdf, sendNumerologyPdfEmail, generateMatchMakingPdf, sendMatchMakingPdfEmail } from '../services/pdfService';
import { isTestMobile } from '../utils/testAccounts';

// Admin Login (Email + Password)
export const adminLogin = async (req: Request, res: Response) => {
    try {
        const { email, password } = req.body || {};

        if (!email || !password) {
            return res.status(400).json({ success: false, message: 'Email and password are required' });
        }

        const cleanInput = String(email).trim();
        const escapedInput = cleanInput.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

        // Find admin user by email (case-insensitive) OR mobile number
        const user = await User.findOne({
            $or: [
                { email: { $regex: new RegExp(`^${escapedInput}$`, 'i') } },
                { mobile: cleanInput }
            ]
        });

        if (!user) {
            return res.status(401).json({ success: false, message: 'Invalid credentials. User not found.' });
        }

        if (user.role !== 'admin') {
            return res.status(403).json({ success: false, message: 'Access denied. Not an admin user.' });
        }

        if (!user.password) {
            return res.status(401).json({ success: false, message: 'Password not set for this admin account' });
        }

        let isMatch = false;
        try {
            isMatch = await bcrypt.compare(String(password), user.password);
        } catch (bErr) {
            console.error('Bcrypt compare error:', bErr);
            isMatch = false;
        }

        if (!isMatch) {
            return res.status(401).json({ success: false, message: 'Invalid credentials. Incorrect password.' });
        }

        const jwtSecret = process.env.JWT_SECRET || 'secret';
        const token = jwt.sign({ id: user._id, role: user.role }, jwtSecret, { expiresIn: '7d' });

        return res.status(200).json({
            success: true,
            token,
            user: {
                _id: user._id,
                name: user.name,
                email: user.email || user.mobile,
                role: user.role
            }
        });

    } catch (error: any) {
        console.error('Admin login error:', error);
        return res.status(500).json({
            success: false,
            message: error?.message || 'Server error during admin login',
            error: error?.message || String(error)
        });
    }
};

const generateOtp = () => Math.floor(1000 + Math.random() * 9000).toString();

export const checkUser = async (req: Request, res: Response) => {
    try {
        const { mobile } = req.body;
        const user = await User.findOne({ mobile });
        if (user) {
            // User exists
            return res.status(200).json({ exists: true, message: 'User exists' });
        } else {
            // User does not exist
            return res.status(200).json({ exists: false, message: 'User does not exist' });
        }
    } catch (error) {
        return res.status(500).json({ message: 'Server error', error });
    }
};

// Demo / App Review numbers (fixed OTP 1234, no single-device lock, Razorpay test mode)
// live in utils/testAccounts.ts.

export const sendOtp = async (req: Request, res: Response) => {
    try {
        const { mobile, deviceId } = req.body;

        // Admin accounts can only sign in with email + password on the admin panel.
        const adminAccount = await User.exists({ mobile, role: 'admin' });
        if (adminAccount) {
            return res.status(403).json({ success: false, message: 'This number cannot be used to sign in to the app.' });
        }

        // Device-based login restriction: check before sending OTP
        if (deviceId && !isTestMobile(mobile)) {
            const existingUser = await User.findOne({ mobile });
            if (existingUser && existingUser.activeDeviceId && existingUser.activeDeviceId !== deviceId) {
                // MIGRATION LOGIC: Allow existing users to 'upgrade' to hardware IDs
                const isLegacyId = existingUser.activeDeviceId.startsWith('dev_');
                const isNewIdPersistent = !deviceId.startsWith('dev_');

                if (isLegacyId && isNewIdPersistent) {
                    console.log(`[Auth] Allowing device migration for ${mobile} from ${existingUser.activeDeviceId} to ${deviceId}`);
                    // Proceed to send OTP
                } else {
                    // STRICT ENFORCEMENT: Block login if it's a different physical device
                    return res.status(409).json({
                        success: false,
                        message: 'This number is already logged in on another device. Please logout from there to login here.'
                    });
                }
            }
        }

        let otp = generateOtp();

        if (isTestMobile(mobile)) {
            otp = '1234';
        }

        const otpExpires = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

        const bonusAmount = await getSettingValue('newUserBonusAmount', 15);
        
        // Upsert user: create if not exists, update if exists
        await User.findOneAndUpdate(
            { mobile },
            { 
                $set: { mobile, otp, otpExpires },
                $setOnInsert: { bonusBalance: bonusAmount } 
            },
            { upsert: true, new: true }
        );

        const sent = await sendSmsOtp(mobile, otp, 'VedicAstro');
        if (sent) {
            return res.status(200).json({ success: true, message: 'OTP sent successfully' });
        } else {
            return res.status(500).json({ success: false, message: 'Failed to send OTP' });
        }
    } catch (error) {
        return res.status(500).json({ message: 'Server error', error });
    }
};

export const verifyOtp = async (req: Request, res: Response) => {
    try {
        const { mobile, otp, deviceId } = req.body;

        if (!mobile || !otp) {
            return res.status(400).json({ success: false, message: 'Mobile and OTP are required' });
        }

        const user = await User.findOne({ mobile });

        if (user?.role === 'admin') {
            return res.status(403).json({ success: false, message: 'This number cannot be used to sign in to the app.' });
        }

        if (!user || !user.otp || user.otp !== otp) {
            return res.status(400).json({ success: false, message: 'Invalid OTP' });
        }

        if (user.otpExpires && user.otpExpires < new Date()) {
            return res.status(400).json({ success: false, message: 'OTP expired' });
        }

        // Device-based login restriction
        if (deviceId && !isTestMobile(mobile) && user.activeDeviceId && user.activeDeviceId !== deviceId) {
            // MIGRATION LOGIC: Allow migration during verification
            const isLegacyId = user.activeDeviceId.startsWith('dev_');
            const isNewIdPersistent = !deviceId.startsWith('dev_');

            if (isLegacyId && isNewIdPersistent) {
                console.log(`[Auth] Migrating device ID for ${mobile} on verification`);
                // Proceed
            } else {
                // STRICT ENFORCEMENT
                return res.status(409).json({
                    success: false,
                    message: 'This number is already logged in on another device. Please logout from there to login here.'
                });
            }
        }

        // Clear OTP after successful verification
        user.otp = undefined;
        user.otpExpires = undefined;
        
        const isNewUser = !user.isVerified;
        user.isVerified = true;
        if (deviceId) user.activeDeviceId = deviceId;

        if (isNewUser) {
            try {
                await notificationService.createAndSendNotification(
                    user._id.toString(),
                    'user',
                    {
                        title: '✨🔮 Welcome to Vedic Astro! 🔮✨',
                        body: 'Get up to 50% Extra Bonus on your wallet recharge! 💰 Start your spiritual journey Now! 🕉️✨'
                    },
                    { navigateType: 'screen', navigateTarget: 'Wallet' },
                    'promo'
                );
            } catch (err) {
                console.error('[Auth] Error sending welcome notification:', err);
            }
        } else {
            user.welcomeNotificationSent = true;
        }

        await user.save();

        // Generate Token immediately upon verification
        const token = jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET || 'secret', { expiresIn: '30d' });

        return res.status(200).json({
            success: true,
            message: 'OTP verified',
            token,
            user
        });
    } catch (error) {
        return res.status(500).json({ message: 'Server error', error });
    }
};

// Logout user (clear active device ID)
export const logoutUser = async (req: Request, res: Response) => {
    try {
        const userId = (req as any).userId;
        await User.findByIdAndUpdate(userId, { $unset: { activeDeviceId: 1 } });
        return res.status(200).json({ success: true, message: 'Logged out successfully' });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Server error', error });
    }
};

// Delete User Account (Soft Delete / Anonymize)
export const deleteUser = async (req: Request, res: Response) => {
    try {
        const userId = (req as any).userId;
        const user = await User.findById(userId);

        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        // Anonymize user data to allow re-registration with same number
        const timestamp = Date.now();
        // Erase personal data as promised in the app privacy policy (section "Account deletion").
        // The phone number is not kept; the placeholder only keeps `mobile` unique so the
        // same number can register again as a brand-new account.
        user.mobile = `deleted_${timestamp}_${user._id}`;
        // Name is kept (with wallet/transaction history) for accounting and tax records,
        // as disclosed in the privacy policy.
        user.set({
            email: undefined,
            password: undefined,
            gender: undefined,
            dob: undefined, tob: undefined, pob: undefined,
            day: undefined, month: undefined, year: undefined, hour: undefined, min: undefined,
            lat: undefined, lon: undefined, timezone: undefined, tzone: undefined,
            zodiacSign: undefined,
            birthProfiles: [],
            profilePhoto: '',
            fcmToken: '',
            activeDeviceId: '',
            otp: undefined,
            otpExpires: undefined,
        });

        await user.save();

        console.log(`[Auth] User ${userId} deleted/anonymized (personal data erased).`);

        return res.status(200).json({ success: true, message: 'Account deleted successfully' });
    } catch (error) {
        console.error('[Auth] Error deleting user:', error);
        return res.status(500).json({ success: false, message: 'Server error', error });
    }
};

// Update user profile after OTP login
// Update user profile after OTP login
export const updateProfile = async (req: Request, res: Response) => {
    try {
        const userId = (req as any).userId;
        const {
            name,
            gender,
            dob, dateOfBirth,
            tob, timeOfBirth,
            pob, placeOfBirth,
            lat: reqLat,
            lon: reqLon,
            timezone,
            tzone: reqTzone,
            day,
            month,
            year,
            hour: reqHour,
            min: reqMin,
            profilePhoto,
            zodiacSign,
            language
        } = req.body;

        const finalDob = dob || dateOfBirth;
        const finalTob = tob || timeOfBirth;
        const finalPob = pob || placeOfBirth;

        const updateData: any = {
            name,
            gender,
            dob: finalDob,
            tob: finalTob,
            pob: finalPob,
            isVerified: true
        };
        if (zodiacSign) updateData.zodiacSign = zodiacSign;
        if (language) updateData.language = language;

        // 1. Geocode Place of Birth if provided AND lat/lon not provided by frontend
        let lat = reqLat;
        let lon = reqLon;
        let tzone = req.body.tzone || 5.5; // Default to India if not provided

        // If POB is new/changed and we don't have lat/lon from frontend
        if (finalPob && (lat === undefined || lon === undefined)) {
            try {
                const geo = await geoService.getGeoDetails(finalPob);
                if (geo.status && geo.data && geo.data.length > 0) {
                    // Extract first result from array
                    const firstMatch = geo.data[0];
                    lat = parseFloat(firstMatch.latitude);
                    lon = parseFloat(firstMatch.longitude);
                    const parsedTzone = parseFloat(firstMatch.timezone);
                    tzone = isNaN(parsedTzone) ? 5.5 : parsedTzone;

                    updateData.lat = lat;
                    updateData.lon = lon;
                    updateData.tzone = tzone;
                    console.log(`[AuthController] Geocoded ${finalPob}: ${lat}, ${lon}`);
                }
            } catch (geoError) {
                console.warn('[AuthController] Geocoding failed:', geoError);
            }
        }


        if (lat !== undefined) updateData.lat = lat;
        if (lon !== undefined) updateData.lon = lon;
        if (timezone !== undefined) updateData.timezone = timezone;
        if (tzone !== undefined) updateData.tzone = tzone;
        if (day !== undefined) updateData.day = day;
        if (month !== undefined) updateData.month = month;
        if (year !== undefined) updateData.year = year;
        if (reqHour !== undefined) updateData.hour = reqHour;
        if (reqMin !== undefined) updateData.min = reqMin;

        // Fetch Zodiac Sign if lat/lon/dob/tob available
        // Use either new values or fallback to existing user values (we'd need to fetch user for fallback if not provided)
        // For simplicity, we only trigger if we have enough info in this request or if we fetch the user first.
        // Let's fetch the user first to get current values if not provided.
        const existingUser = await User.findById(userId);
        if (existingUser) {
            const finalLat = updateData.lat ?? existingUser.lat;
            const finalLon = updateData.lon ?? existingUser.lon;
            const finalDay = updateData.day ?? existingUser.day;
            const finalMonth = updateData.month ?? existingUser.month;
            const finalYear = updateData.year ?? existingUser.year;
            const finalHour = updateData.hour ?? existingUser.hour ?? 0;
            const finalMin = updateData.min ?? existingUser.min ?? 0;
            const finalTzone = updateData.tzone ?? existingUser.tzone ?? 5.5;

            if (finalLat && finalLon && finalDay && finalMonth && finalYear) {
                try {
                    const { buildBirthHash } = await import('../services/astroCacheService');
                    const birthInput = {
                        day: finalDay,
                        month: finalMonth,
                        year: finalYear,
                        hour: finalHour,
                        min: finalMin,
                        lat: finalLat,
                        lon: finalLon,
                        tzone: finalTzone,
                    };
                    const nextHash = buildBirthHash(birthInput);

                    // O(1) dirty check: only recompute Tier-1 immutable facts if birth details changed
                    if (nextHash !== existingUser.birthHash || !existingUser.immutableAstro) {
                        const immutable = astrologyService.getImmutableAstro(birthInput);
                        updateData.birthHash = nextHash;
                        updateData.immutableAstro = immutable;
                        if (immutable.zodiacSign) {
                            updateData.zodiacSign = immutable.zodiacSign;
                        }
                    }
                } catch (error) {
                    console.error('[AuthController] Failed to compute immutable astro facts:', error);
                }
            }
        }

        // Handle profile photo upload to R2
        if (profilePhoto !== undefined) {
            // Check if it's a base64 image (starts with data:image or is raw base64)
            if (profilePhoto && (profilePhoto.startsWith('data:image') || profilePhoto.length > 500)) {
                try {
                    // Upload to R2
                    const r2Url = await uploadBase64ToR2(profilePhoto, 'profiles/users', userId);
                    if (r2Url) {
                        // Delete old photo from R2 if it exists
                        const existingUser = await User.findById(userId);
                        if (existingUser?.profilePhoto && existingUser.profilePhoto.includes('r2.')) {
                            try {
                                const oldKey = getKeyFromUrl(existingUser.profilePhoto);
                                if (oldKey) {
                                    await deleteFromR2(oldKey);
                                    console.log('[AuthController] Deleted old profile photo from R2');
                                }
                            } catch (deleteError) {
                                console.warn('[AuthController] Failed to delete old profile photo:', deleteError);
                            }
                        }
                        updateData.profilePhoto = r2Url;
                        console.log('[AuthController] Profile photo uploaded to R2:', r2Url);
                    } else {
                        // R2 not configured, store base64 as fallback
                        updateData.profilePhoto = profilePhoto;
                        console.log('[AuthController] R2 not configured, storing base64');
                    }
                } catch (uploadError: any) {
                    console.error('[AuthController] Error uploading profile photo:', uploadError.message);
                    // Fall back to storing base64
                    updateData.profilePhoto = profilePhoto;
                }
            } else {
                // It's already a URL or empty, store as-is
                updateData.profilePhoto = profilePhoto;
            }
        }

        const user = await User.findByIdAndUpdate(
            userId,
            updateData,
            { new: true }
        );

        if (!user) return res.status(404).json({ success: false, message: 'User not found' });

        return res.status(200).json({ success: true, user, message: 'Profile updated' });
    } catch (error) {
        return res.status(500).json({ message: 'Server error', error });
    }
};

// Get wallet balance for authenticated user
export const getWalletBalance = async (req: Request, res: Response) => {
    try {
        const userId = (req as any).userId;

        if (!userId) {
            return res.status(401).json({ success: false, message: 'Not authenticated' });
        }

        const user = await User.findById(userId).select('walletBalance bonusBalance hasUsedFreeTrial createdAt profilePhoto');

        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        // Check if hasUsedFreeTrial is undefined (old user) OR false
        // We now check primarily based on CHAT HISTORY.
        // If user has > 0 ENDED sessions, they HAVE used the trial (or are ineligible).
        // If user has 0 ENDED sessions, they are eligible (hasUsedFreeTrial = false).

        // 1. If flag is already true, trust it.
        let hasUsedFreeTrial = user.hasUsedFreeTrial;

        if (!hasUsedFreeTrial) {
            // 2. If flag is false, verify against chat history
            // We count sessions where:
            // - It was a paid session and at least 1 minute was charged (totalAmount > 0)
            // - OR it was a free trial and it reached the end (endReason: FREE_TRIAL_ENDED)
            const chatCount = await ChatSession.countDocuments({
                userId: userId,
                status: 'ENDED',
                $or: [
                    { totalAmount: { $gt: 0 } },
                    { isFreeTrialSession: true, endReason: 'FREE_TRIAL_ENDED' }
                ]
            });

            if (chatCount > 0) {
                console.log(`[Auth] User ${userId} has ${chatCount} qualified prior chats. Marking as ineligible for free trial.`);
                // Update DB
                await User.findByIdAndUpdate(userId, { hasUsedFreeTrial: true });
                hasUsedFreeTrial = true;
            }
        }

        const newUserBonusAmount = await getSettingValue('newUserBonusAmount', 15);
        const newUserIntroRate = 1;
        const newUserMinRecharge = await getSettingValue('newUserMinRecharge', 5);

        return res.status(200).json({
            success: true,
            walletBalance: user.walletBalance || 0,
            bonusBalance: user.bonusBalance || 0,
            hasUsedFreeTrial: hasUsedFreeTrial,
            hasRecharged: user.hasRecharged || false,
            onboarding: {
                bonusAmount: newUserBonusAmount,
                introRate: newUserIntroRate,
                minRecharge: newUserMinRecharge
            },
            profilePhoto: user.profilePhoto // Return latest profile photo (Cloudflare URL)
        });
    } catch (error) {
        return res.status(500).json({ message: 'Server error', error });
    }
};

// Get wallet transactions for authenticated user
// Get wallet transactions for authenticated user with aggregation
export const getWalletTransactions = async (req: Request, res: Response) => {
    try {
        const userId = (req as any).userId;
        const { type } = req.query; // 'credit', 'debit', or undefined for all

        if (!userId) {
            return res.status(401).json({ success: false, message: 'Not authenticated' });
        }

        // Build query filter
        const filter: any = { fromUser: userId, status: 'success' };
        if (type === 'credit' || type === 'debit') {
            filter.type = type;
        }

        // Fetch larger batch to allow for aggregation
        const transactions = await Transaction.find(filter)
            .sort({ createdAt: -1 })
            .limit(500)
            .populate('toAstrologer', 'firstName lastName')
            .select('_id type amount description createdAt toAstrologer');

        // Aggregation Logic
        const aggregatedTransactions: any[] = [];
        const sessionGroups = new Map<string, any>();

        for (const t of transactions) {
            // Check if it's a chat session debit
            const sessionMatch = t.description?.match(/Chat session: ([a-zA-Z0-9-]+)/);

            if (sessionMatch && t.type === 'debit') {
                const sessionId = sessionMatch[1];

                if (sessionGroups.has(sessionId)) {
                    // Update existing group
                    const group = sessionGroups.get(sessionId);
                    group.amount += t.amount;

                    // Sum up Real deduction if present in description
                    const realMatch = t.description?.match(/Real: ₹([0-9.]+)/);
                    if (realMatch && realMatch[1]) {
                        group.realAmount = (group.realAmount || 0) + parseFloat(realMatch[1]);
                    }

                    // Keep the latest date (already sorted desc, so first allowed was latest, but let's be safe)
                    if (new Date(t.createdAt) > new Date(group.createdAt)) {
                        group.createdAt = t.createdAt;
                    }
                } else {
                    // Create new group
                    let description = 'Chat Session';
                    if (t.toAstrologer && (t.toAstrologer as any).firstName) {
                        const astro = t.toAstrologer as any;
                        const name = `${astro.firstName} ${astro.lastName || ''}`.trim();
                        description = `Chat with ${name}`;
                    }

                    // Extract initial Real amount
                    let realAmount = 0;
                    const realMatch = t.description?.match(/Real: ₹([0-9.]+)/);
                    if (realMatch && realMatch[1]) {
                        realAmount = parseFloat(realMatch[1]);
                    }

                    sessionGroups.set(sessionId, {
                        _id: sessionId, // Use session ID as the key for the view
                        type: 'debit',
                        amount: t.amount,
                        realAmount: realAmount, // Store the real amount sum
                        baseDescription: description, // Store the clean description
                        description: description, // Placeholder, will be updated
                        createdAt: t.createdAt,
                        toAstrologer: t.toAstrologer // Keep ref just in case
                    });
                }
            } else {
                // Non-chat transaction or credit, add directly
                aggregatedTransactions.push(t);
            }
        }

        // Update descriptions with aggregated Real amount before pushing
        for (const group of sessionGroups.values()) {
            if (group.realAmount && group.realAmount > 0) {
                // Determine bonus deduction for completeness if needed later, but mainly we want "Real" 
                // formatted so frontend picks it up.
                // Format: "Chat with Name (Real: ₹X.XX)"
                // Verify if baseDescription already has it? No, baseDescription is clean.
                group.description = `${group.baseDescription} (Real: ₹${group.realAmount.toFixed(2)})`;
            } else {
                group.description = group.baseDescription || group.description;
            }
        }

        // Combine aggregated sessions into the list
        aggregatedTransactions.push(...Array.from(sessionGroups.values()));

        // Sort again by date descending
        aggregatedTransactions.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

        // Limit to 100 for response
        const finalTransactions = aggregatedTransactions.slice(0, 100).map(t => ({
            _id: t._id,
            type: t.type,
            amount: parseFloat(t.amount.toFixed(2)), // Ensure aggregation didn't introduce floating point errors
            description: t.description,
            createdAt: t.createdAt
        }));

        return res.status(200).json({
            success: true,
            transactions: finalTransactions
        });
    } catch (error) {
        console.error('[Auth] Error fetching wallet transactions:', error);
        return res.status(500).json({ message: 'Server error', error });
    }
};

// Register FCM token
export const registerFcmToken = async (req: Request, res: Response) => {
    try {
        const userId = (req as any).userId;
        const { fcmToken } = req.body;
        const appType = (req as any).appType;

        if (!fcmToken) {
            return res.status(400).json({ success: false, message: 'FCM token required' });
        }

        console.log(`[Auth] Registering FCM token for ${appType} app with ID ${userId}: ${fcmToken.substring(0, 10)}...`);

        let success = false;
        if (appType === 'astrologer') {
            // Use service method for astrologer (handles strict separation)
            success = await notificationService.registerAstrologerToken(userId, fcmToken);
        } else {
            // Use service method for user (handles strict separation)
            success = await notificationService.registerUserToken(userId, fcmToken);
        }

        if (success) {
            return res.status(200).json({ success: true, message: `${appType} app token updated` });
        } else {
            return res.status(500).json({ success: false, message: 'Failed to update FCM token' });
        }
    } catch (error) {
        console.error('[Auth] Error registering FCM token:', error);
        return res.status(500).json({ message: 'Server error', error });
    }
};

// Mock process recharge (for testing)
export const processRecharge = async (req: Request, res: Response) => {
    try {
        const userId = (req as any).userId;
        const { amount, bonusAmount } = req.body;

        const user = await User.findById(userId);
        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        let minRecharge = await getSettingValue('minRecharge', 50); // Default for returning users
        if (!user.hasRecharged || !user.hasUsedFreeTrial) {
            minRecharge = 5; // First recharge minimum is ₹5
        }

        if (!amount || amount < minRecharge) {
            return res.status(400).json({ success: false, message: `Minimum recharge amount is ₹${minRecharge}` });
        }

        const previousBalance = user.walletBalance || 0;
        const previousBonus = user.bonusBalance || 0;

        user.walletBalance = previousBalance + amount;
        user.bonusBalance = previousBonus + (bonusAmount || 0);
        user.hasRecharged = true;
        await user.save();

        // Log transaction
        const gstRate = 18; // Default for test
        const gstAmountValue = (Number(amount) * gstRate) / 100;
        const totalPaidValue = Number(amount) + gstAmountValue;

        await Transaction.create({
            fromUser: userId,
            amount: amount,
            gstAmount: gstAmountValue,
            totalPaid: totalPaidValue,
            type: 'credit',
            status: 'success',
            description: `Manual Recharge: ₹${amount} + ${gstRate}% GST (Total: ₹${totalPaidValue.toFixed(2)})`
        });

        res.json({
            success: true,
            message: 'Recharge successful',
            walletBalance: user.walletBalance,
            bonusBalance: user.bonusBalance
        });
    } catch (error: any) {
        res.status(500).json({ success: false, message: 'Server error', error: error.message });
    }
};

// ==========================================
// Razorpay Atomic Payment Flow
// ==========================================

import { getRazorpay, getRazorpayKeys, getRazorpayModeForUser, verifyRazorpaySignature, getWebhookMode } from '../utils/razorpayClient';

// 1. Create Order
export const createOrder = async (req: Request, res: Response) => {
    try {
        const userId = (req as any).userId;
        const { amount, baseAmount, bonusAmount } = req.body; // amount = totalAmount (incl. GST)
        // Note: Razorpay expects amount in PAISE (1 INR = 100 Paise)

        const user = await User.findById(userId);
        let minRecharge = await getSettingValue('minRecharge', 50); // Default for returning users set by admin

        if (user && (!user.hasRecharged || !user.hasUsedFreeTrial)) {
            minRecharge = 5; // First recharge minimum is ₹5
        }

        const rechargeAmount = baseAmount !== undefined ? baseAmount : amount;
        if (!rechargeAmount || rechargeAmount < minRecharge) {
            return res.status(400).json({ success: false, message: `Minimum recharge amount is ₹${minRecharge}` });
        }

        const options = {
            amount: Math.round(amount * 100), // Convert to paise
            currency: 'INR',
            receipt: `receipt_${Date.now()}`,
            // Store wallet credit amounts in notes so the webhook can recover
            // even if the app never calls verify-payment (network drop, crash, etc.)
            notes: {
                userId: userId ? userId.toString() : '',
                baseAmount: String(baseAmount ?? amount),
                bonusAmount: String(bonusAmount ?? 0),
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
        console.error('[Auth] Create Order Error:', error);
        console.error('[Auth] Create Order Error Details:', JSON.stringify(error, null, 2));
        res.status(500).json({ success: false, message: 'Failed to create order', error: error.message });
    }
};

// 2. Verify Payment & Update Wallet (Atomic)
export const verifyPayment = async (req: Request, res: Response) => {
    try {
        const userId = (req as any).userId;
        const {
            razorpay_order_id,
            razorpay_payment_id,
            razorpay_signature,
            amount,
            bonusAmount
        } = req.body;

        // 1. Verify Signature (with the same live/test keys the order was created with)
        const mode = await getRazorpayModeForUser(userId);
        if (!verifyRazorpaySignature(mode, razorpay_order_id, razorpay_payment_id, razorpay_signature)) {
            return res.status(400).json({ success: false, message: 'Invalid payment signature' });
        }

        // 2. Payment Verified — create Transaction first using paymentId as atomic idempotency guard.
        // The unique sparse index on paymentId means a duplicate will throw error code 11000
        // instead of silently crediting the wallet twice.
        const gstRate = await getSettingValue('gstRate', 18);
        const gstAmountValue = (Number(amount) * gstRate) / 100;
        const totalPaidValue = Number(amount) + gstAmountValue;

        try {
            await Transaction.create({
                paymentId: razorpay_payment_id,
                fromUser: userId,
                amount: Number(amount),
                gstAmount: gstAmountValue,
                totalPaid: totalPaidValue,
                type: 'credit',
                status: 'success',
                description: `Wallet Recharge: ₹${Number(amount).toFixed(2)} + ${gstRate}% GST (Total: ₹${totalPaidValue.toFixed(2)}) (Txn: ${razorpay_payment_id})`
            });
        } catch (err: any) {
            if (err.code === 11000) {
                // Already processed — return current balance without double-crediting
                const existing = await User.findById(userId).select('walletBalance bonusBalance');
                return res.status(200).json({ success: true, message: 'Payment already processed', walletBalance: existing?.walletBalance ?? 0 });
            }
            throw err;
        }

        // 3. Transaction recorded — now update wallet atomically
        const updatedUser = await User.findByIdAndUpdate(
            userId,
            { 
                $inc: { walletBalance: Number(amount), bonusBalance: Number(bonusAmount) || 0 },
                $set: { hasRecharged: true }
            },
            { new: true }
        );

        if (!updatedUser) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        res.json({
            success: true,
            message: 'Payment verified & Wallet updated',
            walletBalance: updatedUser.walletBalance,
            bonusBalance: updatedUser.bonusBalance
        });

    } catch (error: any) {
        console.error('[Auth] Verify Payment Error:', error);
        res.status(500).json({ success: false, message: 'Payment verification failed', error: error.message });
    }
};

// 3. Razorpay Webhook — fallback for when the app never calls verify-payment
// (network drop / crash between Razorpay completing and the app sending the request).
// Razorpay calls this endpoint directly; no user auth token is present.
// Raw body parsing (express.raw) must be applied to this route BEFORE express.json().
export const razorpayWebhook = async (req: Request, res: Response) => {
    try {
        const signature = req.headers['x-razorpay-signature'] as string;
        if (!signature) {
            return res.status(400).json({ error: 'Missing signature' });
        }

        // Verify Razorpay webhook signature (uses WEBHOOK_SECRET, not key_secret).
        // Accepts the live webhook secret, or the test-mode one for test-account payments.
        const rawBody: Buffer = req.body;
        const webhookMode = getWebhookMode(rawBody, signature);
        if (!webhookMode) {
            console.warn('[Webhook] Invalid Razorpay signature');
            return res.status(400).json({ error: 'Invalid signature' });
        }

        const event = JSON.parse(rawBody.toString());
        console.log('[Webhook] Razorpay event received:', event.event);

        // Only handle payment captured — the money has actually landed
        if (event.event === 'payment.captured') {
            const payment = event.payload?.payment?.entity;
            if (!payment) return res.status(200).json({ received: true });

            const paymentId: string = payment.id;

            // Notes were set on the ORDER (see createOrder above), not on the payment.
            // Razorpay does not auto-copy order notes onto the payment entity, and the
            // mobile checkout options don't set payment notes either — so payment.notes
            // is typically empty. Read from order.notes (webhook payload), and fall back
            // to fetching the order from the API if the payload omits it.
            let notes: any = (event.payload?.order?.entity?.notes) || payment.notes || {};

            if ((!notes.userId || !notes.baseAmount) && payment.order_id) {
                try {
                    const fetchedOrder: any = await getRazorpay(webhookMode).orders.fetch(payment.order_id);
                    notes = fetchedOrder?.notes || notes;
                } catch (fetchErr: any) {
                    console.warn('[Webhook] Failed to fetch order for notes:', fetchErr?.message);
                }
            }

            // PDF Service Webhook Handler
            if (notes.pdfRequestId) {
                try {
                    const pdfRequest = await KundliPdfRequest.findById(notes.pdfRequestId);
                    if (!pdfRequest) {
                        console.warn('[Webhook] PDF Request not found for ID:', notes.pdfRequestId);
                        return res.status(200).json({ received: true });
                    }

                    if (pdfRequest.status === 'success') {
                        console.log('[Webhook] PDF Request already completed:', notes.pdfRequestId);
                        return res.status(200).json({ received: true });
                    }

                    // Process transaction
                    const gstRate = await getSettingValue('gstRate', 18);
                    const baseAmountValue = pdfRequest.amount / (1 + gstRate / 100);
                    const gstAmountValue = pdfRequest.amount - baseAmountValue;

                    const reportLabel = pdfRequest.reportType === 'numerology'
                        ? 'Numerology Report PDF'
                        : (pdfRequest.reportType === 'matchmaking' ? 'Match Making PDF' : `${pdfRequest.pdfType === 'pro' ? 'Advanced' : 'Basic'} Kundli PDF`);

                    await Transaction.create({
                        paymentId,
                        fromUser: pdfRequest.user,
                        amount: baseAmountValue,
                        gstAmount: gstAmountValue,
                        totalPaid: pdfRequest.amount,
                        type: 'debit',
                        status: 'success',
                        description: `${reportLabel} Service Purchase via Webhook (Txn: ${paymentId})`
                    });

                    // Generate PDF and send email
                    let pdfUrl = '';
                    if (pdfRequest.reportType === 'numerology') {
                        pdfUrl = await generateNumerologyPdf({
                            name: pdfRequest.name!,
                            day: pdfRequest.day!,
                            month: pdfRequest.month!,
                            year: pdfRequest.year!,
                            language: (pdfRequest.language as 'en' | 'hi') || 'en'
                        });
                    } else if (pdfRequest.reportType === 'matchmaking') {
                        pdfUrl = await generateMatchMakingPdf({
                            mFirstName: pdfRequest.mFirstName!,
                            mLastName: pdfRequest.mLastName!,
                            mDay: pdfRequest.mDay!,
                            mMonth: pdfRequest.mMonth!,
                            mYear: pdfRequest.mYear!,
                            mHour: pdfRequest.mHour!,
                            mMinute: pdfRequest.mMinute!,
                            mLatitude: pdfRequest.mLatitude!,
                            mLongitude: pdfRequest.mLongitude!,
                            mTimezone: pdfRequest.mTimezone!,
                            mPlace: pdfRequest.mPlace!,
                            fFirstName: pdfRequest.fFirstName!,
                            fLastName: pdfRequest.fLastName!,
                            fDay: pdfRequest.fDay!,
                            fMonth: pdfRequest.fMonth!,
                            fYear: pdfRequest.fYear!,
                            fHour: pdfRequest.fHour!,
                            fMinute: pdfRequest.fMinute!,
                            fLatitude: pdfRequest.fLatitude!,
                            fLongitude: pdfRequest.fLongitude!,
                            fTimezone: pdfRequest.fTimezone!,
                            fPlace: pdfRequest.fPlace!,
                            language: (pdfRequest.language as 'en' | 'hi') || 'en'
                        });
                    } else {
                        pdfUrl = await generateKundliPdf({
                            name: pdfRequest.name!,
                            gender: pdfRequest.gender as 'male' | 'female',
                            day: pdfRequest.day!,
                            month: pdfRequest.month!,
                            year: pdfRequest.year!,
                            hour: pdfRequest.hour!,
                            min: pdfRequest.min!,
                            lat: pdfRequest.lat!,
                            lon: pdfRequest.lon!,
                            tzone: pdfRequest.tzone!,
                            place: pdfRequest.place!,
                            pdfType: pdfRequest.pdfType as 'basic' | 'pro',
                            language: pdfRequest.language
                        });
                    }

                    pdfRequest.pdfUrl = pdfUrl;
                    pdfRequest.paymentId = paymentId;
                    pdfRequest.status = 'success';
                    await pdfRequest.save();

                    // Send email
                    if (pdfRequest.reportType === 'numerology') {
                        sendNumerologyPdfEmail(pdfRequest.email, pdfUrl, pdfRequest.name!)
                            .catch(err => console.error('[Webhook] Async Numerology Email Failed:', err.message));
                    } else if (pdfRequest.reportType === 'matchmaking') {
                        sendMatchMakingPdfEmail(pdfRequest.email, pdfUrl, pdfRequest.mFirstName!, pdfRequest.fFirstName!)
                            .catch(err => console.error('[Webhook] Async Match Making Email Failed:', err.message));
                    } else {
                        sendPdfEmail(pdfRequest.email, pdfUrl, pdfRequest.name!, pdfRequest.pdfType as 'basic' | 'pro')
                            .catch(err => console.error('[Webhook] Async Kundli Email Failed:', err.message));
                    }

                    console.log(`[Webhook] PDF Order resolved and generated successfully: ${pdfRequest._id}`);

                } catch (err: any) {
                    if (err.code === 11000) {
                        console.log(`[Webhook] PDF Payment ${paymentId} already processed — skipping`);
                    } else {
                        console.error('[Webhook] PDF processing error:', err.message);
                    }
                }

                return res.status(200).json({ received: true });
            }

            const userId: string = notes.userId;
            const baseAmount = Number(notes.baseAmount);
            const bonusAmount = Number(notes.bonusAmount) || 0;

            if (!userId || !baseAmount || baseAmount <= 0) {
                console.warn('[Webhook] Missing notes on payment/order:', paymentId);
                return res.status(200).json({ received: true });
            }

            // Use the same paymentId unique guard — if verify-payment already ran,
            // the insert will throw 11000 and we just ack without double-crediting.
            try {
                const gstRate = await getSettingValue('gstRate', 18);
                const gstAmountValue = (baseAmount * gstRate) / 100;
                const totalPaidValue = baseAmount + gstAmountValue;

                await Transaction.create({
                    paymentId,
                    fromUser: userId,
                    amount: baseAmount,
                    gstAmount: gstAmountValue,
                    totalPaid: totalPaidValue,
                    type: 'credit',
                    status: 'success',
                    description: `Wallet Recharge via Webhook: ₹${baseAmount.toFixed(2)} + ${gstRate}% GST (Total: ₹${totalPaidValue.toFixed(2)}) (Txn: ${paymentId})`
                });

                await User.findByIdAndUpdate(userId, {
                    $inc: { walletBalance: baseAmount, bonusBalance: bonusAmount },
                    $set: { hasRecharged: true }
                });

                console.log(`[Webhook] Wallet credited ₹${baseAmount} for user ${userId} (${paymentId})`);
            } catch (err: any) {
                if (err.code === 11000) {
                    console.log(`[Webhook] Payment ${paymentId} already processed by verify-payment — skipping`);
                } else {
                    throw err;
                }
            }
        }

        res.status(200).json({ received: true });

    } catch (error: any) {
        console.error('[Webhook] Error processing Razorpay webhook:', error);
        // Still return 200 — returning 4xx/5xx causes Razorpay to retry endlessly
        res.status(200).json({ received: true });
    }
};

// Facebook Social Login
export const facebookLogin = async (req: Request, res: Response) => {
    try {
        const { accessToken, deviceId } = req.body;

        if (!accessToken) {
            return res.status(400).json({ success: false, message: 'Facebook access token is required' });
        }

        // 1. Verify token with Facebook Graph API
        const fbResponse = await axios.get(`https://graph.facebook.com/me?fields=id,name,email&access_token=${accessToken}`);
        const { id: facebookId, name, email } = fbResponse.data;

        if (!facebookId) {
            return res.status(401).json({ success: false, message: 'Invalid Facebook token' });
        }

        // 2. Find existing user by facebookId
        let user = await User.findOne({ facebookId });

        if (!user) {
            // 3. Fallback: Find by email if available
            if (email) {
                user = await User.findOne({ email });
                if (user) {
                    // Link Facebook to existing account
                    user.facebookId = facebookId;
                }
            }
        }

        let isNewUser = false;
        if (!user) {
            // 4. Create new user if not found
            // Since 'mobile' is required and unique, we generate a placeholder
            // Users can update their mobile number later in profile
            const placeholderMobile = `fb_${facebookId}`;
            user = new User({
                facebookId,
                name,
                email,
                mobile: placeholderMobile,
                isVerified: true,
                role: 'user'
            });
            isNewUser = true;
        } else {
            user.welcomeNotificationSent = true;
        }

        // Device-based login restriction (same as verifyOtp)
        if (deviceId && user.activeDeviceId && user.activeDeviceId !== deviceId) {
            const hasActiveSession = await ChatSession.findOne({
                userId: user._id,
                status: { $in: ['ACTIVE', 'PENDING'] }
            });
            if (hasActiveSession) {
                return res.status(409).json({
                    success: false,
                    message: 'This account is already logged in on another device.'
                });
            }
        }

        if (deviceId) user.activeDeviceId = deviceId;
        await user.save();

        if (isNewUser) {
            try {
                await notificationService.createAndSendNotification(
                    user._id.toString(),
                    'user',
                    {
                        title: '✨🔮 Welcome to Vedic Astro! 🔮✨',
                        body: 'Get up to 50% Extra Bonus on your wallet recharge! 💰 Start your spiritual journey Now! 🕉️✨'
                    },
                    { navigateType: 'screen', navigateTarget: 'Wallet' },
                    'promo'
                );
            } catch (err) {
                console.error('[Auth] Error sending welcome notification (FB):', err);
            }
        }

        // 5. Generate JWT Token
        const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET || 'secret', { expiresIn: '30d' });

        return res.status(200).json({
            success: true,
            message: 'Facebook login successful',
            token,
            user
        });

    } catch (error: any) {
        console.error('[Auth] Facebook login error:', error.response?.data || error.message);
        return res.status(500).json({ success: false, message: 'Facebook authentication failed', error: error.message });
    }
};
