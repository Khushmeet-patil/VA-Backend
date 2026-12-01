import mongoose, { Schema, Document } from 'mongoose';

/**
 * Pending iOS In-App Purchase gift.
 *
 * The iOS equivalent of a Razorpay order: created before the App Store sheet opens.
 * Its _id (a UUID) is passed to StoreKit as `appAccountToken`, so Apple signs it into
 * the transaction. When the signed transaction comes back we can recover who sent which
 * gift to whom, even if the app was killed before the verify call finished.
 */
export interface IGiftPaymentIntent extends Document<string> {
    _id: string;              // UUID v4 == StoreKit appAccountToken
    user: mongoose.Types.ObjectId;
    astrologer: mongoose.Types.ObjectId;
    giftItem: mongoose.Types.ObjectId;
    sessionId?: string;
    productId: string;
    status: 'pending' | 'completed';
    transactionId?: string;
    createdAt: Date;
    updatedAt: Date;
}

const GiftPaymentIntentSchema: Schema = new Schema({
    _id: { type: String, required: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    astrologer: { type: Schema.Types.ObjectId, ref: 'Astrologer', required: true },
    giftItem: { type: Schema.Types.ObjectId, ref: 'GiftItem', required: true },
    sessionId: { type: String },
    productId: { type: String, required: true },
    status: { type: String, enum: ['pending', 'completed'], default: 'pending' },
    transactionId: { type: String },
}, { timestamps: true });

export default mongoose.model<IGiftPaymentIntent>('GiftPaymentIntent', GiftPaymentIntentSchema);
