import { getLanguage } from '../utils/context';
import { ASTRO_CACHE_TTL } from '../config/gemini';
import {
    buildBirthHash,
    buildCacheKey,
    getOrComputeCached,
    getSecondsUntilMidnightIST,
    getTodayIST,
    readCacheOnly,
    writeCacheOnly,
} from './astroCacheService';
import {
    BirthInput,
    computeAstroDetails,
    computeBirthDetails,
    computeHoroChartData,
    computeKalsarpa,
    computeKpHouseCusps,
    computeKpPlanets,
    computeMajorVdasha,
    computeMajorYoginiDasha,
    computeManglik,
    computeNumerologyTable,
    computePanchang,
    computePlanetAshtak,
    computePlanets,
    computeSadhesatiCurrentStatus,
    computeSadhesatiLifeDetails,
    computeSarvashtak,
    computeSubSubSubSubVdasha,
    computeSubSubSubVdasha,
    computeSubSubVdasha,
    computeSubVdasha,
    computeSubYoginiDasha,
} from './vedicMathEngine';
import { renderNorthIndianChartSvg } from './svgChartRenderer';
import {
    generateAllHouseReportsAI,
    generateAscendantReportAI,
    generateGemSuggestionAI,
    generateHouseReportAI,
    generateLalKitabRemediesAI,
    generateNumeroPredictionAI,
    generateRudrakshaAI,
    generateSunSignPredictionAI,
} from './geminiAstroPrompts';

const normalizeInput = (input: any): BirthInput => ({
    day: Number(input?.day ?? 1),
    month: Number(input?.month ?? 1),
    year: Number(input?.year ?? 2000),
    hour: Number(input?.hour ?? 12),
    min: Number(input?.min ?? 0),
    lat: Number(input?.lat ?? 28.6139),
    lon: Number(input?.lon ?? 77.209),
    tzone: Number(input?.tzone ?? 5.5),
    name: input?.name || '',
});

const shiftDateIST = (baseDate: string, deltaDays: number): string => {
    const d = new Date(`${baseDate}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + deltaDays);
    return d.toISOString().slice(0, 10);
};

// =========================================================================
// TIER 2 (48-Hour Cached) — Deterministic Local Math (0 Gemini tokens!)
// =========================================================================

export const getBirthDetails = async (input: any) => {
    const b = normalizeInput(input);
    const key = buildCacheKey('birth_details', buildBirthHash(b), getLanguage());
    return getOrComputeCached(key, ASTRO_CACHE_TTL.STATIC_48H, async () => computeBirthDetails(b));
};

export const getManglik = async (input: any) => {
    const b = normalizeInput(input);
    const key = buildCacheKey('manglik', buildBirthHash(b), getLanguage());
    return getOrComputeCached(key, ASTRO_CACHE_TTL.STATIC_48H, async () => {
        const { planets } = computePlanets(b);
        return computeManglik(planets);
    });
};

export const getAstroDetails = async (input: any) => {
    const b = normalizeInput(input);
    const key = buildCacheKey('astro_details', buildBirthHash(b), getLanguage());
    return getOrComputeCached(key, ASTRO_CACHE_TTL.STATIC_48H, async () => computeAstroDetails(b));
};

export const getPlanets = async (input: any) => {
    const b = normalizeInput(input);
    const key = buildCacheKey('planets', buildBirthHash(b), getLanguage());
    return getOrComputeCached(key, ASTRO_CACHE_TTL.STATIC_48H, async () => {
        return computePlanets(b).allWithAsc;
    });
};

export const getHoroChartData = async (input: any, chartId: string) => {
    const b = normalizeInput(input);
    const key = buildCacheKey('horo_chart_data', buildBirthHash(b), getLanguage(), chartId.toUpperCase());
    return getOrComputeCached(key, ASTRO_CACHE_TTL.STATIC_48H, async () => computeHoroChartData(b, chartId));
};

export const getChartImage = async (input: any, chartId: string) => {
    const b = normalizeInput(input);
    const key = buildCacheKey('horo_chart_svg', buildBirthHash(b), getLanguage(), chartId.toUpperCase());
    return getOrComputeCached(key, ASTRO_CACHE_TTL.STATIC_48H, async () => {
        const houses = computeHoroChartData(b, chartId);
        return { svg: renderNorthIndianChartSvg(houses) };
    });
};

export const getKpPlanets = async (input: any) => {
    const b = normalizeInput(input);
    const key = buildCacheKey('kp_planets', buildBirthHash(b), getLanguage());
    return getOrComputeCached(key, ASTRO_CACHE_TTL.STATIC_48H, async () => computeKpPlanets(b));
};

export const getKpHouseCusps = async (input: any) => {
    const b = normalizeInput(input);
    const key = buildCacheKey('kp_house_cusps', buildBirthHash(b), getLanguage());
    return getOrComputeCached(key, ASTRO_CACHE_TTL.STATIC_48H, async () => computeKpHouseCusps(b));
};

export const getCuspChart = async (input: any) => {
    const b = normalizeInput(input);
    const key = buildCacheKey('cusp_chart', buildBirthHash(b), getLanguage());
    return getOrComputeCached(key, ASTRO_CACHE_TTL.STATIC_48H, async () => computeHoroChartData(b, 'D1'));
};

export const getSarvashtak = async (input: any) => {
    const b = normalizeInput(input);
    const key = buildCacheKey('sarvashtak', buildBirthHash(b), getLanguage());
    return getOrComputeCached(key, ASTRO_CACHE_TTL.STATIC_48H, async () => computeSarvashtak(b));
};

export const getPlanetAshtak = async (input: any, planetName: string) => {
    const b = normalizeInput(input);
    const key = buildCacheKey('planet_ashtak', buildBirthHash(b), getLanguage(), planetName.toLowerCase());
    return getOrComputeCached(key, ASTRO_CACHE_TTL.STATIC_48H, async () => computePlanetAshtak(b, planetName));
};

// Vimshottari Dasha
export const getMajorVdasha = async (input: any) => {
    const b = normalizeInput(input);
    const key = buildCacheKey('major_vdasha', buildBirthHash(b), getLanguage());
    return getOrComputeCached(key, ASTRO_CACHE_TTL.STATIC_48H, async () => computeMajorVdasha(b));
};

export const getSubVdasha = async (input: any, md: string) => {
    const b = normalizeInput(input);
    const key = buildCacheKey('sub_vdasha', buildBirthHash(b), getLanguage(), md.toLowerCase());
    return getOrComputeCached(key, ASTRO_CACHE_TTL.STATIC_48H, async () => computeSubVdasha(b, md));
};

export const getSubSubVdasha = async (input: any, md: string, ad: string) => {
    const b = normalizeInput(input);
    const key = buildCacheKey('sub_sub_vdasha', buildBirthHash(b), getLanguage(), `${md}_${ad}`.toLowerCase());
    return getOrComputeCached(key, ASTRO_CACHE_TTL.STATIC_48H, async () => computeSubSubVdasha(b, md, ad));
};

export const getSubSubSubVdasha = async (input: any, md: string, ad: string, pd: string) => {
    const b = normalizeInput(input);
    const key = buildCacheKey('sub_sub_sub_vdasha', buildBirthHash(b), getLanguage(), `${md}_${ad}_${pd}`.toLowerCase());
    return getOrComputeCached(key, ASTRO_CACHE_TTL.STATIC_48H, async () => computeSubSubSubVdasha(b, md, ad, pd));
};

export const getSubSubSubSubVdasha = async (input: any, md: string, ad: string, pd: string, sd: string) => {
    const b = normalizeInput(input);
    const key = buildCacheKey('sub_sub_sub_sub_vdasha', buildBirthHash(b), getLanguage(), `${md}_${ad}_${pd}_${sd}`.toLowerCase());
    return getOrComputeCached(key, ASTRO_CACHE_TTL.STATIC_48H, async () => computeSubSubSubSubVdasha(b, md, ad, pd, sd));
};

// Yogini Dasha
export const getMajorYoginiDasha = async (input: any) => {
    const b = normalizeInput(input);
    const key = buildCacheKey('major_yogini', buildBirthHash(b), getLanguage());
    return getOrComputeCached(key, ASTRO_CACHE_TTL.STATIC_48H, async () => computeMajorYoginiDasha(b));
};

export const getSubYoginiDasha = async (input: any) => {
    const b = normalizeInput(input);
    const key = buildCacheKey('sub_yogini', buildBirthHash(b), getLanguage());
    return getOrComputeCached(key, ASTRO_CACHE_TTL.STATIC_48H, async () => computeSubYoginiDasha(b));
};

export const getKalsarpaDetails = async (input: any) => {
    const b = normalizeInput(input);
    const key = buildCacheKey('kalsarpa', buildBirthHash(b), getLanguage());
    return getOrComputeCached(key, ASTRO_CACHE_TTL.STATIC_48H, async () => {
        const { planets } = computePlanets(b);
        return computeKalsarpa(planets);
    });
};

export const getSadhesatiLifeDetails = async (input: any) => {
    const b = normalizeInput(input);
    const key = buildCacheKey('sadhesati_life', buildBirthHash(b), getLanguage());
    return getOrComputeCached(key, ASTRO_CACHE_TTL.STATIC_48H, async () => computeSadhesatiLifeDetails(b));
};

export const getNumeroTable = async (input: any) => {
    const b = normalizeInput(input);
    const scope = `${b.year}-${b.month}-${b.day}-${(b.name || '').trim().toLowerCase()}`;
    const key = buildCacheKey('numero_table', scope, getLanguage());
    return getOrComputeCached(key, ASTRO_CACHE_TTL.STATIC_48H, async () => computeNumerologyTable(b));
};

// =========================================================================
// TIER 2 (30-Day Shared Rule Cache) — Gemini AI Reports & Remedies
// Keyed by exact astronomical inputs (NOT birthHash!) so all users with the
// same ascendant / moon sign / placement share 1 cached AI response.
// =========================================================================

export const getGeneralAscendantReport = async (input: any) => {
    const b = normalizeInput(input);
    const lang = getLanguage();
    const astro = computeAstroDetails(b);
    const scope = `asc:${astro.ascendant.toLowerCase()}:${astro.sign.toLowerCase()}`;
    const key = buildCacheKey('general_asc_report', scope, lang);
    return getOrComputeCached(key, ASTRO_CACHE_TTL.STATIC_RULE_30D, async () => {
        return generateAscendantReportAI(astro.ascendant, astro.ascendant_lord, astro.sign, lang);
    });
};

export const getGeneralHouseReport = async (input: any, planetName: string) => {
    const b = normalizeInput(input);
    const lang = getLanguage();
    const pName = planetName.toLowerCase();
    const { planets } = computePlanets(b);
    const target = planets.find((p) => p.name.toLowerCase() === pName) || planets[0];
    const scope = `house:${target.name.toLowerCase()}:${target.house}:${target.sign.toLowerCase()}`;
    const key = buildCacheKey('general_house_report', scope, lang);
    return getOrComputeCached(key, ASTRO_CACHE_TTL.STATIC_RULE_30D, async () => {
        return generateHouseReportAI(target.name, target.house, target.sign, lang);
    });
};

const CORE_PLANETS = ['sun', 'moon', 'mars', 'mercury', 'jupiter', 'venus', 'saturn', 'rahu', 'ketu'] as const;

/**
 * Batch all 9 planetary house reports into at most ONE Gemini call.
 * Checks each planet's shared 30-day cache entry first, fetches only misses
 * in a single batched prompt, and writes each result back individually so
 * future users & single-planet endpoints hit cache with 0 Gemini calls.
 */
export const getAllGeneralHouseReports = async (input: any): Promise<Record<string, string>> => {
    const b = normalizeInput(input);
    const lang = getLanguage();
    const { planets } = computePlanets(b);
    const result: Record<string, string> = {};
    const missing: Array<{ key: string; cacheKey: string; planet: string; house: number; sign: string }> = [];

    await Promise.all(
        CORE_PLANETS.map(async (pKey) => {
            const target = planets.find((p) => p.name.toLowerCase() === pKey);
            if (!target) return;
            const scope = `house:${target.name.toLowerCase()}:${target.house}:${target.sign.toLowerCase()}`;
            const cacheKey = buildCacheKey('general_house_report', scope, lang);
            const cached = await readCacheOnly<{ planet?: string; house_report?: string }>(cacheKey);
            if (cached?.house_report) {
                result[pKey] = cached.house_report;
            } else {
                missing.push({ key: pKey, cacheKey, planet: target.name, house: target.house, sign: target.sign });
            }
        })
    );

    if (missing.length > 0) {
        const batch = await generateAllHouseReportsAI(
            missing.map((m) => ({ planet: m.planet, house: m.house, sign: m.sign })),
            lang
        );

        await Promise.all(
            missing.map(async (m) => {
                const text = batch?.[m.key] || '';
                if (text) {
                    result[m.key] = text;
                    await writeCacheOnly(
                        m.cacheKey,
                        { planet: m.planet, house_report: text },
                        ASTRO_CACHE_TTL.STATIC_RULE_30D
                    ).catch(() => {});
                }
            })
        );
    }

    return result;
};

export const getRudrakshaSuggestion = async (input: any) => {
    const b = normalizeInput(input);
    const lang = getLanguage();
    const astro = computeAstroDetails(b);
    const scope = `rudra:${astro.sign.toLowerCase()}:${astro.Naksahtra.toLowerCase()}:${astro.ascendant.toLowerCase()}`;
    const key = buildCacheKey('rudraksha_suggestion', scope, lang);
    return getOrComputeCached(key, ASTRO_CACHE_TTL.STATIC_RULE_30D, async () => {
        return generateRudrakshaAI(astro.sign, astro.Naksahtra, astro.ascendant, lang);
    });
};

export const getGemSuggestion = async (input: any) => {
    const b = normalizeInput(input);
    const lang = getLanguage();
    const astro = computeAstroDetails(b);
    const scope = `gem:${astro.ascendant.toLowerCase()}:${astro.sign.toLowerCase()}`;
    const key = buildCacheKey('gem_suggestion', scope, lang);
    return getOrComputeCached(key, ASTRO_CACHE_TTL.STATIC_RULE_30D, async () => {
        return generateGemSuggestionAI(astro.ascendant, astro.ascendant_lord, astro.sign, lang);
    });
};

export const getLalKitabRemedies = async (input: any, planetName: string) => {
    const b = normalizeInput(input);
    const lang = getLanguage();
    const pName = planetName.toLowerCase();
    const { planets } = computePlanets(b);
    const target = planets.find((p) => p.name.toLowerCase() === pName) || planets[0];
    const scope = `lalkitab:${target.name.toLowerCase()}:${target.house}:${target.sign.toLowerCase()}`;
    const key = buildCacheKey('lalkitab_remedies', scope, lang);
    return getOrComputeCached(key, ASTRO_CACHE_TTL.STATIC_RULE_30D, async () => {
        const aiResult = await generateLalKitabRemediesAI(target.name, target.house, target.sign, lang);
        return {
            planet: target.name,
            house: target.house,
            sign: target.sign,
            ...aiResult,
        };
    });
};

// =========================================================================
// TIER 3 (Midnight-IST Date-Bound Cache) — Daily / Transit Data
// =========================================================================

export const getAdvancedPanchang = async (input: any) => {
    const b = normalizeInput(input);
    const lang = getLanguage();
    const dateKey = `${b.year}-${String(b.month).padStart(2, '0')}-${String(b.day).padStart(2, '0')}`;
    const scope = `panchang:${dateKey}:${b.lat.toFixed(1)}:${b.lon.toFixed(1)}`;
    const key = buildCacheKey('advanced_panchang', scope, lang);
    return getOrComputeCached(key, getSecondsUntilMidnightIST(), async () => computePanchang(b));
};

export const getSadhesatiCurrentStatus = async (input: any) => {
    const b = normalizeInput(input);
    const today = getTodayIST();
    const key = buildCacheKey('sadhesati_current', buildBirthHash(b), getLanguage(), today);
    return getOrComputeCached(key, getSecondsUntilMidnightIST(), async () => computeSadhesatiCurrentStatus(b));
};

export const getSunSignPrediction = async (zodiacName: string, type: 'daily' | 'previous' | 'next', _input: any) => {
    const lang = getLanguage();
    const sign = zodiacName.toLowerCase();
    const today = getTodayIST();
    const targetDate = type === 'previous' ? shiftDateIST(today, -1) : type === 'next' ? shiftDateIST(today, 1) : today;
    // Key strictly by sign + calendar date (no `type`) so yesterday/today/tomorrow share one entry across days (up to 3x fewer tokens!)
    const scope = `sign:${sign}:${targetDate}`;
    const key = buildCacheKey('sun_sign_prediction', scope, lang);
    return getOrComputeCached(
        key,
        ASTRO_CACHE_TTL.STATIC_48H,
        async () => {
            return generateSunSignPredictionAI(zodiacName, type, targetDate, lang);
        },
        { durable: true }
    );
};

export const getNumeroPrediction = async (input: any) => {
    const b = normalizeInput(input);
    const lang = getLanguage();
    const today = getTodayIST();
    const numero = computeNumerologyTable(b);
    const scope = `numero:${numero.radical_number}:${numero.destiny_number}:${today}`;
    const key = buildCacheKey('numero_prediction', scope, lang);
    return getOrComputeCached(
        key,
        getSecondsUntilMidnightIST(),
        async () => {
            return generateNumeroPredictionAI(numero.radical_number, numero.destiny_number, today, lang);
        },
        { durable: true }
    );
};

export default {
    getBirthDetails,
    getManglik,
    getAdvancedPanchang,
    getAstroDetails,
    getPlanets,
    getChartImage,
    getHoroChartData,
    getKpPlanets,
    getKpHouseCusps,
    getCuspChart,
    getSarvashtak,
    getPlanetAshtak,
    getMajorVdasha,
    getSubVdasha,
    getSubSubVdasha,
    getSubSubSubVdasha,
    getSubSubSubSubVdasha,
    getMajorYoginiDasha,
    getSubYoginiDasha,
    getGeneralAscendantReport,
    getGeneralHouseReport,
    getAllGeneralHouseReports,
    getRudrakshaSuggestion,
    getGemSuggestion,
    getKalsarpaDetails,
    getSadhesatiLifeDetails,
    getSadhesatiCurrentStatus,
    getSunSignPrediction,
    getNumeroPrediction,
    getLalKitabRemedies,
    getNumeroTable,
};
