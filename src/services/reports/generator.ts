/**
 * Catalog report generator: one blueprint → one complete, personalised, print-ready report.
 *
 *  1. Deterministic chart facts + datasets (facts.ts / datasets.ts)
 *  2. One focused language-model call per chapter, fed ONLY that chapter’s facts
 *  3. Deterministic tables, charts and remedies are printed exactly as computed
 *  4. Rendered as A4 HTML (renderer.ts) and stored; PDF is produced from the same HTML on demand
 */
import { generateGeminiJson, sanitizePromptValue } from '../geminiClient';
import { geminiConfig } from '../../config/gemini';
import { BirthInput } from '../vedicMathEngine';
import { Blueprint, Chapter, DataKey, getBlueprint } from './blueprints';
import { ChartFacts, Person, buildChartFacts, currentDashaLine, sliceFacts } from './facts';
import { Dataset, DatasetContext, REMEDY, TableSpec, buildDataset } from './datasets';
import { chartFromFacts, dashaBarSvg, divisionalChart, scoreBarsHtml } from './charts';
import { RenderDoc, RenderSection, renderCatalogReportHtml } from './renderer';

export interface CatalogReportInput {
    productSlug: string;
    language: string;
    /** Page range promised in the catalog. The report is written and fitted to land inside it. */
    targetPages?: { min: number; max: number };
    /** Single / numerology */
    name?: string; gender?: string; day?: number; month?: number; year?: number; hour?: number; min?: number;
    lat?: number; lon?: number; tzone?: number; place?: string;
    /** Couple */
    mFirstName?: string; mLastName?: string; mDay?: number; mMonth?: number; mYear?: number; mHour?: number; mMinute?: number;
    mLatitude?: number; mLongitude?: number; mTimezone?: number; mPlace?: string;
    fFirstName?: string; fLastName?: string; fDay?: number; fMonth?: number; fYear?: number; fHour?: number; fMinute?: number;
    fLatitude?: number; fLongitude?: number; fTimezone?: number; fPlace?: string;
}

export interface CatalogReportResult {
    title: string;
    subtitle: string;
    html: string;
    summary: string;
    sections: Array<{ heading: string; content: string }>;
}

const SYSTEM =
    'You are a senior Vedic (Jyotish) astrologer and an excellent writer. You write personalised, specific, warm and honest reports in the Parashari tradition. ' +
    'You only interpret the facts you are given; you never invent placements, dates, scores or numbers. You never frighten the reader, never guarantee outcomes and never give medical, legal or financial certainty.';

const langName = (l: string) => (l === 'hi' ? 'Hindi (Devanagari script, natural modern Hindi)' : 'English (clear, simple, warm)');

const runPool = async <T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> => {
    const out: R[] = new Array(items.length);
    let next = 0;
    const worker = async () => {
        while (true) {
            const i = next++;
            if (i >= items.length) return;
            out[i] = await fn(items[i], i);
        }
    };
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
    return out;
};

const toPerson = (i: CatalogReportInput, which: 'single' | 'm' | 'f'): Person => {
    if (which === 'm') {
        const input: BirthInput = { day: Number(i.mDay), month: Number(i.mMonth), year: Number(i.mYear), hour: Number(i.mHour), min: Number(i.mMinute), lat: Number(i.mLatitude), lon: Number(i.mLongitude), tzone: Number(i.mTimezone) };
        return { name: `${i.mFirstName || ''} ${i.mLastName || ''}`.trim() || 'Partner 1', gender: 'male', place: i.mPlace || '', input };
    }
    if (which === 'f') {
        const input: BirthInput = { day: Number(i.fDay), month: Number(i.fMonth), year: Number(i.fYear), hour: Number(i.fHour), min: Number(i.fMinute), lat: Number(i.fLatitude), lon: Number(i.fLongitude), tzone: Number(i.fTimezone) };
        return { name: `${i.fFirstName || ''} ${i.fLastName || ''}`.trim() || 'Partner 2', gender: 'female', place: i.fPlace || '', input };
    }
    const input: BirthInput = {
        day: Number(i.day), month: Number(i.month), year: Number(i.year),
        hour: i.hour !== undefined ? Number(i.hour) : 12, min: i.min !== undefined ? Number(i.min) : 0,
        lat: i.lat !== undefined ? Number(i.lat) : 28.6139, lon: i.lon !== undefined ? Number(i.lon) : 77.209,
        tzone: i.tzone !== undefined ? Number(i.tzone) : 5.5,
    };
    return { name: i.name || 'Seeker', gender: i.gender === 'female' ? 'female' : 'male', place: i.place || '', input };
};

const clip = (v: unknown, max = 6500) => {
    const s = typeof v === 'string' ? v : JSON.stringify(v);
    return s.length > max ? s.slice(0, max) + '…' : s;
};

// -------- deterministic fallback so a chapter is never empty when the model is unavailable
const fallbackChapter = (ch: Chapter, slice: any, datasets: Record<string, Dataset>): { paragraphs: string[]; keyPoints: string[] } => {
    const lines: string[] = [];
    if (slice.houses) lines.push(...slice.houses);
    if (slice.planets) lines.push(...slice.planets);
    (ch.data || []).forEach((k) => {
        const d = datasets[k]?.data;
        if (d && typeof d === 'object') Object.keys(d).slice(0, 3).forEach((key) => {
            const v = d[key];
            if (typeof v === 'string' || typeof v === 'number') lines.push(`${key}: ${v}`);
            else if (Array.isArray(v)) lines.push(`${key}: ${v.slice(0, 4).join('; ')}`);
        });
    });
    return {
        paragraphs: [`${ch.focus}`, lines.join('. ') + '.'],
        keyPoints: [],
    };
};

interface PartOutput { sub: string; paras: string[] }
interface ChapterOutput { heading: string; parts: PartOutput[]; keyPoints: string[] }

/** Each extra part of a chapter looks at the same facts from a different, non-overlapping angle. */
const ANGLES = [
    'the core reading: what the placements say and how they work together',
    'how this shows up in everyday life: concrete patterns, strengths and typical situations',
    'challenges and blind spots, handled honestly, with practical ways forward',
    'timing: how the running and coming periods (use only the dates given) colour this area',
    'people and environment: how others and the surroundings interact with this theme',
    'the next 12 months: realistic opportunities, cautions and priorities',
    'habits and decisions: a practical deep-dive the reader can act on this month',
    'reflection: questions to ask yourself, and how to recognise progress',
];
const MAX_PARTS = ANGLES.length;

/** Words one A4 page holds at the report's type size (measured from the print CSS). */
const WORDS_PER_PAGE = 400;

const isHi = (l: string) => l === 'hi';

interface PartRequest {
    bp: Blueprint; ch: Chapter; lang: string; facts: ChartFacts; facts2?: ChartFacts;
    datasets: Record<string, Dataset>; nowStr: string;
    index: number; total: number; words: number; covered: string[];
}

const writePart = async (r: PartRequest): Promise<{ heading: string; part: PartOutput; keyPoints: string[] } | null> => {
    const { bp, ch, lang, facts, facts2, datasets, nowStr, index, total, words, covered } = r;
    const slice = sliceFacts(facts, ch.houses, ch.planets);
    const payload: any = { person: facts.person.name, chart: slice };
    if (facts2) { payload.partner = { name: facts2.person.name, chart: sliceFacts(facts2, ch.houses, ch.planets) }; }
    (ch.data || []).forEach((k) => { if (datasets[k]) payload[k] = datasets[k].data; });
    if (bp.kind !== 'numerology') payload.runningDasha = currentDashaLine(facts);

    const paraCount = Math.max(2, Math.min(7, Math.round(words / 85)));
    const first = index === 0;
    const multi = total > 1;
    const prompt =
        `Write ${multi ? `PART ${index + 1} OF ${total} of` : 'ONE'} chapter of a paid, personalised PDF report titled "${bp.title}" for ${sanitizePromptValue(facts.person.name)}` +
        `${facts2 ? ` and ${sanitizePromptValue(facts2.person.name)}` : ''}.\n` +
        `Report purpose: ${bp.purpose}\nChapter: "${ch.heading}"\nThis chapter must cover: ${ch.focus}\n` +
        (multi ? `THIS PART'S ANGLE: ${ANGLES[Math.min(index, MAX_PARTS - 1)]}.\nOther parts of the chapter cover the other angles, so stay on this one and do not repeat general points. ${covered.length ? `Already written elsewhere in this chapter: ${covered.join(' | ')}.\n` : ''}` : '') +
        `Language: ${langName(lang)}${lang === 'hi' && first ? ' (translate the chapter heading too)' : ''}.\nToday: ${nowStr}.\n\n` +
        `AUTHORITATIVE FACTS (use only these; never invent placements, dates or numbers):\n${clip(payload)}\n\n` +
        `Rules:\n- Address the reader as "you" (for two people, refer to them by name).\n` +
        `- ${paraCount} paragraphs of 3–5 sentences each, AT LEAST ${words} words in total (this length is required).\n` +
        `- Name the specific placements (planet, sign, house, nakshatra, period dates) and explain what each means in daily life.\n` +
        `- Be balanced: state difficulties honestly but always give a constructive way forward. No fear, no guarantees, no medical/legal/financial certainty.\n` +
        `- If the facts say something is absent (no dosha, no yoga), say so plainly and calmly.\n- Do not repeat generic astrology definitions the reader does not need; do not mention that you are an AI.\n` +
        `- "subheading": a short title (3–6 words) for this part.\n` +
        (first ? `- Also give exactly 3 key takeaways for the WHOLE chapter (each under 18 words).\n` : '- keyPoints: return an empty array.\n') +
        `Return JSON: {"heading": string, "subheading": string, "paragraphs": string[], "keyPoints": string[]}.`;

    const schema = {
        type: 'OBJECT',
        properties: {
            heading: { type: 'STRING' },
            subheading: { type: 'STRING' },
            paragraphs: { type: 'ARRAY', items: { type: 'STRING' } },
            keyPoints: { type: 'ARRAY', items: { type: 'STRING' } },
        },
        required: ['heading', 'subheading', 'paragraphs', 'keyPoints'],
    };

    let lastErr: any;
    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            const out: any = await generateGeminiJson({
                systemInstruction: SYSTEM,
                model: geminiConfig.defaultModel,
                maxOutputTokens: Math.min(8000, Math.ceil(words * (isHi(lang) ? 6 : 2.4)) + 900),
                responseSchema: schema,
                prompt,
            });
            const paras = (Array.isArray(out?.paragraphs) ? out.paragraphs : []).map((p: any) => String(p).trim()).filter(Boolean);
            if (paras.length >= 2) {
                return {
                    heading: isHi(lang) && out.heading ? String(out.heading) : ch.heading,
                    part: { sub: String(out.subheading || '').trim(), paras },
                    keyPoints: (Array.isArray(out.keyPoints) ? out.keyPoints : []).map((k: any) => String(k).trim()).filter(Boolean).slice(0, 4),
                };
            }
            lastErr = new Error('empty part');
        } catch (e: any) {
            lastErr = e;
        }
    }
    console.error(`[Report] "${ch.heading}" part ${index + 1}/${total} failed:`, lastErr?.message);
    return null;
};

const wordCount = (paras: string[]) => paras.reduce((n, p) => n + p.split(/\s+/).filter(Boolean).length, 0);

/** Flatten parts into renderer paragraphs; a part's subheading is marked with "## ". */
const flatten = (parts: PartOutput[]): string[] =>
    parts.flatMap((p) => (parts.length > 1 && p.sub ? ['## ' + p.sub, ...p.paras] : p.paras));

// ---- page counting: measured on the real print layout so the promise in the catalog holds
type PageCounter = (html: string) => Promise<number | null>;

const countPagesWithBrowser: PageCounter = async (html) => {
    try {
        const puppeteer = await import('puppeteer');
        const browser = await puppeteer.default.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });
        try {
            const page = await browser.newPage();
            await page.setContent(html, { waitUntil: 'networkidle0' });
            const pdf = await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true });
            const matches = Buffer.from(pdf).toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g);
            return matches ? matches.length : null;
        } finally {
            await browser.close();
        }
    } catch (e: any) {
        console.warn('[Report] page count unavailable, using an estimate:', e?.message);
        return null;
    }
};

let pageCounter: PageCounter = countPagesWithBrowser;
/** Lets tests or another environment supply its own page counter. */
export const setPageCounter = (fn: PageCounter) => { pageCounter = fn; };

const tablePages = (tables: TableSpec[]) => tables.reduce((n, t) => n + 0.12 + t.rows.length / 38, 0);

const planetTable = (f: ChartFacts): TableSpec => ({
    title: f.person.name ? `Planetary Positions — ${f.person.name}` : 'Planetary Positions',
    head: ['Planet', 'Sign', 'Degree', 'House', 'Nakshatra (pada)', 'Status'],
    rows: [
        ['Ascendant', f.ascendant.sign, `${f.ascendant.degree}°`, '1', f.ascendant.nakshatra, `Lord: ${f.ascendant.lord}`],
        ...f.planets.map((p) => [
            p.name, p.sign, `${p.degree}°`, String(p.house), `${p.nakshatra} (${p.pada})`,
            [p.dignity !== 'Neutral' ? p.dignity : '', p.retrograde ? 'Retrograde' : '', p.combust ? 'Combust' : ''].filter(Boolean).join(', ') || '—',
        ]),
    ],
});

export const generateCatalogReport = async (input: CatalogReportInput, now: Date = new Date()): Promise<CatalogReportResult> => {
    const bp = getBlueprint(input.productSlug);
    if (!bp) throw new Error(`No report blueprint for "${input.productSlug}"`);
    const lang = input.language === 'hi' ? 'hi' : 'en';
    const nowStr = now.toISOString().slice(0, 10);

    const p1 = toPerson(input, bp.kind === 'couple' ? 'm' : 'single');
    const facts = buildChartFacts(p1, now);
    const facts2 = bp.kind === 'couple' ? buildChartFacts(toPerson(input, 'f'), now) : undefined;

    // ---- datasets used by any chapter (computed once)
    const ctx: DatasetContext = { facts, facts2, now, language: lang };
    const keys: DataKey[] = [];
    bp.chapters.forEach((c) => (c.data || []).forEach((k) => { if (keys.indexOf(k) < 0) keys.push(k); }));
    const datasets: Record<string, Dataset> = {};
    keys.forEach((k) => {
        try { datasets[k] = buildDataset(k, ctx); } catch (e: any) { console.error(`[Report] dataset ${k} failed:`, e?.message); datasets[k] = { data: {}, tables: [] }; }
    });

    // ---- length plan: how many words each chapter needs to land inside the promised page range
    const range = input.targetPages && input.targetPages.min >= 1 && input.targetPages.max >= input.targetPages.min ? input.targetPages : null;
    const targetPages = range ? range.min + (range.max - range.min) * 0.5 : 0;
    const allTables = keys.flatMap((k) => datasets[k]?.tables || []);
    const fixedPages = 5.5 + tablePages(allTables) + bp.chapters.length * 0.3;
    let perChapterWords = 280;
    if (range) perChapterWords = Math.max(200, Math.round(((targetPages - fixedPages) * WORDS_PER_PAGE) / bp.chapters.length));
    const partsPer = Math.max(1, Math.min(MAX_PARTS, Math.round(perChapterWords / 300)));
    const partWords = Math.round(perChapterWords / partsPer);

    // ---- chapters (AI): every part of every chapter is an independent call, 6 at a time
    const jobs = bp.chapters.flatMap((ch, ci) => Array.from({ length: partsPer }, (_, pi) => ({ ci, pi, ch })));
    const results = await runPool(jobs, 10, (j) => writePart({
        bp, ch: j.ch, lang, facts, facts2, datasets, nowStr, index: j.pi, total: partsPer, words: partWords, covered: [],
    }));
    const outputs: ChapterOutput[] = bp.chapters.map((ch, ci) => {
        const mine = jobs.map((j, ji) => (j.ci === ci ? results[ji] : undefined)).filter((r): r is NonNullable<typeof r> => !!r);
        if (mine.length === 0) {
            const fb = fallbackChapter(ch, sliceFacts(facts, ch.houses, ch.planets), datasets);
            console.error(`[Report] chapter "${ch.heading}" fell back to computed facts`);
            return { heading: ch.heading, parts: [{ sub: '', paras: fb.paragraphs }], keyPoints: [] };
        }
        return { heading: mine[0].heading, parts: mine.map((m) => m.part), keyPoints: mine[0].keyPoints };
    });

    // ---- attach computed tables to chapters (by hint, else first chapter that requested the dataset)
    const sections: RenderSection[] = bp.chapters.map((ch, i) => ({
        heading: outputs[i].heading, paragraphs: flatten(outputs[i].parts), keyPoints: outputs[i].keyPoints, tables: [], visuals: [],
    }));
    keys.forEach((k) => {
        const idxs = bp.chapters.map((c, i) => ((c.data || []).indexOf(k) >= 0 ? i : -1)).filter((i) => i >= 0);
        (datasets[k]?.tables || []).forEach((t) => {
            let target = idxs[0];
            if (t.chapterHint) {
                const hit = bp.chapters.findIndex((c) => c.heading.toLowerCase().indexOf(t.chapterHint!.toLowerCase()) >= 0 && idxs.indexOf(bp.chapters.indexOf(c)) >= 0);
                if (hit >= 0) target = hit;
            }
            if (target !== undefined) sections[target].tables.push(t);
        });
    });

    // ---- visuals
    const glanceVisuals: string[] = [];
    const glanceTables: TableSpec[] = [];
    if (bp.kind === 'single') {
        glanceVisuals.push(chartFromFacts(facts, `Birth Chart (D1) — ${facts.person.name}`));
        if (bp.visuals.indexOf('navamsa') >= 0) glanceVisuals.push(divisionalChart(facts, 'D9', 'Navamsa (D9)'));
        if (bp.visuals.indexOf('dasamsa') >= 0) glanceVisuals.push(divisionalChart(facts, 'D10', 'Dasamsa (D10)'));
        if (bp.visuals.indexOf('saptamsa') >= 0) glanceVisuals.push(divisionalChart(facts, 'D7', 'Saptamsa (D7)'));
        if (bp.visuals.indexOf('dashaBar') >= 0) glanceVisuals.push(dashaBarSvg(facts));
        glanceTables.push(planetTable(facts));
    } else if (bp.kind === 'couple' && facts2) {
        glanceVisuals.push(chartFromFacts(facts, `${facts.person.name} — Birth Chart`), chartFromFacts(facts2, `${facts2.person.name} — Birth Chart`));
        const m = datasets.match?.data;
        if (m && bp.visuals.indexOf('gunaBars') >= 0 && datasets.match.tables[0]) {
            const rows = datasets.match.tables[0].rows.map((r) => { const [got, max] = r[3].split('/').map(Number); return { label: r[0], got, max }; });
            glanceVisuals.push(scoreBarsHtml(rows, m.total));
        }
        glanceTables.push(planetTable(facts), planetTable(facts2));
    } else if (bp.kind === 'numerology') {
        // Lo Shu and lucky elements are printed through the numerology dataset tables
        glanceTables.push(...(datasets.numerology?.tables.slice(0, 2) || []));
        sections.forEach((s) => { s.tables = s.tables.filter((t) => glanceTables.indexOf(t) < 0); });
    }

    // ---- remedies table (deterministic) + weak-planet aware
    let remediesTable: TableSpec | null = null;
    let weakNames: string[] = [];
    if (bp.kind !== 'numerology') {
        const weakData = buildDataset('weakPlanets', ctx).data;
        weakNames = bp.kind === 'couple' ? [] : (weakData.weakPlanets || []).map((w: any) => w.planet).filter((n: string) => n !== 'Rahu' && n !== 'Ketu');
        const wanted: string[] = [];
        (bp.remedyPlanets || []).concat(weakNames.slice(0, 3)).forEach((n) => { if (wanted.indexOf(n) < 0 && REMEDY[n]) wanted.push(n); });
        if (wanted.length === 0) wanted.push(facts.houses[0].lord);
        remediesTable = {
            title: 'Planet-wise Remedies',
            head: ['Planet', 'Why it is listed', 'Mantra (108 times)', 'Day', 'Deity', 'Charity', 'Colour'],
            rows: wanted.map((n) => {
                const pf = facts.planets.find((p) => p.name === n)!;
                const why = weakNames.indexOf(n) >= 0 ? `Needs support: ${pf.sign}, house ${pf.house}${pf.dignity === 'Debilitated' ? ', debilitated' : ''}${pf.combust ? ', combust' : ''}` : `Key to this report: ${pf.sign}, house ${pf.house}`;
                const r = REMEDY[n];
                return [n, why, r.mantra, r.day, r.deity, r.charity, r.colour];
            }),
            note: 'Remedies are traditional practices of discipline and faith. Begin with the easiest — mantra and charity — and be consistent.',
        };
    }

    // ---- summary + practice plan (one call)
    const keyPoints = sections.map((s) => `${s.heading}: ${s.keyPoints.join(' / ')}`).join('\n');
    let summary = '';
    let highlights: string[] = [];
    let practice: string[] = [];
    try {
        const out: any = await generateGeminiJson({
            systemInstruction: SYSTEM,
            model: geminiConfig.defaultModel,
            maxOutputTokens: 1400,
            responseSchema: {
                type: 'OBJECT',
                properties: { summary: { type: 'STRING' }, highlights: { type: 'ARRAY', items: { type: 'STRING' } }, practice: { type: 'ARRAY', items: { type: 'STRING' } } },
                required: ['summary', 'highlights', 'practice'],
            },
            prompt:
                `Report: "${bp.title}" for ${sanitizePromptValue(facts.person.name)}${facts2 ? ` and ${sanitizePromptValue(facts2.person.name)}` : ''}. Language: ${langName(lang)}.\n` +
                `Purpose: ${bp.purpose}\nKey facts: ascendant ${facts.ascendant.sign}, Moon ${facts.moon.sign} in ${facts.moon.nakshatra}; ${currentDashaLine(facts)}; yogas: ${facts.yogas.map((y) => y.name).join(', ') || 'none notable'}.\n` +
                `Chapter takeaways:\n${clip(keyPoints, 4000)}\n\n` +
                `Write: (1) "summary": 110–150 words, warm and specific, the overall story of this report; (2) "highlights": 4–5 short bullet points naming the most important findings; ` +
                `(3) "practice": 6 concrete, realistic actions for ${bp.practiceFocus}. Weak/needs-support planets: ${weakNames.join(', ') || 'none'}. No guarantees, no fear.`,
        });
        summary = String(out?.summary || '').trim();
        highlights = (Array.isArray(out?.highlights) ? out.highlights : []).map((h: any) => String(h).trim()).filter(Boolean);
        practice = (Array.isArray(out?.practice) ? out.practice : []).map((h: any) => String(h).trim()).filter(Boolean);
    } catch (e: any) {
        console.error('[Report] summary call failed:', e?.message);
    }
    if (!summary) summary = `${bp.purpose} This report is prepared from the exact birth details of ${facts.person.name}${facts2 ? ` and ${facts2.person.name}` : ''}: ascendant ${facts.ascendant.sign}, Moon in ${facts.moon.sign} (${facts.moon.nakshatra}). ${bp.kind !== 'numerology' ? currentDashaLine(facts) + '.' : ''}`;
    if (!practice.length && remediesTable) practice = remediesTable.rows.map((r) => `${r[3]}: chant "${r[2]}" and practise ${r[5].toLowerCase()} in service of ${r[4]}.`);

    const names = facts2 ? `${facts.person.name} & ${facts2.person.name}` : facts.person.name;
    const metaLines = bp.kind === 'couple' && facts2
        ? [`${facts.person.name}: ${facts.birthLine}`, `${facts2.person.name}: ${facts2.birthLine}`]
        : bp.kind === 'numerology'
            ? [`${facts.person.name}`, `Date of birth: ${facts.person.input.day}-${facts.person.input.month}-${facts.person.input.year}`]
            : [`${facts.person.name}`, facts.birthLine, `Ascendant ${facts.ascendant.sign} • Moon ${facts.moon.sign} • ${facts.moon.nakshatra}`];

    const disclaimer = [
        'Astrology offers guidance based on tradition and interpretation; it is not a substitute for professional medical, legal, financial or psychological advice.',
        'Predictions describe tendencies, not certainties — your choices and circumstances shape outcomes.',
        bp.guardrail || '',
    ].filter(Boolean);

    const doc: RenderDoc = {
        title: bp.title,
        subtitle: `Prepared for ${names}`,
        lang,
        metaLines,
        summary,
        highlights,
        glanceVisuals,
        glanceTables,
        sections,
        remediesTable,
        practice,
        method: bp.method,
        disclaimer,
        generatedOn: nowStr,
    };

    const refresh = () => { sections.forEach((sec, i) => { sec.paragraphs = flatten(outputs[i].parts); }); };
    const estimate = () => fixedPages + sections.reduce((n, sec) => n + wordCount(sec.paragraphs.filter((p) => p.indexOf('## ') !== 0)) / WORDS_PER_PAGE, 0);
    const measure = async (): Promise<number> => {
        const counted = await pageCounter(renderCatalogReportHtml(doc));
        return counted ?? Math.round(estimate());
    };

    // ---- fit to the promised range: measure the real layout, then add or remove whole parts
    if (range) {
        for (let round = 0; round < 3; round++) {
            const pages = await measure();
            console.log(`[Report] ${bp.slug}: ${pages} pages (target ${range.min}-${range.max})`);
            if (pages >= range.min && pages <= range.max) break;

            if (pages > range.max) {
                let toCut = (pages - targetPages) * WORDS_PER_PAGE;
                while (toCut > 0) {
                    const victim = outputs.filter((o) => o.parts.length > 1).sort((a, b) => b.parts.length - a.parts.length)[0];
                    if (!victim) break;
                    const removed = victim.parts.pop()!;
                    toCut -= wordCount(removed.paras);
                }
                refresh();
            } else {
                const need = Math.ceil(((targetPages - pages) * WORDS_PER_PAGE) / Math.max(200, partWords));
                const adds: Array<{ ci: number }> = [];
                const counts = outputs.map((o) => o.parts.length);
                for (let n = 0; n < Math.min(need, 24); n++) {
                    let best = -1;
                    counts.forEach((c, ci) => { if (c < MAX_PARTS && (best < 0 || c < counts[best])) best = ci; });
                    if (best < 0) break;
                    adds.push({ ci: best });
                    counts[best] += 1;
                }
                if (adds.length === 0) break;
                const seen = outputs.map((o) => o.parts.length);
                const extra = await runPool(adds, 10, (a) => {
                    const idx = seen[a.ci]++;
                    return writePart({
                        bp, ch: bp.chapters[a.ci], lang, facts, facts2, datasets, nowStr, index: idx, total: MAX_PARTS,
                        words: Math.max(200, partWords), covered: outputs[a.ci].parts.map((p) => p.sub).filter(Boolean),
                    });
                });
                let added = 0;
                extra.forEach((r, i) => { if (r) { outputs[adds[i].ci].parts.push(r.part); added++; } });
                refresh();
                if (added === 0) break;
            }
        }
    }

    return {
        title: bp.title,
        subtitle: doc.subtitle,
        html: renderCatalogReportHtml(doc),
        summary,
        sections: sections.map((s) => ({ heading: s.heading, content: s.paragraphs.map((p) => p.replace(/^## /, '')).join('\n\n') })),
    };
};
