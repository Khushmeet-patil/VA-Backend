import Razorpay from 'razorpay';
import crypto from 'crypto';
import { isTestUser } from './testAccounts';

/**
 * Razorpay live/test switching.
 *
 * Test accounts (utils/testAccounts.ts) pay through Razorpay TEST mode, so App Review and
 * internal testers can use test cards/UPI without real money. Everyone else uses LIVE keys.
 * The app needs no change: every order response already returns the key_id the checkout must use.
 *
 * Env vars:
 *   RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET                 live keys (existing)
 *   RAZORPAY_TEST_KEY_ID / RAZORPAY_TEST_KEY_SECRET       test keys (rzp_test_...)
 *   RAZORPAY_WEBHOOK_SECRET                               live webhook secret (existing)
 *   RAZORPAY_TEST_WEBHOOK_SECRET                          optional: test-mode webhook secret
 * If the test keys are not set, test accounts fall back to live keys.
 */

export type RazorpayMode = 'live' | 'test';

const TEST_KEY_ID = process.env.RAZORPAY_TEST_KEY_ID || '';
const TEST_KEY_SECRET = process.env.RAZORPAY_TEST_KEY_SECRET || '';

export const isRazorpayTestModeConfigured = () => !!(TEST_KEY_ID && TEST_KEY_SECRET);

export const getRazorpayKeys = (mode: RazorpayMode) =>
    mode === 'test'
        ? { keyId: TEST_KEY_ID, keySecret: TEST_KEY_SECRET }
        : { keyId: process.env.RAZORPAY_KEY_ID || '', keySecret: process.env.RAZORPAY_KEY_SECRET || '' };

const clients: Partial<Record<RazorpayMode, Razorpay>> = {};

export const getRazorpay = (mode: RazorpayMode): Razorpay => {
    if (!clients[mode]) {
        const { keyId, keySecret } = getRazorpayKeys(mode);
        clients[mode] = new Razorpay({ key_id: keyId, key_secret: keySecret });
    }
    return clients[mode]!;
};

let warned = false;

/** 'test' for demo/App Review accounts when test keys are configured, otherwise 'live'. */
export const getRazorpayModeForUser = async (userId?: string | null): Promise<RazorpayMode> => {
    if (!(await isTestUser(userId))) return 'live';
    if (!isRazorpayTestModeConfigured()) {
        if (!warned) {
            console.warn('[Razorpay] Test account is paying but RAZORPAY_TEST_KEY_ID/SECRET are not set — using LIVE keys.');
            warned = true;
        }
        return 'live';
    }
    return 'test';
};

/** Checks the checkout signature (order_id|payment_id) with the secret of the given mode. */
export const verifyRazorpaySignature = (
    mode: RazorpayMode,
    orderId: string,
    paymentId: string,
    signature: string
): boolean => {
    const { keySecret } = getRazorpayKeys(mode);
    if (!keySecret || !signature) return false;
    const expected = crypto.createHmac('sha256', keySecret).update(`${orderId}|${paymentId}`).digest('hex');
    const a = Buffer.from(expected);
    const b = Buffer.from(String(signature));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
};

/**
 * Identifies which Razorpay account sent a webhook. Returns null if the signature
 * matches neither the live nor the test webhook secret.
 */
export const getWebhookMode = (rawBody: Buffer, signature: string): RazorpayMode | null => {
    const candidates: [RazorpayMode, string | undefined][] = [
        ['live', process.env.RAZORPAY_WEBHOOK_SECRET],
        ['test', process.env.RAZORPAY_TEST_WEBHOOK_SECRET],
    ];
    for (const [mode, secret] of candidates) {
        if (!secret) continue;
        const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
        if (expected.length === signature.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature))) {
            return mode;
        }
    }
    return null;
};
