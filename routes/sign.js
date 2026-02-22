const express = require('express');
const jwt = require('jsonwebtoken');
const fs = require('fs');
const path = require('path');
const Signature = require('../models/Signature');
const Document = require('../models/Document');
const AuditLog = require('../models/AuditLog');
const generateSignedPdf = require('../utils/generateSignedPdf');

const router = express.Router();

// GET /api/sign/:token — Public: verify token and return document preview info
router.get('/:token', async (req, res) => {
    try {
        const { token } = req.params;
        let decoded;
        try {
            decoded = jwt.verify(token, process.env.JWT_SECRET);
        } catch (err) {
            return res.status(401).json({ message: 'Signing link is invalid or has expired.' });
        }

        const { documentId, signerEmail } = decoded;

        const document = await Document.findById(documentId);
        if (!document) return res.status(404).json({ message: 'Document not found.' });

        if (document.status === 'signed') {
            return res.status(400).json({ message: 'This document has already been signed.' });
        }

        const signatures = await Signature.find({ documentId, signerEmail, status: 'pending' });

        res.status(200).json({
            message: 'Token valid.',
            document: {
                id: document._id,
                fileName: document.fileName,
                status: document.status
            },
            signerEmail,
            signatures
        });
    } catch (err) {
        console.error('Sign GET error:', err);
        res.status(500).json({ message: 'Server error verifying signing link.' });
    }
});

// GET /api/sign/:token/file — Serve the original PDF for preview (public)
router.get('/:token/file', async (req, res) => {
    try {
        const { token } = req.params;
        let decoded;
        try {
            decoded = jwt.verify(token, process.env.JWT_SECRET);
        } catch (err) {
            return res.status(401).json({ message: 'Signing link is invalid or has expired.' });
        }

        const document = await Document.findById(decoded.documentId);
        if (!document) return res.status(404).json({ message: 'Document not found.' });

        const filePath = document.originalFilePath;
        if (!fs.existsSync(filePath)) return res.status(404).json({ message: 'File not found.' });

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `inline; filename="${document.fileName}"`);
        fs.createReadStream(filePath).pipe(res);
    } catch (err) {
        res.status(500).json({ message: 'Server error.' });
    }
});

// POST /api/sign/:token — Submit signature (public)
router.post('/:token', async (req, res) => {
    try {
        const { token } = req.params;
        const { signatureText } = req.body;

        if (!signatureText || !signatureText.trim()) {
            return res.status(400).json({ message: 'Signature text is required.' });
        }

        let decoded;
        try {
            decoded = jwt.verify(token, process.env.JWT_SECRET);
        } catch (err) {
            return res.status(401).json({ message: 'Signing link is invalid or has expired.' });
        }

        const { documentId, signerEmail } = decoded;

        const document = await Document.findById(documentId);
        if (!document) return res.status(404).json({ message: 'Document not found.' });

        if (document.status === 'signed') {
            return res.status(400).json({ message: 'Document has already been signed.' });
        }

        // Find pending signatures for this signer
        const signatures = await Signature.find({ documentId, signerEmail, status: 'pending' });
        if (signatures.length === 0) {
            return res.status(400).json({ message: 'No pending signatures found or already signed.' });
        }

        // Update all matching signatures
        const signerIp = req.ip || req.connection.remoteAddress;
        for (const sig of signatures) {
            sig.status = 'signed';
            sig.signedAt = new Date();
            sig.signatureText = signatureText.trim();
            await sig.save();
        }

        // Log the IP and action
        await AuditLog.create({
            documentId,
            action: 'Document Signed',
            performedBy: signerEmail,
            ipAddress: signerIp,
            timestamp: new Date()
        });

        // Generate signed PDF
        try {
            await generateSignedPdf(documentId);
        } catch (pdfErr) {
            console.error('PDF generation error:', pdfErr);
            // Don't fail the whole request if PDF gen fails — mark doc signed anyway
        }

        res.status(200).json({ message: 'Document signed successfully.' });
    } catch (err) {
        console.error('Sign POST error:', err);
        res.status(500).json({ message: 'Server error processing signature.' });
    }
});

module.exports = router;
