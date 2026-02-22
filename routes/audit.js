const express = require('express');
const AuditLog = require('../models/AuditLog');
const Document = require('../models/Document');
const authMiddleware = require('../middleware/auth');

const router = express.Router();

// GET /api/audit/:documentId — Protected, owner-only
router.get('/:documentId', authMiddleware, async (req, res) => {
    try {
        // Verify the requester owns the document
        const document = await Document.findOne({ _id: req.params.documentId, ownerId: req.user._id });
        if (!document) {
            return res.status(404).json({ message: 'Document not found or access denied.' });
        }

        const logs = await AuditLog.find({ documentId: req.params.documentId }).sort({ timestamp: 1 });
        res.status(200).json({ logs });
    } catch (err) {
        console.error('Audit log error:', err);
        res.status(500).json({ message: 'Server error fetching audit logs.' });
    }
});

module.exports = router;
