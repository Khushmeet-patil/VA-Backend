import { generateGeminiJson, sanitizePromptValue } from './geminiClient';
import { geminiConfig } from '../config/gemini';

const langLabel = (lang: string) => (lang === 'hi' ? 'Hindi (Devanagari script)' : 'English');

const SYSTEM_ASTRO = 'You are an expert Vedic astrologer. Return ONLY valid JSON matching the exact requested keys. Be accurate, positive, practical, and concise.';

export const generateAscendantReportAI = (ascendant: string, ascLord: string, moonSign: string, lang: string) =>
    generateGeminiJson({
        systemInstruction: SYSTEM_ASTRO,
        model: geminiConfig.defaultModel,
        maxOutputTokens: 500,
        prompt: `Write a general Vedic ascendant report in ${langLabel(lang)} for Ascendant: ${sanitizePromptValue(ascendant)} (Lord: ${sanitizePromptValue(ascLord)}), Moon Sign: ${sanitizePromptValue(moonSign)}.
Return JSON: {"asc_report":{"ascendant":"${sanitizePromptValue(ascendant)}","report":"concise 3-4 sentence overview covering personality, strengths, career, and wellness."}}`,
    });

export const generateHouseReportAI = (planet: string, house: number, sign: string, lang: string) =>
    generateGeminiJson({
        systemInstruction: SYSTEM_ASTRO,
        model: geminiConfig.defaultModel,
        maxOutputTokens: 450,
        prompt: `Write a Vedic house placement report in ${langLabel(lang)} for ${sanitizePromptValue(planet)} in house ${house} (${sanitizePromptValue(sign)}).
Return JSON: {"planet":"${sanitizePromptValue(planet)}","house_report":"concise 3-4 sentence interpretation covering positive effects, challenges, and practical guidance."}`,
    });

export const generateRudrakshaAI = (moonSign: string, nakshatra: string, ascendant: string, lang: string) =>
    generateGeminiJson({
        systemInstruction: SYSTEM_ASTRO,
        model: geminiConfig.defaultModel,
        maxOutputTokens: 350,
        prompt: `Suggest the best Rudraksha in ${langLabel(lang)} for Moon Sign: ${sanitizePromptValue(moonSign)}, Nakshatra: ${sanitizePromptValue(nakshatra)}, Ascendant: ${sanitizePromptValue(ascendant)}.
Return JSON: {"img_url":"","rudraksha_key":"e.g. 5-mukhi","name":"Rudraksha name","recommend":"1 sentence recommendation","detail":"2-3 sentences explaining benefits and wearing method."}`,
    });

export const generateGemSuggestionAI = (ascendant: string, ascLord: string, moonSign: string, lang: string) =>
    generateGeminiJson({
        systemInstruction: SYSTEM_ASTRO,
        model: geminiConfig.defaultModel,
        maxOutputTokens: 500,
        prompt: `Suggest primary Vedic gemstones (LIFE, BENEFIC, LUCKY) in ${langLabel(lang)} for Ascendant: ${sanitizePromptValue(ascendant)} (Lord: ${sanitizePromptValue(ascLord)}), Moon Sign: ${sanitizePromptValue(moonSign)}.
Return JSON: {
  "LIFE":{"name":"","semi_gem":"","wear_finger":"","weight_caret":"","wear_metal":"","wear_day":"","gem_deity":""},
  "BENEFIC":{"name":"","semi_gem":"","wear_finger":"","weight_caret":"","wear_metal":"","wear_day":"","gem_deity":""},
  "LUCKY":{"name":"","semi_gem":"","wear_finger":"","weight_caret":"","wear_metal":"","wear_day":"","gem_deity":""}
}`,
    });

export const generateLalKitabRemediesAI = (planet: string, house: number, sign: string, lang: string) =>
    generateGeminiJson({
        systemInstruction: SYSTEM_ASTRO,
        model: geminiConfig.defaultModel,
        maxOutputTokens: 450,
        prompt: `Provide practical Lal Kitab remedies in ${langLabel(lang)} for ${sanitizePromptValue(planet)} in house ${house} (${sanitizePromptValue(sign)}).
Return JSON: {"lal_kitab_desc":"2 sentence overview","lal_kitab_remedies":["remedy 1","remedy 2","remedy 3","remedy 4","remedy 5"]}`,
    });

export const generateSunSignPredictionAI = (zodiac: string, type: 'daily' | 'previous' | 'next', dateStr: string, lang: string) =>
    generateGeminiJson({
        systemInstruction: SYSTEM_ASTRO,
        model: geminiConfig.liteModel,
        maxOutputTokens: 450,
        prompt: `Generate a ${type} horoscope prediction in ${langLabel(lang)} for zodiac sign ${sanitizePromptValue(zodiac)} on date ${dateStr}.
Return JSON: {
  "sun_sign":"${sanitizePromptValue(zodiac)}",
  "prediction_date":"${dateStr}",
  "prediction":{
    "personal_life":"2 short sentences",
    "profession":"2 short sentences",
    "health":"2 short sentences",
    "emotions":"1-2 short sentences",
    "travel":"1 short sentence",
    "luck":"1 short sentence"
  }
}`,
    });

export const generateNumeroPredictionAI = (radical: number, destiny: number, dateStr: string, lang: string) =>
    generateGeminiJson({
        systemInstruction: SYSTEM_ASTRO,
        model: geminiConfig.liteModel,
        maxOutputTokens: 350,
        prompt: `Generate a daily numerology prediction in ${langLabel(lang)} for Radical Number (Mulank) ${radical}, Destiny Number (Bhagyank) ${destiny}, on date ${dateStr}.
Return JSON: {
  "prediction":"2-3 concise sentences covering overall energy, career, and relationships today.",
  "lucky_color":"color",
  "lucky_number":"${radical}",
  "prediction_date":"${dateStr}"
}`,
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
        maxOutputTokens: 400,
        prompt: `Write a marriage compatibility conclusion in ${langLabel(lang)} for Ashtakoota score ${totalPoints}/36, Boy Moon Sign: ${boySign} (Manglik: ${boyManglik}), Girl Moon Sign: ${girlSign} (Manglik: ${girlManglik}).
Return JSON: {"status":${totalPoints >= 18},"report":"concise 3-4 sentence compatibility summary and guidance","manglik_report":"1-2 sentences on Manglik match"}`,
    });

export const generateStructuredPdfReportAI = (
    reportType: 'kundli' | 'numerology' | 'matchmaking' | 'gemstone' | 'lifeforecast',
    factsJson: string,
    lang: string
) =>
    generateGeminiJson({
        systemInstruction: SYSTEM_ASTRO,
        model: geminiConfig.defaultModel,
        maxOutputTokens: 1600,
        prompt: `Create a detailed ${reportType} Vedic astrology report in ${langLabel(lang)} using these exact computed facts: ${factsJson}.
Return JSON: {
  "title":"Report Title",
  "subtitle":"Brief personalized subtitle",
  "summary":"Executive summary paragraph",
  "sections":[
    {"heading":"Section title","content":"Detailed 4-6 sentence analysis"},
    {"heading":"Section title","content":"..."}
  ],
  "remedies":["Practical remedy 1","Practical remedy 2","Practical remedy 3"]
}
Include 5-6 rich, well-organized sections tailored to ${reportType}.`,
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
