import { computePanchang, BirthInput } from './vedicMathEngine';
import { getLanguage } from '../utils/context';
import {
    buildCacheKey,
    getOrComputeCached,
    getSecondsUntilMidnightIST,
    getTodayIST,
} from './astroCacheService';

/**
 * Panchang service powered by local Vedic math with midnight-IST shared cache.
 * Coordinates are rounded to 0.1 deg (~11km) so users in the same city share
 * a single cached Panchang entry for the day.
 */
export const getAdvancedPanchang = async (input: BirthInput) => {
    const lang = getLanguage();
    const dateKey =
        input.year && input.month && input.day
            ? `${input.year}-${String(input.month).padStart(2, '0')}-${String(input.day).padStart(2, '0')}`
            : getTodayIST();
    const roundedLat = Number(input.lat ?? 28.6).toFixed(1);
    const roundedLon = Number(input.lon ?? 77.2).toFixed(1);
    const scope = `panchang:${dateKey}:${roundedLat}:${roundedLon}`;
    const cacheKey = buildCacheKey('advanced_panchang', scope, lang);

    return getOrComputeCached(cacheKey, getSecondsUntilMidnightIST(), async () => {
        return computePanchang(input);
    });
};

export default {
    getAdvancedPanchang,
};
