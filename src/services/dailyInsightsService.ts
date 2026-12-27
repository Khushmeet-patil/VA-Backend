import User from '../models/User';
import { generateGeminiJson, sanitizePromptValue } from './geminiClient';
import {
    buildCacheKey,
    getOrComputeCached,
    getSecondsUntilMidnightIST,
    getTodayIST,
} from './astroCacheService';

export interface DailyInsights {
    date: string;
    luckyColor: {
        name: string;
        hex: string;
    };
    peakTime: string;
    luckyNumber: number;
    overallRating: number;
    thoughtOfTheDay: string;
}

const FALLBACK_COLORS = [
    { name: 'Gold', hex: '#C9A24B' },
    { name: 'Pearl White', hex: '#E8E2D6' },
    { name: 'Rose Pink', hex: '#E88D9D' },
    { name: 'Emerald', hex: '#10B981' },
    { name: 'Saffron', hex: '#F59E0B' },
    { name: 'Royal Blue', hex: '#3B82F6' },
    { name: 'Crimson', hex: '#DC2626' },
];

const FALLBACK_THOUGHTS = [
    'You attract what you believe in.',
    'Calmness of mind brings clarity of path.',
    'Every small step today builds your destiny.',
    'Trust your intuition and act with kindness.',
    'Patience turns obstacles into quiet victories.',
    'Gratitude aligns your spirit with abundance.',
    'Focus on what you can shape today.',
];

const buildFallbackInsights = (dateStr: string, seedSource: string): DailyInsights => {
    let hash = 0;
    for (let i = 0; i < seedSource.length; i++) {
        hash = (hash * 31 + seedSource.charCodeAt(i)) >>> 0;
    }
    const dayIndex = hash % FALLBACK_COLORS.length;
    const hourStart = 8 + (hash % 10);
    const hourEnd = hourStart + 2;
    const fmt = (h: number) => (h === 12 ? '12 PM' : h > 12 ? `${h - 12} PM` : `${h} AM`);

    return {
        date: dateStr,
        luckyColor: FALLBACK_COLORS[dayIndex],
        peakTime: `${fmt(hourStart)} – ${fmt(hourEnd)}`,
        luckyNumber: (hash % 9) + 1,
        overallRating: 3 + (hash % 3),
        thoughtOfTheDay: FALLBACK_THOUGHTS[dayIndex],
    };
};

const normalizeHex = (raw: unknown, fallbackHex: string): string => {
    if (typeof raw !== 'string') return fallbackHex;
    const trimmed = raw.trim();
    return /^#[0-9A-Fa-f]{6}$/.test(trimmed) ? trimmed : fallbackHex;
};

/**
 * Returns per-user daily insights (lucky color, auspicious time, lucky number,
 * overall day rating 1-5, and thought of the day) generated via Gemini at most
 * once per IST day per user and cached in Redis/MongoDB until midnight IST.
 */
export const getDailyInsightsForUser = async (
    userId: string,
    lang: string = 'en'
): Promise<DailyInsights> => {
    const todayIST = getTodayIST();
    const safeLang = lang === 'hi' ? 'hi' : 'en';
    const cacheKey = buildCacheKey('daily_insights', `user_${userId}`, safeLang, todayIST);
    const ttlSeconds = getSecondsUntilMidnightIST();

    return getOrComputeCached<DailyInsights>(cacheKey, ttlSeconds, async () => {
        const fallback = buildFallbackInsights(todayIST, `${userId}:${todayIST}`);

        try {
            const user = await User.findById(userId)
                .select('zodiacSign dob')
                .lean()
                .catch(() => null);

            const zodiac = sanitizePromptValue((user as any)?.zodiacSign || 'General Vedic', 40);
            const dob = sanitizePromptValue((user as any)?.dob || '', 24);
            const langNote = safeLang === 'hi' ? 'Respond in simple Hindi.' : 'Respond in concise English.';

            const prompt = [
                `Date: ${todayIST}. Zodiac: ${zodiac}${dob ? `. DOB: ${dob}` : ''}. ${langNote}`,
                'Return ONLY valid JSON with keys:',
                '{"colorName":"string (1-2 words)","colorHex":"#RRGGBB","peakTime":"string (e.g. 5 PM – 7 PM)","luckyNumber":number(1-99),"overallRating":number(1-5 integer),"thoughtOfTheDay":"string (max 10 words, inspiring)"}',
            ].join('\n');

            const raw = await generateGeminiJson<{
                colorName?: string;
                colorHex?: string;
                peakTime?: string;
                luckyNumber?: number;
                overallRating?: number;
                thoughtOfTheDay?: string;
            }>({
                prompt,
                systemInstruction: 'You are a Vedic astrology daily insights generator. Output strict minimal JSON only.',
                temperature: 0.45,
                maxOutputTokens: 160,
                disableThinking: true,
            });

            const colorName = sanitizePromptValue(raw?.colorName, 24) || fallback.luckyColor.name;
            const colorHex = normalizeHex(raw?.colorHex, fallback.luckyColor.hex);
            const peakTime = sanitizePromptValue(raw?.peakTime, 28) || fallback.peakTime;
            const num = Number(raw?.luckyNumber);
            const luckyNumber = Number.isFinite(num) && num >= 1 && num <= 99 ? Math.round(num) : fallback.luckyNumber;
            const rating = Number(raw?.overallRating);
            const overallRating = Number.isFinite(rating) ? Math.min(5, Math.max(1, Math.round(rating))) : fallback.overallRating;
            const thoughtOfTheDay = sanitizePromptValue(raw?.thoughtOfTheDay, 90) || fallback.thoughtOfTheDay;

            return {
                date: todayIST,
                luckyColor: { name: colorName, hex: colorHex },
                peakTime,
                luckyNumber,
                overallRating,
                thoughtOfTheDay,
            };
        } catch (err: any) {
            console.warn('[DailyInsights] Gemini fallback used:', err?.message || err);
            return fallback;
        }
    });
};
