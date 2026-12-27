import axios, { AxiosInstance } from 'axios';
import { geminiConfig } from '../config/gemini';

export interface GeminiJsonOptions {
    prompt: string;
    systemInstruction?: string;
    model?: string;
    temperature?: number;
    maxOutputTokens?: number;
    /** Optional Gemini JSON schema to guarantee exact keys/types and reduce prompt tokens */
    responseSchema?: Record<string, any>;
    /** Disable/minimize thinking tokens for fast (~1s) & cheap responses */
    disableThinking?: boolean;
}

let clientInstance: AxiosInstance | null = null;

/**
 * Lazy singleton Axios client for the Gemini REST API.
 */
const getClient = (): AxiosInstance => {
    if (!clientInstance) {
        clientInstance = axios.create({
            baseURL: geminiConfig.baseUrl,
            timeout: geminiConfig.timeoutMs,
            headers: { 'Content-Type': 'application/json' },
        });
    }
    return clientInstance;
};

/**
 * Sanitize user-supplied strings before interpolating into prompts
 * to prevent prompt injection and limit token bloat.
 */
export const sanitizePromptValue = (value: unknown, maxLen = 120): string => {
    if (value === null || value === undefined) return '';
    return String(value)
        .replace(/[\r\n\t]+/g, ' ')
        .replace(/[`{}<>]/g, '')
        .trim()
        .slice(0, maxLen);
};

/**
 * Safely parse JSON returned by Gemini (handles optional fenced blocks).
 */
const parseJsonSafe = <T>(rawText: string): T => {
    const trimmed = rawText.trim();
    try {
        return JSON.parse(trimmed) as T;
    } catch {
        const cleaned = trimmed
            .replace(/^```(?:json)?\s*/i, '')
            .replace(/\s*```$/, '')
            .trim();
        return JSON.parse(cleaned) as T;
    }
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const isRetryableStatus = (status?: number): boolean =>
    status === 429 || status === 500 || status === 502 || status === 503 || status === 504;

/**
 * Call Gemini and return strictly parsed JSON.
 * Includes retry with exponential backoff, thinkingBudget: 0 for low latency,
 * and automatic model fallback if lite model fails.
 */
export const generateGeminiJson = async <T = any>(options: GeminiJsonOptions): Promise<T> => {
    const apiKey = geminiConfig.apiKey || process.env.GEMINI_API_KEY || '';
    if (!apiKey) {
        throw new Error('GEMINI_API_KEY is not configured in environment variables');
    }

    let activeModel = options.model || geminiConfig.defaultModel;
    const disableThinking = options.disableThinking !== false;

    const buildPayload = (model: string): Record<string, any> => {
        const generationConfig: Record<string, any> = {
            responseMimeType: 'application/json',
        };

        // Gemini 3.5+ ignores custom temperature; only send it for older models
        if (!model.includes('3.')) {
            generationConfig.temperature = options.temperature ?? 0.3;
        }

        if (options.responseSchema) {
            generationConfig.responseSchema = options.responseSchema;
        }

        if (options.maxOutputTokens) {
            generationConfig.maxOutputTokens = options.maxOutputTokens;
        }

        // Minimize thinking tokens for low latency (~1s) and low cost
        if (disableThinking) {
            if (model.includes('3.')) {
                generationConfig.thinkingConfig = { thinkingLevel: 'MINIMAL' };
            } else if (model.includes('2.5')) {
                generationConfig.thinkingConfig = { thinkingBudget: 0 };
            }
        }

        const payload: Record<string, any> = {
            contents: [{ role: 'user', parts: [{ text: options.prompt }] }],
            generationConfig,
        };

        if (options.systemInstruction) {
            payload.systemInstruction = {
                parts: [{ text: options.systemInstruction }],
            };
        }

        return payload;
    };

    const client = getClient();
    let triedFallback = false;

    let lastError: any;
    for (let attempt = 0; attempt <= geminiConfig.maxRetries; attempt++) {
        const url = `/models/${activeModel}:generateContent?key=${encodeURIComponent(apiKey)}`;
        try {
            const response = await client.post(url, buildPayload(activeModel));
            const candidate = response.data?.candidates?.[0];
            const text = candidate?.content?.parts?.map((p: any) => p.text || '').join('') || '';

            if (!text) {
                throw new Error('Gemini returned empty response');
            }

            const usage = response.data?.usageMetadata;
            if (usage) {
                console.log(
                    `[Gemini] model=${activeModel} in=${usage.promptTokenCount ?? 0} out=${usage.candidatesTokenCount ?? 0}`
                );
            }

            return parseJsonSafe<T>(text);
        } catch (err: any) {
            lastError = err;
            const status = err?.response?.status;
            const msg = err?.response?.data?.error?.message || err.message;

            // Automatic one-time fallback if a model override returns 404
            if (status === 404 && !triedFallback && activeModel !== geminiConfig.defaultModel) {
                triedFallback = true;
                console.warn(`[Gemini] Model ${activeModel} returned 404; falling back to ${geminiConfig.defaultModel}`);
                activeModel = geminiConfig.defaultModel;
                attempt--;
                continue;
            }

            if (attempt < geminiConfig.maxRetries && isRetryableStatus(status)) {
                const backoffMs = 400 * Math.pow(2, attempt);
                console.warn(`[Gemini] Transient error (${status}), retrying in ${backoffMs}ms: ${msg}`);
                await sleep(backoffMs);
                continue;
            }

            console.error(`[Gemini] Request failed (model=${activeModel}, status=${status}):`, msg);
            throw new Error(`Gemini AI request failed: ${msg}`);
        }
    }

    throw lastError;
};

export default {
    generateGeminiJson,
    sanitizePromptValue,
};
