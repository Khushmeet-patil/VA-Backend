import mongoose, { Schema, Document } from 'mongoose';

export interface IImmutableAstro {
    zodiacSign?: string;
    signLord?: string;
    ascendant?: string;
    ascendantLord?: string;
    nakshatra?: string;
    nakshatraPad?: number;
    nakshatraLord?: string;
    varna?: string;
    vashya?: string;
    yoni?: string;
    gan?: string;
    nadi?: string;
    tatva?: string;
    yunja?: string;
    nameAlphabet?: string;
    mulank?: number;
    bhagyank?: number;
    isManglik?: boolean;
    hasKalsarpa?: boolean;
    ayanamsa?: number;
}

// Birth profile interface for storing multiple profiles per user
export interface IBirthProfile {
    _id?: mongoose.Types.ObjectId;
    name: string;
    gender: string;
    dateOfBirth: string;  // ISO date string YYYY-MM-DD
    timeOfBirth: string;  // "10:30 PM" format
    placeOfBirth: string;
    // API Numeric Fields
    day?: number;
    month?: number;
    year?: number;
    hour?: number;
    min?: number;
    lat?: number;
    lon?: number;
    tzone?: number;
    timezone?: string;
    sign?: string;
    birthHash?: string;
    immutableAstro?: IImmutableAstro;
    createdAt: Date;
}

export interface IUser extends Document {
    mobile: string;
    email?: string;
    password?: string;
    name?: string;
    gender?: string;  // User's gender
    dob?: string;
    tob?: string;
    pob?: string;
    // API Numeric Fields
    day?: number;
    month?: number;
    year?: number;
    hour?: number;
    min?: number;
    lat?: number;
    lon?: number;
    tzone?: number;
    timezone?: string;
    profilePhoto?: string;  // R2 URL or base64 (legacy) profile picture
    otp?: string;
    otpExpires?: Date;
    isVerified: boolean;
    role: 'user' | 'admin' | 'astrologer';
    walletBalance: number;
    bonusBalance: number;
    isBlocked: boolean;
    hasUsedFreeTrial: boolean;  // True after user has used their one-time free trial chat
    hasRecharged: boolean;  // True after user has completed their first wallet recharge
    birthProfiles: IBirthProfile[];  // Saved birth profiles for chat intake
    fcmToken?: string;  // Firebase Cloud Messaging token
    fcmTokenUpdatedAt?: Date;  // When FCM token was last updated
    zodiacSign?: string; // User's preferred Zodiac Sign
    birthHash?: string;
    immutableAstro?: IImmutableAstro;
    activeDeviceId?: string;  // Device ID of the currently logged-in device
    facebookId?: string; // Facebook unique ID
    welcomeNotificationSent?: boolean; // True after user has been sent/scheduled welcome notification
    language?: 'en' | 'hi'; // User's selected language
    createdAt: Date;
}

const ImmutableAstroSchema: Schema = new Schema(
    {
        zodiacSign: { type: String },
        signLord: { type: String },
        ascendant: { type: String },
        ascendantLord: { type: String },
        nakshatra: { type: String },
        nakshatraPad: { type: Number },
        nakshatraLord: { type: String },
        varna: { type: String },
        vashya: { type: String },
        yoni: { type: String },
        gan: { type: String },
        nadi: { type: String },
        tatva: { type: String },
        yunja: { type: String },
        nameAlphabet: { type: String },
        mulank: { type: Number },
        bhagyank: { type: Number },
        isManglik: { type: Boolean },
        hasKalsarpa: { type: Boolean },
        ayanamsa: { type: Number },
    },
    { _id: false }
);

const BirthProfileSchema: Schema = new Schema({
    name: { type: String, required: true },
    gender: { type: String, required: true },
    dateOfBirth: { type: String, required: true },
    timeOfBirth: { type: String, required: true },
    placeOfBirth: { type: String, required: true },
    day: { type: Number },
    month: { type: Number },
    year: { type: Number },
    hour: { type: Number },
    min: { type: Number },
    lat: { type: Number },
    lon: { type: Number },
    timezone: { type: String },
    tzone: { type: Number },
    sign: { type: String },
    birthHash: { type: String },
    immutableAstro: { type: ImmutableAstroSchema },
    createdAt: { type: Date, default: Date.now }
});

const UserSchema: Schema = new Schema({
    mobile: { type: String, required: true, unique: true },
    email: { type: String, unique: true, sparse: true }, // Added for Admin/User email login
    password: { type: String }, // Optional now as we use OTP only
    name: { type: String },
    gender: { type: String },
    dob: { type: String },
    tob: { type: String },
    pob: { type: String },
    day: { type: Number },
    month: { type: Number },
    year: { type: Number },
    hour: { type: Number },
    min: { type: Number },
    lat: { type: Number },
    lon: { type: Number },
    timezone: { type: String },
    tzone: { type: Number },
    profilePhoto: { type: String },  // R2 URL or base64 (legacy) profile picture
    otp: { type: String },
    otpExpires: { type: Date },
    isVerified: { type: Boolean, default: false },
    role: { type: String, enum: ['user', 'admin', 'astrologer'], default: 'user' },
    walletBalance: { type: Number, default: 0 },
    bonusBalance: { type: Number, default: 0 },
    isBlocked: { type: Boolean, default: false },
    hasUsedFreeTrial: { type: Boolean, default: false },
    hasRecharged: { type: Boolean, default: false },
    birthProfiles: { type: [BirthProfileSchema], default: [] },
    fcmToken: { type: String, index: true },  // Firebase Cloud Messaging token
    fcmTokenUpdatedAt: { type: Date },  // When FCM token was last updated
    zodiacSign: { type: String }, // User's preferred Zodiac Sign
    birthHash: { type: String },
    immutableAstro: { type: ImmutableAstroSchema },
    activeDeviceId: { type: String },  // Device ID of the currently logged-in device
    facebookId: { type: String, unique: true, sparse: true }, // Facebook unique ID
    welcomeNotificationSent: { type: Boolean, default: false }, // Tracks if greeting was sent
    language: { type: String, enum: ['en', 'hi'], default: 'en' },
}, { timestamps: true });

export default mongoose.model<IUser>('User', UserSchema);
