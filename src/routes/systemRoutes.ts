
import express from 'express';
import { getSettingByKey } from '../controllers/systemSettingController';
import { getActiveBanners, getActiveStartPopups } from '../controllers/adminController';

const router = express.Router();

// Public route to get system settings like social media links
router.get('/settings/:key', getSettingByKey);

// Public route to get active banners (for mobile app / website)
router.get('/banners/active', getActiveBanners);

// Public route to get active start pop-ups
router.get('/start-popups/active', getActiveStartPopups);

// Public route to get active advertisements (marquee)
// This is bridged from the store module
const { getActiveAdvertisements } = require('../store/controllers/advertisement.controller');
router.get('/advertisements/active', getActiveAdvertisements);

import { authMiddleware, AuthRequest } from '../middleware/auth';
import { getDailyInsightsForUser } from '../services/dailyInsightsService';

// Authenticated route to get per-user daily insights (cached 1x/day in backend)
router.get('/daily-insights', authMiddleware, async (req: AuthRequest, res) => {
    try {
        if (!req.userId) {
            return res.status(401).json({ success: false, message: 'Unauthorized' });
        }
        const acceptLang = String(req.headers['accept-language'] || 'en').toLowerCase();
        const lang = acceptLang.startsWith('hi') ? 'hi' : 'en';
        const data = await getDailyInsightsForUser(req.userId, lang);
        return res.json({ success: true, data });
    } catch (error) {
        console.error('[SystemRoutes] daily-insights error:', error);
        return res.status(500).json({ success: false, message: 'Failed to load daily insights' });
    }
});

// Authenticated route to get Zego config (for voice/video calling)
router.get('/zego-config', authMiddleware, (req, res) => {
    const appId = Number(process.env.ZEGO_APP_ID || 987654321);
    const appSign = process.env.ZEGO_APP_SIGN || '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

    res.json({
        success: true,
        appId,
        appSign
    });
});

export default router;
