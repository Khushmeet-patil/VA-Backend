import express from 'express';
import { getReportCatalog, getReportBySlug } from '../controllers/reportCatalogController';

const router = express.Router();

// Public catalog endpoints
router.get('/catalog', getReportCatalog);
router.get('/catalog/:slug', getReportBySlug);

export default router;
