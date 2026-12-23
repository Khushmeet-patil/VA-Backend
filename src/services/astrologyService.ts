import { computeAstroDetails, computeImmutableAstro, BirthInput } from './vedicMathEngine';

/**
 * Astrology service powered by the local deterministic Vedic math engine.
 * Zero external Astrology API calls and zero Gemini tokens consumed.
 */
export const getAstroDetails = async (input: BirthInput) => {
    return computeAstroDetails(input);
};

export const getImmutableAstro = (input: BirthInput) => {
    return computeImmutableAstro(input);
};

export default {
    getAstroDetails,
    getImmutableAstro,
};
