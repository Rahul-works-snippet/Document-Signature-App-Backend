const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
const fs = require('fs');
const path = require('path');
const Signature = require('../models/Signature');
const Document = require('../models/Document');

/**
 * Generates a signed PDF by overlaying signature text on the original PDF.
 * Saves output to uploads/signed-<documentId>.pdf and updates the Document record.
 */
async function generateSignedPdf(documentId) {
    const document = await Document.findById(documentId);
    if (!document) throw new Error('Document not found');

    const originalPdfBytes = fs.readFileSync(document.originalFilePath);
    const pdfDoc = await PDFDocument.load(originalPdfBytes);
    const font = await pdfDoc.embedFont(StandardFonts.HelveticaBoldOblique);

    const signatures = await Signature.find({ documentId, status: 'signed' });
    const pages = pdfDoc.getPages();

    for (const sig of signatures) {
        const pageIndex = (sig.page || 1) - 1;
        const page = pages[pageIndex];
        if (!page) continue;

        const { width: pageWidth, height: pageHeight } = page.getSize();

        // Convert browser coords (top-left origin) to PDF coords (bottom-left origin)
        // sig.x, sig.y, sig.width, sig.height are in pixels relative to the rendered PDF page in the browser
        // We normalize them by dividing by the rendered container size (assumed 800px wide by proportional height)
        const renderedWidth = 800;
        const scale = pageWidth / renderedWidth;

        const pdfX = sig.x * scale;
        // PDF y-origin is bottom-left; browser y-origin is top-left
        const pdfY = pageHeight - (sig.y * scale) - (sig.height * scale);
        const fontSize = Math.max(10, sig.height * scale * 0.5);

        const sigText = sig.signatureText || 'Signed';

        // Draw a light background rectangle
        page.drawRectangle({
            x: pdfX,
            y: pdfY,
            width: sig.width * scale,
            height: sig.height * scale,
            color: rgb(0.95, 0.98, 1),
            borderColor: rgb(0.2, 0.4, 0.8),
            borderWidth: 1
        });

        // Draw the signature text
        page.drawText(sigText, {
            x: pdfX + 4,
            y: pdfY + (sig.height * scale * 0.25),
            size: fontSize,
            font,
            color: rgb(0.1, 0.2, 0.6)
        });

        // Draw "Digitally signed" label
        page.drawText(`Digitally signed · ${new Date(sig.signedAt).toUTCString()}`, {
            x: pdfX + 4,
            y: pdfY + 4,
            size: Math.max(6, fontSize * 0.5),
            font,
            color: rgb(0.4, 0.4, 0.5)
        });
    }

    const signedPdfBytes = await pdfDoc.save();
    const signedFileName = `signed-${documentId}.pdf`;
    const signedFilePath = path.join(__dirname, '../uploads', signedFileName);
    fs.writeFileSync(signedFilePath, signedPdfBytes);

    // Update the document record
    document.signedFilePath = signedFilePath;
    document.status = 'signed';
    await document.save();

    console.log(`✅ Signed PDF saved: ${signedFilePath}`);
    return signedFilePath;
}

module.exports = generateSignedPdf;
