import User from '../models/User';
import { geminiConfig } from '../config/gemini';
import { generateGeminiJson, sanitizePromptValue } from './geminiClient';
import {
    buildCacheKey,
    getSecondsUntilMidnightIST,
    getTodayIST,
    readCacheOnly,
    writeCacheBoth,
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
    source?: 'gemini' | 'fallback';
}

const inFlightInsights = new Map<string, Promise<DailyInsights>>();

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
        source: 'fallback',
    };
};

const normalizeHex = (raw: unknown, fallbackHex: string): string => {
    if (typeof raw !== 'string') return fallbackHex;
    const trimmed = raw.trim();
    return /^#[0-9A-Fa-f]{6}$/.test(trimmed) ? trimmed : fallbackHex;
};

/**
 * Returns per-user daily insights generated via Gemini AT MOST ONCE per IST day
 * per user and stored durably in BOTH Redis and MongoDB (AstroCache) until midnight IST.
 * Fallbacks are NEVER cached so failed Gemini calls don't stick for the whole day.
 */
export const getDailyInsightsForUser = async (
    userId: string,
    lang: string = 'en'
): Promise<DailyInsights> => {
    const todayIST = getTodayIST();
    const safeLang = lang === 'hi' ? 'hi' : 'en';
    const cacheKey = buildCacheKey('daily_insights', `user_${userId}`, safeLang, todayIST);
    const ttlSeconds = getSecondsUntilMidnightIST();

    // 1. Read from Redis primary / MongoDB durable fallback (accept only real Gemini entries)
    const cached = await readCacheOnly<DailyInsights>(cacheKey);
    if (cached && cached.source === 'gemini' && cached.date === todayIST) {
        return cached;
    }

    // 2. Single-flight deduplication: concurrent requests for the same user share 1 Gemini call
    const existing = inFlightInsights.get(cacheKey);
    if (existing) {
        return existing;
    }

    const promise = (async (): Promise<DailyInsights> => {
        const fallback = buildFallbackInsights(todayIST, `${userId}:${todayIST}`);

        try {
            const user = await User.findById(userId)
                .select('zodiacSign dob')
                .lean()
                .catch(() => null);

            const zodiac = sanitizePromptValue((user as any)?.zodiacSign || 'General Vedic', 40);
            const dob = sanitizePromptValue((user as any)?.dob || '', 24);
            const langNote = safeLang === 'hi' ? 'Hindi (Devanagari)' : 'English';

            const raw = await generateGeminiJson<{
                colorName?: string;
                colorHex?: string;
                peakTime?: string;
                luckyNumber?: number;
                overallRating?: number;
                thoughtOfTheDay?: string;
            }>({
                model: geminiConfig.liteModel,
                systemInstruction: 'Vedic astrology daily insights. Return concise accurate JSON only.',
                prompt: `Lang: ${langNote}. Date: ${todayIST}. MoonSign: ${zodiac}${dob ? `. DOB: ${dob}` : ''}. Provide lucky color (name 1-2 words + hex), auspicious peakTime (e.g. 5 PM – 7 PM), luckyNumber (1-99), overallRating (1-5), thoughtOfTheDay (max 10 words).`,
                maxOutputTokens: 140,
                disableThinking: true,
                responseSchema: {
                    type: 'OBJECT',
                    properties: {
                        colorName: { type: 'STRING' },
                        colorHex: { type: 'STRING' },
                        peakTime: { type: 'STRING' },
                        luckyNumber: { type: 'INTEGER' },
                        overallRating: { type: 'INTEGER' },
                        thoughtOfTheDay: { type: 'STRING' },
                    },
                    required: ['colorName', 'colorHex', 'peakTime', 'luckyNumber', 'overallRating', 'thoughtOfTheDay'],
                },
            });

            const colorName = sanitizePromptValue(raw?.colorName, 24) || fallback.luckyColor.name;
            const colorHex = normalizeHex(raw?.colorHex, fallback.luckyColor.hex);
            const peakTime = sanitizePromptValue(raw?.peakTime, 28) || fallback.peakTime;
            const num = Number(raw?.luckyNumber);
            const luckyNumber = Number.isFinite(num) && num >= 1 && num <= 99 ? Math.round(num) : fallback.luckyNumber;
            const rating = Number(raw?.overallRating);
            const overallRating = Number.isFinite(rating) ? Math.min(5, Math.max(1, Math.round(rating))) : fallback.overallRating;
            const thoughtOfTheDay = sanitizePromptValue(raw?.thoughtOfTheDay, 90) || fallback.thoughtOfTheDay;

            const result: DailyInsights = {
                date: todayIST,
                luckyColor: { name: colorName, hex: colorHex },
                peakTime,
                luckyNumber,
                overallRating,
                thoughtOfTheDay,
                source: 'gemini',
            };

            // Store ONLY real Gemini results in BOTH Redis + MongoDB until midnight IST
            await writeCacheBoth(cacheKey, result, ttlSeconds).catch(() => {});
            return result;
        } catch (err: any) {
            console.warn('[DailyInsights] Gemini error (fallback NOT cached):', err?.message || err);
            return fallback;
        } finally {
            inFlightInsights.delete(cacheKey);
        }
    })();

    inFlightInsights.set(cacheKey, promise);
    return promise;
};
