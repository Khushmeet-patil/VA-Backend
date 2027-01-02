import test from 'node:test';
import assert from 'node:assert/strict';
import ReportProduct from '../models/ReportProduct';
import { createReportCatalogHandlers, ReportCatalogModelLike } from '../controllers/reportCatalogController';
import {
    seedReportProducts,
    seedReportCatalogIfEmpty,
    ReportProductSeedInput,
    BulkWriteModelLike,
    SeedIfEmptyModelLike,
} from '../scripts/seedReportProducts';

const makeMockRes = () => {
    const state: { statusCode: number; body: any } = { statusCode: 200, body: undefined };
    const res = {
        status(code: number) {
            state.statusCode = code;
            return res;
        },
        json(payload: any) {
            state.body = payload;
            return res;
        },
    };
    return { res: res as any, state };
};

const createInMemoryCatalog = (initial: any[] = []) => {
    const docs = initial.map((d) => ({ ...d }));

    const model: ReportCatalogModelLike & SeedIfEmptyModelLike = {
        find(filter) {
            const matched = docs.filter((doc) =>
                Object.entries(filter).every(([k, v]) => doc[k] === v)
            );
            return {
                sort(sortSpec) {
                    const entries = Object.entries(sortSpec);
                    const sorted = [...matched].sort((a, b) => {
                        for (const [field, dir] of entries) {
                            if (a[field] < b[field]) return -1 * dir;
                            if (a[field] > b[field]) return 1 * dir;
                        }
                        return 0;
                    });
                    return {
                        async lean() {
                            return sorted;
                        },
                    };
                },
            };
        },
        findOne(filter) {
            const found =
                docs.find((doc) => Object.entries(filter).every(([k, v]) => doc[k] === v)) ?? null;
            return {
                async lean() {
                    return found;
                },
            };
        },
        async countDocuments() {
            return docs.length;
        },
        async bulkWrite(operations) {
            let upsertedCount = 0;
            let modifiedCount = 0;
            let matchedCount = 0;

            for (const op of operations) {
                const { filter, update, upsert } = op.updateOne;
                const idx = docs.findIndex((doc) =>
                    Object.entries(filter).every(([k, v]) => doc[k] === v)
                );

                if (idx >= 0) {
                    matchedCount += 1;
                    const before = JSON.stringify(docs[idx]);
                    docs[idx] = { ...docs[idx], ...update.$set };
                    if (JSON.stringify(docs[idx]) !== before) {
                        modifiedCount += 1;
                    }
                } else if (upsert) {
                    docs.push({ ...filter, ...update.$setOnInsert, ...update.$set });
                    upsertedCount += 1;
                }
            }

            return { upsertedCount, modifiedCount, matchedCount };
        },
    };

    return { docs, model };
};

const sampleItems: ReportProductSeedInput[] = [
    {
        slug: 'career-blueprint',
        title: 'Career Blueprint Report',
        category: 'Career',
        description: 'Detailed Vedic career and tenth-house analysis.',
        pricePaise: 29900,
        targetPageRange: { min: 18, max: 24 },
        formType: 'single',
        coverAssetKey: 'report_career_blueprint',
        isActive: true,
        sortOrder: 1,
    },
    {
        slug: 'marriage-compatibility',
        title: 'Marriage Compatibility Report',
        category: 'Marriage',
        description: 'Full Ashtakoota and Navamsa compatibility analysis.',
        pricePaise: 39900,
        targetPageRange: { min: 20, max: 28 },
        formType: 'couple',
        coverAssetKey: 'report_marriage_compat',
        isActive: true,
        sortOrder: 2,
    },
    {
        slug: 'numerology-life-path',
        title: 'Numerology Life Path',
        category: 'Numerology',
        description: 'Personal name and birth number report.',
        pricePaise: 14900,
        targetPageRange: { min: 10, max: 14 },
        formType: 'numerology',
        coverAssetKey: 'report_numerology_path',
        isActive: false,
        sortOrder: 3,
    },
];

test('GET /api/reports/catalog returns only active reports sorted by sortOrder', async () => {
    const { model } = createInMemoryCatalog(sampleItems);
    const { getReportCatalog } = createReportCatalogHandlers(model);
    const { res, state } = makeMockRes();

    await getReportCatalog({ query: {} } as any, res);

    assert.equal(state.statusCode, 200);
    assert.equal(state.body.success, true);
    assert.equal(state.body.count, 2);
    assert.deepEqual(
        state.body.data.map((r: any) => r.slug),
        ['career-blueprint', 'marriage-compatibility']
    );
});

test('GET /api/reports/catalog filters by category', async () => {
    const { model } = createInMemoryCatalog(sampleItems);
    const { getReportCatalog } = createReportCatalogHandlers(model);
    const { res, state } = makeMockRes();

    await getReportCatalog({ query: { category: 'Career' } } as any, res);

    assert.equal(state.statusCode, 200);
    assert.equal(state.body.count, 1);
    assert.equal(state.body.data[0].slug, 'career-blueprint');
});

test('GET /api/reports/catalog/:slug returns matching active report and normalizes slug', async () => {
    const { model } = createInMemoryCatalog(sampleItems);
    const { getReportBySlug } = createReportCatalogHandlers(model);
    const { res, state } = makeMockRes();

    await getReportBySlug({ params: { slug: '  CAREER-BLUEPRINT  ' } } as any, res);

    assert.equal(state.statusCode, 200);
    assert.equal(state.body.success, true);
    assert.equal(state.body.data.slug, 'career-blueprint');
    assert.equal(state.body.data.pricePaise, 29900);
});

test('GET /api/reports/catalog/:slug returns 404 for unknown or inactive report', async () => {
    const { model } = createInMemoryCatalog(sampleItems);
    const { getReportBySlug } = createReportCatalogHandlers(model);

    const missing = makeMockRes();
    await getReportBySlug({ params: { slug: 'does-not-exist' } } as any, missing.res);
    assert.equal(missing.state.statusCode, 404);
    assert.equal(missing.state.body.success, false);

    const inactive = makeMockRes();
    await getReportBySlug({ params: { slug: 'numerology-life-path' } } as any, inactive.res);
    assert.equal(inactive.state.statusCode, 404);
    assert.equal(inactive.state.body.success, false);
});

test('seedReportProducts is idempotent and never overwrites admin-edited fields', async () => {
    const { docs, model } = createInMemoryCatalog();

    const first = await seedReportProducts(sampleItems, model);
    assert.equal(first.upsertedCount, 3);
    assert.equal(first.modifiedCount, 0);
    assert.equal(docs.length, 3);

    const second = await seedReportProducts(sampleItems, model);
    assert.equal(second.upsertedCount, 0);
    assert.equal(second.matchedCount, 3);
    assert.equal(second.modifiedCount, 0);
    assert.equal(docs.length, 3);

    const updatedItems = sampleItems.map((item) =>
        item.slug === 'career-blueprint' ? { ...item, pricePaise: 34900 } : item
    );
    const third = await seedReportProducts(updatedItems, model);
    assert.equal(third.upsertedCount, 0);
    assert.equal(third.modifiedCount, 0);
    assert.equal(docs.length, 3);
    // Price is owned by the admin panel: a re-seed keeps the existing value
    assert.equal(docs.find((d) => d.slug === 'career-blueprint')?.pricePaise, sampleItems.find((i) => i.slug === 'career-blueprint')?.pricePaise);
});

test('seedReportProducts rejects duplicate slugs within the same batch', async () => {
    const { model } = createInMemoryCatalog();
    await assert.rejects(
        () => seedReportProducts([sampleItems[0], { ...sampleItems[0], title: 'Dup' }], model),
        /Duplicate slug/
    );
});

test('ReportProduct Mongoose schema validates pricePaise, page range, and formType', () => {
    const valid = new ReportProduct(sampleItems[0]);
    assert.equal(valid.validateSync(), undefined);

    const badPrice = new ReportProduct({ ...sampleItems[0], pricePaise: 199.5 });
    assert.ok(badPrice.validateSync()?.errors?.pricePaise);

    const badRange = new ReportProduct({ ...sampleItems[0], targetPageRange: { min: 20, max: 10 } });
    assert.ok(badRange.validateSync()?.errors?.['targetPageRange.max']);

    const badForm = new ReportProduct({ ...sampleItems[0], formType: 'invalid' as any });
    assert.ok(badForm.validateSync()?.errors?.formType);
});

test('seedReportCatalogIfEmpty seeds only when collection is empty', async () => {
    const { docs, model } = createInMemoryCatalog();

    const first = await seedReportCatalogIfEmpty(sampleItems, model);
    assert.equal(first.seeded, true);
    assert.equal(docs.length, 3);

    const second = await seedReportCatalogIfEmpty(sampleItems, model);
    assert.equal(second.seeded, false);
    assert.equal(second.existingCount, 3);
    assert.equal(docs.length, 3);
});
