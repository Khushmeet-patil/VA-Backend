import crypto from 'crypto';
import redisClient from '../config/redis';
import AstroCache from '../models/AstroCache';
import { ASTRO_CACHE_TTL, CACHE_PREFIX } from '../config/gemini';

/**
 * In-flight promise registry for single-flight request coalescing.
 * Prevents cache stampedes: concurrent misses for the exact same key
 * execute only ONE computation / Gemini call and share the result.
 */
const inFlight = new Map<string, Promise<any>>();

/**
 * Compute deterministic SHA-256 hash of a birth profile's numeric parameters.
 * O(1) dirty-check: if DOB/TOB/POB changes, hash changes automatically and
 * stale caches are naturally bypassed with zero manual scan/delete needed.
 */
export const buildBirthHash = (input: {
    day?: number;
    month?: number;
    year?: number;
    hour?: number;
    min?: number;
    lat?: number;
    lon?: number;
    tzone?: number;
}): string => {
    const raw = [
        Number(input.year ?? 0),
        Number(input.month ?? 0),
        Number(input.day ?? 0),
        Number(input.hour ?? 0),
        Number(input.min ?? 0),
        Number(input.lat ?? 0).toFixed(4),
        Number(input.lon ?? 0).toFixed(4),
        Number(input.tzone ?? 5.5).toFixed(2),
    ].join('|');

    return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16);
};

/**
 * Short hash for arbitrary extra parameters (e.g., planet/dasha/chartId).
 */
export const hashParams = (params: unknown): string => {
    if (params === undefined || params === null || params === '') return 'default';
    return crypto
        .createHash('sha256')
        .update(JSON.stringify(params))
        .digest('hex')
        .slice(0, 12);
};

/**
 * Current IST (Asia/Kolkata, UTC+5:30) date string YYYY-MM-DD.
 */
export const getTodayIST = (): string => {
    const now = new Date();
    const istOffsetMs = 5.5 * 60 * 60 * 1000;
    const istDate = new Date(now.getTime() + istOffsetMs);
    return istDate.toISOString().slice(0, 10);
};

/**
 * Calculate seconds remaining until next midnight IST (00:00:00 Asia/Kolkata).
 * Used for daily-changing endpoints (horoscope, daily numerology, panchang, sadhesati current).
 */
export const getSecondsUntilMidnightIST = (): number => {
    const now = new Date();
    const istOffsetMs = 5.5 * 60 * 60 * 1000;
    const istNow = new Date(now.getTime() + istOffsetMs);

    const nextMidnightIST = Date.UTC(
        istNow.getUTCFullYear(),
        istNow.getUTCMonth(),
        istNow.getUTCDate() + 1,
        0,
        0,
        0,
        0
    );

    const diffSeconds = Math.floor((nextMidnightIST - istNow.getTime()) / 1000);
    return Math.max(ASTRO_CACHE_TTL.MIN_DAILY_TTL, diffSeconds);
};

/**
 * Build canonical cache key with prefix, scope, language, and endpoint.
 */
export const buildCacheKey = (
    endpoint: string,
    scopeId: string,
    lang: string,
    extra?: string
): string => {
    const safeLang = lang === 'hi' ? 'hi' : 'en';
    return extra
        ? `${CACHE_PREFIX}:${scopeId}:${safeLang}:${endpoint}:${extra}`
        : `${CACHE_PREFIX}:${scopeId}:${safeLang}:${endpoint}`;
};

const isRedisReady = (): boolean => redisClient && redisClient.status === 'ready';

/**
 * True 2-tier cache read:
 * 1. Primary: Redis (1-5ms)
 * 2. Fallback: MongoDB TTL collection (runs on Redis disconnect, error, OR miss)
 *    and asynchronously backfills Redis with remaining TTL.
 */
const readCache = async <T>(key: string): Promise<T | null> => {
    // 1. Primary: Redis (1-5ms)
    if (isRedisReady()) {
        try {
            const raw = await redisClient.get(key);
            if (raw !== null) {
                console.log(`[AstroCache] HIT redis key=${key}`);
                return JSON.parse(raw) as T;
            }
        } catch (err: any) {
            console.warn('[AstroCache] Redis GET failed, trying MongoDB fallback:', err.message);
        }
    }

    // 2. Durable tier: MongoDB TTL collection (survives Redis restarts / evictions / flushes)
    try {
        const doc = await AstroCache.findOne({ key, expireAt: { $gt: new Date() } })
            .select('value expireAt')
            .lean();
        if (doc) {
            console.log(`[AstroCache] HIT mongo key=${key}`);
            // Asynchronously backfill Redis with remaining TTL so next read is instant
            if (isRedisReady() && doc.expireAt) {
                const remainingSec = Math.floor((new Date(doc.expireAt).getTime() - Date.now()) / 1000);
                if (remainingSec > 0) {
                    redisClient
                        .set(key, JSON.stringify(doc.value), 'EX', remainingSec)
                        .catch(() => {});
                }
            }
            return doc.value as T;
        }
        return null;
    } catch (err: any) {
        console.warn('[AstroCache] MongoDB GET fallback failed:', err.message);
        return null;
    }
};

/**
 * Write to Redis primary, and mirror to MongoDB TTL fallback only if Redis is unavailable/fails.
 */
const writeCache = async (key: string, value: any, ttlSeconds: number): Promise<void> => {
    const safeTtl = Math.max(ASTRO_CACHE_TTL.MIN_DAILY_TTL, Math.floor(ttlSeconds));
    let wroteRedis = false;

    if (isRedisReady()) {
        try {
            await redisClient.set(key, JSON.stringify(value), 'EX', safeTtl);
            wroteRedis = true;
        } catch (err: any) {
            console.warn('[AstroCache] Redis SET failed, using MongoDB fallback:', err.message);
        }
    }

    // Only write MongoDB fallback if Redis did not store it (avoids double write overhead)
    if (!wroteRedis) {
        try {
            const expireAt = new Date(Date.now() + safeTtl * 1000);
            await AstroCache.updateOne(
                { key },
                { $set: { value, expireAt } },
                { upsert: true }
            );
        } catch (err: any) {
            console.warn('[AstroCache] MongoDB SET fallback failed:', err.message);
        }
    }
};

/**
 * Cache-aside helper with single-flight coalescing.
 * - Pass `bypassCache: true` to force a fresh generation and refresh the cache.
 * - Pass `durable: true` to persist to BOTH Redis AND MongoDB TTL collection
 *   (recommended for AI/Gemini responses so Redis restarts never cause re-generation).
 */
export const getOrComputeCached = async <T>(
    key: string,
    ttlSeconds: number,
    computeFn: () => Promise<T>,
    options?: { bypassCache?: boolean; durable?: boolean }
): Promise<T> => {
    if (!options?.bypassCache) {
        const cached = await readCache<T>(key);
        if (cached !== null) {
            return cached;
        }
    }

    // Single-flight deduplication: share in-progress Promise for identical concurrent keys
    const existing = inFlight.get(key);
    if (existing) {
        return existing as Promise<T>;
    }

    console.log(`[AstroCache] MISS key=${key} -> computing`);

    const promise = (async () => {
        try {
            const result = await computeFn();
            if (result !== undefined && result !== null) {
                // Non-blocking cache write so response returns immediately
                const writer = options?.durable ? writeCacheBoth : writeCache;
                writer(key, result, ttlSeconds).catch(() => {});
            }
            return result;
        } finally {
            inFlight.delete(key);
        }
    })();

    inFlight.set(key, promise);
    return promise;
};

/**
 * Helper to delete a specific cache key from both layers.
 */
export const invalidateCacheKey = async (key: string): Promise<void> => {
    if (isRedisReady()) {
        await redisClient.del(key).catch(() => {});
    }
    await AstroCache.deleteOne({ key }).catch(() => {});
};

/**
 * Persist value to BOTH Redis (fast 1-5ms read) AND MongoDB TTL collection (durable across Redis restarts).
 */
export const writeCacheBoth = async (key: string, value: any, ttlSeconds: number): Promise<void> => {
    const safeTtl = Math.max(ASTRO_CACHE_TTL.MIN_DAILY_TTL, Math.floor(ttlSeconds));
    const expireAt = new Date(Date.now() + safeTtl * 1000);

    const tasks: Array<Promise<any>> = [
        AstroCache.updateOne(
            { key },
            { $set: { value, expireAt } },
            { upsert: true }
        ).catch((err: any) => {
            console.warn('[AstroCache] MongoDB durable SET failed:', err.message);
        }),
    ];

    if (isRedisReady()) {
        tasks.push(
            redisClient.set(key, JSON.stringify(value), 'EX', safeTtl).catch((err: any) => {
                console.warn('[AstroCache] Redis SET failed:', err.message);
            })
        );
    }

    await Promise.all(tasks);
};

export const readCacheOnly = readCache;
export const writeCacheOnly = writeCache;

export default {
    buildBirthHash,
    hashParams,
    getTodayIST,
    getSecondsUntilMidnightIST,
    buildCacheKey,
    getOrComputeCached,
    invalidateCacheKey,
    readCacheOnly,
    writeCacheOnly,
    writeCacheBoth,
};
