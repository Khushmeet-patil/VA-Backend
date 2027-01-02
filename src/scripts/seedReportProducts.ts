import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import ReportProduct, { ReportFormType } from '../models/ReportProduct';
import defaultReportCatalog from './data/reportCatalog.json';

dotenv.config();

export interface ReportProductSeedInput {
    slug: string;
    title: string;
    category: string;
    description: string;
    pricePaise: number;
    targetPageRange: {
        min: number;
        max: number;
    };
    formType: ReportFormType;
    coverAssetKey: string;
    isActive?: boolean;
    sortOrder?: number;
}

export interface BulkWriteModelLike {
    bulkWrite: (operations: any[], options?: { ordered?: boolean }) => Promise<{
        upsertedCount?: number;
        modifiedCount?: number;
        matchedCount?: number;
    }>;
}

/**
 * Normalize and validate a catalog seed list before writing to MongoDB.
 * Throws on duplicate slugs or invalid fields so seeding is atomic and safe.
 */
export const normalizeSeedItems = (items: ReportProductSeedInput[]): ReportProductSeedInput[] => {
    const seen = new Set<string>();
    const validFormTypes = new Set<ReportFormType>(['single', 'couple', 'numerology']);

    return items.map((item, idx) => {
        const slug = typeof item.slug === 'string' ? item.slug.trim().toLowerCase() : '';
        if (!slug) {
            throw new Error(`Seed item at index ${idx} is missing a valid slug`);
        }
        if (seen.has(slug)) {
            throw new Error(`Duplicate slug detected in seed input: "${slug}"`);
        }
        seen.add(slug);

        if (!Number.isInteger(item.pricePaise) || item.pricePaise < 0) {
            throw new Error(`Invalid pricePaise for "${slug}": must be a non-negative integer`);
        }

        if (
            !item.targetPageRange ||
            item.targetPageRange.min < 1 ||
            item.targetPageRange.max < item.targetPageRange.min
        ) {
            throw new Error(`Invalid targetPageRange for "${slug}"`);
        }

        if (!validFormTypes.has(item.formType)) {
            throw new Error(`Invalid formType for "${slug}": "${item.formType}"`);
        }

        return {
            slug,
            title: item.title.trim(),
            category: item.category.trim(),
            description: item.description.trim(),
            pricePaise: item.pricePaise,
            targetPageRange: {
                min: item.targetPageRange.min,
                max: item.targetPageRange.max,
            },
            formType: item.formType,
            coverAssetKey: item.coverAssetKey.trim(),
            isActive: item.isActive ?? true,
            sortOrder: item.sortOrder ?? idx,
        };
    });
};

/**
 * Idempotent upsert of ReportProduct documents keyed by unique slug.
 * Safe to run repeatedly without creating duplicates.
 */
export const seedReportProducts = async (
    items: ReportProductSeedInput[],
    model: BulkWriteModelLike = ReportProduct
) => {
    const normalized = normalizeSeedItems(items);
    if (normalized.length === 0) {
        return { total: 0, upsertedCount: 0, modifiedCount: 0, matchedCount: 0 };
    }

    // Fields the admin panel controls (price, copy, visibility, order, cover) are written only when
    // the report is first created; re-running the seed must never undo an admin's edits.
    const operations = normalized.map((doc) => {
        const { pricePaise, title, category, description, targetPageRange, isActive, sortOrder, coverAssetKey, ...structural } = doc;
        return { doc, structural, insertOnly: { pricePaise, title, category, description, targetPageRange, isActive, sortOrder, coverAssetKey } };
    }).map(({ doc, structural, insertOnly }) => ({
        updateOne: {
            filter: { slug: doc.slug },
            update: { $set: structural, $setOnInsert: insertOnly },
            upsert: true,
        },
    }));

    const result = await model.bulkWrite(operations, { ordered: true });
    return {
        total: normalized.length,
        upsertedCount: result.upsertedCount ?? 0,
        modifiedCount: result.modifiedCount ?? 0,
        matchedCount: result.matchedCount ?? 0,
    };
};

export interface SeedIfEmptyModelLike extends BulkWriteModelLike {
    countDocuments: () => Promise<number>;
}

/**
 * Seeds the default 25-report catalog only when the collection is empty.
 * Safe to call on server startup without overwriting existing/edited items.
 */
export const seedReportCatalogIfEmpty = async (
    items: ReportProductSeedInput[] = defaultReportCatalog as ReportProductSeedInput[],
    model: SeedIfEmptyModelLike = ReportProduct
) => {
    const existingCount = await model.countDocuments();
    if (existingCount > 0) {
        return { seeded: false, existingCount };
    }
    const summary = await seedReportProducts(items, model);
    return { seeded: true, existingCount: 0, ...summary };
};

const DEFAULT_CATALOG_PATH = path.resolve(__dirname, 'data', 'reportCatalog.json');

const runCli = async () => {
    if (process.env.NODE_ENV === 'production') {
        throw new Error('Refusing to run seedReportProducts with NODE_ENV=production.');
    }

    const catalogPath = process.argv[2]
        ? path.resolve(process.cwd(), process.argv[2])
        : DEFAULT_CATALOG_PATH;

    if (!fs.existsSync(catalogPath)) {
        throw new Error(
            `Report catalog JSON not found at ${catalogPath}. ` +
            'Provide the 25-report catalog JSON path as an argument before seeding.'
        );
    }

    const raw = JSON.parse(fs.readFileSync(catalogPath, 'utf-8'));
    if (!Array.isArray(raw) || raw.length === 0) {
        throw new Error(`Catalog file ${catalogPath} must be a non-empty JSON array of reports.`);
    }

    const mongoUri = process.env.MONGO_URI || 'mongodb://localhost:27017/vedicastro';
    if (!mongoUri.startsWith('mongodb://localhost') && !mongoUri.startsWith('mongodb://127.0.0.1')) {
        throw new Error(
            `Safety guard: refusing to seed non-local MONGO_URI (${mongoUri.split('@').pop()?.split('/')[0] || 'unknown host'}). ` +
            'Use a local MongoDB instance.'
        );
    }

    await mongoose.connect(mongoUri);
    try {
        const summary = await seedReportProducts(raw);
        console.log('[SeedReportProducts] Complete:', summary);
    } finally {
        await mongoose.disconnect();
    }
};

if (require.main === module) {
    runCli().catch((err) => {
        console.error('[SeedReportProducts] Failed:', err.message);
        process.exit(1);
    });
}
