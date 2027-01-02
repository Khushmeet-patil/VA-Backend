import { Request, Response } from 'express';
import mongoose from 'mongoose';
import ReportProduct from '../models/ReportProduct';
import KundliPdfRequest from '../models/KundliPdfRequest';
import { uploadBase64ToR2, deleteFromR2, getKeyFromUrl } from '../services/r2Service';

/**
 * Admin management of the report catalog (the PDF reports sold in the app's Reports tab)
 * and a read-only view of report orders.
 *
 * Mounted under /api/admin/reports (authMiddleware + adminMiddleware are applied by adminRoutes).
 */

const FORM_TYPES = ['single', 'couple', 'numerology'];

const slugify = (value: string) =>
    value
        .toString()
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');

/** Accepts rupees (price) or paise (pricePaise) from the admin UI and returns integer paise. */
const resolvePricePaise = (body: any): number | undefined => {
    if (body.pricePaise !== undefined && body.pricePaise !== null && body.pricePaise !== '') {
        const v = Number(body.pricePaise);
        return Number.isFinite(v) ? Math.round(v) : NaN;
    }
    if (body.price !== undefined && body.price !== null && body.price !== '') {
        const v = Number(body.price);
        return Number.isFinite(v) ? Math.round(v * 100) : NaN;
    }
    return undefined;
};

/** Original price (MRP). Accepts rupees (mrp) or paise (mrpPaise); empty / 0 clears it. */
const resolveMrpPaise = (body: any): number | undefined => {
    const raw = body.mrpPaise !== undefined ? body.mrpPaise : body.mrp !== undefined ? body.mrp * 100 : undefined;
    if (raw === undefined) return undefined;
    if (raw === null || raw === '') return 0;
    const v = Number(raw);
    return Number.isFinite(v) ? Math.round(v) : NaN;
};

const resolvePageRange = (body: any): { min: number; max: number } | undefined => {
    const range = body.targetPageRange;
    const min = range?.min ?? body.pageMin;
    const max = range?.max ?? body.pageMax;
    if (min === undefined && max === undefined) return undefined;
    return { min: Number(min), max: Number(max) };
};

const isValidRange = (r: { min: number; max: number }) =>
    Number.isFinite(r.min) && Number.isFinite(r.max) && r.min >= 1 && r.max >= r.min;

// GET /api/admin/reports  — every report, including inactive ones
export const adminGetReports = async (req: Request, res: Response) => {
    try {
        const filter: Record<string, any> = {};
        if (typeof req.query.category === 'string' && req.query.category.trim()) {
            filter.category = req.query.category.trim();
        }
        if (req.query.isActive === 'true') filter.isActive = true;
        if (req.query.isActive === 'false') filter.isActive = false;
        if (typeof req.query.search === 'string' && req.query.search.trim()) {
            const rx = new RegExp(req.query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
            filter.$or = [{ title: rx }, { slug: rx }, { category: rx }];
        }

        const reports = await ReportProduct.find(filter).sort({ sortOrder: 1, title: 1 }).lean();
        const categories = await ReportProduct.distinct('category');
        res.json({ success: true, count: reports.length, categories, data: reports });
    } catch (error: any) {
        console.error('[AdminReports] list error:', error);
        res.status(500).json({ success: false, message: 'Failed to load reports' });
    }
};

// GET /api/admin/reports/:id
export const adminGetReport = async (req: Request, res: Response) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid report id' });
        }
        const report = await ReportProduct.findById(req.params.id).lean();
        if (!report) return res.status(404).json({ success: false, message: 'Report not found' });
        res.json({ success: true, data: report });
    } catch (error: any) {
        console.error('[AdminReports] get error:', error);
        res.status(500).json({ success: false, message: 'Failed to load report' });
    }
};

// POST /api/admin/reports
export const adminCreateReport = async (req: Request, res: Response) => {
    try {
        const body = req.body || {};
        const title = typeof body.title === 'string' ? body.title.trim() : '';
        const category = typeof body.category === 'string' ? body.category.trim() : '';
        const description = typeof body.description === 'string' ? body.description.trim() : '';
        const slug = slugify(body.slug || title);
        const pricePaise = resolvePricePaise(body);
        const mrpPaise = resolveMrpPaise(body) ?? 0;
        const pageRange = resolvePageRange(body) ?? { min: 20, max: 30 };
        const formType = body.formType || 'single';

        if (!title || !category || !description || !slug) {
            return res.status(400).json({ success: false, message: 'title, category and description are required' });
        }
        if (pricePaise === undefined || !Number.isInteger(pricePaise) || pricePaise < 0) {
            return res.status(400).json({ success: false, message: 'A valid price is required' });
        }
        if (!Number.isInteger(mrpPaise) || mrpPaise < 0 || (mrpPaise > 0 && mrpPaise < pricePaise)) {
            return res.status(400).json({ success: false, message: 'Original price must be empty or not lower than the selling price' });
        }
        if (!isValidRange(pageRange)) {
            return res.status(400).json({ success: false, message: 'Invalid page range' });
        }
        if (!FORM_TYPES.includes(formType)) {
            return res.status(400).json({ success: false, message: `formType must be one of ${FORM_TYPES.join(', ')}` });
        }
        if (await ReportProduct.exists({ slug })) {
            return res.status(409).json({ success: false, message: `A report with slug "${slug}" already exists` });
        }

        let coverImageUrl = typeof body.coverImageUrl === 'string' ? body.coverImageUrl.trim() : '';
        if (body.coverImageBase64) {
            const uploaded = await uploadBase64ToR2(body.coverImageBase64, 'reports', `report-${slug}-${Date.now()}`);
            if (!uploaded) {
                return res.status(500).json({ success: false, message: 'Failed to upload cover image' });
            }
            coverImageUrl = uploaded;
        }

        const lastSort = await ReportProduct.findOne().sort({ sortOrder: -1 }).select('sortOrder').lean();

        const report = await ReportProduct.create({
            slug,
            title,
            category,
            description,
            pricePaise,
            mrpPaise,
            targetPageRange: pageRange,
            formType,
            coverAssetKey: body.coverAssetKey?.toString().trim() || `reports/${slug}/cover`,
            coverImageUrl,
            isActive: body.isActive !== undefined ? !!body.isActive : true,
            sortOrder: Number.isFinite(Number(body.sortOrder)) ? Number(body.sortOrder) : (lastSort?.sortOrder ?? 0) + 1,
        });

        res.status(201).json({ success: true, message: 'Report created', data: report });
    } catch (error: any) {
        console.error('[AdminReports] create error:', error);
        if (error?.name === 'ValidationError') {
            return res.status(400).json({ success: false, message: error.message });
        }
        res.status(500).json({ success: false, message: 'Failed to create report' });
    }
};

// PUT /api/admin/reports/:id
export const adminUpdateReport = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ success: false, message: 'Invalid report id' });
        }
        const report = await ReportProduct.findById(id);
        if (!report) return res.status(404).json({ success: false, message: 'Report not found' });

        const body = req.body || {};

        if (body.title !== undefined) {
            const t = String(body.title).trim();
            if (!t) return res.status(400).json({ success: false, message: 'title cannot be empty' });
            report.title = t;
        }
        if (body.category !== undefined) {
            const c = String(body.category).trim();
            if (!c) return res.status(400).json({ success: false, message: 'category cannot be empty' });
            report.category = c;
        }
        if (body.description !== undefined) {
            const d = String(body.description).trim();
            if (!d) return res.status(400).json({ success: false, message: 'description cannot be empty' });
            report.description = d;
        }
        if (body.slug !== undefined) {
            const newSlug = slugify(body.slug);
            if (!newSlug) return res.status(400).json({ success: false, message: 'Invalid slug' });
            if (newSlug !== report.slug) {
                if (await ReportProduct.exists({ slug: newSlug, _id: { $ne: report._id } })) {
                    return res.status(409).json({ success: false, message: `A report with slug "${newSlug}" already exists` });
                }
                report.slug = newSlug;
            }
        }

        const pricePaise = resolvePricePaise(body);
        if (pricePaise !== undefined) {
            if (!Number.isInteger(pricePaise) || pricePaise < 0) {
                return res.status(400).json({ success: false, message: 'Invalid price' });
            }
            report.pricePaise = pricePaise;
        }

        const mrpPaise = resolveMrpPaise(body);
        if (mrpPaise !== undefined) {
            if (!Number.isInteger(mrpPaise) || mrpPaise < 0) {
                return res.status(400).json({ success: false, message: 'Invalid original price' });
            }
            report.mrpPaise = mrpPaise;
        }
        if ((report.mrpPaise ?? 0) > 0 && (report.mrpPaise as number) < report.pricePaise) {
            return res.status(400).json({ success: false, message: 'Original price cannot be lower than the selling price' });
        }

        const pageRange = resolvePageRange(body);
        if (pageRange) {
            if (!isValidRange(pageRange)) {
                return res.status(400).json({ success: false, message: 'Invalid page range' });
            }
            report.targetPageRange = pageRange;
        }

        if (body.formType !== undefined) {
            if (!FORM_TYPES.includes(body.formType)) {
                return res.status(400).json({ success: false, message: `formType must be one of ${FORM_TYPES.join(', ')}` });
            }
            report.formType = body.formType;
        }
        if (body.coverAssetKey !== undefined && String(body.coverAssetKey).trim()) {
            report.coverAssetKey = String(body.coverAssetKey).trim();
        }
        if (body.isActive !== undefined) report.isActive = !!body.isActive;
        if (body.sortOrder !== undefined && Number.isFinite(Number(body.sortOrder))) {
            report.sortOrder = Number(body.sortOrder);
        }

        // Cover image: new upload, explicit URL, or removal ("" / null)
        if (body.coverImageBase64) {
            const uploaded = await uploadBase64ToR2(body.coverImageBase64, 'reports', `report-${report.slug}-${Date.now()}`);
            if (!uploaded) {
                return res.status(500).json({ success: false, message: 'Failed to upload cover image' });
            }
            const oldKey = report.coverImageUrl ? getKeyFromUrl(report.coverImageUrl) : null;
            if (oldKey) await deleteFromR2(oldKey).catch(() => undefined);
            report.coverImageUrl = uploaded;
        } else if (body.coverImageUrl !== undefined) {
            const next = body.coverImageUrl ? String(body.coverImageUrl).trim() : '';
            if (!next && report.coverImageUrl) {
                const oldKey = getKeyFromUrl(report.coverImageUrl);
                if (oldKey) await deleteFromR2(oldKey).catch(() => undefined);
            }
            report.coverImageUrl = next;
        }

        await report.save();
        res.json({ success: true, message: 'Report updated', data: report });
    } catch (error: any) {
        console.error('[AdminReports] update error:', error);
        if (error?.name === 'ValidationError') {
            return res.status(400).json({ success: false, message: error.message });
        }
        res.status(500).json({ success: false, message: 'Failed to update report' });
    }
};

// PATCH /api/admin/reports/:id/toggle — show / hide in the app
export const adminToggleReport = async (req: Request, res: Response) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid report id' });
        }
        const report = await ReportProduct.findById(req.params.id);
        if (!report) return res.status(404).json({ success: false, message: 'Report not found' });
        report.isActive = req.body?.isActive !== undefined ? !!req.body.isActive : !report.isActive;
        await report.save();
        res.json({ success: true, message: report.isActive ? 'Report is now visible' : 'Report hidden', data: report });
    } catch (error: any) {
        console.error('[AdminReports] toggle error:', error);
        res.status(500).json({ success: false, message: 'Failed to update report' });
    }
};

// PUT /api/admin/reports/reorder  body: { order: [id, id, ...] }
export const adminReorderReports = async (req: Request, res: Response) => {
    try {
        const order = req.body?.order;
        if (!Array.isArray(order) || order.some((id: any) => !mongoose.Types.ObjectId.isValid(id))) {
            return res.status(400).json({ success: false, message: 'order must be an array of report ids' });
        }
        await ReportProduct.bulkWrite(
            order.map((id: string, index: number) => ({
                updateOne: {
                    filter: { _id: new mongoose.Types.ObjectId(id) },
                    update: { $set: { sortOrder: index + 1 } },
                },
            }))
        );
        res.json({ success: true, message: 'Order saved' });
    } catch (error: any) {
        console.error('[AdminReports] reorder error:', error);
        res.status(500).json({ success: false, message: 'Failed to save order' });
    }
};

// DELETE /api/admin/reports/:id
export const adminDeleteReport = async (req: Request, res: Response) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid report id' });
        }
        const report = await ReportProduct.findByIdAndDelete(req.params.id);
        if (!report) return res.status(404).json({ success: false, message: 'Report not found' });
        if (report.coverImageUrl) {
            const key = getKeyFromUrl(report.coverImageUrl);
            if (key) await deleteFromR2(key).catch(() => undefined);
        }
        res.json({ success: true, message: 'Report deleted' });
    } catch (error: any) {
        console.error('[AdminReports] delete error:', error);
        res.status(500).json({ success: false, message: 'Failed to delete report' });
    }
};

// GET /api/admin/reports/orders — purchased PDF reports (read-only), newest first
export const adminGetReportOrders = async (req: Request, res: Response) => {
    try {
        const page = Math.max(1, parseInt(String(req.query.page ?? '1'), 10) || 1);
        const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? '20'), 10) || 20));
        const filter: Record<string, any> = {};
        if (typeof req.query.status === 'string' && ['pending', 'success', 'failed'].includes(req.query.status)) {
            filter.status = req.query.status;
        }
        if (typeof req.query.reportType === 'string' && req.query.reportType) {
            filter.reportType = req.query.reportType;
        }

        const [orders, total] = await Promise.all([
            KundliPdfRequest.find(filter)
                .select('user reportType pdfType name email amount status pdfUrl paymentId language createdAt')
                .populate('user', 'name mobile')
                .sort({ createdAt: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean(),
            KundliPdfRequest.countDocuments(filter),
        ]);

        res.json({ success: true, page, limit, total, pages: Math.ceil(total / limit), data: orders });
    } catch (error: any) {
        console.error('[AdminReports] orders error:', error);
        res.status(500).json({ success: false, message: 'Failed to load report orders' });
    }
};


/**
 * GET /api/admin/reports/:id/sample?lang=en|hi&format=html|pdf
 * Generates the report for a fixed SAMPLE birth profile (no payment, nothing stored) so the
 * admin can check the real layout and content quality before selling it.
 */
export const adminPreviewReport = async (req: Request, res: Response) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).send('Invalid report id');
        }
        const report = await ReportProduct.findById(req.params.id).lean();
        if (!report) return res.status(404).send('Report not found');

        const { generateCatalogReport } = await import('../services/reports/generator');
        const lang = req.query.lang === 'hi' ? 'hi' : 'en';
        const result = await generateCatalogReport({
            productSlug: report.slug,
            language: lang,
            targetPages: report.targetPageRange,
            name: 'Sample Person', gender: 'male', day: 14, month: 8, year: 1994, hour: 10, min: 30,
            lat: 19.076, lon: 72.8777, tzone: 5.5, place: 'Mumbai, India',
            mFirstName: 'Aarav', mLastName: 'Sharma', mDay: 14, mMonth: 8, mYear: 1994, mHour: 10, mMinute: 30,
            mLatitude: 19.076, mLongitude: 72.8777, mTimezone: 5.5, mPlace: 'Mumbai, India',
            fFirstName: 'Anaya', fLastName: 'Verma', fDay: 2, fMonth: 3, fYear: 1996, fHour: 18, fMinute: 15,
            fLatitude: 28.6139, fLongitude: 77.209, fTimezone: 5.5, fPlace: 'New Delhi, India',
        });
        const html = result.html.replace('<body>', '<body><div style="background:#fff3cd;color:#664d03;padding:8px 14px;font:13px sans-serif;text-align:center">ADMIN SAMPLE PREVIEW — fictional birth data, not a customer report</div>');

        if (req.query.format === 'pdf') {
            const puppeteer = await import('puppeteer');
            const browser = await puppeteer.default.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });
            try {
                const page = await browser.newPage();
                await page.setContent(html, { waitUntil: 'networkidle0' });
                const buf = await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true });
                res.setHeader('Content-Type', 'application/pdf');
                res.setHeader('Content-Disposition', `inline; filename="sample-${report.slug}.pdf"`);
                return res.send(buf);
            } finally {
                await browser.close();
            }
        }
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.send(html);
    } catch (error: any) {
        console.error('[AdminReports] preview error:', error);
        return res.status(500).send(`Preview failed: ${error?.message || 'unknown error'}`);
    }
};
