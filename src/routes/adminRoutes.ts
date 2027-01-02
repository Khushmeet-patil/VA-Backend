
import express from 'express';
import {
    getDashboardStats,
    getAllUsers,
    searchUsers,
    updateUser,
    getUserActivity,
    addWalletBalance,
    deductWalletBalance,
    addAstrologerEarnings,
    deductAstrologerEarnings,
    getAstrologers,
    updateAstrologerStatus,
    updateAstrologer,
    bulkUpdateAstrologers,
    createNotification,
    getScheduledNotifications,
    deleteNotification,
    toggleNotification,
    deleteUser,
    clearUserDevice,
    clearAstrologerDevice,
    addUser,
    adminAddAstrologer,
    getUserReviews,
    deleteReview,
    getUserFollows,
    getUserDetails,
    createBanner,
    getBanners,
    getActiveBanners,
    updateBanner,
    deleteBanner,
    getSkills,
    addSkill,
    updateSkill,
    deleteSkill,
    verifyAstrologer,
    uploadVerificationDocument,
    editVerificationDocument,
    deleteVerificationDocument,
    getAstrologerDetails,
    getAstrologerEarnings,
    getAstrologerWithdrawals,
    getAstrologerChats,
    warnAstrologer,
    getChangeRequests,
    approveChangeRequest,
    rejectChangeRequest,
    getAllPendingWithdrawals,
    markWithdrawalsPaid,
    getPaymentHistory,
    getPaymentBatchDetails,
    getChatSessionMessages,
    rejectWithdrawal,
    approveDeletion,
    rejectDeletion,
    getDeletionRequests,
    deleteAstrologer,
    resetAstrologerWarnings,
    getChatStats,
    getGstStats,
    getEarningsStats,
    getPendingReviews,
    getAllReviews,
    approveReview,
    rejectReview,
    updateReview,
    adminAddReview,
    createStartPopup,
    getStartPopups,
    updateStartPopup,
    deleteStartPopup,
    setGlobalAstrologerRate,
    setGlobalVoiceCallRate,
    setGlobalVideoCallRate,
    getAnalysisStats,
    getCallStats
} from '../controllers/adminController';
import { getAvailabilityLogs } from '../controllers/astrologerPanelController';
import {
    adminGetReports,
    adminGetReport,
    adminCreateReport,
    adminUpdateReport,
    adminToggleReport,
    adminReorderReports,
    adminDeleteReport,
    adminGetReportOrders,
    adminPreviewReport,
} from '../controllers/adminReportController';
import { authMiddleware, adminMiddleware } from '../middleware/auth';
import {
    getPrewrittenMessages,
    createPrewrittenMessage,
    updatePrewrittenMessage,
    deletePrewrittenMessage
} from '../controllers/prewrittenMessageController';

const router = express.Router();

// Protect all routes
router.use(authMiddleware);
router.use(adminMiddleware);

// Report catalog (PDF reports sold in the app) + orders.
// Static paths (/orders, /reorder) must be declared before '/:id'.
router.get('/reports', adminGetReports);
router.get('/reports/orders', adminGetReportOrders);
router.put('/reports/reorder', adminReorderReports);
router.post('/reports', adminCreateReport);
router.get('/reports/:id/sample', adminPreviewReport);
router.get('/reports/:id', adminGetReport);
router.put('/reports/:id', adminUpdateReport);
router.patch('/reports/:id/toggle', adminToggleReport);
router.delete('/reports/:id', adminDeleteReport);

// Dashboard
router.get('/dashboard', getDashboardStats);
router.get('/chat-stats', getChatStats);
router.get('/call-stats', getCallStats);
router.get('/analysis-stats', getAnalysisStats);
router.get('/finances/gst', getGstStats);
router.get('/finances/earnings', getEarningsStats);

// Users
router.get('/users', getAllUsers);
router.get('/users/search', searchUsers);
router.get('/users/:userId', getUserDetails);
router.put('/users/:userId', updateUser);
router.put('/users/:userId/clear-device', clearUserDevice);
router.get('/users/:userId/active-chats', getUserActivity); // Kept for reference but likely unused if combined
router.get('/users/:userId/activity', getUserActivity);
router.get('/chat-sessions/:sessionId/messages', getChatSessionMessages);
router.get('/users/:userId/reviews', getUserReviews);
router.get('/users/:userId/follows', getUserFollows);
router.post('/users/:userId/wallet/add', addWalletBalance);
router.post('/users/:userId/wallet/deduct', deductWalletBalance);
router.post('/users', addUser);
router.delete('/users/:userId', deleteUser);

// Astrologers
router.post('/astrologers', adminAddAstrologer);
router.get('/astrologers', getAstrologers);
router.put('/astrologers/global-rate', setGlobalAstrologerRate); // Must be before :astrologerId route
router.put('/astrologers/global-voice-rate', setGlobalVoiceCallRate);
router.put('/astrologers/global-video-rate', setGlobalVideoCallRate);
router.put('/astrologers/bulk', bulkUpdateAstrologers); // Must be before :astrologerId route
router.put('/astrologers/:astrologerId/status', updateAstrologerStatus);
router.put('/astrologers/:astrologerId', updateAstrologer);
    router.delete('/astrologers/:astrologerId', deleteAstrologer);
    router.put('/astrologers/:astrologerId/clear-device', clearAstrologerDevice);
    router.put('/astrologers/:astrologerId/reset-warnings', resetAstrologerWarnings);
router.put('/astrologers/:astrologerId/verification', verifyAstrologer);
router.post('/astrologers/:astrologerId/verification/upload', uploadVerificationDocument);
router.put('/astrologers/:astrologerId/documents/:docId', editVerificationDocument);
router.delete('/astrologers/:astrologerId/documents/:docId', deleteVerificationDocument);
router.post('/astrologers/:astrologerId/warn', warnAstrologer); // Add warning route
router.get('/astrologers/:astrologerId', getAstrologerDetails);
router.get('/astrologers/:astrologerId/earnings', getAstrologerEarnings);
router.get('/astrologers/:astrologerId/withdrawals', getAstrologerWithdrawals);
router.get('/astrologers/:astrologerId/chats', getAstrologerChats);
router.get('/astrologers/:astrologerId/availability', getAvailabilityLogs);
router.post('/astrologers/:astrologerId/wallet/add', addAstrologerEarnings);
router.post('/astrologers/:astrologerId/wallet/deduct', deductAstrologerEarnings);

// Reviews
router.post('/reviews', adminAddReview);
router.get('/reviews/pending', getPendingReviews);
router.get('/reviews/all', getAllReviews);
router.put('/reviews/:reviewId/approve', approveReview);
router.put('/reviews/:reviewId/reject', rejectReview);
router.put('/reviews/:reviewId', updateReview);
router.delete('/reviews/:reviewId', deleteReview);

// Notifications
router.post('/notifications', createNotification);
router.get('/notifications/scheduled', getScheduledNotifications);
router.patch('/notifications/:id/toggle', toggleNotification);
router.delete('/notifications/:id', deleteNotification);

// Banners
router.post('/banners', createBanner);
router.get('/banners', getBanners);
router.get('/banners/active', getActiveBanners);
router.put('/banners/:bannerId', updateBanner);
router.delete('/banners/:bannerId', deleteBanner);

// Start Pop-ups
router.post('/start-popups', createStartPopup);
router.get('/start-popups', getStartPopups);
router.put('/start-popups/:popupId', updateStartPopup);
router.delete('/start-popups/:popupId', deleteStartPopup);

// Skills
router.get('/skills', getSkills);
router.post('/skills', addSkill);
router.put('/skills/:skillId', updateSkill);
router.delete('/skills/:skillId', deleteSkill);

// Prewritten Messages
router.get('/prewritten-messages', getPrewrittenMessages);
router.post('/prewritten-messages', createPrewrittenMessage);
router.put('/prewritten-messages/:id', updatePrewrittenMessage);
router.delete('/prewritten-messages/:id', deletePrewrittenMessage);

// Settings
import { getAllSettings, updateSetting, getSettingByKey } from '../controllers/systemSettingController';
router.get('/settings', getAllSettings);
router.put('/settings', updateSetting);
router.get('/settings/:key', getSettingByKey); // Public/App endpoint

// Change Requests (Astrologer profile edit approval)
router.get('/change-requests', getChangeRequests);
router.put('/change-requests/:id/approve', approveChangeRequest);
router.put('/change-requests/:id/reject', rejectChangeRequest);

// Withdrawal Management
router.get('/withdrawals/pending', getAllPendingWithdrawals);
router.post('/withdrawals/mark-paid', markWithdrawalsPaid);
router.post('/withdrawals/reject', rejectWithdrawal);

// Account Deletion Management
router.put('/account-deletion/:requestId/approve', approveDeletion);
router.put('/account-deletion/:requestId/reject', rejectDeletion);
router.get('/account-deletion/pending', getDeletionRequests);

// Payment History
router.get('/payment-history', getPaymentHistory);
router.get('/payment-history/:batchId', getPaymentBatchDetails);

// Image Proxy (for CORS-free image loading in cropper)
import axios from 'axios';
router.get('/proxy-image', async (req, res) => {
    try {
        const imageUrl = req.query.url as string;
        if (!imageUrl) {
            return res.status(400).json({ message: 'Missing url parameter' });
        }
        // Security: only allow proxying from our CDN domain
        const allowedDomains = ['cdn.vedicastro.co.in', 'pub-'];
        const url = new URL(imageUrl);
        const isAllowed = allowedDomains.some(d => url.hostname.includes(d));
        if (!isAllowed) {
            return res.status(403).json({ message: 'Domain not allowed' });
        }

        const response = await axios.get(imageUrl, { responseType: 'arraybuffer' });
        const contentType = response.headers['content-type'] || 'image/jpeg';
        res.setHeader('Content-Type', contentType);
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.send(Buffer.from(response.data));
    } catch (error: any) {
        console.error('Proxy image error:', error.message);
        res.status(500).json({ message: 'Failed to proxy image' });
    }
});

export default router;


