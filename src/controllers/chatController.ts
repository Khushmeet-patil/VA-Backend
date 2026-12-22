import { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import chatService from '../services/chatService';
import { uploadToR2 } from '../services/r2Service';
import User from '../models/User';
import Astrologer from '../models/Astrologer';
import ChatSession from '../models/ChatSession';
import PersonalizedSession from '../models/PersonalizedSession';
import notificationService from '../services/notificationService';

/**
 * Chat Controller
 * Handles REST API endpoints for chat functionality.
 * Real-time events are handled via Socket.IO.
 */

interface AuthRequest extends Request {
    userId?: string;
    userRole?: string;
}

/**
 * Utility to mask session and user data for astrologers
 */
const maskSessionForAstrologer = (session: any) => {
    if (!session) return null;
    
    const sessionObj = session.toObject ? session.toObject() : JSON.parse(JSON.stringify(session));
    
    // Mask intakeDetails name
    if (sessionObj.intakeDetails && sessionObj.intakeDetails.name) {
        const name = sessionObj.intakeDetails.name;
        // MASK if name contains 10 or more digits anywhere (to catch user7990358824)
        const isNamePhone = /\d{10,}/.test(name.replace(/[\s-]/g, ''));
        if (isNamePhone) sessionObj.intakeDetails.name = 'User';
    }

    // Mask populated user
    if (sessionObj.userId && typeof sessionObj.userId === 'object') {
        const name = sessionObj.userId.name || 'User';
        const isNamePhone = /\d{10,}/.test(name.replace(/[\s-]/g, ''));
        sessionObj.userId.name = isNamePhone ? 'User' : name;
        sessionObj.userId.mobile = ''; // Hide mobile
    }

    return sessionObj;
};

/**
 * POST /chat/request
 * User initiates a chat request with an astrologer
 */
export const requestChat = async (req: AuthRequest, res: Response) => {
    try {
        const userId = req.userId;
        const { astrologerId, intakeDetails, sessionType, initiatedFromLive, selectedLanguage } = req.body;
        const lang = selectedLanguage || (intakeDetails as any)?.selectedLanguage;

        if (!userId) {
            return res.status(401).json({ message: 'Authentication required' });
        }

        if (!astrologerId) {
            return res.status(400).json({ message: 'astrologerId is required' });
        }

        const session = await chatService.createChatRequest(userId, astrologerId, intakeDetails, sessionType, initiatedFromLive, lang);

        res.status(201).json({
            message: 'Chat request sent',
            sessionId: session.sessionId,
            status: session.status,
            ratePerMinute: session.ratePerMinute
        });

    } catch (error: any) {
        console.error('Chat request error:', error);
        res.status(400).json({ message: error.message || 'Failed to create chat request' });
    }
};

/**
 * POST /chat/accept
 * Astrologer accepts a pending chat request
 */
export const acceptChat = async (req: AuthRequest, res: Response) => {
    try {
        const astrologerId = req.userId;
        const { sessionId } = req.body;

        if (!astrologerId || req.userRole !== 'astrologer') {
            return res.status(403).json({ message: 'Only astrologers can accept chats' });
        }

        if (!sessionId) {
            return res.status(400).json({ message: 'sessionId is required' });
        }

        // Check if this is a PersonalizedSession
        const persSession = await PersonalizedSession.findOne({ sessionId });
        if (persSession) {
            persSession.status = 'ACTIVE';
            persSession.startTime = new Date();
            const remainingSec = persSession.remainingDurationSeconds ?? (persSession.durationMinutes * 60);
            persSession.endTime = new Date(Date.now() + remainingSec * 1000);
            await persSession.save();

            const astro = await Astrologer.findById(persSession.astrologerId);
            const astroName = astro ? `${astro.firstName || ''} ${astro.lastName || ''}`.trim() : 'Astrologer';
            const user = await User.findById(persSession.userId);
            const userName = user?.name || persSession.profileData?.name || 'User';

            const startPayload = {
                sessionId: persSession.sessionId,
                astrologerId: persSession.astrologerId.toString(),
                userId: persSession.userId.toString(),
                astrologerName: astroName,
                serviceType: persSession.serviceType,
                sessionType: persSession.serviceType === 'call' ? 'personalized_call'
                    : persSession.serviceType === 'video' ? 'personalized_video'
                    : 'personalized_chat',
                durationMinutes: Math.ceil(remainingSec / 60),
                remainingDurationSeconds: remainingSec,
                startTime: persSession.startTime.toISOString(),
                profileData: persSession.profileData,
                isPersonalized: true
            };

            if (chatService.io) {
                chatService.io.to(`session:${persSession.sessionId}`).emit('CHAT_STARTED', startPayload);
                chatService.io.to(`user:${persSession.userId}`).emit('CHAT_STARTED', startPayload);
                chatService.io.to(`astrologer:${persSession.astrologerId}`).emit('CHAT_STARTED', startPayload);
            }

            notificationService.sendChatStartedNotification(persSession.userId.toString(), {
                sessionId: persSession.sessionId,
                astrologerId: persSession.astrologerId.toString(),
                astrologerName: astroName,
                ratePerMinute: persSession.basePrice,
                startTime: persSession.startTime.toISOString()
            }).catch(err => console.error('[REST] FCM chat_started push failed:', err));

            return res.json({
                message: 'Chat accepted',
                success: true,
                sessionId: persSession.sessionId,
                status: persSession.status,
                startTime: persSession.startTime,
                remainingDurationSeconds: remainingSec,
                durationMinutes: persSession.durationMinutes,
                userId: persSession.userId,
                userName,
                profileData: persSession.profileData,
                isPersonalized: true
            });
        }

        // Verify session belongs to this astrologer
        const session = await chatService.getSession(sessionId);
        if (!session || session.astrologerId.toString() !== astrologerId) {
            return res.status(404).json({ message: 'Session not found' });
        }

        const updatedSession = await chatService.acceptChatRequest(sessionId);

        // Fetch user info for complete response (useful if socket event is missed)
        const user = await User.findById(updatedSession.userId);

        const name = user?.name || 'User';
        const isNamePhone = /^[0-9+ ]{10,15}$/.test(name.trim());

        res.json({
            message: 'Chat accepted',
            sessionId: updatedSession.sessionId,
            status: updatedSession.status,
            startTime: updatedSession.startTime,
            ratePerMinute: updatedSession.ratePerMinute,
            userId: updatedSession.userId?._id || updatedSession.userId,
            userName: isNamePhone ? 'User' : name,
            userMobile: '', // Hide from astrologer
            intakeDetails: updatedSession.intakeDetails,
            isFreeTrialSession: updatedSession.isFreeTrialSession || false,
            freeTrialDurationSeconds: updatedSession.freeTrialDurationSeconds || 0,
            sessionType: updatedSession.sessionType || 'chat',
        });

    } catch (error: any) {
        console.error('Accept chat error:', error);
        res.status(400).json({ message: error.message || 'Failed to accept chat' });
    }
};

/**
 * POST /chat/reject
 * Astrologer rejects a pending chat request
 */
export const rejectChat = async (req: AuthRequest, res: Response) => {
    try {
        const astrologerId = req.userId;
        const { sessionId } = req.body;

        if (!astrologerId || req.userRole !== 'astrologer') {
            return res.status(403).json({ message: 'Only astrologers can reject chats' });
        }

        if (!sessionId) {
            return res.status(400).json({ message: 'sessionId is required' });
        }

        // Verify session belongs to this astrologer
        const session = await chatService.getSession(sessionId);
        if (!session || session.astrologerId.toString() !== astrologerId) {
            return res.status(404).json({ message: 'Session not found' });
        }

        await chatService.rejectChatRequest(sessionId);

        res.json({ message: 'Chat rejected' });

    } catch (error: any) {
        console.error('Reject chat error:', error);
        res.status(400).json({ message: error.message || 'Failed to reject chat' });
    }
};

/**
 * POST /chat/cancel
 * User cancels a pending chat request
 */
export const cancelChat = async (req: AuthRequest, res: Response) => {
    try {
        const userId = req.userId;
        const { sessionId } = req.body;

        if (!userId) {
            return res.status(401).json({ message: 'Authentication required' });
        }

        if (!sessionId) {
            return res.status(400).json({ message: 'sessionId is required' });
        }

        const result = await chatService.cancelChatRequest(sessionId, userId);

        if (result.cancelled) {
            res.json({
                message: 'Chat request cancelled',
                cancelled: true
            });
        } else {
            // Return appropriate status based on reason
            const statusCode = result.reason === 'already_started' ? 409 : 400;
            res.status(statusCode).json({
                message: `Cannot cancel: ${result.reason}`,
                cancelled: false,
                reason: result.reason
            });
        }

    } catch (error: any) {
        console.error('Cancel chat error:', error);
        res.status(400).json({ message: error.message || 'Failed to cancel chat request' });
    }
};

/**
 * POST /chat/end
 * Either party ends an active chat
 */
export const endChat = async (req: AuthRequest, res: Response) => {
    try {
        const userId = req.userId;
        const userRole = req.userRole;
        const { sessionId } = req.body;

        if (!userId) {
            return res.status(401).json({ message: 'Authentication required' });
        }

        if (!sessionId) {
            return res.status(400).json({ message: 'sessionId is required' });
        }

        // Check if this is a PersonalizedSession
        const persSession = await PersonalizedSession.findOne({ sessionId });
        if (persSession) {
            const now = new Date();
            let sessionElapsedSec = 0;
            if (persSession.startTime) {
                sessionElapsedSec = Math.max(0, Math.round((now.getTime() - new Date(persSession.startTime).getTime()) / 1000));
            }

            const totalAllocatedSec = persSession.durationMinutes * 60;
            const previousUsedSec = persSession.usedDurationSeconds || 0;
            const totalUsedSec = previousUsedSec + sessionElapsedSec;
            const remainingSec = Math.max(0, totalAllocatedSec - totalUsedSec);

            persSession.usedDurationSeconds = totalUsedSec;
            persSession.remainingDurationSeconds = remainingSec;
            persSession.endTime = now;

            const commPercentage = persSession.commissionPercentage || 80;
            const earnedRatio = totalAllocatedSec > 0 ? Math.min(1, totalUsedSec / totalAllocatedSec) : 1;
            const proRatedBasePrice = Math.round((persSession.basePrice || 0) * earnedRatio * 100) / 100;
            const netEarningToCredit = Math.round(((proRatedBasePrice * commPercentage) / 100) * 100) / 100;
            const platformCommission = Math.max(0, Math.round((proRatedBasePrice - netEarningToCredit) * 100) / 100);

            persSession.astrologerEarning = netEarningToCredit;
            persSession.platformCommission = platformCommission;

            const wasCompleted = persSession.status === 'COMPLETED';

            if (remainingSec < 60) {
                persSession.status = 'COMPLETED';
                if (netEarningToCredit > 0 && !wasCompleted) {
                    await Astrologer.findByIdAndUpdate(persSession.astrologerId, {
                        $inc: { 
                            personalizedEarnings: netEarningToCredit, 
                            earnings: netEarningToCredit,
                            yearlyGrossEarnings: netEarningToCredit
                        }
                    });
                }
            } else {
                persSession.status = 'PAID_PENDING_ACCEPT';
            }
            await persSession.save();

            const endReason = userRole === 'astrologer' ? 'ASTROLOGER_END' : 'USER_END';
            const endPayload = {
                sessionId,
                endReason,
                status: persSession.status,
                totalMinutes: Math.ceil(totalUsedSec / 60),
                totalAmount: persSession.totalAmountPaid || persSession.basePrice || 0,
                remainingDurationSeconds: persSession.remainingDurationSeconds,
                isPersonalized: true
            };

            if (chatService.io) {
                chatService.io.to(`session:${sessionId}`).emit('CHAT_ENDED', endPayload);
                chatService.io.to(`user:${persSession.userId}`).emit('CHAT_ENDED', endPayload);
                chatService.io.to(`astrologer:${persSession.astrologerId}`).emit('CHAT_ENDED', endPayload);
            }

            return res.json({
                message: 'Chat ended',
                sessionId: persSession.sessionId,
                status: persSession.status,
                totalMinutes: Math.ceil(totalUsedSec / 60),
                remainingDurationSeconds: persSession.remainingDurationSeconds,
                isPersonalized: true
            });
        }

        // Verify participant
        const session = await chatService.getSession(sessionId);
        if (!session) {
            return res.status(404).json({ message: 'Session not found' });
        }

        const isUser = userRole !== 'astrologer' && session.userId.toString() === userId;
        const isAstrologer = userRole === 'astrologer' && session.astrologerId.toString() === userId;

        if (!isUser && !isAstrologer) {
            return res.status(403).json({ message: 'Not a participant in this session' });
        }

        const endReason = isUser ? 'USER_END' : 'ASTROLOGER_END';
        const updatedSession = await chatService.endChat(sessionId, endReason);

        res.json({
            message: 'Chat ended',
            sessionId: (updatedSession as any)?.sessionId,
            totalMinutes: (updatedSession as any)?.totalMinutes ?? (updatedSession as any)?.durationMinutes ?? 0,
            totalAmount: (updatedSession as any)?.totalAmount ?? (updatedSession as any)?.totalAmountPaid ?? 0
        });

    } catch (error: any) {
        console.error('End chat error:', error);
        res.status(400).json({ message: error.message || 'Failed to end chat' });
    }
};

/**
 * POST /chat/review
 * User submits a review for a completed session
 */
export const submitReview = async (req: AuthRequest, res: Response) => {
    try {
        const userId = req.userId;
        const { sessionId, rating, reviewText } = req.body;

        if (!userId) {
            return res.status(401).json({ message: 'Authentication required' });
        }

        if (!sessionId || !rating) {
            return res.status(400).json({ message: 'sessionId and rating are required' });
        }

        if (rating < 1 || rating > 5) {
            return res.status(400).json({ message: 'Rating must be between 1 and 5' });
        }

        await chatService.submitReview(sessionId, userId, rating, reviewText);

        res.json({ message: 'Review submitted successfully' });

    } catch (error: any) {
        console.error('Submit review error:', error);
        res.status(400).json({ message: error.message || 'Failed to submit review' });
    }
};

/**
 * GET /chat/session/:sessionId
 * Get details of a specific session
 */
export const getSession = async (req: AuthRequest, res: Response) => {
    try {
        const userId = req.userId;
        const userRole = req.userRole;
        const { sessionId } = req.params;

        if (!userId) {
            return res.status(401).json({ message: 'Authentication required' });
        }

        const session = await chatService.getSession(sessionId);
        if (!session) {
            return res.status(404).json({ message: 'Session not found' });
        }

        // Verify participant
        const isUser = userRole !== 'astrologer' && session.userId.toString() === userId;
        const isAstrologer = userRole === 'astrologer' && session.astrologerId.toString() === userId;

        if (!isUser && !isAstrologer) {
            return res.status(403).json({ message: 'Not a participant in this session' });
        }

        res.json({ 
            session: isAstrologer ? maskSessionForAstrologer(session) : session 
        });

    } catch (error: any) {
        console.error('Get session error:', error);
        res.status(500).json({ message: 'Failed to get session' });
    }
};

/**
 * GET /chat/history/:sessionId
 * Get messages for a specific session
 */
export const getChatHistory = async (req: AuthRequest, res: Response) => {
    try {
        const userId = req.userId;
        const userRole = req.userRole;
        const { sessionId } = req.params;

        if (!userId) {
            return res.status(401).json({ message: 'Authentication required' });
        }

        // Verify participant
        const session = await chatService.getSession(sessionId);
        if (!session) {
            return res.status(404).json({ message: 'Session not found' });
        }

        const isUser = userRole !== 'astrologer' && session.userId.toString() === userId;
        const isAstrologer = userRole === 'astrologer' && session.astrologerId.toString() === userId;

        if (!isUser && !isAstrologer) {
            return res.status(403).json({ message: 'Not a participant in this session' });
        }

        const messages = await chatService.getMessages(sessionId);

        // Format messages for frontend (map replyToId to replyTo)
        const formattedMessages = messages.map((msg: any) => ({
            ...msg.toObject(),
            replyTo: msg.replyToId ? {
                id: msg.replyToId._id?.toString() || msg.replyToId.toString(),
                text: msg.replyToId.text || '',
                sender: msg.replyToId.senderType || 'user',
                type: msg.replyToId.type || 'text',
                fileUrl: msg.replyToId.fileUrl,
            } : undefined,
            replyToId: undefined, // Remove raw field
        }));

        res.json({ messages: formattedMessages });

    } catch (error: any) {
        console.error('Get chat history error:', error);
        res.status(500).json({ message: 'Failed to get chat history' });
    }
};

/**
 * GET /chat/active
 * Get current active session for the authenticated user
 */
export const getActiveSession = async (req: AuthRequest, res: Response) => {
    try {
        const userId = req.userId;
        const userRole = req.userRole;

        if (!userId) {
            return res.status(401).json({ message: 'Authentication required' });
        }

        let session;
        if (userRole === 'astrologer') {
            session = await chatService.getActiveSessionForAstrologer(userId);
        } else {
            session = await chatService.getActiveSessionForUser(userId);
        }

        if (!session) {
            return res.json({ active: false, session: null });
        }

        res.json({ 
            active: true, 
            session: userRole === 'astrologer' ? maskSessionForAstrologer(session) : session 
        });

    } catch (error: any) {
        console.error('Get active session error:', error);
        res.status(500).json({ message: 'Failed to get active session' });
    }
};

/**
 * GET /chat/pending
 * Get pending chat requests for astrologer
 */
export const getPendingRequests = async (req: AuthRequest, res: Response) => {
    try {
        const astrologerId = req.userId;

        if (!astrologerId || req.userRole !== 'astrologer') {
            return res.status(403).json({ message: 'Only astrologers can view pending requests' });
        }

        const astro = await Astrologer.findOne({ $or: [{ _id: astrologerId }, { userId: astrologerId }] });
        const astroDbId = astro ? astro._id : astrologerId;

        const pendingRequests = await ChatSession.find({
            astrologerId: astroDbId,
            status: 'PENDING'
        }).populate('userId', 'name mobile');

        const personalizedPending = await PersonalizedSession.find({
            astrologerId: astroDbId,
            status: 'PAID_PENDING_ACCEPT'
        }).populate('userId', 'name mobile phone');

        const mappedPersonalized = personalizedPending.map(p => ({
            _id: p._id,
            sessionId: p.sessionId,
            userId: p.userId,
            userName: (p.userId as any)?.name || p.profileData?.name || 'User',
            intakeDetails: p.profileData,
            ratePerMinute: p.basePrice,
            createdAt: p.createdAt,
            sessionType: 'personalized_' + p.serviceType,
            serviceType: p.serviceType,
            durationMinutes: p.durationMinutes,
            remainingDurationSeconds: p.remainingDurationSeconds || (p.durationMinutes * 60),
            isPersonalized: true,
            status: p.status
        }));

        const maskedRequests = pendingRequests.map(r => maskSessionForAstrologer(r));

        res.json({ requests: [...mappedPersonalized, ...maskedRequests] });

    } catch (error: any) {
        console.error('Get pending requests error:', error);
        res.status(500).json({ message: 'Failed to get pending requests' });
    }
};

/**
 * GET /chat/conversation/:partnerId
 * Get all messages between authenticated user and a partner (user-astrologer pair)
 * For users: partnerId = astrologerId
 * For astrologers: partnerId = userId
 * Query params: limit (default 50), before (ISO timestamp for pagination)
 */
export const getConversation = async (req: AuthRequest, res: Response) => {
    try {
        const currentUserId = req.userId;
        const userRole = req.userRole;
        const { partnerId } = req.params;
        const { limit = '50', before } = req.query;

        if (!currentUserId) {
            return res.status(401).json({ message: 'Authentication required' });
        }

        if (!partnerId) {
            return res.status(400).json({ message: 'partnerId is required' });
        }

        let userId: string;
        let astrologerId: string;

        if (userRole === 'astrologer') {
            astrologerId = currentUserId;
            userId = partnerId;
        } else {
            userId = currentUserId;
            astrologerId = partnerId;
        }

        const beforeDate = before ? new Date(before as string) : undefined;
        const limitNum = parseInt(limit as string, 10) || 50;

        const result = await chatService.getConversation(userId, astrologerId, limitNum, beforeDate);

        // Format messages for frontend (map replyToId to replyTo)
        const formattedMessages = result.messages.map((msg: any) => ({
            ...msg.toObject(),
            replyTo: msg.replyToId ? {
                id: msg.replyToId._id?.toString() || msg.replyToId.toString(),
                text: msg.replyToId.text || '',
                sender: msg.replyToId.senderType || 'user',
                type: msg.replyToId.type || 'text',
                fileUrl: msg.replyToId.fileUrl,
            } : undefined,
            replyToId: undefined, // Remove raw field
        }));

        res.json({
            messages: formattedMessages,
            hasMore: result.hasMore
        });

    } catch (error: any) {
        console.error('Get conversation error:', error);
        res.status(500).json({ message: 'Failed to get conversation' });
    }
};

/**
 * GET /chat/sessions
 * Get all chat sessions for the authenticated user (for history screen)
 */
export const getUserSessions = async (req: AuthRequest, res: Response) => {
    try {
        const userId = req.userId;
        const userRole = req.userRole;

        if (!userId) {
            return res.status(401).json({ message: 'Authentication required' });
        }

        let sessions;
        if (userRole === 'astrologer') {
            // For astrologers, get sessions where they are the astrologer
            sessions = await ChatSession.find({
                astrologerId: userId,
                status: { $in: ['ACTIVE', 'ENDED', 'COMPLETED'] }
            })
                .populate('userId', 'name mobile')
                .sort({ createdAt: -1 })
                .limit(50);
        } else {
            // For users, only get sessions where the chat actually started
            // (both parties joined) - exclude pending/rejected/cancelled sessions
            sessions = await ChatSession.find({
                userId: userId,
                status: { $in: ['ACTIVE', 'ENDED', 'COMPLETED'] },
                userJoined: true,
                astrologerJoined: true
            })
                .populate('astrologerId', 'firstName lastName profilePhoto isOnline isBusy pricePerMin voiceCallPricePerMin videoCallPricePerMin isChatEnabled isVoiceCallEnabled isVideoCallEnabled')
                .sort({ createdAt: -1 })
                .limit(50);
        }

        res.json({ sessions });

    } catch (error: any) {
        console.error('Get user sessions error:', error);
        res.status(500).json({ message: 'Failed to get sessions' });
    }
};

/**
 * Upload chat media to Cloudflare R2 (with local fallback)
 */
export const uploadMedia = async (req: any, res: any) => {
    try {
        if (!req.file) {
            return res.status(400).json({ status: 'error', message: 'No file uploaded' });
        }

        console.log('[ChatController] Upload request received, file:', req.file.originalname, 'size:', req.file.size);

        let fileUrl: string;

        // Try R2 upload first
        try {
            const r2Url = await uploadToR2(
                req.file.buffer,
                req.file.originalname,
                req.file.mimetype
            );

            if (r2Url) {
                // R2 upload succeeded
                fileUrl = r2Url;
                console.log('[ChatController] Uploaded to R2:', fileUrl);
            } else {
                // Fallback to local storage
                const uploadDir = 'uploads/chat';
                if (!fs.existsSync(uploadDir)) {
                    fs.mkdirSync(uploadDir, { recursive: true });
                }

                const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
                const ext = path.extname(req.file.originalname);
                const filename = `file-${uniqueSuffix}${ext}`;
                const filepath = path.join(uploadDir, filename);

                fs.writeFileSync(filepath, req.file.buffer);
                fileUrl = `/uploads/chat/${filename}`;
                console.log('[ChatController] Saved locally:', fileUrl);
            }
        } catch (uploadError: any) {
            console.error('[ChatController] R2 upload failed, falling back to local:', uploadError.message);

            // Fallback to local storage on R2 error
            const uploadDir = 'uploads/chat';
            if (!fs.existsSync(uploadDir)) {
                fs.mkdirSync(uploadDir, { recursive: true });
            }

            const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
            const ext = path.extname(req.file.originalname);
            const filename = `file-${uniqueSuffix}${ext}`;
            const filepath = path.join(uploadDir, filename);

            fs.writeFileSync(filepath, req.file.buffer);
            fileUrl = `/uploads/chat/${filename}`;
            console.log('[ChatController] Saved locally (after R2 error):', fileUrl);
        }

        res.json({
            success: true,
            url: fileUrl,
            fileName: req.file.originalname,
            fileSize: req.file.size,
            type: req.file.mimetype.startsWith('image/') ? 'image' : 'file'
        });
    } catch (error: any) {
        console.error('[ChatController] Upload error:', error.message, error.stack);
        res.status(500).json({ status: 'error', message: 'Failed to upload media: ' + error.message });
    }
};

/**
 * Update message status (read receipts)
 */
export const updateMessageStatus = async (req: any, res: any) => {
    try {
        const { messageId, status } = req.body;
        if (!messageId || !status) {
            return res.status(400).json({ status: 'error', message: 'messageId and status are required' });
        }

        await chatService.updateMessageStatus(messageId, status);

        res.json({ status: 'success' });
    } catch (error) {
        console.error('[ChatController] Update status error:', error);
        res.status(500).json({ status: 'error', message: 'Failed to update message status' });
    }
};
