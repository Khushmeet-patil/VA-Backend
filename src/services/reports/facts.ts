/**
 * Deterministic chart facts (no AI): placements, dignities, house lords, aspects, yogas, dashas and
 * divisional charts, all derived from vedicMathEngine. Everything the report says about the chart is
 * grounded in this object.
 */
import {
    BirthInput,
    PlanetPosition,
    SIGNS,
    SIGN_LORDS,
    computeAstroDetails,
    computeHoroChartData,
    computeKalsarpa,
    computeManglik,
    computeMajorVdasha,
    computePlanets,
    computeSubVdasha,
} from '../vedicMathEngine';

export interface Person {
    name: string;
    gender: 'male' | 'female';
    place: string;
    input: BirthInput;
}

export interface PlanetFact {
    name: string;
    sign: string;
    signIndex: number;
    house: number;
    degree: number;
    nakshatra: string;
    pada: number;
    retrograde: boolean;
    combust: boolean;
    dignity: 'Exalted' | 'Debilitated' | 'Own sign' | 'Neutral';
    rulesHouses: number[];
    aspectsHouses: number[];
    fullDegree: number;
}

export interface HouseFact {
    house: number;
    sign: string;
    lord: string;
    lordHouse: number;
    lordSign: string;
    occupants: string[];
    aspectedBy: string[];
}

export interface DashaPeriod { planet: string; start: string; end: string; startMs: number; endMs: number; years: number }

export interface ChartFacts {
    person: Person;
    birthLine: string;
    ascendant: { sign: string; signIndex: number; lord: string; nakshatra: string; degree: number };
    moon: { sign: string; nakshatra: string; pada: number; tithi: string };
    details: ReturnType<typeof computeAstroDetails>;
    planets: PlanetFact[];
    houses: HouseFact[];
    yogas: Array<{ name: string; detail: string; kind: 'yoga' | 'dosha' }>;
    manglik: ReturnType<typeof computeManglik> & { fromMoon: boolean; fromVenus: boolean; cancellations: string[]; net: string };
    kalsarpa: ReturnType<typeof computeKalsarpa>;
    dasha: {
        timeline: DashaPeriod[];
        current: DashaPeriod | null;
        currentSub: DashaPeriod | null;
        subPeriods: DashaPeriod[];
        next: DashaPeriod | null;
    };
    divisional: Record<string, { lagna: string; lagnaIndex: number; planets: Record<string, string> }>;
    raw: { planets: PlanetPosition[]; ascendant: PlanetPosition };
}

const EXALT: Record<string, number> = { Sun: 0, Moon: 1, Mars: 9, Mercury: 5, Jupiter: 3, Venus: 11, Saturn: 6 };
const OWN: Record<string, number[]> = {
    Sun: [4], Moon: [3], Mars: [0, 7], Mercury: [2, 5], Jupiter: [8, 11], Venus: [1, 6], Saturn: [9, 10],
};
const ASPECTS: Record<string, number[]> = {
    Sun: [7], Moon: [7], Mercury: [7], Venus: [7], Mars: [4, 7, 8], Jupiter: [5, 7, 9], Saturn: [3, 7, 10], Rahu: [5, 7, 9], Ketu: [5, 7, 9],
};

export const dignityOf = (name: string, signIndex: number): PlanetFact['dignity'] => {
    if (EXALT[name] === signIndex) return 'Exalted';
    if (EXALT[name] !== undefined && (EXALT[name] + 6) % 12 === signIndex) return 'Debilitated';
    if (OWN[name] && OWN[name].indexOf(signIndex) >= 0) return 'Own sign';
    return 'Neutral';
};

const houseFrom = (signIndex: number, ascIndex: number) => ((signIndex - ascIndex + 12) % 12) + 1;

const DASHA_YEARS: Record<string, number> = { Ketu: 7, Venus: 20, Sun: 6, Moon: 10, Mars: 7, Rahu: 18, Jupiter: 16, Saturn: 19, Mercury: 17 };

const toPeriod = (d: { planet: string; start: string; end: string; startMs: number; endMs: number }): DashaPeriod => ({
    ...d,
    years: Number(((d.endMs - d.startMs) / (365.2425 * 24 * 3600 * 1000)).toFixed(1)),
});

export const fmtDate = (ms: number): string => {
    const d = new Date(ms);
    const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${String(d.getUTCDate()).padStart(2, '0')} ${m[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};

export const buildChartFacts = (person: Person, now: Date = new Date()): ChartFacts => {
    const input = person.input;
    const { ascendant, planets } = computePlanets(input);
    const ascIdx = ascendant.signIndex;
    const byName = (n: string) => planets.find((p) => p.name === n)!;

    const planetFacts: PlanetFact[] = planets.map((p) => ({
        name: p.name,
        sign: p.sign,
        signIndex: p.signIndex,
        house: p.house,
        degree: Number(p.normDegree.toFixed(1)),
        nakshatra: p.nakshatra,
        pada: p.nakshatra_pad,
        retrograde: (p.name === 'Rahu' || p.name === 'Ketu') ? false : p.isRetro === true || p.isRetro === 'true',
        combust: !!p.is_planet_set,
        dignity: dignityOf(p.name, p.signIndex),
        rulesHouses: [],
        aspectsHouses: (ASPECTS[p.name] || [7]).map((n) => ((p.house + n - 2) % 12) + 1),
        fullDegree: p.fullDegree,
    }));

    const houses: HouseFact[] = Array.from({ length: 12 }, (_, i) => {
        const signIndex = (ascIdx + i) % 12;
        const lord = SIGN_LORDS[signIndex];
        const lordFact = planetFacts.find((p) => p.name === lord)!;
        return {
            house: i + 1,
            sign: SIGNS[signIndex],
            lord,
            lordHouse: lordFact.house,
            lordSign: lordFact.sign,
            occupants: planetFacts.filter((p) => p.house === i + 1).map((p) => p.name),
            aspectedBy: planetFacts.filter((p) => p.aspectsHouses.indexOf(i + 1) >= 0 && p.house !== i + 1).map((p) => p.name),
        };
    });
    houses.forEach((h) => {
        const pf = planetFacts.find((p) => p.name === h.lord);
        if (pf) pf.rulesHouses.push(h.house);
    });

    // ---- Yogas & doshas (indicative, classical rules) ----
    const yogas: ChartFacts['yogas'] = [];
    const sun = byName('Sun'), moon = byName('Moon'), mars = byName('Mars'), merc = byName('Mercury');
    const jup = byName('Jupiter'), ven = byName('Venus'), sat = byName('Saturn'), rahu = byName('Rahu');
    const kendra = [1, 4, 7, 10];
    const jupFromMoon = houseFrom(jup.signIndex, moon.signIndex);
    if (kendra.indexOf(jupFromMoon) >= 0) yogas.push({ kind: 'yoga', name: 'Gajakesari Yoga', detail: `Jupiter is in a kendra (house ${jupFromMoon}) from the Moon — associated with reputation, wisdom and lasting support.` });
    if (sun.signIndex === merc.signIndex) yogas.push({ kind: 'yoga', name: 'Budhaditya Yoga', detail: `Sun and Mercury share ${sun.sign} — sharp intellect and communication; effect is reduced if Mercury is very close to the Sun.` });
    if (moon.signIndex === mars.signIndex) yogas.push({ kind: 'yoga', name: 'Chandra-Mangal Yoga', detail: `Moon and Mars share ${moon.sign} — drive toward earning and enterprise.` });
    const mahapurusha: Array<[string, string]> = [['Mars', 'Ruchaka'], ['Mercury', 'Bhadra'], ['Jupiter', 'Hamsa'], ['Venus', 'Malavya'], ['Saturn', 'Sasa']];
    mahapurusha.forEach(([pl, nm]) => {
        const pf = planetFacts.find((p) => p.name === pl)!;
        if ((pf.dignity === 'Own sign' || pf.dignity === 'Exalted') && kendra.indexOf(pf.house) >= 0) {
            yogas.push({ kind: 'yoga', name: `${nm} Yoga (Pancha Mahapurusha)`, detail: `${pl} is ${pf.dignity.toLowerCase()} in ${pf.sign} in a kendra (house ${pf.house}) — a distinguished, self-made strength.` });
        }
    });
    const lordOf = (h: number) => houses[h - 1];
    const linked = (a: number, b: number) => {
        const la = lordOf(a), lb = lordOf(b);
        return la.lordSign === lb.lordSign || (la.lordHouse === b && lb.lordHouse === a) || la.lord === lb.lord;
    };
    if (linked(2, 11)) yogas.push({ kind: 'yoga', name: 'Dhana Yoga (2nd–11th lords)', detail: 'The lords of the 2nd and 11th houses are linked — supports accumulation of wealth.' });
    if (linked(5, 9)) yogas.push({ kind: 'yoga', name: 'Dhana/Fortune Yoga (5th–9th lords)', detail: 'The lords of the 5th and 9th houses are linked — good fortune and merit.' });
    [4, 7, 10].forEach((k) => [5, 9].forEach((t) => {
        if (lordOf(k).lord !== lordOf(t).lord && linked(k, t)) {
            yogas.push({ kind: 'yoga', name: `Raja Yoga (${k}th–${t}th lords)`, detail: `Lords of the ${k}th (kendra) and ${t}th (trikona) are linked — a combination for status and authority.` });
        }
    }));
    const dusthana = [6, 8, 12];
    dusthana.forEach((h) => {
        const l = lordOf(h);
        if (dusthana.indexOf(l.lordHouse) >= 0 && l.lordHouse !== h) {
            yogas.push({ kind: 'yoga', name: 'Viparita Raja Yoga', detail: `The lord of the ${h}th sits in the ${l.lordHouse}th — hardship converts into gain through perseverance.` });
        }
    });
    const others = planetFacts.filter((p) => ['Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn'].indexOf(p.name) >= 0);
    const moonSignIdx = moon.signIndex;
    const around = others.filter((p) => p.signIndex === (moonSignIdx + 1) % 12 || p.signIndex === (moonSignIdx + 11) % 12 || p.signIndex === moonSignIdx);
    if (around.length === 0) yogas.push({ kind: 'dosha', name: 'Kemadruma Yoga', detail: 'No planets beside the Moon — can bring emotional isolation or uneven support; cancelled when the Moon is in a kendra or aspected by Jupiter.' });
    if (jup.signIndex === rahu.signIndex) yogas.push({ kind: 'dosha', name: 'Guru-Chandal Yoga', detail: `Jupiter with Rahu in ${jup.sign} — unconventional beliefs; guard against over-ambition or misplaced trust.` });
    if (sun.signIndex === rahu.signIndex || moon.signIndex === rahu.signIndex || sun.signIndex === byName('Ketu').signIndex || moon.signIndex === byName('Ketu').signIndex) {
        yogas.push({ kind: 'dosha', name: 'Grahan Dosha', detail: 'Sun or Moon conjoins Rahu/Ketu — an eclipse-like influence on confidence or emotions.' });
    }
    if (mars.signIndex === rahu.signIndex) yogas.push({ kind: 'dosha', name: 'Angarak Dosha', detail: `Mars with Rahu in ${mars.sign} — intensity and impulsiveness; needs deliberate calm.` });
    if (sat.signIndex === rahu.signIndex) yogas.push({ kind: 'dosha', name: 'Shrapit Dosha', detail: `Saturn with Rahu in ${sat.sign} — karmic pressure and delays that reward patience.` });

    // ---- Manglik: from Lagna, Moon, Venus + classical cancellations ----
    const mBase = computeManglik(planets);
    const bad = [1, 2, 4, 7, 8, 12];
    const marsFromMoon = houseFrom(mars.signIndex, moon.signIndex);
    const marsFromVenus = houseFrom(mars.signIndex, ven.signIndex);
    const fromMoon = bad.indexOf(marsFromMoon) >= 0;
    const fromVenus = bad.indexOf(marsFromVenus) >= 0;
    const fromLagna = bad.indexOf(mars.house) >= 0;
    const cancellations: string[] = [];
    if (fromLagna || fromMoon || fromVenus) {
        const marsFact = planetFacts.find((p) => p.name === 'Mars')!;
        if (marsFact.dignity === 'Own sign' || marsFact.dignity === 'Exalted') cancellations.push(`Mars is ${marsFact.dignity.toLowerCase()} in ${marsFact.sign}`);
        const exempt: Record<number, string[]> = { 2: ['Gemini', 'Virgo'], 4: ['Aries', 'Scorpio'], 7: ['Cancer', 'Capricorn'], 8: ['Sagittarius', 'Pisces'], 12: ['Taurus', 'Libra'] };
        if (exempt[mars.house] && exempt[mars.house].indexOf(mars.sign) >= 0) cancellations.push(`Mars in ${mars.sign} in house ${mars.house} is a classical exemption`);
        const jupFact = planetFacts.find((p) => p.name === 'Jupiter')!;
        if (jupFact.signIndex === mars.signIndex || jupFact.aspectsHouses.indexOf(mars.house) >= 0) cancellations.push('Jupiter conjoins or aspects Mars');
        if (mars.signIndex === moon.signIndex) cancellations.push('Mars conjoins the Moon');
    }
    const count = [fromLagna, fromMoon, fromVenus].filter(Boolean).length;
    const net = count === 0
        ? 'Not Manglik'
        : cancellations.length > 0
            ? `Manglik influence present (${count} of 3 reference points) but reduced by: ${cancellations.join('; ')}`
            : `Manglik influence present from ${count} of 3 reference points (Lagna/Moon/Venus) with no classical cancellation`;
    const manglik = { ...mBase, is_present: count > 0, fromMoon, fromVenus, cancellations, net };

    const kalsarpa = computeKalsarpa(planets);

    // ---- Dasha ----
    const majors = computeMajorVdasha(input).map(toPeriod);
    const nowMs = now.getTime();
    const current = majors.find((d) => d.startMs <= nowMs && nowMs < d.endMs) || null;
    const subs = current ? computeSubVdasha(input, current.planet).map(toPeriod) : [];
    const currentSub = subs.find((d) => d.startMs <= nowMs && nowMs < d.endMs) || null;
    const next = current ? majors.find((d) => d.startMs >= current.endMs - 1000) || null : null;

    // ---- Divisional charts (planet -> sign) ----
    const divisional: ChartFacts['divisional'] = {};
    ['D9', 'D10', 'D7'].forEach((id) => {
        const chart = computeHoroChartData(input, id);
        const planetsMap: Record<string, string> = {};
        chart.forEach((h) => h.planet.forEach((pn) => { planetsMap[pn] = h.sign_name; }));
        divisional[id] = { lagna: chart[0].sign_name, lagnaIndex: chart[0].sign - 1, planets: planetsMap };
    });

    const details = computeAstroDetails(input);
    const d = input;
    const mins = String(d.min ?? 0).padStart(2, '0');
    return {
        person,
        birthLine: `${d.day}-${d.month}-${d.year}, ${d.hour ?? 12}:${mins}, ${person.place}`,
        ascendant: { sign: ascendant.sign, signIndex: ascIdx, lord: ascendant.signLord, nakshatra: ascendant.nakshatra, degree: Number(ascendant.normDegree.toFixed(1)) },
        moon: { sign: moon.sign, nakshatra: moon.nakshatra, pada: moon.nakshatra_pad, tithi: details.Tithi },
        details,
        planets: planetFacts,
        houses,
        yogas,
        manglik: manglik as ChartFacts['manglik'],
        kalsarpa,
        dasha: { timeline: majors, current, currentSub, subPeriods: subs, next },
        divisional,
        raw: { planets, ascendant },
    };
};

/** Compact, chapter-specific slice of the chart for the language model */
export const sliceFacts = (f: ChartFacts, houses: number[] = [], planets: string[] = []) => {
    const out: any = {
        ascendant: `${f.ascendant.sign} (lord ${f.ascendant.lord}, ${f.ascendant.nakshatra})`,
        moon: `${f.moon.sign}, ${f.moon.nakshatra} pada ${f.moon.pada}`,
    };
    if (houses.length) {
        out.houses = houses.map((n) => {
            const h = f.houses[n - 1];
            return `House ${n}: ${h.sign}, lord ${h.lord} placed in house ${h.lordHouse} (${h.lordSign}); occupants: ${h.occupants.join(', ') || 'none'}; aspected by: ${h.aspectedBy.join(', ') || 'none'}`;
        });
    }
    if (planets.length) {
        out.planets = planets.map((n) => {
            const p = f.planets.find((x) => x.name === n);
            if (!p) return n;
            return `${p.name}: ${p.sign} ${p.degree}° house ${p.house}, ${p.nakshatra}, ${p.dignity}${p.retrograde ? ', retrograde' : ''}${p.combust ? ', combust' : ''}; rules houses ${p.rulesHouses.join('/') || '—'}; aspects houses ${p.aspectsHouses.join('/')}`;
        });
    }
    return out;
};

export const currentDashaLine = (f: ChartFacts) => {
    const c = f.dasha.current, s = f.dasha.currentSub;
    if (!c) return 'Dasha information unavailable';
    return `${c.planet} Mahadasha (${fmtDate(c.startMs)} – ${fmtDate(c.endMs)})${s ? `, ${s.planet} Antardasha (${fmtDate(s.startMs)} – ${fmtDate(s.endMs)})` : ''}`;
};

export { DASHA_YEARS };
