const express = require('express');
const jwt = require('jsonwebtoken');
const Signature = require('../models/Signature');
const Document = require('../models/Document');
const AuditLog = require('../models/AuditLog');
const authMiddleware = require('../middleware/auth');

const router = express.Router();

// POST /api/signatures — Add signature field to document (Protected)
router.post('/', authMiddleware, async (req, res) => {
    try {
        const { documentId, page, x, y, width, height, signerEmail } = req.body;

        if (!documentId || !signerEmail || page == null || x == null || y == null || !width || !height) {
            return res.status(400).json({ message: 'All signature fields are required.' });
        }

        // Verify document belongs to user
        const document = await Document.findOne({ _id: documentId, ownerId: req.user._id });
        if (!document) return res.status(404).json({ message: 'Document not found.' });

        // Prevent adding signature to already-signed document
        if (document.status === 'signed') {
            return res.status(400).json({ message: 'Cannot add signature fields to a signed document.' });
        }

        const signature = new Signature({ documentId, signerEmail, page, x, y, width, height });
        await signature.save();

        // Update document status to pending
        document.status = 'pending';
        await document.save();

        await AuditLog.create({
            documentId,
            action: 'Signature Field Added',
            performedBy: req.user.email,
            ipAddress: req.ip,
            timestamp: new Date()
        });

        res.status(201).json({ message: 'Signature field added.', signature });
    } catch (err) {
        console.error('Signature error:', err);
        res.status(500).json({ message: 'Server error adding signature field.' });
    }
});

// GET /api/signatures/:documentId — Get signatures for a document (Protected)
router.get('/:documentId', authMiddleware, async (req, res) => {
    try {
        const document = await Document.findOne({ _id: req.params.documentId, ownerId: req.user._id });
        if (!document) return res.status(404).json({ message: 'Document not found.' });

        const signatures = await Signature.find({ documentId: req.params.documentId });
        res.status(200).json({ signatures });
    } catch (err) {
        res.status(500).json({ message: 'Server error.' });
    }
});

// POST /api/signatures/link — Generate signing link (Protected)
router.post('/link', authMiddleware, async (req, res) => {
    try {
        const { documentId } = req.body;

        const document = await Document.findOne({ _id: documentId, ownerId: req.user._id });
        if (!document) return res.status(404).json({ message: 'Document not found.' });

        if (document.status === 'signed') {
            return res.status(400).json({ message: 'Document is already signed.' });
        }
        if (document.status === 'draft') {
            return res.status(400).json({ message: 'Add a signature field before generating a link.' });
        }

        // Get pending signatures to find signer emails
        const pendingSignatures = await Signature.find({ documentId, status: 'pending' });
        if (pendingSignatures.length === 0) {
            return res.status(400).json({ message: 'No pending signatures found for this document.' });
        }

        const signerEmail = pendingSignatures[0].signerEmail;

        const token = jwt.sign(
            { documentId, signerEmail },
            process.env.JWT_SECRET,
            { expiresIn: '24h' }
        );

        const signingLink = `/sign/${token}`;
        res.status(200).json({ message: 'Signing link generated.', signingLink, token });
    } catch (err) {
        console.error('Generate link error:', err);
        res.status(500).json({ message: 'Server error generating signing link.' });
    }
});

module.exports = router;
