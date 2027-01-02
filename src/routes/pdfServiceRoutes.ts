import express from 'express';
import { authMiddleware, adminMiddleware } from '../middleware/auth';
import { createPdfOrder, verifyPdfPayment, getPdfOrders, downloadPdfFile, manualResolvePdfOrder, trackReportsFormOpen, deletePdfOrder, viewReportFromDb, getMyReports } from '../controllers/pdfServiceController';

const router = express.Router();

// User routes (Authenticated)
router.post('/create-order', authMiddleware, createPdfOrder);
router.post('/verify-payment', authMiddleware, verifyPdfPayment);
router.get('/my-reports', authMiddleware, getMyReports);
router.post('/track-open', authMiddleware, trackReportsFormOpen);

// Public route to trigger browser file download via attachment headers
router.get('/download-file', downloadPdfFile);

// Public route to view/download DB-stored report text (add ?format=pdf for on-the-fly PDF)
router.get('/view/:id', viewReportFromDb);

// Admin routes (Admin Authenticated)
router.get('/orders', authMiddleware, adminMiddleware, getPdfOrders);
router.post('/resolve-pending/:id', authMiddleware, adminMiddleware, manualResolvePdfOrder);
router.delete('/orders/:id', authMiddleware, adminMiddleware, deletePdfOrder);

export default router;
