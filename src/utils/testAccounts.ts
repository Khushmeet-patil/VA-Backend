import User from '../models/User';

/**
 * Demo / App Review numbers (user app):
 *  - fixed OTP 1234, no single-device lock
 *  - payments go through Razorpay TEST mode (see utils/razorpayClient.ts)
 *
 * 1234567890 is the App Store review account (not a valid Indian mobile, so it can't belong to anyone).
 * Never add an admin account's number here: OTP login must not be possible for admins.
 */
export const TEST_LOGIN_NUMBERS = ['7990358824', '1234567890', '9374742346', '8957751054'];

export const isTestMobile = (mobile?: string | null): boolean =>
    !!mobile && TEST_LOGIN_NUMBERS.includes(mobile);

export const isTestUser = async (userId?: string | null): Promise<boolean> => {
    if (!userId) return false;
    const user = await User.findById(userId).select('mobile').lean();
    return isTestMobile((user as any)?.mobile);
};
