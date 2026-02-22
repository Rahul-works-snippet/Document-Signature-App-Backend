const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const Document = require('../models/Document');
const AuditLog = require('../models/AuditLog');
const authMiddleware = require('../middleware/auth');

const router = express.Router();

// Configure multer storage
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        const uploadDir = path.join(__dirname, '../uploads');
        if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
        cb(null, uniqueSuffix + '-' + file.originalname.replace(/\s+/g, '_'));
    }
});

const fileFilter = (req, file, cb) => {
    if (file.mimetype === 'application/pdf') {
        cb(null, true);
    } else {
        cb(new Error('Only PDF files are allowed.'), false);
    }
};

const upload = multer({ storage, fileFilter, limits: { fileSize: 20 * 1024 * 1024 } }); // 20MB max

// POST /api/docs/upload — Protected
router.post('/upload', authMiddleware, upload.single('pdf'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ message: 'No PDF file uploaded.' });
        }

        const document = new Document({
            ownerId: req.user._id,
            fileName: req.file.originalname,
            originalFilePath: req.file.path,
            status: 'draft'
        });
        await document.save();

        await AuditLog.create({
            documentId: document._id,
            action: 'Document Uploaded',
            performedBy: req.user.email,
            ipAddress: req.ip,
            timestamp: new Date()
        });

        res.status(201).json({ message: 'Document uploaded successfully.', document });
    } catch (err) {
        console.error('Upload error:', err);
        if (err.message === 'Only PDF files are allowed.') {
            return res.status(400).json({ message: err.message });
        }
        res.status(500).json({ message: 'Server error during upload.' });
    }
});

// GET /api/docs — Protected: return owner's documents
router.get('/', authMiddleware, async (req, res) => {
    try {
        const documents = await Document.find({ ownerId: req.user._id }).sort({ createdAt: -1 });
        res.status(200).json({ documents });
    } catch (err) {
        console.error('Fetch docs error:', err);
        res.status(500).json({ message: 'Server error fetching documents.' });
    }
});

// GET /api/docs/:id — Protected: get single document
router.get('/:id', authMiddleware, async (req, res) => {
    try {
        const document = await Document.findOne({ _id: req.params.id, ownerId: req.user._id });
        if (!document) return res.status(404).json({ message: 'Document not found.' });
        res.status(200).json({ document });
    } catch (err) {
        res.status(500).json({ message: 'Server error.' });
    }
});

// GET /api/docs/file/:id — Serve the PDF file (protected)
router.get('/file/:id', authMiddleware, async (req, res) => {
    try {
        const document = await Document.findOne({ _id: req.params.id, ownerId: req.user._id });
        if (!document) return res.status(404).json({ message: 'Document not found.' });

        const filePath = document.signedFilePath || document.originalFilePath;
        if (!fs.existsSync(filePath)) return res.status(404).json({ message: 'File not found on disk.' });

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `inline; filename="${document.fileName}"`);
        fs.createReadStream(filePath).pipe(res);
    } catch (err) {
        res.status(500).json({ message: 'Server error.' });
    }
});

module.exports = router;
