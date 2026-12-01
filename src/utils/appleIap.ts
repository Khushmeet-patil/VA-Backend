import fs from 'fs';
import path from 'path';
import {
    SignedDataVerifier,
    Environment,
    JWSTransactionDecodedPayload,
} from '@apple/app-store-server-library';

/**
 * Verification of StoreKit 2 signed transactions (JWS) for iOS In-App Purchases.
 *
 * Env vars:
 *   APPLE_BUNDLE_ID     iOS bundle id (default: com.vedicastro.vedicpatel)
 *   APPLE_APP_APPLE_ID  Numeric App Store app id (App Store Connect → App Information → Apple ID).
 *                       Required to accept Production transactions.
 *   APPLE_ROOT_CERTS_DIR Optional override for the directory holding Apple root .cer files.
 */

const BUNDLE_ID = process.env.APPLE_BUNDLE_ID || 'com.vedicastro.vedicpatel';
const APP_APPLE_ID = process.env.APPLE_APP_APPLE_ID ? Number(process.env.APPLE_APP_APPLE_ID) : undefined;

/** App Store product ID for a gift item. Must exist as a Consumable in App Store Connect. */
export const getIosProductId = (giftItem: { iosProductId?: string; amount: number }): string =>
    (giftItem.iosProductId && giftItem.iosProductId.trim()) || `gift_${giftItem.amount}`;

let verifiers: { production?: SignedDataVerifier; sandbox: SignedDataVerifier } | null = null;

const loadRootCertificates = (): Buffer[] => {
    // Works from both src/ (ts-node) and dist/ (compiled), since both sit one level below the repo root.
    const dir = process.env.APPLE_ROOT_CERTS_DIR || path.resolve(__dirname, '../../certs/apple');
    const certs = fs.readdirSync(dir)
        .filter(f => f.endsWith('.cer'))
        .map(f => fs.readFileSync(path.join(dir, f)));
    if (certs.length === 0) throw new Error(`No Apple root certificates found in ${dir}`);
    return certs;
};

const getVerifiers = () => {
    if (!verifiers) {
        const roots = loadRootCertificates();
        verifiers = {
            production: APP_APPLE_ID
                ? new SignedDataVerifier(roots, true, Environment.PRODUCTION, BUNDLE_ID, APP_APPLE_ID)
                : undefined,
            sandbox: new SignedDataVerifier(roots, true, Environment.SANDBOX, BUNDLE_ID),
        };
        if (!APP_APPLE_ID) {
            console.warn('[AppleIAP] APPLE_APP_APPLE_ID not set — only Sandbox/TestFlight transactions will be accepted.');
        }
    }
    return verifiers;
};

/**
 * Verifies the JWS signature chain (up to Apple's root CA), bundle id and environment,
 * and returns the decoded transaction. Tries Production first, then Sandbox
 * (App Review and TestFlight purchases are always Sandbox).
 */
export const verifySignedTransaction = async (signedTransaction: string): Promise<JWSTransactionDecodedPayload> => {
    const { production, sandbox } = getVerifiers();
    let lastError: unknown;
    for (const verifier of [production, sandbox]) {
        if (!verifier) continue;
        try {
            return await verifier.verifyAndDecodeTransaction(signedTransaction);
        } catch (e) {
            lastError = e;
        }
    }
    throw lastError instanceof Error ? lastError : new Error('Apple transaction verification failed');
};
