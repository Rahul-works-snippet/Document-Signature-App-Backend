const mongoose = require('mongoose');

const documentSchema = new mongoose.Schema({
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    fileName: { type: String, required: true },
    originalFilePath: { type: String, required: true },
    signedFilePath: { type: String, default: null },
    status: { type: String, enum: ['draft', 'pending', 'signed'], default: 'draft' },
    createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Document', documentSchema);
