const mongoose = require('mongoose');

const signatureSchema = new mongoose.Schema({
    documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', required: true },
    signerEmail: { type: String, required: true, lowercase: true, trim: true },
    page: { type: Number, required: true, default: 1 },
    x: { type: Number, required: true },
    y: { type: Number, required: true },
    width: { type: Number, required: true },
    height: { type: Number, required: true },
    signatureText: { type: String, default: null },
    status: { type: String, enum: ['pending', 'signed'], default: 'pending' },
    signedAt: { type: Date, default: null }
});

module.exports = mongoose.model('Signature', signatureSchema);
