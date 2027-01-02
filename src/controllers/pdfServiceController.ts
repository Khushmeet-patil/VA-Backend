import { Request, Response } from 'express';
import KundliPdfRequest from '../models/KundliPdfRequest';
import Transaction from '../models/Transaction';
import User from '../models/User';
import { 
    generateKundliPdf, 
    sendPdfEmail, 
    generateNumerologyPdf, 
    sendNumerologyPdfEmail, 
    generateMatchMakingPdf, 
    sendMatchMakingPdfEmail,
    generateGemstonePdf,
    sendGemstonePdfEmail,
    generateLifeForecastPdf,
    sendLifeForecastPdfEmail,
    renderReportHtml,
    generateCatalogReportPdf,
    sendCatalogReportEmail
} from '../services/pdfService';
import { getBlueprint } from '../services/reports/blueprints';
import geoService from '../services/geoService';

/**
 * Saved profiles often have a place name but no stored coordinates (0/0 or missing). Resolve them
 * from the place name so a purchase never fails on details the user has already entered.
 */
const missingList = (b: any, keys: string[]) =>
    keys.filter((k) => b[k] === undefined || b[k] === null || b[k] === '' || (typeof b[k] === 'number' && Number.isNaN(b[k]))).join(', ');

const fillCoordinates = async (b: any, keys: { place: string; lat: string; lon: string; tz: string }) => {
    const missing = (v: any) => v === undefined || v === null || v === '' || Number.isNaN(Number(v)) || Number(v) === 0;
    if (b[keys.place] && (missing(b[keys.lat]) || missing(b[keys.lon]))) {
        try {
            const geo = await geoService.getGeoDetails(String(b[keys.place]));
            if (geo.status && geo.data && geo.data.length > 0) {
                const first = geo.data[0];
                b[keys.lat] = parseFloat(first.latitude);
                b[keys.lon] = parseFloat(first.longitude);
                const tz = parseFloat(first.timezone);
                if (b[keys.tz] === undefined || b[keys.tz] === null || b[keys.tz] === '') b[keys.tz] = Number.isNaN(tz) ? 5.5 : tz;
            }
        } catch (e: any) {
            console.warn('[PDF Service Controller] Geocoding failed:', e?.message);
        }
    }
    if (b[keys.tz] === undefined || b[keys.tz] === null || b[keys.tz] === '' || Number.isNaN(Number(b[keys.tz]))) b[keys.tz] = 5.5;
};
import { getSettingValue } from './systemSettingController';
import mongoose from 'mongoose';
import axios from 'axios';
import FeatureUsage from '../models/FeatureUsage';
import ReportProduct from '../models/ReportProduct';

/**
 * Which generator fulfils a catalog product. The engine has five report kinds; every catalog
 * product is served by the closest one (couple → match making, numerology → numerology, etc.).
 */
const generatorForProduct = (p: { slug: string; formType: string }): 'kundli' | 'numerology' | 'matchmaking' | 'gemstone' | 'lifeforecast' => {
    if (p.formType === 'numerology') return 'numerology';
    if (p.formType === 'couple') return 'matchmaking';
    if (p.slug === 'gemstone-rudraksha') return 'gemstone';
    if (['annual-horoscope', 'ninety-day-forecast', 'dasha-timeline', 'sade-sati', 'foreign-travel', 'shubh-muhurat'].includes(p.slug)) return 'lifeforecast';
    return 'kundli';
};

// Live/test keys are picked per user (test accounts use Razorpay test mode).
import { getRazorpay, getRazorpayKeys, getRazorpayModeForUser, verifyRazorpaySignature } from '../utils/razorpayClient';

interface AuthRequest extends Request {
    userId?: string;
    userRole?: string;
}

// 1. Create Order — supports both Kundli and Numerology PDFs
export const createPdfOrder = async (req: AuthRequest, res: Response) => {
    try {
        const userId = req.userId;
        if (!userId) {
            return res.status(401).json({ success: false, message: 'Not authenticated' });
        }

        const { reportType: requestedType = 'kundli', productSlug, ...body } = req.body;
        let reportType = requestedType;

        // Catalog purchase: the product decides the report kind and the price (never the client)
        let product: any = null;
        if (productSlug) {
            product = await ReportProduct.findOne({ slug: String(productSlug).trim().toLowerCase(), isActive: true }).lean();
            if (!product) {
                return res.status(404).json({ success: false, message: 'This report is not available.' });
            }
            reportType = generatorForProduct(product);
            if (reportType === 'kundli') body.pdfType = 'pro';
        }

        // Fill missing coordinates / timezone from the place name (single and couple forms)
        await fillCoordinates(body, { place: 'place', lat: 'lat', lon: 'lon', tz: 'tzone' });
        await fillCoordinates(body, { place: 'mPlace', lat: 'mLatitude', lon: 'mLongitude', tz: 'mTimezone' });
        await fillCoordinates(body, { place: 'fPlace', lat: 'fLatitude', lon: 'fLongitude', tz: 'fTimezone' });
        if (body.hour === undefined && body.day) { body.hour = 12; }
        if (body.min === undefined && body.day) { body.min = 0; }

        let amount: number;
        let pdfRequest: any;

        if (reportType === 'numerology') {
            // Numerology PDF: only needs name, day, month, year, language, email
            const { name, day, month, year, language, email } = body;

            if (!name || !day || !month || !year || !email) {
                return res.status(400).json({ success: false, message: 'Name, date of birth, and email are required for Numerology PDF.' });
            }

            const basePrice = await getSettingValue('numerologyPdfPrice', 149);
            const gstRate = await getSettingValue('gstRate', 18);
            const gstAmount = (basePrice * gstRate) / 100;
            amount = basePrice + gstAmount;

            pdfRequest = await KundliPdfRequest.create({
                user: userId,
                reportType: 'numerology',
                name,
                day: Number(day),
                month: Number(month),
                year: Number(year),
                language: language || 'en',
                email,
                amount,
                pdfType: 'numerology',
                status: 'pending'
            });
        } else if (reportType === 'matchmaking') {
            // Match Making PDF
            const {
                mFirstName, mLastName, mDay, mMonth, mYear, mHour, mMinute, mLatitude, mLongitude, mTimezone, mPlace,
                fFirstName, fLastName, fDay, fMonth, fYear, fHour, fMinute, fLatitude, fLongitude, fTimezone, fPlace,
                language, email
            } = body;

            if (!mFirstName || !mLastName || !mDay || !mMonth || !mYear || mHour === undefined || mMinute === undefined ||
                mLatitude === undefined || mLongitude === undefined || mTimezone === undefined || !mPlace ||
                !fFirstName || !fLastName || !fDay || !fMonth || !fYear || fHour === undefined || fMinute === undefined ||
                fLatitude === undefined || fLongitude === undefined || fTimezone === undefined || !fPlace || !email) {
                return res.status(400).json({ success: false, message: 'All male and female birth details and email are required for Match Making PDF.' });
            }

            const basePrice = await getSettingValue('matchmakingPdfPrice', 299);
            const gstRate = await getSettingValue('gstRate', 18);
            const gstAmount = (basePrice * gstRate) / 100;
            amount = basePrice + gstAmount;

            pdfRequest = await KundliPdfRequest.create({
                user: userId,
                reportType: 'matchmaking',
                pdfType: 'matchmaking',
                language: language || 'en',
                email,
                amount,
                status: 'pending',
                
                mFirstName, mLastName, mDay: Number(mDay), mMonth: Number(mMonth), mYear: Number(mYear), mHour: Number(mHour), mMinute: Number(mMinute), mLatitude: Number(mLatitude), mLongitude: Number(mLongitude), mTimezone: Number(mTimezone), mPlace,
                fFirstName, fLastName, fDay: Number(fDay), fMonth: Number(fMonth), fYear: Number(fYear), fHour: Number(fHour), fMinute: Number(fMinute), fLatitude: Number(fLatitude), fLongitude: Number(fLongitude), fTimezone: Number(fTimezone), fPlace
            });
        } else if (reportType === 'gemstone') {
            // Gemstone Report PDF
            const { name, gender, day, month, year, hour, min, lat, lon, tzone, place, language, email } = body;

            if (!name || !gender || !day || !month || !year || hour === undefined || min === undefined ||
                lat === undefined || lon === undefined || tzone === undefined || !place || !email) {
                return res.status(400).json({ success: false, message: `Missing: ${missingList(body, ['name', 'gender', 'day', 'month', 'year', 'hour', 'min', 'lat', 'lon', 'tzone', 'place', 'email']) || 'details'}. Please check the selected profile.` });
            }

            const basePrice = await getSettingValue('gemstonePdfPrice', 199);
            const gstRate = await getSettingValue('gstRate', 18);
            const gstAmount = (basePrice * gstRate) / 100;
            amount = basePrice + gstAmount;

            pdfRequest = await KundliPdfRequest.create({
                user: userId,
                reportType: 'gemstone',
                name,
                gender,
                day: Number(day),
                month: Number(month),
                year: Number(year),
                hour: Number(hour),
                min: Number(min),
                lat: Number(lat),
                lon: Number(lon),
                tzone: Number(tzone),
                place,
                pdfType: 'gemstone',
                language: language || 'en',
                email,
                amount,
                status: 'pending'
            });
        } else if (reportType === 'lifeforecast') {
            // Life Forecast PDF
            const { name, gender, day, month, year, hour, min, lat, lon, tzone, place, language, email } = body;

            if (!name || !gender || !day || !month || !year || hour === undefined || min === undefined ||
                lat === undefined || lon === undefined || tzone === undefined || !place || !email) {
                return res.status(400).json({ success: false, message: `Missing: ${missingList(body, ['name', 'gender', 'day', 'month', 'year', 'hour', 'min', 'lat', 'lon', 'tzone', 'place', 'email']) || 'details'}. Please check the selected profile.` });
            }

            const basePrice = await getSettingValue('lifeforecastPdfPrice', 399);
            const gstRate = await getSettingValue('gstRate', 18);
            const gstAmount = (basePrice * gstRate) / 100;
            amount = basePrice + gstAmount;

            pdfRequest = await KundliPdfRequest.create({
                user: userId,
                reportType: 'lifeforecast',
                name,
                gender,
                day: Number(day),
                month: Number(month),
                year: Number(year),
                hour: Number(hour),
                min: Number(min),
                lat: Number(lat),
                lon: Number(lon),
                tzone: Number(tzone),
                place,
                pdfType: 'lifeforecast',
                language: language || 'en',
                email,
                amount,
                status: 'pending'
            });
        } else {
            // Kundli PDF
            const { name, gender, day, month, year, hour, min, lat, lon, tzone, place, pdfType, language, email } = body;

            if (!name || !gender || !day || !month || !year || hour === undefined || min === undefined ||
                lat === undefined || lon === undefined || tzone === undefined || !place || !pdfType || !email) {
                return res.status(400).json({ success: false, message: `Missing: ${missingList({ ...body, pdfType: body.pdfType }, ['name', 'gender', 'day', 'month', 'year', 'hour', 'min', 'lat', 'lon', 'tzone', 'place', 'pdfType', 'email']) || 'details'}. Please check the selected profile.` });
            }

            const rateKey = pdfType === 'pro' ? 'kundliPdfProPrice' : 'kundliPdfBasicPrice';
            const defaultRate = pdfType === 'pro' ? 199 : 99;
            const basePrice = await getSettingValue(rateKey, defaultRate);
            const gstRate = await getSettingValue('gstRate', 18);
            const gstAmount = (basePrice * gstRate) / 100;
            amount = basePrice + gstAmount;

            pdfRequest = await KundliPdfRequest.create({
                user: userId,
                reportType: 'kundli',
                name,
                gender,
                day: Number(day),
                month: Number(month),
                year: Number(year),
                hour: Number(hour),
                min: Number(min),
                lat: Number(lat),
                lon: Number(lon),
                tzone: Number(tzone),
                place,
                pdfType,
                language: language || 'en',
                email,
                amount,
                status: 'pending'
            });
        }

        if (product) {
            // Catalog price is the final price the user sees (inclusive of tax)
            amount = product.pricePaise / 100;
            pdfRequest.amount = amount;
            pdfRequest.productSlug = product.slug;
            pdfRequest.productTitle = product.title;
            await pdfRequest.save();
        }

        // Setup Razorpay options
        const options = {
            amount: Math.round(amount * 100),
            currency: 'INR',
            receipt: pdfRequest._id.toString(),
            notes: { userId, pdfRequestId: pdfRequest._id.toString(), reportType }
        };

        let orderId = `mock_order_${pdfRequest._id}`;
        let orderAmount = Math.round(amount * 100);
        let currency = 'INR';

        const mode = await getRazorpayModeForUser(userId);
        const keys = getRazorpayKeys(mode);

        try {
            if (keys.keyId && keys.keySecret) {
                const order = await getRazorpay(mode).orders.create(options);
                orderId = order.id;
                orderAmount = Number(order.amount);
                currency = order.currency;
            } else {
                console.log('[PDF Service Controller] Razorpay credentials missing. Using mock order ID for testing.');
            }
        } catch (err: any) {
            console.warn('[PDF Service Controller] Razorpay order creation failed, using mock:', err.message);
        }

        return res.status(200).json({
            success: true,
            orderId,
            amount: orderAmount,
            currency,
            key_id: keys.keyId || 'mock_key_id',
            pdfRequestId: pdfRequest._id
        });

    } catch (error: any) {
        console.error('[PDF Service Controller] createPdfOrder Error:', error);
        return res.status(500).json({ success: false, message: 'Failed to initiate PDF purchase order', error: error.message });
    }
};

// 2. Verify Payment & Generate PDF (Kundli or Numerology)
export const verifyPdfPayment = async (req: AuthRequest, res: Response) => {
    try {
        const userId = req.userId;
        if (!userId) {
            return res.status(401).json({ success: false, message: 'Not authenticated' });
        }

        const { razorpay_order_id, razorpay_payment_id, razorpay_signature, pdfRequestId } = req.body;

        const mode = await getRazorpayModeForUser(userId);
        const isBypass = !getRazorpayKeys(mode).keySecret;

        if (!pdfRequestId) {
            return res.status(400).json({ success: false, message: 'Missing PDF request ID.' });
        }

        if (!isBypass) {
            if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
                return res.status(400).json({ success: false, message: 'Missing payment signature components.' });
            }

            if (!verifyRazorpaySignature(mode, razorpay_order_id, razorpay_payment_id, razorpay_signature)) {
                return res.status(400).json({ success: false, message: 'Invalid payment signature' });
            }
        }

        const pdfRequest = await KundliPdfRequest.findById(pdfRequestId);
        if (!pdfRequest) {
            return res.status(404).json({ success: false, message: 'PDF Request details not found.' });
        }

        if (pdfRequest.status === 'success' && pdfRequest.pdfUrl) {
            return res.status(200).json({ success: true, pdfUrl: pdfRequest.pdfUrl });
        }

        const paymentId = razorpay_payment_id || `mock_pay_${Date.now()}`;

        try {
            const gstRate = await getSettingValue('gstRate', 18);
            const baseAmount = pdfRequest.amount / (1 + gstRate / 100);
            const gstAmount = pdfRequest.amount - baseAmount;

            const reportLabel = pdfRequest.productTitle ? `${pdfRequest.productTitle} Report` : pdfRequest.reportType === 'numerology'
                ? 'Numerology Report PDF'
                : (pdfRequest.reportType === 'matchmaking' ? 'Match Making PDF' : 
                   pdfRequest.reportType === 'gemstone' ? 'Gemstone Report PDF' :
                   pdfRequest.reportType === 'lifeforecast' ? 'Life Forecast Report PDF' :
                   `${pdfRequest.pdfType === 'pro' ? 'Advanced' : 'Basic'} Kundli PDF`);

            await Transaction.create({
                paymentId,
                fromUser: userId,
                amount: baseAmount,
                gstAmount,
                totalPaid: pdfRequest.amount,
                type: 'debit',
                status: 'success',
                description: `${reportLabel} Service Purchase (Txn: ${paymentId})`
            });
        } catch (err: any) {
            if (err.code === 11000) {
                const existingReq = await KundliPdfRequest.findById(pdfRequestId);
                if (existingReq?.pdfUrl) {
                    return res.status(200).json({ success: true, pdfUrl: existingReq.pdfUrl });
                }
            }
            throw err;
        }

        let pdfUrl = '';
        try {
            if (pdfRequest.productSlug && getBlueprint(pdfRequest.productSlug)) {
                pdfUrl = await generateCatalogReportPdf(pdfRequest);
            } else if (pdfRequest.reportType === 'numerology') {
                pdfUrl = await generateNumerologyPdf({
                    name: pdfRequest.name!,
                    day: pdfRequest.day!,
                    month: pdfRequest.month!,
                    year: pdfRequest.year!,
                    language: (pdfRequest.language as 'en' | 'hi') || 'en'
                });
            } else if (pdfRequest.reportType === 'matchmaking') {
                pdfUrl = await generateMatchMakingPdf({
                    mFirstName: pdfRequest.mFirstName!,
                    mLastName: pdfRequest.mLastName!,
                    mDay: pdfRequest.mDay!,
                    mMonth: pdfRequest.mMonth!,
                    mYear: pdfRequest.mYear!,
                    mHour: pdfRequest.mHour!,
                    mMinute: pdfRequest.mMinute!,
                    mLatitude: pdfRequest.mLatitude!,
                    mLongitude: pdfRequest.mLongitude!,
                    mTimezone: pdfRequest.mTimezone!,
                    mPlace: pdfRequest.mPlace!,
                    fFirstName: pdfRequest.fFirstName!,
                    fLastName: pdfRequest.fLastName!,
                    fDay: pdfRequest.fDay!,
                    fMonth: pdfRequest.fMonth!,
                    fYear: pdfRequest.fYear!,
                    fHour: pdfRequest.fHour!,
                    fMinute: pdfRequest.fMinute!,
                    fLatitude: pdfRequest.fLatitude!,
                    fLongitude: pdfRequest.fLongitude!,
                    fTimezone: pdfRequest.fTimezone!,
                    fPlace: pdfRequest.fPlace!,
                    language: (pdfRequest.language as 'en' | 'hi') || 'en'
                });
            } else if (pdfRequest.reportType === 'gemstone') {
                pdfUrl = await generateGemstonePdf({
                    name: pdfRequest.name!,
                    gender: pdfRequest.gender as 'male' | 'female',
                    day: pdfRequest.day!,
                    month: pdfRequest.month!,
                    year: pdfRequest.year!,
                    hour: pdfRequest.hour!,
                    min: pdfRequest.min!,
                    lat: pdfRequest.lat!,
                    lon: pdfRequest.lon!,
                    tzone: pdfRequest.tzone!,
                    place: pdfRequest.place!,
                    language: pdfRequest.language
                });
            } else if (pdfRequest.reportType === 'lifeforecast') {
                pdfUrl = await generateLifeForecastPdf({
                    name: pdfRequest.name!,
                    gender: pdfRequest.gender as 'male' | 'female',
                    day: pdfRequest.day!,
                    month: pdfRequest.month!,
                    year: pdfRequest.year!,
                    hour: pdfRequest.hour!,
                    min: pdfRequest.min!,
                    lat: pdfRequest.lat!,
                    lon: pdfRequest.lon!,
                    tzone: pdfRequest.tzone!,
                    place: pdfRequest.place!,
                    language: pdfRequest.language
                });
            } else {
                pdfUrl = await generateKundliPdf({
                    name: pdfRequest.name!,
                    gender: pdfRequest.gender as 'male' | 'female',
                    day: pdfRequest.day!,
                    month: pdfRequest.month!,
                    year: pdfRequest.year!,
                    hour: pdfRequest.hour!,
                    min: pdfRequest.min!,
                    lat: pdfRequest.lat!,
                    lon: pdfRequest.lon!,
                    tzone: pdfRequest.tzone!,
                    place: pdfRequest.place!,
                    pdfType: pdfRequest.pdfType as 'basic' | 'pro',
                    language: pdfRequest.language
                });
            }
        } catch (pdfError: any) {
            console.error('[PDF Service Controller] PDF Generation Failed:', pdfError.message);
            pdfRequest.status = 'failed';
            await pdfRequest.save();
            return res.status(500).json({ success: false, message: 'Payment verified but PDF generation failed.', error: pdfError.message });
        }

        pdfRequest.pdfUrl = pdfUrl;
        pdfRequest.paymentId = paymentId;
        pdfRequest.status = 'success';
        await pdfRequest.save();

        // Send email asynchronously
        if (pdfRequest.productSlug && getBlueprint(pdfRequest.productSlug)) {
            sendCatalogReportEmail(pdfRequest.email, pdfUrl, pdfRequest.productTitle || 'Report', pdfRequest.name || pdfRequest.mFirstName || 'Seeker')
                .catch(err => console.error('[PDF Service Controller] Async Catalog Email Failed:', err.message));
        } else if (pdfRequest.reportType === 'numerology') {
            sendNumerologyPdfEmail(pdfRequest.email, pdfUrl, pdfRequest.name!)
                .catch(err => console.error('[PDF Service Controller] Async Numerology Email Failed:', err.message));
        } else if (pdfRequest.reportType === 'matchmaking') {
            sendMatchMakingPdfEmail(pdfRequest.email, pdfUrl, pdfRequest.mFirstName!, pdfRequest.fFirstName!)
                .catch(err => console.error('[PDF Service Controller] Async Match Making Email Failed:', err.message));
        } else if (pdfRequest.reportType === 'gemstone') {
            sendGemstonePdfEmail(pdfRequest.email, pdfUrl, pdfRequest.name!)
                .catch(err => console.error('[PDF Service Controller] Async Gemstone Email Failed:', err.message));
        } else if (pdfRequest.reportType === 'lifeforecast') {
            sendLifeForecastPdfEmail(pdfRequest.email, pdfUrl, pdfRequest.name!)
                .catch(err => console.error('[PDF Service Controller] Async Life Forecast Email Failed:', err.message));
        } else {
            sendPdfEmail(pdfRequest.email, pdfUrl, pdfRequest.name!, pdfRequest.pdfType as 'basic' | 'pro')
                .catch(err => console.error('[PDF Service Controller] Async Kundli Email Failed:', err.message));
        }

        return res.status(200).json({
            success: true,
            message: 'Payment verified and PDF generated successfully',
            pdfUrl
        });

    } catch (error: any) {
        console.error('[PDF Service Controller] verifyPdfPayment Error:', error);
        return res.status(500).json({ success: false, message: 'Payment verification failed', error: error.message });
    }
};

// 3. Get all PDF Orders (Admin Analytics)
export const getPdfOrders = async (req: Request, res: Response) => {
    try {
        const orders = await KundliPdfRequest.find()
            .sort({ createdAt: -1 })
            .populate('user', 'name mobile email');

        return res.status(200).json({ success: true, data: orders });
    } catch (error: any) {
        console.error('[PDF Service Controller] getPdfOrders Error:', error);
        return res.status(500).json({ success: false, message: 'Failed to retrieve PDF orders analytics', error: error.message });
    }
};

// 3.5. Manually Resolve Pending/Failed PDF Order (Admin Route)
export const manualResolvePdfOrder = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;

        if (!id) {
            return res.status(400).json({ success: false, message: 'Missing PDF request ID.' });
        }

        const pdfRequest = await KundliPdfRequest.findById(id);
        if (!pdfRequest) {
            return res.status(404).json({ success: false, message: 'PDF Request details not found.' });
        }

        if (pdfRequest.status === 'success' && pdfRequest.pdfUrl) {
            return res.status(200).json({ success: true, message: 'PDF Order is already completed.', pdfUrl: pdfRequest.pdfUrl });
        }

        const paymentId = `admin_manual_${Date.now()}`;

        try {
            const gstRate = await getSettingValue('gstRate', 18);
            const baseAmount = pdfRequest.amount / (1 + gstRate / 100);
            const gstAmount = pdfRequest.amount - baseAmount;

            const reportLabel = pdfRequest.reportType === 'numerology'
                ? 'Numerology Report PDF'
                : (pdfRequest.reportType === 'matchmaking' ? 'Match Making PDF' : 
                   pdfRequest.reportType === 'gemstone' ? 'Gemstone Report PDF' :
                   pdfRequest.reportType === 'lifeforecast' ? 'Life Forecast Report PDF' :
                   `${pdfRequest.pdfType === 'pro' ? 'Advanced' : 'Basic'} Kundli PDF`);

            await Transaction.create({
                paymentId,
                fromUser: pdfRequest.user,
                amount: baseAmount,
                gstAmount,
                totalPaid: pdfRequest.amount,
                type: 'debit',
                status: 'success',
                description: `${reportLabel} Service Purchase (Txn: ${paymentId} - Manual Resolve)`
            });
        } catch (err: any) {
            console.error('[PDF Service Controller] Manual Resolve Transaction Error:', err.message);
        }

        let pdfUrl = '';
        try {
            if (pdfRequest.productSlug && getBlueprint(pdfRequest.productSlug)) {
                pdfUrl = await generateCatalogReportPdf(pdfRequest);
            } else if (pdfRequest.reportType === 'numerology') {
                pdfUrl = await generateNumerologyPdf({
                    name: pdfRequest.name!,
                    day: pdfRequest.day!,
                    month: pdfRequest.month!,
                    year: pdfRequest.year!,
                    language: (pdfRequest.language as 'en' | 'hi') || 'en'
                });
            } else if (pdfRequest.reportType === 'matchmaking') {
                pdfUrl = await generateMatchMakingPdf({
                    mFirstName: pdfRequest.mFirstName!,
                    mLastName: pdfRequest.mLastName!,
                    mDay: pdfRequest.mDay!,
                    mMonth: pdfRequest.mMonth!,
                    mYear: pdfRequest.mYear!,
                    mHour: pdfRequest.mHour!,
                    mMinute: pdfRequest.mMinute!,
                    mLatitude: pdfRequest.mLatitude!,
                    mLongitude: pdfRequest.mLongitude!,
                    mTimezone: pdfRequest.mTimezone!,
                    mPlace: pdfRequest.mPlace!,
                    fFirstName: pdfRequest.fFirstName!,
                    fLastName: pdfRequest.fLastName!,
                    fDay: pdfRequest.fDay!,
                    fMonth: pdfRequest.fMonth!,
                    fYear: pdfRequest.fYear!,
                    fHour: pdfRequest.fHour!,
                    fMinute: pdfRequest.fMinute!,
                    fLatitude: pdfRequest.fLatitude!,
                    fLongitude: pdfRequest.fLongitude!,
                    fTimezone: pdfRequest.fTimezone!,
                    fPlace: pdfRequest.fPlace!,
                    language: (pdfRequest.language as 'en' | 'hi') || 'en'
                });
            } else if (pdfRequest.reportType === 'gemstone') {
                pdfUrl = await generateGemstonePdf({
                    name: pdfRequest.name!,
                    gender: pdfRequest.gender as 'male' | 'female',
                    day: pdfRequest.day!,
                    month: pdfRequest.month!,
                    year: pdfRequest.year!,
                    hour: pdfRequest.hour!,
                    min: pdfRequest.min!,
                    lat: pdfRequest.lat!,
                    lon: pdfRequest.lon!,
                    tzone: pdfRequest.tzone!,
                    place: pdfRequest.place!,
                    language: pdfRequest.language
                });
            } else if (pdfRequest.reportType === 'lifeforecast') {
                pdfUrl = await generateLifeForecastPdf({
                    name: pdfRequest.name!,
                    gender: pdfRequest.gender as 'male' | 'female',
                    day: pdfRequest.day!,
                    month: pdfRequest.month!,
                    year: pdfRequest.year!,
                    hour: pdfRequest.hour!,
                    min: pdfRequest.min!,
                    lat: pdfRequest.lat!,
                    lon: pdfRequest.lon!,
                    tzone: pdfRequest.tzone!,
                    place: pdfRequest.place!,
                    language: pdfRequest.language
                });
            } else {
                pdfUrl = await generateKundliPdf({
                    name: pdfRequest.name!,
                    gender: pdfRequest.gender as 'male' | 'female',
                    day: pdfRequest.day!,
                    month: pdfRequest.month!,
                    year: pdfRequest.year!,
                    hour: pdfRequest.hour!,
                    min: pdfRequest.min!,
                    lat: pdfRequest.lat!,
                    lon: pdfRequest.lon!,
                    tzone: pdfRequest.tzone!,
                    place: pdfRequest.place!,
                    pdfType: pdfRequest.pdfType as 'basic' | 'pro',
                    language: pdfRequest.language
                });
            }
        } catch (pdfError: any) {
            console.error('[PDF Service Controller] PDF Generation Failed:', pdfError.message);
            pdfRequest.status = 'failed';
            await pdfRequest.save();
            return res.status(500).json({ success: false, message: 'Failed to generate PDF for order.', error: pdfError.message });
        }

        pdfRequest.pdfUrl = pdfUrl;
        pdfRequest.paymentId = paymentId;
        pdfRequest.status = 'success';
        await pdfRequest.save();

        // Send email asynchronously
        if (pdfRequest.productSlug && getBlueprint(pdfRequest.productSlug)) {
            sendCatalogReportEmail(pdfRequest.email, pdfUrl, pdfRequest.productTitle || 'Report', pdfRequest.name || pdfRequest.mFirstName || 'Seeker')
                .catch(err => console.error('[PDF Service Controller] Async Catalog Email Failed:', err.message));
        } else if (pdfRequest.reportType === 'numerology') {
            sendNumerologyPdfEmail(pdfRequest.email, pdfUrl, pdfRequest.name!)
                .catch(err => console.error('[PDF Service Controller] Async Numerology Email Failed:', err.message));
        } else if (pdfRequest.reportType === 'matchmaking') {
            sendMatchMakingPdfEmail(pdfRequest.email, pdfUrl, pdfRequest.mFirstName!, pdfRequest.fFirstName!)
                .catch(err => console.error('[PDF Service Controller] Async Match Making Email Failed:', err.message));
        } else if (pdfRequest.reportType === 'gemstone') {
            sendGemstonePdfEmail(pdfRequest.email, pdfUrl, pdfRequest.name!)
                .catch(err => console.error('[PDF Service Controller] Async Gemstone Email Failed:', err.message));
        } else if (pdfRequest.reportType === 'lifeforecast') {
            sendLifeForecastPdfEmail(pdfRequest.email, pdfUrl, pdfRequest.name!)
                .catch(err => console.error('[PDF Service Controller] Async Life Forecast Email Failed:', err.message));
        } else {
            sendPdfEmail(pdfRequest.email, pdfUrl, pdfRequest.name!, pdfRequest.pdfType as 'basic' | 'pro')
                .catch(err => console.error('[PDF Service Controller] Async Kundli Email Failed:', err.message));
        }

        return res.status(200).json({
            success: true,
            message: 'PDF order manually resolved and generated successfully.',
            pdfUrl
        });

    } catch (error: any) {
        console.error('[PDF Service Controller] manualResolvePdfOrder Error:', error);
        return res.status(500).json({ success: false, message: 'Failed to resolve PDF order', error: error.message });
    }
};

// 4. Public route to download PDF with attachment headers

export const downloadPdfFile = async (req: Request, res: Response) => {
    try {
        const { url, name } = req.query;
        if (!url || typeof url !== 'string') {
            return res.status(400).json({ success: false, message: 'PDF URL is required.' });
        }

        const response = await axios.get(url, { responseType: 'arraybuffer' });

        const safeName = name && typeof name === 'string'
            ? name.replace(/[^a-zA-Z0-9]/g, '_')
            : 'Report';
        const filename = `${safeName}.pdf`;

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.setHeader('Content-Length', response.data.length);

        return res.send(Buffer.from(response.data));
    } catch (error: any) {
        console.error('[PDF Service Controller] downloadPdfFile Error:', error.message);
        return res.status(500).json({ success: false, message: 'Failed to download PDF file.', error: error.message });
    }
};

// 6. Track when PDF Reports form page is opened
export const trackReportsFormOpen = async (req: AuthRequest, res: Response) => {
    try {
        if (req.userRole === 'user') {
            FeatureUsage.create({ feature: 'reports_form', userId: req.userId })
                .catch(err => console.error('Failed to log feature usage reports_form:', err));
        }
        return res.status(200).json({ success: true, message: 'Reports form open tracked successfully.' });
    } catch (error: any) {
        console.error('Track Reports Form Open Error:', error);
        return res.status(500).json({ success: false, message: 'Server error', error: error.message });
    }
};

// 7. Delete PDF order (Admin)
export const deletePdfOrder = async (req: AuthRequest, res: Response) => {
    try {
        const { id } = req.params;
        const pdfRequest = await KundliPdfRequest.findById(id);
        if (!pdfRequest) {
            return res.status(404).json({ success: false, message: 'PDF order not found.' });
        }

        await KundliPdfRequest.findByIdAndDelete(id);
        return res.status(200).json({
            success: true,
            message: 'PDF order deleted successfully.'
        });
    } catch (error: any) {
        console.error('[PDF Service Controller] deletePdfOrder Error:', error);
        return res.status(500).json({ success: false, message: 'Failed to delete PDF order.', error: error.message });
    }
};

// 8. View/Download DB-stored report text (on-the-fly HTML or Puppeteer PDF, zero R2 storage)
export const viewReportFromDb = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).send('Invalid report ID');
        }

        const doc = await KundliPdfRequest.findById(id).select('reportContent name reportType language').lean();
        if (!doc || !doc.reportContent) {
            return res.status(404).send('Report not found or still being generated.');
        }

        const isRich = typeof (doc.reportContent as any).html === 'string';
        const html = isRich
            ? ((doc.reportContent as any).html as string).replace(
                '<!--ACTIONS-->',
                req.query.format === 'pdf' ? '' : '<a class="dl" href="?format=pdf">Download PDF</a>'
            )
            : renderReportHtml(doc.reportContent, {
                title: doc.reportContent.title,
                name: doc.name,
                language: doc.language,
            });

        if (req.query.format === 'pdf') {
            const puppeteer = await import('puppeteer');
            const browser = await puppeteer.default.launch({
                headless: true,
                args: ['--no-sandbox', '--disable-setuid-sandbox'],
            });
            try {
                const page = await browser.newPage();
                await page.setContent(html, { waitUntil: 'networkidle0' });
                const pdfBuffer = await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true });
                res.setHeader('Content-Type', 'application/pdf');
                res.setHeader('Content-Disposition', `attachment; filename="vedicastro-${doc.reportType || 'report'}.pdf"`);
                return res.send(pdfBuffer);
            } finally {
                await browser.close();
            }
        }

        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.send(html);
    } catch (error: any) {
        console.error('[PDF Service Controller] viewReportFromDb Error:', error);
        return res.status(500).send('Failed to render report.');
    }
};



// User's own purchased reports (most recent first) so a PDF can be re-opened any time
export const getMyReports = async (req: AuthRequest, res: Response) => {
    try {
        const userId = req.userId;
        if (!userId) return res.status(401).json({ success: false, message: 'Not authenticated' });
        const items = await KundliPdfRequest.find({ user: userId, status: 'success', pdfUrl: { $exists: true, $ne: '' } })
            .select('productSlug productTitle reportType name pdfUrl createdAt amount')
            .sort({ createdAt: -1 })
            .limit(50)
            .lean();
        return res.json({ success: true, data: items });
    } catch (error: any) {
        return res.status(500).json({ success: false, message: 'Failed to load reports', error: error.message });
    }
};
