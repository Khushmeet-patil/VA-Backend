/**
 * Computed datasets that chapters can request (transits, Sade Sati cycles, muhurat scores, gem logic,
 * nakshatra profile, numerology, compatibility). Each returns `data` for the language model and
 * `tables` that are printed in the report exactly as computed (never written by the model).
 */
import {
    BirthInput,
    NAKSHATRAS,
    SIGNS,
    SIGN_LORDS,
    computeAshtakootaMatching,
    computeNumerologyTable,
    computePlanets,
} from '../vedicMathEngine';
import { ChartFacts, Person, PlanetFact, buildChartFacts, currentDashaLine, dignityOf, fmtDate } from './facts';
import { DataKey } from './blueprints';

export interface TableSpec { title?: string; head: string[]; rows: string[][]; note?: string; chapterHint?: string }
export interface Dataset { data: any; tables: TableSpec[] }

export interface DatasetContext {
    facts: ChartFacts;
    facts2?: ChartFacts;
    now: Date;
    language: string;
}

const DAY_MS = 24 * 3600 * 1000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const dStr = (d: Date) => `${String(d.getUTCDate()).padStart(2, '0')} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
const ordinal = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
const houseFrom = (signIndex: number, refIndex: number) => ((signIndex - refIndex + 12) % 12) + 1;

/** Sky at a date (12:00 local of the birth timezone), using the birth location */
const skyAt = (input: BirthInput, date: Date) =>
    computePlanets({
        day: date.getUTCDate(),
        month: date.getUTCMonth() + 1,
        year: date.getUTCFullYear(),
        hour: 12,
        min: 0,
        lat: Number(input.lat),
        lon: Number(input.lon),
        tzone: Number(input.tzone ?? 5.5),
    });

const planetOf = (sky: ReturnType<typeof computePlanets>, name: string) => sky.planets.find((p) => p.name === name)!;

// ------------------------------------------------------------------ static knowledge
export const REMEDY: Record<string, { mantra: string; day: string; deity: string; charity: string; gem: string; uparatna: string; metal: string; finger: string; rudraksha: string; colour: string }> = {
    Sun: { mantra: 'Om Hram Hreem Hraum Sah Suryaya Namah', day: 'Sunday', deity: 'Surya / Lord Vishnu', charity: 'wheat, jaggery or copper', gem: 'Ruby', uparatna: 'Garnet / Red Spinel', metal: 'Gold or copper', finger: 'Ring finger', rudraksha: '1 or 12 Mukhi', colour: 'Saffron / Red' },
    Moon: { mantra: 'Om Shram Shreem Shraum Sah Chandraya Namah', day: 'Monday', deity: 'Lord Shiva / Goddess Parvati', charity: 'rice, milk or white sweets', gem: 'Pearl', uparatna: 'Moonstone', metal: 'Silver', finger: 'Little finger', rudraksha: '2 Mukhi', colour: 'White / Cream' },
    Mars: { mantra: 'Om Kram Kreem Kraum Sah Bhaumaya Namah', day: 'Tuesday', deity: 'Hanuman / Kartikeya', charity: 'red lentils (masoor) or jaggery', gem: 'Red Coral', uparatna: 'Red Carnelian', metal: 'Copper or gold', finger: 'Ring finger', rudraksha: '3 Mukhi', colour: 'Red / Maroon' },
    Mercury: { mantra: 'Om Bram Breem Braum Sah Budhaya Namah', day: 'Wednesday', deity: 'Lord Vishnu / Ganesha', charity: 'green moong or green cloth', gem: 'Emerald', uparatna: 'Peridot / Green Tourmaline', metal: 'Gold or silver', finger: 'Little finger', rudraksha: '4 Mukhi', colour: 'Green' },
    Jupiter: { mantra: 'Om Gram Greem Graum Sah Gurave Namah', day: 'Thursday', deity: 'Brihaspati / Lord Vishnu', charity: 'chana dal, turmeric or yellow items', gem: 'Yellow Sapphire', uparatna: 'Yellow Topaz / Citrine', metal: 'Gold', finger: 'Index finger', rudraksha: '5 Mukhi', colour: 'Yellow' },
    Venus: { mantra: 'Om Dram Dreem Draum Sah Shukraya Namah', day: 'Friday', deity: 'Goddess Lakshmi', charity: 'white rice, ghee or sugar', gem: 'Diamond', uparatna: 'White Zircon / Opal', metal: 'Silver or platinum', finger: 'Middle or ring finger', rudraksha: '6 Mukhi', colour: 'White / Pastel' },
    Saturn: { mantra: 'Om Pram Preem Praum Sah Shanaischaraya Namah', day: 'Saturday', deity: 'Shani Dev / Hanuman', charity: 'black sesame, mustard oil or iron items', gem: 'Blue Sapphire', uparatna: 'Amethyst', metal: 'Iron or silver', finger: 'Middle finger', rudraksha: '7 or 14 Mukhi', colour: 'Dark Blue / Black' },
    Rahu: { mantra: 'Om Bhram Bhreem Bhraum Sah Rahave Namah', day: 'Saturday', deity: 'Goddess Durga / Bhairava', charity: 'black or blue items, food for the needy', gem: 'Hessonite (Gomed)', uparatna: 'Orange Zircon', metal: 'Silver or ashtadhatu', finger: 'Middle finger', rudraksha: '8 Mukhi', colour: 'Smoky Blue / Grey' },
    Ketu: { mantra: 'Om Shram Shreem Shraum Sah Ketave Namah', day: 'Tuesday', deity: 'Lord Ganesha / Bhairava', charity: 'blankets, feeding dogs', gem: "Cat's Eye (Lehsunia)", uparatna: 'Tiger’s Eye', metal: 'Silver or ashtadhatu', finger: 'Middle finger', rudraksha: '9 Mukhi', colour: 'Brown / Multi' },
};

const NAK_DEITY = ['Ashwini Kumaras', 'Yama', 'Agni', 'Brahma (Prajapati)', 'Soma (Chandra)', 'Rudra', 'Aditi', 'Brihaspati', 'Nagas (Sarpa)', 'Pitris (Ancestors)', 'Bhaga', 'Aryaman', 'Savitar', 'Tvashtar (Vishwakarma)', 'Vayu', 'Indra–Agni', 'Mitra', 'Indra', 'Nirriti', 'Apas (Waters)', 'Vishvadevas', 'Vishnu', 'Vasus', 'Varuna', 'Aja Ekapada', 'Ahir Budhnya', 'Pushan'];
const NAK_SYMBOL = ['Horse’s head', 'Yoni', 'Razor / flame', 'Chariot', 'Deer’s head', 'Teardrop', 'Bow and quiver', 'Cow’s udder / lotus', 'Coiled serpent', 'Royal throne', 'Front legs of a bed', 'Back legs of a bed', 'Hand', 'Bright jewel', 'Young sprout swaying in wind', 'Triumphal arch', 'Lotus', 'Earring / umbrella', 'Bunch of roots', 'Winnowing fan', 'Elephant tusk', 'Ear / three footprints', 'Drum', 'Empty circle (100 healers)', 'Front legs of funeral cot', 'Back legs of funeral cot', 'Fish / drum'];
const NAK_LORDS = ['Ketu', 'Venus', 'Sun', 'Moon', 'Mars', 'Rahu', 'Jupiter', 'Saturn', 'Mercury'];

// ------------------------------------------------------------------ generic helpers
const planetLine = (p: PlanetFact) =>
    `${p.name} in ${p.sign} (house ${p.house}${p.dignity !== 'Neutral' ? `, ${p.dignity.toLowerCase()}` : ''}${p.retrograde ? ', retrograde' : ''}${p.combust ? ', combust' : ''})`;

// ------------------------------------------------------------------ datasets
const dashaSet = (ctx: DatasetContext): Dataset => {
    const f = ctx.facts;
    const timeline = f.dasha.timeline;
    const rows = timeline.map((d) => {
        const pf = f.planets.find((p) => p.name === d.planet);
        return [d.planet, fmtDate(d.startMs), fmtDate(d.endMs), `${d.years}`, pf ? `${pf.sign}, house ${pf.house}${pf.dignity !== 'Neutral' ? ` (${pf.dignity.toLowerCase()})` : ''}` : ''];
    });
    const tables: TableSpec[] = [
        { title: 'Vimshottari Mahadasha Timeline', head: ['Planet', 'From', 'To', 'Years', 'Natal position'], rows, chapterHint: 'Major Periods' },
    ];
    if (f.dasha.subPeriods.length) {
        tables.push({
            title: `Antardashas within ${f.dasha.current?.planet} Mahadasha`,
            head: ['Antardasha', 'From', 'To', 'Natal position'],
            rows: f.dasha.subPeriods.map((d) => {
                const pf = f.planets.find((p) => p.name === d.planet);
                return [d.planet, fmtDate(d.startMs), fmtDate(d.endMs), pf ? `${pf.sign}, house ${pf.house}` : ''];
            }),
            chapterHint: 'Next Antardashas',
        });
    }
    return {
        data: {
            running: currentDashaLine(f),
            mahadashas: timeline.map((d) => `${d.planet}: ${fmtDate(d.startMs)} – ${fmtDate(d.endMs)}`),
            antardashas: f.dasha.subPeriods.map((d) => `${d.planet}: ${fmtDate(d.startMs)} – ${fmtDate(d.endMs)}`),
            nextMahadasha: f.dasha.next ? `${f.dasha.next.planet} from ${fmtDate(f.dasha.next.startMs)}` : null,
            dashaLordPlacement: f.dasha.current ? planetLine(f.planets.find((p) => p.name === f.dasha.current!.planet)!) : null,
            antarLordPlacement: f.dasha.currentSub ? planetLine(f.planets.find((p) => p.name === f.dasha.currentSub!.planet)!) : null,
        },
        tables,
    };
};

const yogasSet = (ctx: DatasetContext): Dataset => ({
    data: { yogas: ctx.facts.yogas.map((y) => `${y.name}: ${y.detail}`), none: ctx.facts.yogas.length === 0 },
    tables: ctx.facts.yogas.length
        ? [{ title: 'Yogas & Doshas Detected', head: ['Name', 'Type', 'What it means'], rows: ctx.facts.yogas.map((y) => [y.name, y.kind === 'yoga' ? 'Yoga' : 'Dosha', y.detail]) }]
        : [],
});

const divisionalSet = (id: 'D9' | 'D10' | 'D7', label: string) => (ctx: DatasetContext): Dataset => {
    const f = ctx.facts;
    const d = f.divisional[id];
    const vargottama = f.planets.filter((p) => d.planets[p.name] === p.sign).map((p) => p.name);
    const rows = f.planets.map((p) => [p.name, p.sign, d.planets[p.name] || '—', d.planets[p.name] === p.sign ? 'Vargottama' : '']);
    const strongInDiv = f.planets.filter((p) => {
        const sIdx = SIGNS.indexOf((d.planets[p.name] || '') as any);
        return sIdx >= 0 && p.name !== 'Rahu' && p.name !== 'Ketu' && dignityOf(p.name, sIdx) !== 'Neutral';
    }).map((p) => `${p.name} in ${d.planets[p.name]} (${dignityOf(p.name, SIGNS.indexOf(d.planets[p.name] as any)).toLowerCase()})`);
    return {
        data: {
            [`${label}Lagna`]: d.lagna,
            [`${label}Lord`]: SIGN_LORDS[d.lagnaIndex],
            planetsInD1AndDivisional: rows.map((r) => `${r[0]}: D1 ${r[1]} → ${id} ${r[2]}${r[3] ? ' (Vargottama)' : ''}`),
            vargottama,
            dignifiedInDivisional: strongInDiv,
            [`${label}SeventhHouseSign`]: SIGNS[(d.lagnaIndex + 6) % 12],
            [`${label}TenthHouseSign`]: SIGNS[(d.lagnaIndex + 9) % 12],
            [`${label}FifthHouseSign`]: SIGNS[(d.lagnaIndex + 4) % 12],
        },
        tables: [{ title: `Birth chart vs ${label} (${id}) placements`, head: ['Planet', 'D1 sign', `${id} sign`, 'Note'], rows }],
    };
};

const weakSet = (ctx: DatasetContext): Dataset => {
    const f = ctx.facts;
    const rows: string[][] = [];
    const weak: Array<{ planet: string; issues: string[] }> = [];
    const strong: string[] = [];
    f.planets.forEach((p) => {
        const issues: string[] = [];
        if (p.dignity === 'Debilitated') issues.push('debilitated');
        if (p.combust) issues.push('combust (too close to the Sun)');
        if (p.retrograde) issues.push('retrograde');
        if ([6, 8, 12].indexOf(p.house) >= 0 && p.name !== 'Rahu' && p.name !== 'Ketu') issues.push(`placed in house ${p.house}`);
        const lordsBad = p.rulesHouses.filter((h) => [6, 8, 12].indexOf(h) >= 0);
        if (lordsBad.length && p.name !== 'Rahu' && p.name !== 'Ketu') issues.push(`rules house ${lordsBad.join('/')}`);
        if (p.name === 'Rahu' || p.name === 'Ketu') issues.length = 0;
        const good = p.dignity === 'Exalted' || p.dignity === 'Own sign';
        if (good) strong.push(`${p.name} (${p.dignity.toLowerCase()} in ${p.sign})`);
        if (issues.length && !good) weak.push({ planet: p.name, issues });
        rows.push([
            p.name,
            `${p.sign} ${p.degree}°`,
            `${p.house}`,
            p.dignity,
            issues.length ? issues.join('; ') : good ? 'Strong' : 'Steady',
        ]);
    });
    return {
        data: { weakPlanets: weak, strongPlanets: strong, allPlacements: f.planets.map(planetLine) },
        tables: [{ title: 'Planetary Strength Summary', head: ['Planet', 'Sign & degree', 'House', 'Dignity', 'Assessment'], rows, chapterHint: 'Strength' }],
    };
};

const manglikSet = (ctx: DatasetContext): Dataset => {
    const m = ctx.facts.manglik;
    const mars = ctx.facts.planets.find((p) => p.name === 'Mars')!;
    return {
        data: {
            marsPlacement: planetLine(mars),
            fromLagna: [1, 2, 4, 7, 8, 12].indexOf(mars.house) >= 0,
            fromMoon: m.fromMoon,
            fromVenus: m.fromVenus,
            cancellations: m.cancellations,
            netAssessment: m.net,
        },
        tables: [{
            title: 'Manglik Check',
            head: ['Reference', 'Mars position', 'Manglik?'],
            rows: [
                ['From Lagna', `House ${mars.house}`, [1, 2, 4, 7, 8, 12].indexOf(mars.house) >= 0 ? 'Yes' : 'No'],
                ['From Moon', 'see chart', m.fromMoon ? 'Yes' : 'No'],
                ['From Venus', 'see chart', m.fromVenus ? 'Yes' : 'No'],
                ['Cancellations', m.cancellations.join('; ') || 'None found', ''],
            ],
            note: m.net,
        }],
    };
};

const kalsarpaSet = (ctx: DatasetContext): Dataset => ({
    data: { kalsarpa: ctx.facts.kalsarpa.one_line, present: ctx.facts.kalsarpa.present, name: ctx.facts.kalsarpa.name },
    tables: [],
});

const karmicSet = (ctx: DatasetContext): Dataset => {
    const f = ctx.facts;
    const rahu = f.planets.find((p) => p.name === 'Rahu')!;
    const ketu = f.planets.find((p) => p.name === 'Ketu')!;
    const candidates = f.planets.filter((p) => ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn'].indexOf(p.name) >= 0);
    const ak = candidates.reduce((a, b) => (b.degree > a.degree ? b : a));
    const AK_DEITY: Record<string, string> = { Sun: 'Shiva / Surya', Moon: 'Goddess Parvati / Lakshmi', Mars: 'Hanuman / Kartikeya', Mercury: 'Vishnu / Ganesha', Jupiter: 'Vishnu / Guru', Venus: 'Lakshmi / Durga', Saturn: 'Shani Dev / Hanuman' };
    return {
        data: {
            rahu: planetLine(rahu),
            ketu: planetLine(ketu),
            atmakaraka: `${ak.name} (highest degree, ${ak.degree}° in ${ak.sign}, house ${ak.house})`,
            atmakarakaNavamsa: f.divisional.D9.planets[ak.name],
            traditionalDeityIndication: AK_DEITY[ak.name],
            fifthLord: `${f.houses[4].lord} in house ${f.houses[4].lordHouse}`,
            ninthLord: `${f.houses[8].lord} in house ${f.houses[8].lordHouse}`,
        },
        tables: [{
            title: 'Karmic Indicators',
            head: ['Indicator', 'Placement'],
            rows: [
                ['Rahu (growth edge)', `${rahu.sign}, house ${rahu.house}`],
                ['Ketu (mastery/detachment)', `${ketu.sign}, house ${ketu.house}`],
                ['Atmakaraka', `${ak.name} — ${ak.sign} ${ak.degree}°`],
                ['Traditional deity indication', AK_DEITY[ak.name]],
            ],
        }],
    };
};

const nakshatraSet = (ctx: DatasetContext): Dataset => {
    const f = ctx.facts;
    const idx = NAKSHATRAS.indexOf(f.moon.nakshatra as any);
    const ascIdx = NAKSHATRAS.indexOf(f.ascendant.nakshatra as any);
    const sun = f.planets.find((p) => p.name === 'Sun')!;
    const sunIdx = NAKSHATRAS.indexOf(sun.nakshatra as any);
    const tara = ['Janma', 'Sampat', 'Vipat', 'Kshema', 'Pratyari', 'Sadhaka', 'Vadha', 'Mitra', 'Parama Mitra'];
    const friendly: string[] = [];
    for (let i = 0; i < 27; i++) {
        const t = (i - idx + 27) % 9;
        if ([1, 3, 5, 7, 8].indexOf(t) >= 0) friendly.push(NAKSHATRAS[i]);
    }
    const one = (i: number) => ({ name: NAKSHATRAS[i], deity: NAK_DEITY[i], symbol: NAK_SYMBOL[i], ruler: NAK_LORDS[i % 9] });
    return {
        data: {
            janmaNakshatra: { ...one(idx), pada: f.moon.pada, gana: f.details.Gan, yoni: f.details.Yoni, nadi: f.details.Nadi, varna: f.details.Varna, nameSyllable: f.details.name_alphabet, moonSign: f.moon.sign },
            lagnaNakshatra: one(ascIdx),
            sunNakshatra: one(sunIdx),
            harmoniousNakshatras: friendly,
            taraOrder: tara,
        },
        tables: [{
            title: 'Your Three Key Nakshatras',
            head: ['Point', 'Nakshatra', 'Ruler', 'Deity', 'Symbol'],
            rows: [
                ['Moon (Janma)', `${f.moon.nakshatra} pada ${f.moon.pada}`, NAK_LORDS[idx % 9], NAK_DEITY[idx], NAK_SYMBOL[idx]],
                ['Lagna', f.ascendant.nakshatra, NAK_LORDS[ascIdx % 9], NAK_DEITY[ascIdx], NAK_SYMBOL[ascIdx]],
                ['Sun', sun.nakshatra, NAK_LORDS[sunIdx % 9], NAK_DEITY[sunIdx], NAK_SYMBOL[sunIdx]],
            ],
        }, {
            title: 'Nakshatra Attributes',
            head: ['Gana', 'Yoni', 'Nadi', 'Varna', 'Name syllable'],
            rows: [[f.details.Gan, f.details.Yoni, f.details.Nadi, f.details.Varna, f.details.name_alphabet]],
        }],
    };
};

// ---------------- transits
const TRANSIT_GOOD: Record<string, number[]> = {
    Jupiter: [2, 5, 7, 9, 11], Saturn: [3, 6, 11], Mars: [3, 6, 10, 11], Rahu: [3, 6, 10, 11], Sun: [3, 6, 10, 11],
};

const transits12Set = (ctx: DatasetContext): Dataset => {
    const f = ctx.facts;
    const input = f.person.input;
    const moonIdx = f.planets.find((p) => p.name === 'Moon')!.signIndex;
    const start = new Date(Date.UTC(ctx.now.getUTCFullYear(), ctx.now.getUTCMonth(), ctx.now.getUTCDate()));
    const rows: string[][] = [];
    const monthly: string[] = [];
    for (let i = 0; i < 12; i++) {
        const date = new Date(start.getTime() + i * 30.44 * DAY_MS);
        const sky = skyAt(input, date);
        let score = 0;
        const parts: string[] = [];
        ['Jupiter', 'Saturn', 'Mars', 'Rahu'].forEach((n) => {
            const p = planetOf(sky, n);
            const h = houseFrom(p.signIndex, moonIdx);
            const good = TRANSIT_GOOD[n].indexOf(h) >= 0;
            if (n === 'Jupiter' || n === 'Saturn') score += good ? 2 : ([1, 2, 12].indexOf(h) >= 0 && n === 'Saturn') || ([4, 8].indexOf(h) >= 0 && n === 'Saturn') ? -2 : 0;
            else score += good ? 1 : 0;
            parts.push(`${p.sign} (${ordinal(h)})`);
        });
        const rating = score >= 3 ? 'Strong' : score >= 1 ? 'Favourable' : score >= -1 ? 'Mixed' : 'Go carefully';
        rows.push([`${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`, ...parts, rating]);
        monthly.push(`${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}: Jupiter ${parts[0]}, Saturn ${parts[1]}, Mars ${parts[2]}, Rahu ${parts[3]} → ${rating}`);
    }
    // Ingress / retrograde events for slow planets (5-day sampling)
    const events: string[][] = [];
    let prev = skyAt(input, start);
    for (let d = 5; d <= 365; d += 5) {
        const date = new Date(start.getTime() + d * DAY_MS);
        const sky = skyAt(input, date);
        ['Jupiter', 'Saturn', 'Rahu'].forEach((n) => {
            const a = planetOf(prev, n), b = planetOf(sky, n);
            if (a.signIndex !== b.signIndex) {
                events.push([`~${dStr(date)}`, `${n} enters ${b.sign}`, `${ordinal(houseFrom(b.signIndex, moonIdx))} house from your Moon`]);
            }
            if (n !== 'Rahu' && a.isRetro !== b.isRetro) {
                events.push([`~${dStr(date)}`, `${n} turns ${b.isRetro ? 'retrograde' : 'direct'}`, `in ${b.sign}`]);
            }
        });
        prev = sky;
    }
    const tables: TableSpec[] = [
        { title: 'Month-by-Month Transit Map (house from your Moon in brackets)', head: ['Month', 'Jupiter', 'Saturn', 'Mars', 'Rahu', 'Outlook'], rows, chapterHint: 'Favourable Windows', note: 'Outlook is a simple scoring of Jupiter, Saturn, Mars and Rahu transits from your Moon sign.' },
    ];
    if (events.length) tables.push({ title: 'Major Transit Events This Year', head: ['Approx. date', 'Event', 'For you'], rows: events, chapterHint: 'Theme of Your Year' });
    return { data: { monthly, majorEvents: events.map((e) => `${e[0]}: ${e[1]} (${e[2]})`), running: currentDashaLine(f), from: dStr(start) }, tables };
};

const transits90Set = (ctx: DatasetContext): Dataset => {
    const f = ctx.facts;
    const input = f.person.input;
    const moonIdx = f.planets.find((p) => p.name === 'Moon')!.signIndex;
    const ascIdx = f.ascendant.signIndex;
    const start = new Date(Date.UTC(ctx.now.getUTCFullYear(), ctx.now.getUTCMonth(), ctx.now.getUTCDate()));
    const events: Array<{ t: number; row: string[] }> = [];
    let prev = skyAt(input, start);
    const snapshots: string[] = [];
    for (let d = 1; d <= 90; d++) {
        const date = new Date(start.getTime() + d * DAY_MS);
        const sky = skyAt(input, date);
        ['Sun', 'Mars', 'Mercury', 'Venus', 'Jupiter', 'Saturn'].forEach((n) => {
            const a = planetOf(prev, n), b = planetOf(sky, n);
            if (a.signIndex !== b.signIndex) {
                events.push({ t: date.getTime(), row: [dStr(date), `${n} enters ${b.sign}`, `${ordinal(houseFrom(b.signIndex, ascIdx))} house from Lagna, ${ordinal(houseFrom(b.signIndex, moonIdx))} from Moon`] });
            }
            if (n !== 'Sun' && a.isRetro !== b.isRetro) {
                events.push({ t: date.getTime(), row: [dStr(date), `${n} turns ${b.isRetro ? 'retrograde' : 'direct'}`, `in ${b.sign} (${ordinal(houseFrom(b.signIndex, ascIdx))} from Lagna)`] });
            }
        });
        const elA = (planetOf(prev, 'Moon').fullDegree - planetOf(prev, 'Sun').fullDegree + 360) % 360;
        const elB = (planetOf(sky, 'Moon').fullDegree - planetOf(sky, 'Sun').fullDegree + 360) % 360;
        if (elA > 330 && elB < 30) events.push({ t: date.getTime(), row: [dStr(date), 'New Moon (Amavasya)', 'Good for resets and intentions'] });
        if (elA < 180 && elB >= 180) events.push({ t: date.getTime(), row: [dStr(date), 'Full Moon (Purnima)', 'Heightened emotions; completion of efforts'] });
        if (d % 30 === 0) {
            const parts = ['Jupiter', 'Saturn', 'Mars'].map((n) => { const p = planetOf(sky, n); return `${n} ${p.sign} (${ordinal(houseFrom(p.signIndex, moonIdx))} from Moon)`; });
            snapshots.push(`Day ${d} (${dStr(date)}): ${parts.join(', ')}`);
        }
        prev = sky;
    }
    events.sort((a, b) => a.t - b.t);
    const rows = events.map((e) => e.row);
    // Period windows from the dasha
    const endMs = start.getTime() + 90 * DAY_MS;
    const subs = f.dasha.subPeriods.filter((s) => s.endMs > start.getTime() && s.startMs < endMs).map((s) => `${s.planet} antardasha ${fmtDate(s.startMs)} – ${fmtDate(s.endMs)}`);
    return {
        data: { from: dStr(start), to: dStr(new Date(endMs)), running: currentDashaLine(f), antardashaWindows: subs, events: rows.map((r) => `${r[0]}: ${r[1]} — ${r[2]}`), snapshots },
        tables: [{ title: 'Key Dates — Next 90 Days', head: ['Date', 'Event', 'Where it falls in your chart'], rows, chapterHint: 'Key Dates' }],
    };
};

// ---------------- Sade Sati
const sadesatiSet = (ctx: DatasetContext): Dataset => {
    const f = ctx.facts;
    const input = f.person.input;
    const moonIdx = f.planets.find((p) => p.name === 'Moon')!.signIndex;
    const birth = Date.UTC(Number(input.year), Number(input.month) - 1, Number(input.day));
    const stateOf = (d: number) => (d === 11 ? 'Sade Sati — Rising (12th from Moon)' : d === 0 ? 'Sade Sati — Peak (over Moon)' : d === 1 ? 'Sade Sati — Setting (2nd from Moon)' : d === 3 ? 'Dhaiyya — Small Panoti (4th from Moon)' : d === 7 ? 'Dhaiyya — Ashtama Shani (8th from Moon)' : '');
    const samples: Array<{ t: number; s: string }> = [];
    for (let m = 0; m <= 90 * 12; m++) {
        const date = new Date(birth + m * 30.44 * DAY_MS);
        const sky = skyAt(input, date);
        const sat = planetOf(sky, 'Saturn');
        samples.push({ t: date.getTime(), s: stateOf((sat.signIndex - moonIdx + 12) % 12) });
    }
    type Period = { s: string; a: number; b: number };
    let periods: Period[] = [];
    samples.forEach((x) => {
        const last = periods[periods.length - 1];
        if (last && last.s === x.s) last.b = x.t;
        else periods.push({ s: x.s, a: x.t, b: x.t });
    });
    periods = periods.filter((p) => p.s !== '' && p.b - p.a > 60 * DAY_MS);
    const nowMs = ctx.now.getTime();
    const rows = periods.map((p) => {
        const age = Math.max(0, Math.round((p.a - birth) / (365.2425 * DAY_MS)));
        const status = nowMs >= p.a && nowMs <= p.b + 30 * DAY_MS ? 'Running now' : nowMs > p.b ? 'Past' : 'Upcoming';
        return [p.s, `~${dStr(new Date(p.a))}`, `~${dStr(new Date(p.b))}`, `${age}`, status];
    });
    const nowSky = skyAt(input, ctx.now);
    const satNow = planetOf(nowSky, 'Saturn');
    const dNow = (satNow.signIndex - moonIdx + 12) % 12;
    const current = stateOf(dNow);
    const running = periods.find((p) => nowMs >= p.a && nowMs <= p.b + 30 * DAY_MS);
    const upcoming = periods.filter((p) => p.a > nowMs && p.s.startsWith('Sade Sati')).slice(0, 3);
    return {
        data: {
            today: dStr(ctx.now),
            moonSign: f.moon.sign,
            saturnNow: `${satNow.sign}${satNow.isRetro ? ' (retrograde)' : ''}`,
            status: current || 'No Sade Sati or Dhaiyya is running now',
            runningPeriod: running ? `${running.s} from ~${dStr(new Date(running.a))} to ~${dStr(new Date(running.b))}` : null,
            upcomingSadeSati: upcoming.map((p) => `${p.s} ~${dStr(new Date(p.a))} to ~${dStr(new Date(p.b))}`),
            lifetimePeriods: rows.map((r) => `${r[0]} ${r[1]} → ${r[2]} (age ~${r[3]}, ${r[4]})`),
        },
        tables: [{ title: 'Your Lifetime Saturn Periods (dates approximate to about one month)', head: ['Phase', 'From', 'To', 'Age at start', 'Status'], rows }],
    };
};

// ---------------- Muhurat
const ACTIVITIES: Array<{ key: string; hint: string; naks: string[]; days: number[]; title: string }> = [
    { key: 'business', hint: 'Business', title: 'Start a business or new work', naks: ['Ashwini', 'Rohini', 'Mrigshira', 'Pushya', 'Hasta', 'Chitra', 'Anuradha', 'Shravana', 'Dhanishta', 'Revati', 'Uttara Phalguni', 'Uttara Ashadha', 'Uttara Bhadrapada'], days: [1, 3, 4, 5] },
    { key: 'property', hint: 'Property', title: 'Property, vehicle & big purchases', naks: ['Rohini', 'Pushya', 'Hasta', 'Anuradha', 'Shravana', 'Dhanishta', 'Revati', 'Uttara Phalguni', 'Uttara Ashadha', 'Uttara Bhadrapada'], days: [1, 3, 4, 5] },
    { key: 'travel', hint: 'Travel', title: 'Travel', naks: ['Ashwini', 'Mrigshira', 'Punarvasu', 'Pushya', 'Hasta', 'Anuradha', 'Shravana', 'Dhanishta', 'Revati'], days: [1, 3, 4, 5] },
    { key: 'commit', hint: 'Conversations', title: 'Important conversations & commitments', naks: ['Rohini', 'Mrigshira', 'Uttara Phalguni', 'Hasta', 'Chitra', 'Swati', 'Anuradha', 'Uttara Ashadha', 'Revati', 'Pushya'], days: [1, 3, 4, 5] },
];
const RAHU_KAAL = ['16:30–18:00', '07:30–09:00', '15:00–16:30', '12:00–13:30', '13:30–15:00', '10:30–12:00', '09:00–10:30'];

const muhuratSet = (ctx: DatasetContext): Dataset => {
    const f = ctx.facts;
    const input = f.person.input;
    const moon = f.planets.find((p) => p.name === 'Moon')!;
    const birthNak = NAKSHATRAS.indexOf(f.moon.nakshatra as any);
    const start = new Date(Date.UTC(ctx.now.getUTCFullYear(), ctx.now.getUTCMonth(), ctx.now.getUTCDate() + 1));
    const TARA = ['Janma', 'Sampat', 'Vipat', 'Kshema', 'Pratyari', 'Sadhaka', 'Vadha', 'Mitra', 'Parama Mitra'];
    const days: Array<{ date: Date; nak: string; tithi: number; tara: string; taraGood: boolean; chandraHouse: number; chandraGood: boolean; base: number; wd: number }> = [];
    for (let i = 0; i < 45; i++) {
        const date = new Date(start.getTime() + i * DAY_MS);
        const sky = skyAt(input, date);
        const m = planetOf(sky, 'Moon'), s = planetOf(sky, 'Sun');
        const nakIdx = NAKSHATRAS.indexOf(m.nakshatra as any);
        const tIdx = (nakIdx - birthNak + 27) % 9;
        const taraGood = [1, 3, 5, 7, 8].indexOf(tIdx) >= 0;
        const ch = houseFrom(m.signIndex, moon.signIndex);
        const chandraGood = [1, 3, 6, 7, 10, 11].indexOf(ch) >= 0;
        const tithi = (Math.floor(((m.fullDegree - s.fullDegree + 360) % 360) / 12) % 30) + 1;
        let base = (taraGood ? 2 : -1) + (chandraGood ? 2 : -1);
        if ([4, 9, 14, 30].indexOf(tithi) >= 0) base -= 2;
        days.push({ date, nak: m.nakshatra, tithi, tara: TARA[tIdx], taraGood, chandraHouse: ch, chandraGood, base, wd: date.getUTCDay() });
    }
    const tables: TableSpec[] = [];
    const data: any = { from: dStr(start), to: dStr(new Date(start.getTime() + 44 * DAY_MS)), birthNakshatra: f.moon.nakshatra, birthMoonSign: f.moon.sign, picks: {} as any };
    ACTIVITIES.forEach((a) => {
        const scored = days.map((d) => {
            let sc = d.base;
            if (a.naks.indexOf(d.nak) >= 0) sc += 2;
            if (a.days.indexOf(d.wd) >= 0) sc += 1;
            return { d, sc };
        }).sort((x, y) => y.sc - x.sc || x.d.date.getTime() - y.d.date.getTime()).slice(0, 5).sort((x, y) => x.d.date.getTime() - y.d.date.getTime());
        data.picks[a.title] = scored.map((x) => `${dStr(x.d.date)} ${WEEKDAYS[x.d.wd]} — Moon in ${x.d.nak}, Tara ${x.d.tara}, Chandra Bala house ${x.d.chandraHouse}, score ${x.sc}`);
        tables.push({
            title: `Best days: ${a.title}`,
            head: ['Date', 'Day', 'Moon nakshatra', 'Tara Bala', 'Chandra Bala', 'Score', 'Avoid Rahu Kaal'],
            rows: scored.map((x) => [dStr(x.d.date), WEEKDAYS[x.d.wd], x.d.nak, `${x.d.tara}${x.d.taraGood ? ' ✓' : ''}`, `House ${x.d.chandraHouse}${x.d.chandraGood ? ' ✓' : ''}`, `${x.sc}/7`, RAHU_KAAL[x.d.wd]]),
            chapterHint: a.hint,
            note: 'Rahu Kaal times are approximate for a 6:00 sunrise; confirm with your local panchang.',
        });
    });
    const avoid = days.filter((d) => !d.taraGood && !d.chandraGood).slice(0, 8);
    data.avoid = avoid.map((d) => `${dStr(d.date)} ${WEEKDAYS[d.wd]} (Tara ${d.tara}, Chandra house ${d.chandraHouse})`);
    tables.push({
        title: 'Days to Avoid for New Beginnings',
        head: ['Date', 'Day', 'Moon nakshatra', 'Tara Bala', 'Chandra Bala'],
        rows: avoid.map((d) => [dStr(d.date), WEEKDAYS[d.wd], d.nak, d.tara, `House ${d.chandraHouse}`]),
        chapterHint: 'Days to Avoid',
    });
    return { data, tables };
};

// ---------------- Gems
const gemsSet = (ctx: DatasetContext): Dataset => {
    const f = ctx.facts;
    const rows: string[][] = [];
    const data: any = { recommended: [], caution: [], avoid: [], rudraksha: [] };
    const roleOf = (planet: string): string[] => f.houses.filter((h) => h.lord === planet).map((h) => h.house).filter((h) => true).map((h) => String(h));
    const seen = new Set<string>();
    const consider = (planet: string, role: string) => {
        if (seen.has(planet) || !REMEDY[planet]) return;
        seen.add(planet);
        const pf = f.planets.find((p) => p.name === planet)!;
        const r = REMEDY[planet];
        const lordOf = roleOf(planet).map(Number);
        const dusthanaOnly = lordOf.length > 0 && lordOf.every((h) => [6, 8, 12].indexOf(h) >= 0);
        let status = 'Recommended';
        let reason = `${role}; ${planetLine(pf)}`;
        if (pf.dignity === 'Debilitated' || pf.combust) { status = 'Strengthen first'; reason += ' — weak planet: prefer mantra and charity before wearing the stone'; }
        if (dusthanaOnly) { status = 'Avoid'; reason = `Rules only house ${lordOf.join('/')} (dusthana); ${planetLine(pf)}`; }
        if (planet === 'Rahu' || planet === 'Ketu') { status = status === 'Avoid' ? status : 'Caution'; reason += ' — shadow planet stones act strongly; consult a practitioner'; }
        rows.push([planet, r.gem, role, status, reason, `${r.metal}; ${r.finger}; ${r.day}`, r.rudraksha]);
        const item = `${r.gem} for ${planet} (${reason})`;
        if (status === 'Recommended') { data.recommended.push(item); data.rudraksha.push(`${r.rudraksha} for ${planet}`); }
        else if (status === 'Avoid') data.avoid.push(item); else data.caution.push(item);
    };
    consider(f.houses[0].lord, 'Lagna lord (life stone)');
    consider(f.houses[4].lord, '5th lord (intellect & fortune)');
    consider(f.houses[8].lord, '9th lord (luck & dharma)');
    [4, 7, 10].forEach((h) => consider(f.houses[h - 1].lord, `${h}th lord`));
    [6, 8, 12].forEach((h) => consider(f.houses[h - 1].lord, `${h}th lord (dusthana)`));
    const rud = REMEDY[f.houses[0].lord];
    return {
        data,
        tables: [{
            title: 'Gemstone Decision Table',
            head: ['Planet', 'Stone', 'Role in your chart', 'Verdict', 'Reason', 'Wear as', 'Rudraksha'],
            rows,
            note: `Traditional rule: trial-wear for 7–14 days (or keep the stone near the body) and stop if you feel uneasy. Primary Rudraksha suggestion: ${rud.rudraksha} (for ${f.houses[0].lord}).`,
        }],
    };
};

// ---------------- Numerology
const reduce = (n: number): number => { let x = Math.abs(Math.floor(n)); while (x > 9) x = String(x).split('').reduce((s, d) => s + Number(d), 0); return x || 0; };
const numerologySet = (ctx: DatasetContext): Dataset => {
    const input = ctx.facts.person.input;
    const t = computeNumerologyTable({ ...input, name: ctx.facts.person.name });
    const digits = `${input.day}${input.month}${input.year}`.split('').map(Number).filter((d) => d > 0);
    const counts: Record<number, number> = {};
    digits.forEach((d) => { counts[d] = (counts[d] || 0) + 1; });
    const missing = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((n) => !counts[n]);
    const personalYear = reduce(Number(input.day) + Number(input.month) + String(ctx.now.getUTCFullYear()).split('').reduce((s, d) => s + Number(d), 0));
    const loShu = [[4, 9, 2], [3, 5, 7], [8, 1, 6]];
    return {
        data: { ...t, loShuCounts: counts, missingNumbers: missing, repeatedNumbers: Object.keys(counts).filter((k) => counts[Number(k)] > 1), personalYear, year: ctx.now.getUTCFullYear() },
        tables: [
            { title: 'Your Numbers', head: ['Number', 'Value', 'Ruler / meaning'], rows: [['Mulank (birth day)', `${t.radical_number}`, t.radical_ruler], ['Bhagyank (destiny)', `${t.destiny_number}`, 'Life path'], ['Name number', `${t.name_number}`, 'Name vibration'], [`Personal year ${ctx.now.getUTCFullYear()}`, `${personalYear}`, 'Current yearly theme']] },
            { title: 'Lucky Elements', head: ['Element', 'Value'], rows: [['Colour', t.fav_color], ['Day', t.fav_day], ['Deity', t.fav_god], ['Metal', t.fav_metal], ['Stone', t.fav_stone], ['Mantra', t.fav_mantra], ['Friendly numbers', t.friendly_num], ['Neutral numbers', t.neutral_num]] },
            { title: 'Lo Shu Grid (from your birth date)', head: ['', '', ''], rows: loShu.map((r) => r.map((n) => (counts[n] ? String(n).repeat(counts[n]) : '—'))), note: missing.length ? `Missing numbers: ${missing.join(', ')}` : 'All numbers present', chapterHint: 'Lo Shu' },
        ],
    };
};

// ---------------- Compatibility
const matchSet = (ctx: DatasetContext): Dataset => {
    if (!ctx.facts2) return { data: {}, tables: [] };
    const a = ctx.facts.person.input, b = ctx.facts2.person.input;
    const m = computeAshtakootaMatching(a, b);
    const k = m.ashtakoota as any;
    const order = ['varna', 'vashya', 'tara', 'yoni', 'maitri', 'gan', 'bhakoot', 'nadi'];
    const names: Record<string, string> = { varna: 'Varna', vashya: 'Vashya', tara: 'Tara', yoni: 'Yoni', maitri: 'Graha Maitri', gan: 'Gana', bhakoot: 'Bhakoot', nadi: 'Nadi' };
    const rows = order.map((key) => [names[key], `${k[key].male_koot_attribute}`, `${k[key].female_koot_attribute}`, `${k[key].received_points}/${k[key].total_points}`, k[key].description]);
    return {
        data: {
            total: `${m.received_points}/36`,
            minimumRequired: 18,
            kootas: rows.map((r) => `${r[0]}: ${ctx.facts.person.name} ${r[1]}, ${ctx.facts2!.person.name} ${r[2]} → ${r[3]}`),
            manglik: `${ctx.facts.person.name}: ${ctx.facts.manglik.net}; ${ctx.facts2.person.name}: ${ctx.facts2.manglik.net}`,
            nadiDosha: k.nadi.received_points === 0,
            bhakootDosha: k.bhakoot.received_points === 0,
            rajju: m.rajju_dosha.description,
            vedha: m.vedha_dosha.description,
            moonSigns: `${m.boy_moon_sign} & ${m.girl_moon_sign}`,
            nakshatras: `${m.boy_nakshatra} & ${m.girl_nakshatra}`,
        },
        tables: [
            { title: `Ashtakoota Guna Milan — ${m.received_points}/36`, head: ['Koota', ctx.facts.person.name, ctx.facts2.person.name, 'Points', 'Represents'], rows, chapterHint: 'Eight Kootas', note: 'Minimum 18 of 36 is considered acceptable in the traditional system.' },
            { title: 'Doshas Check', head: ['Check', 'Result'], rows: [['Nadi', k.nadi.received_points === 0 ? 'Dosha present (same Nadi)' : 'Clear'], ['Bhakoot', k.bhakoot.received_points === 0 ? 'Dosha present' : 'Clear'], ['Rajju', m.rajju_dosha.description], ['Vedha', m.vedha_dosha.description]], chapterHint: 'Nadi, Bhakoot' },
        ],
    };
};

const partnerSet = (ctx: DatasetContext): Dataset => {
    if (!ctx.facts2) return { data: {}, tables: [] };
    const one = (f: ChartFacts) => {
        const pick = (n: string) => planetLine(f.planets.find((p) => p.name === n)!);
        return {
            name: f.person.name,
            ascendant: `${f.ascendant.sign} (lord ${f.ascendant.lord})`,
            moon: `${f.moon.sign}, ${f.moon.nakshatra}`,
            seventhHouse: `${f.houses[6].sign}, lord ${f.houses[6].lord} in house ${f.houses[6].lordHouse}; occupants: ${f.houses[6].occupants.join(', ') || 'none'}`,
            tenthHouse: `${f.houses[9].sign}, lord ${f.houses[9].lord} in house ${f.houses[9].lordHouse}`,
            secondHouse: `${f.houses[1].sign}, lord ${f.houses[1].lord}`,
            eleventhHouse: `${f.houses[10].sign}, lord ${f.houses[10].lord}`,
            sun: pick('Sun'), mars: pick('Mars'), mercury: pick('Mercury'), jupiter: pick('Jupiter'), venus: pick('Venus'), saturn: pick('Saturn'),
            manglik: f.manglik.net,
            running: currentDashaLine(f),
            yogas: f.yogas.map((y) => y.name),
        };
    };
    const a = one(ctx.facts), b = one(ctx.facts2);
    return {
        data: { partner1: a, partner2: b },
        tables: [{
            title: 'Side-by-Side Chart Comparison',
            head: ['', a.name, b.name],
            rows: [
                ['Ascendant', a.ascendant, b.ascendant],
                ['Moon sign & nakshatra', a.moon, b.moon],
                ['7th house', a.seventhHouse, b.seventhHouse],
                ['Manglik', a.manglik, b.manglik],
                ['Running dasha', a.running, b.running],
            ],
        }],
    };
};

export const buildDataset = (key: DataKey, ctx: DatasetContext): Dataset => {
    switch (key) {
        case 'dasha': return dashaSet(ctx);
        case 'yogas': return yogasSet(ctx);
        case 'navamsa': return divisionalSet('D9', 'navamsa')(ctx);
        case 'dasamsa': return divisionalSet('D10', 'dasamsa')(ctx);
        case 'saptamsa': return divisionalSet('D7', 'saptamsa')(ctx);
        case 'weakPlanets': return weakSet(ctx);
        case 'manglik': return manglikSet(ctx);
        case 'kalsarpa': return kalsarpaSet(ctx);
        case 'karmic': return karmicSet(ctx);
        case 'nakshatra': return nakshatraSet(ctx);
        case 'transits12': return transits12Set(ctx);
        case 'transits90': return transits90Set(ctx);
        case 'sadesati': return sadesatiSet(ctx);
        case 'muhurat': return muhuratSet(ctx);
        case 'gems': return gemsSet(ctx);
        case 'numerology': return numerologySet(ctx);
        case 'match': return matchSet(ctx);
        case 'partner': return partnerSet(ctx);
        default: return { data: {}, tables: [] };
    }
};

export { buildChartFacts };
export type { Person };
