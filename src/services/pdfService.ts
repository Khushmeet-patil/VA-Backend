import nodemailer from 'nodemailer';
import dotenv from 'dotenv';
import { getSettingValue } from '../controllers/systemSettingController';
import KundliPdfRequest from '../models/KundliPdfRequest';
import {
    computeAshtakootaMatching,
    computeAstroDetails,
    computeNumerologyTable,
    computePlanets,
} from './vedicMathEngine';
import { generateStructuredPdfReportAI } from './geminiAstroPrompts';
import { generateCatalogReport } from './reports/generator';
import ReportProduct from '../models/ReportProduct';

dotenv.config();

const getApiBaseUrl = () =>
    (process.env.PUBLIC_API_URL || process.env.BACKEND_URL || 'https://api.vedicastro.co.in').replace(/\/$/, '');

const getEmailTransporter = () => {
    const port = parseInt(process.env.STORE_EMAIL_PORT || '465');
    const secure = port === 465;

    return nodemailer.createTransport({
        host: process.env.STORE_EMAIL_HOST || 'smtp.hostinger.com',
        port,
        secure,
        auth: {
            user: process.env.STORE_EMAIL_USER || 'support@vedicastro.co.in',
            pass: process.env.STORE_EMAIL_PASS || '',
        },
        tls: {
            rejectUnauthorized: false,
            minVersion: 'TLSv1.2',
        },
        connectionTimeout: 20000,
        greetingTimeout: 20000,
        socketTimeout: 20000,
    });
};

interface GeneratePdfInput {
    name: string;
    gender: 'male' | 'female';
    day: number;
    month: number;
    year: number;
    hour: number;
    min: number;
    lat: number;
    lon: number;
    tzone: number;
    place: string;
    pdfType: 'basic' | 'pro';
    language: string;
}

interface GenerateNumerologyPdfInput {
    name: string;
    day: number;
    month: number;
    year: number;
    language: 'en' | 'hi';
}

interface GenerateMatchMakingPdfInput {
    mFirstName: string;
    mLastName: string;
    mDay: number;
    mMonth: number;
    mYear: number;
    mHour: number;
    mMinute: number;
    mLatitude: number;
    mLongitude: number;
    mTimezone: number;
    mPlace: string;
    fFirstName: string;
    fLastName: string;
    fDay: number;
    fMonth: number;
    fYear: number;
    fHour: number;
    fMinute: number;
    fLatitude: number;
    fLongitude: number;
    fTimezone: number;
    fPlace: string;
    language: string;
}

interface GenerateGemstonePdfInput {
    name: string;
    gender: 'male' | 'female';
    day: number;
    month: number;
    year: number;
    hour: number;
    min: number;
    lat: number;
    lon: number;
    tzone: number;
    place: string;
    language: string;
}

interface GenerateLifeForecastPdfInput {
    name: string;
    gender: 'male' | 'female';
    day: number;
    month: number;
    year: number;
    hour: number;
    min: number;
    lat: number;
    lon: number;
    tzone: number;
    place: string;
    language: string;
}

/**
 * Helper: Persist structured report JSON/text directly on the latest matching
 * KundliPdfRequest document in MongoDB (zero R2 uploads) and return its view URL.
 */
const storeReportTextAndBuildUrl = async (
    query: Record<string, any>,
    reportContent: Record<string, any>
): Promise<string> => {
    const doc = await KundliPdfRequest.findOneAndUpdate(
        query,
        { $set: { reportContent } },
        { sort: { createdAt: -1 }, new: true }
    );

    if (doc?._id) {
        return `${getApiBaseUrl()}/api/pdf-service/view/${doc._id.toString()}`;
    }
    return `${getApiBaseUrl()}/api/pdf-service/view/pending`;
};

/**
 * Render clean HTML from stored MongoDB report text (used by email & on-the-fly PDF download).
 */
export const renderReportHtml = (report: any, meta: { title?: string; name?: string; language?: string } = {}): string => {
    const title = report?.title || meta.title || 'VedicAstro Report';
    const subtitle = report?.subtitle || (meta.name ? `Prepared for ${meta.name}` : '');
    const summary = report?.summary || '';
    const sections: Array<{ heading: string; content: string }> = Array.isArray(report?.sections) ? report.sections : [];
    const remedies: string[] = Array.isArray(report?.remedies) ? report.remedies : [];

    const sectionHtml = sections
        .map(
            (s) => `
            <div style="margin-bottom: 20px; padding: 14px; background: #FFFDF8; border: 1px solid #F1DEC3; border-radius: 6px;">
                <h2 style="margin: 0 0 8px 0; color: #7C3D0C; font-size: 17px;">${s.heading}</h2>
                <p style="margin: 0; color: #333; line-height: 1.6; font-size: 14px;">${s.content}</p>
            </div>`
        )
        .join('');

    const remediesHtml = remedies.length
        ? `<div style="margin-top: 22px; padding: 14px; background: #F5F0FF; border-left: 4px solid #7C3AED; border-radius: 6px;">
                <h3 style="margin: 0 0 8px 0; color: #5B21B6; font-size: 16px;">Recommended Remedies</h3>
                <ul style="margin: 0; padding-left: 18px; color: #333; font-size: 14px; line-height: 1.6;">
                    ${remedies.map((r) => `<li>${r}</li>`).join('')}
                </ul>
           </div>`
        : '';

    return `<!DOCTYPE html>
<html lang="${meta.language === 'hi' ? 'hi' : 'en'}">
<head>
    <meta charset="UTF-8" />
    <title>${title}</title>
</head>
<body style="font-family: Arial, sans-serif; color: #222; background: #fff; max-width: 780px; margin: 0 auto; padding: 24px;">
    <div style="background: linear-gradient(135deg, #D97706 0%, #92400E 100%); color: #fff; padding: 24px; border-radius: 8px; text-align: center; margin-bottom: 24px;">
        <h1 style="margin: 0; font-size: 24px;">${title}</h1>
        ${subtitle ? `<p style="margin: 6px 0 0 0; opacity: 0.92; font-size: 14px;">${subtitle}</p>` : ''}
    </div>
    ${summary ? `<p style="font-size: 15px; line-height: 1.7; background: #FFF7ED; padding: 14px; border-radius: 6px; margin-bottom: 20px;">${summary}</p>` : ''}
    ${sectionHtml}
    ${remediesHtml}
    <div style="margin-top: 28px; text-align: center; font-size: 12px; color: #777; border-top: 1px solid #eee; padding-top: 12px;">
        Generated by VedicAstro AI &bull; ${new Date().toISOString().slice(0, 10)}
    </div>
</body>
</html>`;
};

const sendReportEmail = async (
    toEmail: string,
    viewUrl: string,
    subject: string,
    heading: string,
    greeting: string
) => {
    try {
        if (!toEmail) return;
        const transporter = getEmailTransporter();
        const companyName = await getSettingValue('kundliPdfCompanyName', 'VedicAstro Solutions');
        const supportEmail = await getSettingValue('kundliPdfCompanyEmail', 'support@vedicastro.co.in');

        const info = await transporter.sendMail({
            from: `"${companyName}" <${process.env.STORE_EMAIL_USER || 'support@vedicastro.co.in'}>`,
            to: toEmail,
            subject: `${subject} - ${companyName}`,
            html: `
                <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 620px; margin: 0 auto; border: 1px solid #eee; border-radius: 8px; overflow: hidden;">
                    <div style="background: linear-gradient(135deg, #D97706 0%, #B45309 100%); padding: 24px; text-align: center; color: #fff;">
                        <h1 style="margin: 0; font-size: 22px;">${heading}</h1>
                    </div>
                    <div style="padding: 24px;">
                        <p>${greeting}</p>
                        <p>Your personalized Vedic report is ready! You can read it online or download a printable PDF anytime using the button below:</p>
                        <p style="text-align: center; margin: 24px 0;">
                            <a href="${viewUrl}" style="display: inline-block; background: #D97706; color: #fff; text-decoration: none; padding: 12px 24px; border-radius: 6px; font-weight: bold;">View / Download Report</a>
                        </p>
                        <p style="font-size: 13px; color: #666;">If you have any questions, contact <a href="mailto:${supportEmail}">${supportEmail}</a>.</p>
                        <p style="margin-top: 24px; font-size: 14px; color: #888;">Warm regards,<br>Team ${companyName}</p>
                    </div>
                </div>`,
        });

        console.log(`[PDF Service] Report email sent to ${toEmail}. Message ID: ${info.messageId}`);
        return info;
    } catch (error: any) {
        console.error('[PDF Service] sendReportEmail Error:', error.message);
    }
};

// =========================================================================
// 5 REPORT GENERATORS (Hybrid: Local Vedic Math + Gemini AI -> DB Text)
// =========================================================================

export const generateKundliPdf = async (input: GeneratePdfInput): Promise<string> => {
    const astro = computeAstroDetails(input);
    const { planets } = computePlanets(input);
    const facts = {
        name: input.name,
        gender: input.gender,
        pdfType: input.pdfType,
        dob: `${input.day}-${input.month}-${input.year}`,
        time: `${input.hour}:${String(input.min).padStart(2, '0')}`,
        place: input.place,
        ascendant: astro.ascendant,
        moonSign: astro.sign,
        nakshatra: astro.Naksahtra,
        planets: planets.map((p) => `${p.name} in ${p.sign} (H${p.house})`).join(', '),
    };

    const report = await generateStructuredPdfReportAI('kundli', JSON.stringify(facts), input.language || 'en');
    return storeReportTextAndBuildUrl({ reportType: 'kundli', name: input.name, day: input.day, month: input.month, year: input.year }, report);
};

export const sendPdfEmail = async (toEmail: string, pdfUrl: string, userName: string, pdfType: 'basic' | 'pro') =>
    sendReportEmail(
        toEmail,
        pdfUrl,
        `Your ${pdfType === 'pro' ? 'Pro' : 'Basic'} Kundli Report`,
        `Your ${pdfType === 'pro' ? 'Pro' : 'Basic'} Kundli Report is Ready!`,
        `Dear <strong>${userName}</strong>,`
    );

export const generateNumerologyPdf = async (input: GenerateNumerologyPdfInput): Promise<string> => {
    const table = computeNumerologyTable({
        day: input.day,
        month: input.month,
        year: input.year,
        lat: 28.6139,
        lon: 77.209,
        name: input.name,
    });
    const report = await generateStructuredPdfReportAI('numerology', JSON.stringify(table), input.language || 'en');
    return storeReportTextAndBuildUrl({ reportType: 'numerology', name: input.name, day: input.day, month: input.month, year: input.year }, report);
};

export const sendNumerologyPdfEmail = async (toEmail: string, pdfUrl: string, userName: string) =>
    sendReportEmail(
        toEmail,
        pdfUrl,
        'Your Numerology Report',
        'Your Numerology Report is Ready!',
        `Dear <strong>${userName}</strong>,`
    );

export const generateMatchMakingPdf = async (input: GenerateMatchMakingPdfInput): Promise<string> => {
    const math = computeAshtakootaMatching(
        {
            day: input.mDay, month: input.mMonth, year: input.mYear, hour: input.mHour, min: input.mMinute,
            lat: input.mLatitude, lon: input.mLongitude, tzone: input.mTimezone,
        },
        {
            day: input.fDay, month: input.fMonth, year: input.fYear, hour: input.fHour, min: input.fMinute,
            lat: input.fLatitude, lon: input.fLongitude, tzone: input.fTimezone,
        }
    );
    const facts = {
        boy: `${input.mFirstName} ${input.mLastName}`.trim(),
        girl: `${input.fFirstName} ${input.fLastName}`.trim(),
        totalScore: `${math.received_points}/36`,
        boyMoonSign: math.boy_moon_sign,
        girlMoonSign: math.girl_moon_sign,
        boyManglik: math.manglik.male.is_present,
        girlManglik: math.manglik.female.is_present,
    };
    const report = await generateStructuredPdfReportAI('matchmaking', JSON.stringify(facts), input.language || 'en');
    return storeReportTextAndBuildUrl({ reportType: 'matchmaking', mFirstName: input.mFirstName, fFirstName: input.fFirstName }, report);
};

export const sendMatchMakingPdfEmail = async (toEmail: string, pdfUrl: string, mName: string, fName: string) =>
    sendReportEmail(
        toEmail,
        pdfUrl,
        `Match Making Report: ${mName} & ${fName}`,
        'Your Match Making Report is Ready!',
        `Dear <strong>${mName} &amp; ${fName}</strong>,`
    );

export const generateGemstonePdf = async (input: GenerateGemstonePdfInput): Promise<string> => {
    const astro = computeAstroDetails(input);
    const facts = { name: input.name, ascendant: astro.ascendant, ascLord: astro.ascendant_lord, moonSign: astro.sign, nakshatra: astro.Naksahtra };
    const report = await generateStructuredPdfReportAI('gemstone', JSON.stringify(facts), input.language || 'en');
    return storeReportTextAndBuildUrl({ reportType: 'gemstone', name: input.name, day: input.day, month: input.month, year: input.year }, report);
};

export const sendGemstonePdfEmail = async (toEmail: string, pdfUrl: string, userName: string) =>
    sendReportEmail(
        toEmail,
        pdfUrl,
        'Your Gemstone Consultation Report',
        'Your Gemstone Report is Ready!',
        `Dear <strong>${userName}</strong>,`
    );

export const generateLifeForecastPdf = async (input: GenerateLifeForecastPdfInput): Promise<string> => {
    const astro = computeAstroDetails(input);
    const facts = { name: input.name, dob: `${input.day}-${input.month}-${input.year}`, ascendant: astro.ascendant, moonSign: astro.sign, nakshatra: astro.Naksahtra };
    const report = await generateStructuredPdfReportAI('lifeforecast', JSON.stringify(facts), input.language || 'en');
    return storeReportTextAndBuildUrl({ reportType: 'lifeforecast', name: input.name, day: input.day, month: input.month, year: input.year }, report);
};

export const sendLifeForecastPdfEmail = async (toEmail: string, pdfUrl: string, userName: string) =>
    sendReportEmail(
        toEmail,
        pdfUrl,
        'Your Life Forecast Report',
        'Your Life Forecast Report is Ready!',
        `Dear <strong>${userName}</strong>,`
    );

export const sendPersonalizedHoroscopeEmail = async (toEmail: string, userName: string, profileData: any) => {
    try {
        if (!toEmail) return;
        const transporter = getEmailTransporter();
        const companyName = await getSettingValue('kundliPdfCompanyName', 'VedicAstro Solutions');
        const supportEmail = await getSettingValue('kundliPdfCompanyEmail', 'support@vedicastro.co.in');

        const info = await transporter.sendMail({
            from: `"${companyName}" <${process.env.STORE_EMAIL_USER || 'support@vedicastro.co.in'}>`,
            to: toEmail,
            subject: `Your Personalized Service Booking & Horoscope Summary - ${companyName}`,
            html: `
                <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; border: 1px solid #ddd; border-radius: 8px; overflow: hidden;">
                    <div style="background: linear-gradient(135deg, #7C3AED 0%, #C084FC 100%); padding: 25px; text-align: center; color: white;">
                        <h1 style="margin: 0; font-size: 24px;">Personalized Service Confirmed!</h1>
                        <p style="margin: 5px 0 0 0; opacity: 0.9;">Your basic horoscope details &amp; booking summary</p>
                    </div>
                    <div style="padding: 24px; background-color: #fff;">
                        <p>Dear <strong>${userName}</strong>,</p>
                        <p>Thank you for booking a personalized consultation on <strong>VedicAstro</strong>! Your payment has been successfully processed.</p>
                        <div style="background-color: #F3E8FF; border-left: 4px solid #7C3AED; padding: 16px; margin: 20px 0; border-radius: 6px;">
                            <h3 style="margin: 0 0 10px 0; color: #6D28D9; font-size: 16px;">Horoscope &amp; Profile Summary:</h3>
                            <p style="margin: 4px 0;"><strong>Name:</strong> ${profileData?.name || userName}</p>
                            <p style="margin: 4px 0;"><strong>Date of Birth:</strong> ${profileData?.dateOfBirth || 'N/A'}</p>
                            <p style="margin: 4px 0;"><strong>Time of Birth:</strong> ${profileData?.timeOfBirth || 'N/A'}</p>
                            <p style="margin: 4px 0;"><strong>Place of Birth:</strong> ${profileData?.placeOfBirth || 'N/A'}</p>
                            <p style="margin: 4px 0;"><strong>Gender:</strong> ${profileData?.gender || 'N/A'}</p>
                            ${profileData?.topic ? `<p style="margin: 4px 0;"><strong>Focus Topic:</strong> ${profileData.topic}</p>` : ''}
                        </div>
                        <p>If you have any questions, reach out to <a href="mailto:${supportEmail}" style="color: #7C3AED;">${supportEmail}</a>.</p>
                        <p style="margin-top: 24px; font-size: 14px; color: #888;">Warm regards,<br>Team ${companyName}</p>
                    </div>
                </div>`,
        });

        console.log(`[PDF Service] Personalized horoscope email sent to ${toEmail}. Message ID: ${info.messageId}`);
        return info;
    } catch (error: any) {
        console.error('[PDF Service] sendPersonalizedHoroscopeEmail Error:', error.message);
    }
};

export default {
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
    sendPersonalizedHoroscopeEmail,
    renderReportHtml,
};


/**
 * Catalog product report: generates the full personalised report for the product's blueprint,
 * stores the rendered HTML on the order and returns its view/download URL.
 */
export const generateCatalogReportPdf = async (order: any): Promise<string> => {
    const plain = typeof order.toObject === 'function' ? order.toObject() : order;
    // The catalog promises a page range; the generator fits the report into it
    const product: any = await ReportProduct.findOne({ slug: plain.productSlug }).select('targetPageRange').lean();
    const result = await generateCatalogReport({
        ...plain,
        productSlug: plain.productSlug,
        language: plain.language || 'en',
        targetPages: product?.targetPageRange,
    });
    await KundliPdfRequest.findByIdAndUpdate(order._id, {
        $set: {
            reportContent: {
                version: 2,
                title: result.title,
                subtitle: result.subtitle,
                summary: result.summary,
                sections: result.sections,
                html: result.html,
            },
        },
    });
    return `${getApiBaseUrl()}/api/pdf-service/view/${order._id.toString()}`;
};

export const sendCatalogReportEmail = async (toEmail: string, pdfUrl: string, title: string, userName: string) =>
    sendReportEmail(toEmail, pdfUrl, `Your ${title}`, `Your ${title} is Ready!`, `Dear <strong>${userName}</strong>,`);
