import dotenv from 'dotenv';

dotenv.config();

/**
 * Gemini AI configuration and cache TTL policy.
 * Replaces the legacy Astrology API config completely.
 */
export const geminiConfig = {
    apiKey: process.env.GEMINI_API_KEY || '',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    // Primary model: balanced accuracy, speed (1-2s with thinkingBudget: 0), and Hindi/English quality
    defaultModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
    // Lightweight model for short daily horoscopes & numerology snippets
    liteModel: process.env.GEMINI_LITE_MODEL || 'gemini-2.5-flash-lite',
    // Request timeout in milliseconds
    timeoutMs: Number(process.env.GEMINI_TIMEOUT_MS || 25000),
    // Max retries on transient HTTP 429 / 5xx errors
    maxRetries: 2,
};

/**
 * Domain-driven cache TTL constants (in seconds).
 * - STATIC_48H: Non-daily natal/report data per person (48 hours)
 * - IST midnight helper is used for daily/transit data (horoscope, panchang, daily numero, sadhesati current)
 */
export const ASTRO_CACHE_TTL = {
    STATIC_48H: 48 * 60 * 60, // 172,800 seconds
    MIN_DAILY_TTL: 60,        // Safety floor: never cache less than 60s
} as const;

export const CACHE_PREFIX = 'astro:v1';
