import mongoose, { Schema, Document } from 'mongoose';

/**
 * MongoDB TTL fallback cache for astrology & Gemini responses.
 * Used ONLY when Redis is unavailable or returns an error, so restarts
 * never trigger redundant Gemini API calls or cost spikes.
 */
export interface IAstroCache extends Document {
    key: string;
    value: any;
    expireAt: Date;
    createdAt: Date;
}

const AstroCacheSchema: Schema = new Schema(
    {
        key: { type: String, required: true, unique: true, index: true },
        value: { type: Schema.Types.Mixed, required: true },
        expireAt: { type: Date, required: true },
    },
    { timestamps: { createdAt: true, updatedAt: false } }
);

// Automatic deletion by MongoDB background TTL monitor when expireAt passes
AstroCacheSchema.index({ expireAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model<IAstroCache>('AstroCache', AstroCacheSchema);
