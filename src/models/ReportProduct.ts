import mongoose, { Schema, Document } from 'mongoose';

export type ReportFormType = 'single' | 'couple' | 'numerology';

export interface ITargetPageRange {
    min: number;
    max: number;
}

export interface IReportProduct extends Document {
    slug: string;
    title: string;
    category: string;
    description: string;
    pricePaise: number;
    /** Original (struck-through) price in paise. 0 / unset = no discount is shown. */
    mrpPaise?: number;
    targetPageRange: ITargetPageRange;
    formType: ReportFormType;
    coverAssetKey: string;
    /** Optional admin-uploaded cover (R2 URL). Overrides the bundled artwork in the app. */
    coverImageUrl?: string;
    isActive: boolean;
    sortOrder: number;
    createdAt: Date;
    updatedAt: Date;
}

const TargetPageRangeSchema = new Schema<ITargetPageRange>(
    {
        min: { type: Number, required: true, min: 1 },
        max: {
            type: Number,
            required: true,
            min: 1,
            validate: {
                validator: function (this: ITargetPageRange, value: number) {
                    return value >= this.min;
                },
                message: 'targetPageRange.max must be greater than or equal to targetPageRange.min',
            },
        },
    },
    { _id: false }
);

const ReportProductSchema = new Schema<IReportProduct>(
    {
        slug: {
            type: String,
            required: true,
            unique: true,
            trim: true,
            lowercase: true,
        },
        title: {
            type: String,
            required: true,
            trim: true,
        },
        category: {
            type: String,
            required: true,
            trim: true,
            index: true,
        },
        description: {
            type: String,
            required: true,
            trim: true,
        },
        pricePaise: {
            type: Number,
            required: true,
            min: 0,
            validate: {
                validator: Number.isInteger,
                message: 'pricePaise must be an integer amount in INR paise',
            },
        },
        mrpPaise: {
            type: Number,
            min: 0,
            default: 0,
            validate: {
                validator: Number.isInteger,
                message: 'mrpPaise must be an integer amount in INR paise',
            },
        },
        targetPageRange: {
            type: TargetPageRangeSchema,
            required: true,
        },
        formType: {
            type: String,
            enum: ['single', 'couple', 'numerology'],
            required: true,
        },
        coverAssetKey: {
            type: String,
            required: true,
            trim: true,
        },
        coverImageUrl: {
            type: String,
            trim: true,
            default: '',
        },
        isActive: {
            type: Boolean,
            default: true,
            index: true,
        },
        sortOrder: {
            type: Number,
            default: 0,
        },
    },
    { timestamps: true }
);

ReportProductSchema.index({ isActive: 1, category: 1, sortOrder: 1 });

export default mongoose.model<IReportProduct>('ReportProduct', ReportProductSchema);
