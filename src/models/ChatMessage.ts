import mongoose, { Schema, Document } from 'mongoose';

/**
 * ChatMessage Model
 * Stores individual messages within a chat session.
 * All messages are persisted to MongoDB for history.
 */
export interface IChatMessage extends Document {
    sessionId: string;                  // Reference to ChatSession.sessionId
    senderId: mongoose.Types.ObjectId;  // User or Astrologer ID
    senderType: 'user' | 'astrologer';
    text: string;
    type: 'text' | 'image' | 'file' | 'profile_request' | 'profile_data';
    fileUrl?: string;
    fileName?: string;
    fileSize?: number;
    status: 'pending' | 'sent' | 'delivered' | 'read';
    replyToId?: mongoose.Types.ObjectId;
    /** Client-generated idempotency key: a retried send can never create a second message */
    clientMsgId?: string;
    timestamp: Date;
    createdAt: Date;
}

const ChatMessageSchema: Schema = new Schema({
    sessionId: {
        type: String,
        required: true,
        index: true
    },
    senderId: {
        type: Schema.Types.ObjectId,
        required: true
    },
    senderType: {
        type: String,
        enum: ['user', 'astrologer'],
        required: true
    },
    text: {
        type: String,
        required: false, // Optional if it's just media
        maxlength: 2000
    },
    type: {
        type: String,
        enum: ['text', 'image', 'file', 'profile_request', 'profile_data'],
        default: 'text'
    },
    fileUrl: { type: String },
    fileName: { type: String },
    fileSize: { type: Number },
    status: {
        type: String,
        enum: ['pending', 'sent', 'delivered', 'read'],
        default: 'sent'
    },
    replyToId: {
        type: Schema.Types.ObjectId,
        ref: 'ChatMessage'
    },
    clientMsgId: { type: String },
    timestamp: {
        type: Date,
        default: Date.now
    }
}, { timestamps: true });

// Idempotency: the same client message id from the same sender in a session is stored once.
// Partial index so historic messages (no clientMsgId) are unaffected.
ChatMessageSchema.index(
    { sessionId: 1, senderId: 1, clientMsgId: 1 },
    { unique: true, partialFilterExpression: { clientMsgId: { $type: 'string' } } }
);

// Index for fetching chat history efficiently
ChatMessageSchema.index({ sessionId: 1, timestamp: 1 });
ChatMessageSchema.index({ sessionId: 1, timestamp: -1 });

export default mongoose.model<IChatMessage>('ChatMessage', ChatMessageSchema);
