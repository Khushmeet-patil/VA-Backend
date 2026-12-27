import { generateGeminiJson, sanitizePromptValue } from './geminiClient';
import { geminiConfig } from '../config/gemini';

const langLabel = (lang: string) => (lang === 'hi' ? 'Hindi (Devanagari)' : 'English');

const SYSTEM_ASTRO = 'Expert Vedic astrologer (Parashari). Return accurate, concise, practical JSON only.';

const strProp = { type: 'STRING' };

const GEM_ITEM_SCHEMA = {
    type: 'OBJECT',
    properties: {
        name: strProp,
        semi_gem: strProp,
        wear_finger: strProp,
        weight_caret: strProp,
        wear_metal: strProp,
        wear_day: strProp,
        gem_deity: strProp,
    },
    required: ['name', 'semi_gem', 'wear_finger', 'weight_caret', 'wear_metal', 'wear_day', 'gem_deity'],
};

export const generateAscendantReportAI = (ascendant: string, ascLord: string, moonSign: string, lang: string) => {
    const asc = sanitizePromptValue(ascendant);
    const lord = sanitizePromptValue(ascLord);
    const moon = sanitizePromptValue(moonSign);
    return generateGeminiJson({
        systemInstruction: SYSTEM_ASTRO,
        model: geminiConfig.defaultModel,
        maxOutputTokens: 320,
        responseSchema: {
            type: 'OBJECT',
            properties: {
                asc_report: {
                    type: 'OBJECT',
                    properties: {
                        ascendant: strProp,
                        report: strProp,
                    },
                    required: ['ascendant', 'report'],
                },
            },
            required: ['asc_report'],
        },
        prompt: `Lang: ${langLabel(lang)}. Lagna: ${asc} (Lord: ${lord}), Moon: ${moon}. Write a 3-4 sentence overview covering personality, strengths, career, and wellness. Set asc_report.ascendant to "${asc}".`,
    });
};

export const generateHouseReportAI = (planet: string, house: number, sign: string, lang: string) => {
    const p = sanitizePromptValue(planet);
    const s = sanitizePromptValue(sign);
    return generateGeminiJson({
        systemInstruction: SYSTEM_ASTRO,
        model: geminiConfig.defaultModel,
        maxOutputTokens: 280,
        responseSchema: {
            type: 'OBJECT',
            properties: {
                planet: strProp,
                house_report: strProp,
            },
            required: ['planet', 'house_report'],
        },
        prompt: `Lang: ${langLabel(lang)}. Placement: ${p} in house ${house} (${s}). Write a 3-4 sentence interpretation covering positive effects, challenges, and practical guidance. Set planet to "${p}".`,
    });
};

export const generateAllHouseReportsAI = (
    placements: Array<{ planet: string; house: number; sign: string }>,
    lang: string
) => {
    const list = placements
        .map((p) => `${sanitizePromptValue(p.planet)}:H${p.house}:${sanitizePromptValue(p.sign)}`)
        .join(', ');
    const keys = placements.map((p) => p.planet.toLowerCase());
    const properties: Record<string, any> = {};
    for (const k of keys) {
        properties[k] = strProp;
    }
    return generateGeminiJson<Record<string, string>>({
        systemInstruction: SYSTEM_ASTRO,
        model: geminiConfig.defaultModel,
        maxOutputTokens: Math.min(1800, placements.length * 170 + 120),
        responseSchema: {
            type: 'OBJECT',
            properties,
            required: keys,
        },
        prompt: `Lang: ${langLabel(lang)}. For each placement (${list}), write a concise 2-3 sentence Vedic interpretation covering positive effects, challenges, and practical guidance. Keys are lowercase planet names.`,
    });
};

export const generateRudrakshaAI = (moonSign: string, nakshatra: string, ascendant: string, lang: string) =>
    generateGeminiJson({
        systemInstruction: SYSTEM_ASTRO,
        model: geminiConfig.defaultModel,
        maxOutputTokens: 240,
        responseSchema: {
            type: 'OBJECT',
            properties: {
                img_url: strProp,
                rudraksha_key: strProp,
                name: strProp,
                recommend: strProp,
                detail: strProp,
            },
            required: ['img_url', 'rudraksha_key', 'name', 'recommend', 'detail'],
        },
        prompt: `Lang: ${langLabel(lang)}. Moon: ${sanitizePromptValue(moonSign)}, Nakshatra: ${sanitizePromptValue(nakshatra)}, Lagna: ${sanitizePromptValue(ascendant)}. Suggest best Rudraksha (set img_url="", rudraksha_key like "5-mukhi", 1-sentence recommend, 2-3 sentence detail on benefits & wearing method).`,
    });

export const generateGemSuggestionAI = (ascendant: string, ascLord: string, moonSign: string, lang: string) =>
    generateGeminiJson({
        systemInstruction: SYSTEM_ASTRO,
        model: geminiConfig.defaultModel,
        maxOutputTokens: 320,
        responseSchema: {
            type: 'OBJECT',
            properties: {
                LIFE: GEM_ITEM_SCHEMA,
                BENEFIC: GEM_ITEM_SCHEMA,
                LUCKY: GEM_ITEM_SCHEMA,
            },
            required: ['LIFE', 'BENEFIC', 'LUCKY'],
        },
        prompt: `Lang: ${langLabel(lang)}. Lagna: ${sanitizePromptValue(ascendant)} (Lord: ${sanitizePromptValue(ascLord)}), Moon: ${sanitizePromptValue(moonSign)}. Suggest traditional Vedic gemstones (LIFE for Lagna lord, BENEFIC for 5th lord, LUCKY for 9th lord).`,
    });

export const generateLalKitabRemediesAI = (planet: string, house: number, sign: string, lang: string) =>
    generateGeminiJson({
        systemInstruction: SYSTEM_ASTRO,
        model: geminiConfig.defaultModel,
        maxOutputTokens: 300,
        responseSchema: {
            type: 'OBJECT',
            properties: {
                lal_kitab_desc: strProp,
                lal_kitab_remedies: {
                    type: 'ARRAY',
                    items: strProp,
                },
            },
            required: ['lal_kitab_desc', 'lal_kitab_remedies'],
        },
        prompt: `Lang: ${langLabel(lang)}. Lal Kitab remedies for ${sanitizePromptValue(planet)} in house ${house} (${sanitizePromptValue(sign)}). Provide 2-sentence overview and 5 practical remedies.`,
    });

export const generateSunSignPredictionAI = (zodiac: string, _type: 'daily' | 'previous' | 'next', dateStr: string, lang: string) => {
    const sign = sanitizePromptValue(zodiac);
    return generateGeminiJson({
        systemInstruction: SYSTEM_ASTRO,
        model: geminiConfig.liteModel,
        maxOutputTokens: 300,
        responseSchema: {
            type: 'OBJECT',
            properties: {
                sun_sign: strProp,
                prediction_date: strProp,
                prediction: {
                    type: 'OBJECT',
                    properties: {
                        personal_life: strProp,
                        profession: strProp,
                        health: strProp,
                        emotions: strProp,
                        travel: strProp,
                        luck: strProp,
                    },
                    required: ['personal_life', 'profession', 'health', 'emotions', 'travel', 'luck'],
                },
            },
            required: ['sun_sign', 'prediction_date', 'prediction'],
        },
        prompt: `Lang: ${langLabel(lang)}. Horoscope for ${sign} on ${dateStr}. Keep each category concise (personal_life/profession/health: 2 short sentences; emotions/travel/luck: 1 short sentence). Set sun_sign="${sign}", prediction_date="${dateStr}".`,
    });
};

export const generateNumeroPredictionAI = (radical: number, destiny: number, dateStr: string, lang: string) =>
    generateGeminiJson({
        systemInstruction: SYSTEM_ASTRO,
        model: geminiConfig.liteModel,
        maxOutputTokens: 200,
        responseSchema: {
            type: 'OBJECT',
            properties: {
                prediction: strProp,
                lucky_color: strProp,
                lucky_number: strProp,
                prediction_date: strProp,
            },
            required: ['prediction', 'lucky_color', 'lucky_number', 'prediction_date'],
        },
        prompt: `Lang: ${langLabel(lang)}. Daily numerology on ${dateStr} for Mulank ${radical}, Bhagyank ${destiny}. 2-3 concise sentences covering energy, career, relationships. Set lucky_number="${radical}", prediction_date="${dateStr}".`,
    });

export const generateMatchingConclusionAI = (
    totalPoints: number,
    boySign: string,
    girlSign: string,
    boyManglik: boolean,
    girlManglik: boolean,
    lang: string
) =>
    generateGeminiJson({
        systemInstruction: SYSTEM_ASTRO,
        model: geminiConfig.defaultModel,
        maxOutputTokens: 260,
        responseSchema: {
            type: 'OBJECT',
            properties: {
                status: { type: 'BOOLEAN' },
                report: strProp,
                manglik_report: strProp,
            },
            required: ['status', 'report', 'manglik_report'],
        },
        prompt: `Lang: ${langLabel(lang)}. Ashtakoota ${totalPoints}/36. Boy Moon: ${sanitizePromptValue(boySign)} (Manglik: ${boyManglik}), Girl Moon: ${sanitizePromptValue(girlSign)} (Manglik: ${girlManglik}). Set status=${totalPoints >= 18}. Give 3-sentence summary and 1-2 sentence Manglik note.`,
    });

export const generateStructuredPdfReportAI = (
    reportType: 'kundli' | 'numerology' | 'matchmaking' | 'gemstone' | 'lifeforecast',
    factsJson: string,
    lang: string
) =>
    generateGeminiJson({
        systemInstruction: SYSTEM_ASTRO,
        model: geminiConfig.defaultModel,
        maxOutputTokens: 1400,
        responseSchema: {
            type: 'OBJECT',
            properties: {
                title: strProp,
                subtitle: strProp,
                summary: strProp,
                sections: {
                    type: 'ARRAY',
                    items: {
                        type: 'OBJECT',
                        properties: {
                            heading: strProp,
                            content: strProp,
                        },
                        required: ['heading', 'content'],
                    },
                },
                remedies: {
                    type: 'ARRAY',
                    items: strProp,
                },
            },
            required: ['title', 'subtitle', 'summary', 'sections', 'remedies'],
        },
        prompt: `Lang: ${langLabel(lang)}. Create a ${reportType} Vedic report strictly from these computed facts: ${factsJson}. Include 5-6 concise sections (4-5 sentences each) and 3 practical remedies.`,
    });

export default {
    generateAscendantReportAI,
    generateHouseReportAI,
    generateRudrakshaAI,
    generateGemSuggestionAI,
    generateLalKitabRemediesAI,
    generateSunSignPredictionAI,
    generateNumeroPredictionAI,
    generateMatchingConclusionAI,
    generateStructuredPdfReportAI,
};
