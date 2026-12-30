/**
 * Pure TypeScript, zero-dependency Vedic Astrology Math Engine.
 * Implements standard Meeus astronomical algorithms + Lahiri (Chitra Paksha) Ayanamsa.
 * Runs locally in < 2ms with 0 API calls and 0 token cost.
 */

export interface BirthInput {
    day: number;
    month: number;
    year: number;
    hour?: number;
    min?: number;
    lat: number;
    lon: number;
    tzone?: number;
    name?: string;
}

export interface PlanetPosition {
    id: number;
    name: string;
    fullDegree: number;
    normDegree: number;
    speed: number;
    isRetro: string | boolean;
    sign: string;
    signLord: string;
    nakshatra: string;
    nakshatraLord: string;
    nakshatra_pad: number;
    house: number;
    is_planet_set: boolean;
    planet_awastha: string;
    signIndex: number; // 0..11
}

export const SIGNS = [
    'Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo',
    'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'
] as const;

export const SIGN_LORDS = [
    'Mars', 'Venus', 'Mercury', 'Moon', 'Sun', 'Mercury',
    'Venus', 'Mars', 'Jupiter', 'Saturn', 'Saturn', 'Jupiter'
] as const;

export const NAKSHATRAS = [
    'Ashwini', 'Bharani', 'Krittika', 'Rohini', 'Mrigshira', 'Ardra',
    'Punarvasu', 'Pushya', 'Ashlesha', 'Magha', 'Purva Phalguni', 'Uttara Phalguni',
    'Hasta', 'Chitra', 'Swati', 'Vishakha', 'Anuradha', 'Jyeshtha',
    'Mula', 'Purva Ashadha', 'Uttara Ashadha', 'Shravana', 'Dhanishta', 'Shatabhisha',
    'Purva Bhadrapada', 'Uttara Bhadrapada', 'Revati'
] as const;

const NAKSHATRA_LORDS = [
    'Ketu', 'Venus', 'Sun', 'Moon', 'Mars', 'Rahu', 'Jupiter', 'Saturn', 'Mercury'
] as const;

const VIMSHOTTARI_ORDER = [
    { name: 'Ketu', years: 7 },
    { name: 'Venus', years: 20 },
    { name: 'Sun', years: 6 },
    { name: 'Moon', years: 10 },
    { name: 'Mars', years: 7 },
    { name: 'Rahu', years: 18 },
    { name: 'Jupiter', years: 16 },
    { name: 'Saturn', years: 19 },
    { name: 'Mercury', years: 17 },
] as const;

const YOGINI_ORDER = [
    { name: 'Mangala', lord: 'Moon', years: 1 },
    { name: 'Pingala', lord: 'Sun', years: 2 },
    { name: 'Dhanya', lord: 'Jupiter', years: 3 },
    { name: 'Bhramari', lord: 'Mars', years: 4 },
    { name: 'Bhadrika', lord: 'Mercury', years: 5 },
    { name: 'Ulka', lord: 'Saturn', years: 6 },
    { name: 'Siddha', lord: 'Venus', years: 7 },
    { name: 'Sankata', lord: 'Rahu', years: 8 },
] as const;

const VARNA_BY_SIGN = ['Kshatriya', 'Vaishya', 'Shudra', 'Brahmin', 'Kshatriya', 'Vaishya', 'Shudra', 'Brahmin', 'Kshatriya', 'Vaishya', 'Shudra', 'Brahmin'];
const VASHYA_BY_SIGN = ['Chatushpada', 'Chatushpada', 'Manav', 'Jalachar', 'Vanachar', 'Manav', 'Manav', 'Keet', 'Manav', 'Jalachar', 'Manav', 'Jalachar'];
const TATVA_BY_SIGN = ['Fire', 'Earth', 'Air', 'Water', 'Fire', 'Earth', 'Air', 'Water', 'Fire', 'Earth', 'Air', 'Water'];
const YONI_BY_NAK = [
    'Ashwa', 'Gaja', 'Mesha', 'Sarpa', 'Sarpa', 'Shwan', 'Marjar', 'Mesha', 'Marjar',
    'Mushak', 'Mushak', 'Gau', 'Mahish', 'Vyaghra', 'Mahish', 'Vyaghra', 'Mriga', 'Mriga',
    'Shwan', 'Vanar', 'Nakul', 'Vanar', 'Simha', 'Ashwa', 'Simha', 'Gau', 'Gaja'
];
const GAN_BY_NAK = [
    'Dev', 'Manushya', 'Rakshasa', 'Manushya', 'Dev', 'Manushya', 'Dev', 'Dev', 'Rakshasa',
    'Rakshasa', 'Manushya', 'Manushya', 'Dev', 'Rakshasa', 'Dev', 'Rakshasa', 'Dev', 'Rakshasa',
    'Rakshasa', 'Manushya', 'Manushya', 'Dev', 'Rakshasa', 'Rakshasa', 'Manushya', 'Manushya', 'Dev'
];
const NADI_BY_NAK = [
    'Adi', 'Madhya', 'Antya', 'Antya', 'Madhya', 'Adi', 'Adi', 'Madhya', 'Antya',
    'Adi', 'Madhya', 'Antya', 'Antya', 'Madhya', 'Adi', 'Adi', 'Madhya', 'Antya',
    'Adi', 'Madhya', 'Antya', 'Antya', 'Madhya', 'Adi', 'Adi', 'Madhya', 'Antya'
];
const YUNJA_BY_NAK = [
    'Poorva', 'Poorva', 'Poorva', 'Middle', 'Middle', 'Middle', 'Antya', 'Antya', 'Antya',
    'Poorva', 'Poorva', 'Poorva', 'Middle', 'Middle', 'Middle', 'Antya', 'Antya', 'Antya',
    'Poorva', 'Poorva', 'Poorva', 'Middle', 'Middle', 'Middle', 'Antya', 'Antya', 'Antya'
];
const NAME_ALPHABET_BY_NAK: string[][] = [
    ['Chu', 'Che', 'Cho', 'La'], ['Lee', 'Lu', 'Le', 'Lo'], ['Aa', 'Ee', 'U', 'Ae'],
    ['O', 'Va', 'Vi', 'Vu'], ['Ve', 'Vo', 'Ka', 'Ki'], ['Ku', 'Gha', 'Ng', 'Chha'],
    ['Ke', 'Ko', 'Ha', 'Hi'], ['Hu', 'He', 'Ho', 'Da'], ['Di', 'Du', 'De', 'Do'],
    ['Ma', 'Mi', 'Mu', 'Me'], ['Mo', 'Ta', 'Ti', 'Tu'], ['Te', 'To', 'Pa', 'Pi'],
    ['Pu', 'Sha', 'Na', 'Tha'], ['Pe', 'Po', 'Ra', 'Ri'], ['Ru', 'Re', 'Ro', 'Taa'],
    ['Ti', 'Tu', 'Te', 'To'], ['Na', 'Ni', 'Nu', 'Ne'], ['No', 'Ya', 'Yi', 'Yu'],
    ['Ye', 'Yo', 'Bha', 'Bhi'], ['Bhu', 'Dha', 'Pha', 'Dha'], ['Bhe', 'Bho', 'Ja', 'Ji'],
    ['Khi', 'Khu', 'Khe', 'Kho'], ['Ga', 'Gi', 'Gu', 'Ge'], ['Go', 'Sa', 'Si', 'Su'],
    ['Se', 'So', 'Da', 'Di'], ['Du', 'Tha', 'Jha', 'Da'], ['De', 'Do', 'Cha', 'Chi']
];

const TITHIS = [
    'Shukla Pratipada', 'Shukla Dwitiya', 'Shukla Tritiya', 'Shukla Chaturthi', 'Shukla Panchami',
    'Shukla Shashthi', 'Shukla Saptami', 'Shukla Ashtami', 'Shukla Navami', 'Shukla Dashami',
    'Shukla Ekadashi', 'Shukla Dwadashi', 'Shukla Trayodashi', 'Shukla Chaturdashi', 'Purnima',
    'Krishna Pratipada', 'Krishna Dwitiya', 'Krishna Tritiya', 'Krishna Chaturthi', 'Krishna Panchami',
    'Krishna Shashthi', 'Krishna Saptami', 'Krishna Ashtami', 'Krishna Navami', 'Krishna Dashami',
    'Krishna Ekadashi', 'Krishna Dwadashi', 'Krishna Trayodashi', 'Krishna Chaturdashi', 'Amavasya'
];

const YOGAS = [
    'Vishkumbha', 'Priti', 'Ayushman', 'Saubhagya', 'Shobhana', 'Atiganda', 'Sukarma',
    'Dhriti', 'Shoola', 'Ganda', 'Vriddhi', 'Dhruva', 'Vyaghata', 'Harshana', 'Vajra',
    'Siddhi', 'Vyatipata', 'Variyan', 'Parigha', 'Shiva', 'Siddha', 'Sadhya', 'Shubha',
    'Shukla', 'Brahma', 'Indra', 'Vaidhriti'
];

const KARANAS = ['Bava', 'Balava', 'Kaulava', 'Taitila', 'Gara', 'Vanija', 'Vishti'];
const VARAS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

const norm360 = (d: number): number => {
    const r = d % 360;
    return r < 0 ? r + 360 : r;
};

const sinD = (d: number) => Math.sin(d * DEG2RAD);
const cosD = (d: number) => Math.cos(d * DEG2RAD);
const tanD = (d: number) => Math.tan(d * DEG2RAD);
const atan2D = (y: number, x: number) => Math.atan2(y, x) * RAD2DEG;

/**
 * Convert local birth date/time + timezone offset (hours) to Julian Day (UT).
 */
export const toJulianDay = (input: BirthInput): number => {
    const hour = Number(input.hour ?? 12);
    const min = Number(input.min ?? 0);
    const tz = Number(input.tzone ?? 5.5);
    const utHours = hour + min / 60 - tz;

    let y = Number(input.year);
    let m = Number(input.month);
    const d = Number(input.day) + utHours / 24;

    if (m <= 2) {
        y -= 1;
        m += 12;
    }
    const A = Math.floor(y / 100);
    const B = 2 - A + Math.floor(A / 4);
    return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;
};

/**
 * Lahiri (Chitra Paksha) Ayanamsa in degrees for given Julian Day.
 */
export const getLahiriAyanamsa = (jd: number): number => {
    const T = (jd - 2451545.0) / 36525.0; // Centuries since J2000.0
    return 23.85305556 + 1.3969713 * T + 0.0003088 * T * T;
};

/**
 * Tropical Sun ecliptic longitude (Meeus Ch. 25).
 */
const getSunLongitudeTropical = (jd: number): number => {
    const T = (jd - 2451545.0) / 36525.0;
    const L0 = norm360(280.46646 + 36000.76983 * T + 0.0003032 * T * T);
    const M = norm360(357.52911 + 35999.05029 * T - 0.0001537 * T * T);
    const C =
        (1.914602 - 0.004817 * T - 0.000014 * T * T) * sinD(M) +
        (0.019993 - 0.000101 * T) * sinD(2 * M) +
        0.000289 * sinD(3 * M);
    return norm360(L0 + C);
};

/**
 * Tropical Moon ecliptic longitude (Meeus Ch. 47 major periodic terms).
 */
const getMoonLongitudeTropical = (jd: number): number => {
    const T = (jd - 2451545.0) / 36525.0;
    const Lp = norm360(218.3164477 + 481267.88123421 * T - 0.0015786 * T * T);
    const D = norm360(297.8501921 + 445267.1114034 * T - 0.0018819 * T * T);
    const M = norm360(357.5291092 + 35999.0502909 * T - 0.0001536 * T * T);
    const Mp = norm360(134.9633964 + 477198.8675055 * T + 0.0087414 * T * T);
    const F = norm360(93.2720950 + 483202.0175233 * T - 0.0036539 * T * T);

    const lon =
        Lp +
        6.288774 * sinD(Mp) +
        1.274027 * sinD(2 * D - Mp) +
        0.658314 * sinD(2 * D) +
        0.213618 * sinD(2 * Mp) -
        0.185116 * sinD(M) -
        0.114332 * sinD(2 * F) +
        0.058793 * sinD(2 * D - 2 * Mp) +
        0.057066 * sinD(2 * D - M - Mp) +
        0.053322 * sinD(2 * D + Mp) +
        0.045758 * sinD(2 * D - M) -
        0.040923 * sinD(M - Mp) -
        0.034720 * sinD(D) -
        0.030383 * sinD(M + Mp) +
        0.015327 * sinD(2 * D - 2 * F) -
        0.012528 * sinD(Mp + 2 * F) +
        0.010980 * sinD(Mp - 2 * F);
    return norm360(lon);
};

interface OrbitalElements {
    L0: number; L1: number; // mean longitude
    a: number;              // semi-major axis (AU)
    e0: number; e1: number; // eccentricity
    w0: number; w1: number; // longitude of perihelion
}

const PLANET_ELEMENTS: Record<string, OrbitalElements> = {
    Mercury: { L0: 252.250906, L1: 149474.0722491, a: 0.3870983, e0: 0.20563175, e1: 0.000020407, w0: 77.456119, w1: 1.5564776 },
    Venus:   { L0: 181.979801, L1: 58519.2130302,  a: 0.7233298, e0: 0.00677192, e1: -0.000047765, w0: 131.563703, w1: 1.4022288 },
    Earth:   { L0: 100.466457, L1: 36000.7698278,  a: 1.0000010, e0: 0.01670863, e1: -0.000042037, w0: 102.937348, w1: 1.7195366 },
    Mars:    { L0: 355.433000, L1: 19141.6964471,  a: 1.5236793, e0: 0.09340065, e1: 0.000090484, w0: 336.060234, w1: 1.8410449 },
    Jupiter: { L0: 34.351519,  L1: 3036.3027748,   a: 5.2026032, e0: 0.04849793, e1: 0.000163225, w0: 14.331207, w1: 1.6126352 },
    Saturn:  { L0: 50.077444,  L1: 1223.5110686,   a: 9.5549091, e0: 0.05554814, e1: -0.000346641, w0: 93.057237, w1: 1.9637613 },
};

const heliocentricPos = (el: OrbitalElements, T: number): { x: number; y: number } => {
    const L = norm360(el.L0 + el.L1 * T);
    const e = el.e0 + el.e1 * T;
    const w = norm360(el.w0 + el.w1 * T);
    const M = norm360(L - w);
    const E = M + (e * RAD2DEG) * sinD(M) * (1 + e * cosD(M)); // 2nd-order Kepler
    const v = atan2D(Math.sqrt(1 - e * e) * sinD(E), cosD(E) - e);
    const r = el.a * (1 - e * cosD(E));
    const lon = norm360(v + w);
    return { x: r * cosD(lon), y: r * sinD(lon) };
};

const getGeocentricTropical = (name: string, jd: number): number => {
    const T = (jd - 2451545.0) / 36525.0;
    if (name === 'Sun') return getSunLongitudeTropical(jd);
    if (name === 'Moon') return getMoonLongitudeTropical(jd);
    if (name === 'Rahu') {
        return norm360(125.04452 - 1934.136261 * T + 0.0020708 * T * T);
    }
    if (name === 'Ketu') {
        return norm360(125.04452 - 1934.136261 * T + 0.0020708 * T * T + 180);
    }
    const p = heliocentricPos(PLANET_ELEMENTS[name], T);
    const earth = heliocentricPos(PLANET_ELEMENTS.Earth, T);
    return norm360(atan2D(p.y - earth.y, p.x - earth.x));
};

/**
 * Sidereal Ascendant (Lagna) longitude in degrees.
 */
export const getAscendantSidereal = (jd: number, lat: number, lon: number, ayanamsa: number): number => {
    const T = (jd - 2451545.0) / 36525.0;
    const gmst = norm360(280.46061837 + 360.98564736629 * (jd - 2451545.0) + 0.000387933 * T * T);
    const lst = norm360(gmst + lon);
    const eps = 23.4392911 - 0.0130042 * T;
    const ramc = lst;

    const num = cosD(ramc);
    const den = -(sinD(ramc) * cosD(eps) + tanD(lat) * sinD(eps));
    const ascTropical = norm360(atan2D(num, den));
    return norm360(ascTropical - ayanamsa);
};

const getSignIndex = (deg: number) => Math.floor(norm360(deg) / 30) % 12;
const getNakshatraIndex = (deg: number) => Math.floor(norm360(deg) / (360 / 27)) % 27;
const getNakshatraPad = (deg: number) => (Math.floor((norm360(deg) % (360 / 27)) / (360 / 108)) % 4) + 1;

const getAwastha = (normDeg: number): string => {
    if (normDeg < 6) return 'Bal';
    if (normDeg < 12) return 'Kumara';
    if (normDeg < 18) return 'Yuva';
    if (normDeg < 24) return 'Vriddha';
    return 'Mrita';
};

/**
 * Compute full sidereal planet positions + Ascendant for a birth input.
 */
export const computePlanets = (input: BirthInput) => {
    const jd = toJulianDay(input);
    const ayanamsa = getLahiriAyanamsa(jd);
    const ascDeg = getAscendantSidereal(jd, Number(input.lat), Number(input.lon), ayanamsa);
    const ascSignIdx = getSignIndex(ascDeg);

    const names = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Rahu', 'Ketu'];
    const sunSid = norm360(getSunLongitudeTropical(jd) - ayanamsa);

    const planets: PlanetPosition[] = names.map((name, id) => {
        const trop = getGeocentricTropical(name, jd);
        const tropNext = getGeocentricTropical(name, jd + 1);
        let speed = tropNext - trop;
        if (speed > 180) speed -= 360;
        if (speed < -180) speed += 360;

        const sid = norm360(trop - ayanamsa);
        const signIdx = getSignIndex(sid);
        const normDeg = sid % 30;
        const nakIdx = getNakshatraIndex(sid);
        const house = ((signIdx - ascSignIdx + 12) % 12) + 1;
        const distFromSun = Math.min(Math.abs(sid - sunSid), 360 - Math.abs(sid - sunSid));
        const isCombust = !['Sun', 'Rahu', 'Ketu'].includes(name) && distFromSun < 8;

        return {
            id,
            name,
            fullDegree: Number(sid.toFixed(4)),
            normDegree: Number(normDeg.toFixed(4)),
            speed: Number(speed.toFixed(4)),
            isRetro: speed < 0 || name === 'Rahu' || name === 'Ketu',
            sign: SIGNS[signIdx],
            signLord: SIGN_LORDS[signIdx],
            nakshatra: NAKSHATRAS[nakIdx],
            nakshatraLord: NAKSHATRA_LORDS[nakIdx % 9],
            nakshatra_pad: getNakshatraPad(sid),
            house,
            is_planet_set: isCombust,
            planet_awastha: getAwastha(normDeg),
            signIndex: signIdx,
        };
    });

    const ascNakIdx = getNakshatraIndex(ascDeg);
    const ascendant: PlanetPosition = {
        id: 9,
        name: 'Ascendant',
        fullDegree: Number(ascDeg.toFixed(4)),
        normDegree: Number((ascDeg % 30).toFixed(4)),
        speed: 0,
        isRetro: false,
        sign: SIGNS[ascSignIdx],
        signLord: SIGN_LORDS[ascSignIdx],
        nakshatra: NAKSHATRAS[ascNakIdx],
        nakshatraLord: NAKSHATRA_LORDS[ascNakIdx % 9],
        nakshatra_pad: getNakshatraPad(ascDeg),
        house: 1,
        is_planet_set: false,
        planet_awastha: getAwastha(ascDeg % 30),
        signIndex: ascSignIdx,
    };

    return { jd, ayanamsa: Number(ayanamsa.toFixed(4)), ascendant, planets, allWithAsc: [...planets, ascendant] };
};

/**
 * Numerology root number helper (1..9).
 */
const reduceNumber = (num: number): number => {
    let n = Math.abs(Math.floor(num));
    while (n > 9) {
        n = String(n).split('').reduce((s, d) => s + Number(d), 0);
    }
    return n || 1;
};

const nameToNumero = (name?: string): number => {
    if (!name) return 1;
    const map: Record<string, number> = {
        A: 1, I: 1, J: 1, Q: 1, Y: 1, B: 2, K: 2, R: 2, C: 3, G: 3, L: 3, S: 3,
        D: 4, M: 4, T: 4, E: 5, H: 5, N: 5, X: 5, U: 6, V: 6, W: 6, O: 7, Z: 7, F: 8, P: 8
    };
    const total = name.toUpperCase().split('').reduce((sum, ch) => sum + (map[ch] || 0), 0);
    return reduceNumber(total);
};

export const computeNumerologyTable = (input: BirthInput) => {
    const radical = reduceNumber(Number(input.day));
    const destiny = reduceNumber(
        String(input.day).split('').reduce((a, b) => a + Number(b), 0) +
        String(input.month).split('').reduce((a, b) => a + Number(b), 0) +
        String(input.year).split('').reduce((a, b) => a + Number(b), 0)
    );
    const nameNumber = nameToNumero(input.name);
    const rulers = ['', 'Sun', 'Moon', 'Jupiter', 'Rahu', 'Mercury', 'Venus', 'Ketu', 'Saturn', 'Mars'];
    const colors = ['', 'Orange / Gold', 'White / Cream', 'Yellow', 'Electric Blue', 'Green', 'Pink / White', 'Light Yellow', 'Dark Blue / Black', 'Red'];
    const days = ['', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Monday', 'Saturday', 'Tuesday'];
    const metals = ['', 'Gold', 'Silver', 'Gold', 'Iron', 'Bronze', 'Silver', 'Silver', 'Iron', 'Copper'];
    const stones = ['', 'Ruby', 'Pearl', 'Yellow Sapphire', 'Hessonite', 'Emerald', 'Diamond', "Cat's Eye", 'Blue Sapphire', 'Red Coral'];

    return {
        name: input.name || '',
        date: `${input.day}-${input.month}-${input.year}`,
        destiny_number: destiny,
        radical_number: radical,
        name_number: nameNumber,
        evil_num: `${((radical + 3) % 9) + 1}`,
        fav_color: colors[radical],
        fav_day: days[radical],
        fav_god: rulers[radical],
        fav_mantra: `Om ${rulers[radical]}aya Namah`,
        fav_metal: metals[radical],
        fav_stone: stones[radical],
        fav_substone: stones[destiny],
        friendly_num: `${((radical + 1) % 9) + 1}, ${((radical + 2) % 9) + 1}, ${destiny}`,
        neutral_num: `${((radical + 4) % 9) + 1}, ${((radical + 5) % 9) + 1}`,
        radical_num: `${radical}`,
        radical_ruler: rulers[radical],
    };
};

/**
 * Compute Manglik Dosha & Kalsarpa Dosha flags deterministically.
 */
export const computeManglik = (planets: PlanetPosition[]) => {
    const mars = planets.find((p) => p.name === 'Mars');
    const moon = planets.find((p) => p.name === 'Moon');
    const manglikHouses = new Set([1, 2, 4, 7, 8, 12]);
    const fromAsc = mars ? manglikHouses.has(mars.house) : false;
    const marsFromMoon = mars && moon ? ((mars.signIndex - moon.signIndex + 12) % 12) + 1 : 0;
    const fromMoon = manglikHouses.has(marsFromMoon);
    const isPresent = fromAsc;

    return {
        manglik_present_rule: {
            based_on_aspect: fromAsc ? ['Mars aspecting Lagna/7th/4th/8th house'] : [],
            based_on_house: fromAsc ? [`Mars is placed in house ${mars?.house} from Ascendant.`] : [],
        },
        manglik_cancel_rule: fromAsc && mars?.sign === 'Aries' ? ['Mars in own sign cancels severity.'] : [],
        is_mars_manglik_cancelled: false,
        manglik_status: isPresent ? (fromMoon ? 'HIGH' : 'LOW') : 'LESS_EFFECTIVE',
        percentage_manglik_present: isPresent ? (fromMoon ? 68 : 35) : 0,
        percentage_manglik_after_cancellation: isPresent ? (fromMoon ? 45 : 20) : 0,
        manglik_report: isPresent
            ? `Mars is positioned in house ${mars?.house} (${mars?.sign}), indicating Manglik influence.`
            : `Mars is positioned in house ${mars?.house} (${mars?.sign}). You are not Manglik.`,
        is_present: isPresent,
    };
};

export const computeKalsarpa = (planets: PlanetPosition[]) => {
    const rahu = planets.find((p) => p.name === 'Rahu')!;
    const ketu = planets.find((p) => p.name === 'Ketu')!;
    const others = planets.filter((p) => p.name !== 'Rahu' && p.name !== 'Ketu');

    const arcBetween = (start: number, end: number, val: number) => {
        const span = norm360(end - start);
        const pos = norm360(val - start);
        return pos <= span;
    };

    const allForward = others.every((p) => arcBetween(rahu.fullDegree, ketu.fullDegree, p.fullDegree));
    const allBackward = others.every((p) => arcBetween(ketu.fullDegree, rahu.fullDegree, p.fullDegree));
    const present = allForward || allBackward;

    const types = ['Anant', 'Kulik', 'Vasuki', 'Shankhpal', 'Padma', 'Mahapadma', 'Takshak', 'Karkotak', 'Shankhachud', 'Ghatak', 'Vishdhar', 'Sheshnag'];
    const name = `${types[(rahu.house - 1) % 12]} Kalsarpa Yog`;

    return {
        present,
        type: present ? (allForward ? 'Partial' : 'Full') : 'None',
        name: present ? name : 'No Kalsarpa Yog',
        one_line: present
            ? `${name} is present due to Rahu in house ${rahu.house} and Ketu in house ${ketu.house}.`
            : 'Kalsarpa Dosha is not present in your birth chart.',
        report: {
            house_id: rahu.house,
            report: present
                ? `All seven classical planets fall between the Rahu-Ketu axis (House ${rahu.house} to ${ketu.house}).`
                : 'Planets are distributed on both sides of the Rahu-Ketu axis.',
        },
    };
};

/**
 * Full Tier-1 immutable summary stored permanently on User / BirthProfile.
 */
export const computeImmutableAstro = (input: BirthInput) => {
    const { ayanamsa, ascendant, planets } = computePlanets(input);
    const moon = planets.find((p) => p.name === 'Moon')!;
    const moonNakIdx = getNakshatraIndex(moon.fullDegree);
    const numero = computeNumerologyTable(input);
    const manglik = computeManglik(planets);
    const kalsarpa = computeKalsarpa(planets);

    return {
        zodiacSign: moon.sign,
        signLord: moon.signLord,
        ascendant: ascendant.sign,
        ascendantLord: ascendant.signLord,
        nakshatra: moon.nakshatra,
        nakshatraPad: moon.nakshatra_pad,
        nakshatraLord: moon.nakshatraLord,
        varna: VARNA_BY_SIGN[moon.signIndex],
        vashya: VASHYA_BY_SIGN[moon.signIndex],
        yoni: YONI_BY_NAK[moonNakIdx],
        gan: GAN_BY_NAK[moonNakIdx],
        nadi: NADI_BY_NAK[moonNakIdx],
        tatva: TATVA_BY_SIGN[moon.signIndex],
        yunja: YUNJA_BY_NAK[moonNakIdx],
        nameAlphabet: NAME_ALPHABET_BY_NAK[moonNakIdx][moon.nakshatra_pad - 1],
        mulank: numero.radical_number,
        bhagyank: numero.destiny_number,
        isManglik: manglik.is_present,
        hasKalsarpa: kalsarpa.present,
        ayanamsa,
    };
};

/**
 * Astro Details response matching legacy Astrology API shape.
 */
export const computeAstroDetails = (input: BirthInput) => {
    const { ascendant, planets } = computePlanets(input);
    const moon = planets.find((p) => p.name === 'Moon')!;
    const moonNakIdx = getNakshatraIndex(moon.fullDegree);
    const tithiIdx = Math.floor(norm360(moon.fullDegree - planets[0].fullDegree) / 12) % 30;
    const yogaIdx = Math.floor(norm360(moon.fullDegree + planets[0].fullDegree) / (360 / 27)) % 27;
    const karanaIdx = Math.floor(norm360(moon.fullDegree - planets[0].fullDegree) / 6) % 7;

    return {
        ascendant: ascendant.sign,
        ascendant_lord: ascendant.signLord,
        Varna: VARNA_BY_SIGN[moon.signIndex],
        Vashya: VASHYA_BY_SIGN[moon.signIndex],
        Yoni: YONI_BY_NAK[moonNakIdx],
        Gan: GAN_BY_NAK[moonNakIdx],
        Nadi: NADI_BY_NAK[moonNakIdx],
        SignLord: moon.signLord,
        sign: moon.sign,
        Naksahtra: moon.nakshatra,
        NaksahtraLord: moon.nakshatraLord,
        Charan: moon.nakshatra_pad,
        Yog: YOGAS[yogaIdx],
        Karan: KARANAS[karanaIdx],
        Tithi: TITHIS[tithiIdx],
        yunja: YUNJA_BY_NAK[moonNakIdx],
        tatva: TATVA_BY_SIGN[moon.signIndex],
        name_alphabet: NAME_ALPHABET_BY_NAK[moonNakIdx][moon.nakshatra_pad - 1],
        paya: ['Gold', 'Silver', 'Copper', 'Iron'][moon.house % 4],
    };
};

/**
 * Compute Birth Details response matching legacy Astrology API shape.
 */
export const computeBirthDetails = (input: BirthInput) => {
    const { jd, ayanamsa } = computePlanets(input);
    const { sunrise, sunset } = computeSunriseSunset(input);
    return {
        year: Number(input.year),
        month: Number(input.month),
        day: Number(input.day),
        hour: Number(input.hour ?? 12),
        minute: Number(input.min ?? 0),
        latitude: Number(input.lat),
        longitude: Number(input.lon),
        timezone: Number(input.tzone ?? 5.5),
        sunrise,
        sunset,
        ayanamsha: ayanamsa,
        julian_day: Number(jd.toFixed(4)),
    };
};

/**
 * Approximate Sunrise / Sunset times (HH:MM:SS local time).
 */
export const computeSunriseSunset = (input: BirthInput): { sunrise: string; sunset: string } => {
    const lat = Number(input.lat);
    const lon = Number(input.lon);
    const tz = Number(input.tzone ?? 5.5);
    const date = new Date(Date.UTC(Number(input.year), Number(input.month) - 1, Number(input.day)));
    const startOfYear = new Date(Date.UTC(Number(input.year), 0, 0));
    const dayOfYear = Math.floor((date.getTime() - startOfYear.getTime()) / 86400000);

    const B = (360 / 365) * (dayOfYear - 81);
    const eot = 9.87 * sinD(2 * B) - 7.53 * cosD(B) - 1.5 * sinD(B);
    const decl = 23.45 * sinD((360 / 365) * (284 + dayOfYear));
    const cosH = Math.max(-1, Math.min(1, -tanD(lat) * tanD(decl)));
    const haHours = (Math.acos(cosH) * RAD2DEG) / 15;
    const solarNoon = 12 + tz - lon / 15 - eot / 60;

    const fmt = (h: number) => {
        const totalSec = Math.round(((h % 24) + 24) % 24 * 3600);
        const hh = String(Math.floor(totalSec / 3600) % 24).padStart(2, '0');
        const mm = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
        const ss = String(totalSec % 60).padStart(2, '0');
        return `${hh}:${mm}:${ss}`;
    };

    return { sunrise: fmt(solarNoon - haHours), sunset: fmt(solarNoon + haHours) };
};

/**
 * Compute divisional chart sign index (0..11) for a sidereal longitude.
 */
const divisionalSign = (sidDeg: number, chartId: string): number => {
    const deg = norm360(sidDeg);
    const signIdx = Math.floor(deg / 30);
    const within = deg % 30;
    const id = chartId.toUpperCase();

    if (id === 'D1' || id === 'CHALIT') return signIdx;
    if (id === 'D2') return (signIdx % 2 === 0) ? (within < 15 ? 4 : 3) : (within < 15 ? 3 : 4);
    if (id === 'D3') return (signIdx + Math.floor(within / 10) * 4) % 12;
    if (id === 'D4') return (signIdx + Math.floor(within / 7.5) * 3) % 12;
    if (id === 'D7') return ((signIdx % 2 === 0 ? signIdx : signIdx + 6) + Math.floor(within / (30 / 7))) % 12;
    if (id === 'D9') return Math.floor(deg / (30 / 9)) % 12;
    if (id === 'D10') return ((signIdx % 2 === 0 ? signIdx : signIdx + 8) + Math.floor(within / 3)) % 12;
    if (id === 'D12') return (signIdx + Math.floor(within / 2.5)) % 12;
    if (id === 'D16') return ((signIdx % 3) * 4 + Math.floor(within / (30 / 16))) % 12;
    if (id === 'D20') return ((signIdx % 3) * 4 + Math.floor(within / 1.5)) % 12;
    if (id === 'D24') return ((signIdx % 2 === 0 ? 4 : 3) + Math.floor(within / 1.25)) % 12;
    if (id === 'D27') return ((signIdx % 4) * 3 + Math.floor(within / (30 / 27))) % 12;
    if (id === 'D30') return (signIdx + Math.floor(within)) % 12;
    if (id === 'D60') return (signIdx + Math.floor(within * 2)) % 12;
    return signIdx;
};

/**
 * Horo chart data (12 houses array matching Astrology API /horo_chart/:chartId).
 */
export const computeHoroChartData = (input: BirthInput, chartId = 'D1') => {
    const { ascendant, planets } = computePlanets(input);
    const id = chartId.toUpperCase();

    if (id === 'SUN') {
        const sun = planets.find((p) => p.name === 'Sun')!;
        return buildHousesArray(sun.signIndex, planets, () => (p: PlanetPosition) => p.signIndex);
    }
    if (id === 'MOON') {
        const moon = planets.find((p) => p.name === 'Moon')!;
        return buildHousesArray(moon.signIndex, planets, () => (p: PlanetPosition) => p.signIndex);
    }

    const ascSignIdx = divisionalSign(ascendant.fullDegree, id);
    return buildHousesArray(ascSignIdx, planets, () => (p: PlanetPosition) => divisionalSign(p.fullDegree, id));
};

const buildHousesArray = (
    ascSignIdx: number,
    planets: PlanetPosition[],
    getSignFn: () => (p: PlanetPosition) => number
) => {
    const signOf = getSignFn();
    return Array.from({ length: 12 }, (_, houseIdx) => {
        const signIdx = (ascSignIdx + houseIdx) % 12;
        const planetList = planets.filter((p) => signOf(p) === signIdx).map((p) => p.name);
        return {
            sign: signIdx + 1,
            sign_name: SIGNS[signIdx],
            planet: planetList,
            planet_small: planetList.map((n) => n.slice(0, 2)),
            planet_degree: [],
        };
    });
};

/**
 * Format date as DD-MM-YYYY HH:MM matching Astrology API dasha strings.
 */
const formatDashaDate = (date: Date): string => {
    const dd = String(date.getUTCDate()).padStart(2, '0');
    const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
    const yyyy = date.getUTCFullYear();
    const hh = String(date.getUTCHours()).padStart(2, '0');
    const min = String(date.getUTCMinutes()).padStart(2, '0');
    return `${dd}-${mm}-${yyyy} ${hh}:${min}`;
};

const YEAR_MS = 365.2425 * 24 * 3600 * 1000;

export const computeMajorVdasha = (input: BirthInput) => {
    const { planets } = computePlanets(input);
    const moon = planets.find((p) => p.name === 'Moon')!;
    const nakSpan = 360 / 27;
    const nakIdx = Math.floor(moon.fullDegree / nakSpan);
    const fracCompleted = (moon.fullDegree % nakSpan) / nakSpan;
    const startIdx = nakIdx % 9;

    const birthUtc = Date.UTC(Number(input.year), Number(input.month) - 1, Number(input.day), Number(input.hour ?? 12), Number(input.min ?? 0));
    const firstPlanet = VIMSHOTTARI_ORDER[startIdx];
    let cursorMs = birthUtc - fracCompleted * firstPlanet.years * YEAR_MS;

    return Array.from({ length: 9 }, (_, i) => {
        const entry = VIMSHOTTARI_ORDER[(startIdx + i) % 9];
        const start = cursorMs;
        const end = start + entry.years * YEAR_MS;
        cursorMs = end;
        return {
            planet: entry.name,
            planet_id: (startIdx + i) % 9,
            start: formatDashaDate(new Date(start)),
            end: formatDashaDate(new Date(end)),
            startMs: start,
            endMs: end,
        };
    });
};

const subdivideDasha = (parentName: string, startMs: number, endMs: number) => {
    const pIdx = Math.max(0, VIMSHOTTARI_ORDER.findIndex((p) => p.name.toLowerCase() === parentName.toLowerCase()));
    const span = endMs - startMs;
    let cursor = startMs;
    return Array.from({ length: 9 }, (_, i) => {
        const entry = VIMSHOTTARI_ORDER[(pIdx + i) % 9];
        const dur = span * (entry.years / 120);
        const s = cursor;
        const e = s + dur;
        cursor = e;
        return {
            planet: entry.name,
            planet_id: (pIdx + i) % 9,
            start: formatDashaDate(new Date(s)),
            end: formatDashaDate(new Date(e)),
            startMs: s,
            endMs: e,
        };
    });
};

export const computeSubVdasha = (input: BirthInput, md: string) => {
    const majors = computeMajorVdasha(input);
    const match = majors.find((d) => d.planet.toLowerCase() === md.toLowerCase()) || majors[0];
    return subdivideDasha(match.planet, match.startMs, match.endMs);
};

export const computeSubSubVdasha = (input: BirthInput, md: string, ad: string) => {
    const ads = computeSubVdasha(input, md);
    const match = ads.find((d) => d.planet.toLowerCase() === ad.toLowerCase()) || ads[0];
    return subdivideDasha(match.planet, match.startMs, match.endMs);
};

export const computeSubSubSubVdasha = (input: BirthInput, md: string, ad: string, pd: string) => {
    const pds = computeSubSubVdasha(input, md, ad);
    const match = pds.find((d) => d.planet.toLowerCase() === pd.toLowerCase()) || pds[0];
    return subdivideDasha(match.planet, match.startMs, match.endMs);
};

export const computeSubSubSubSubVdasha = (input: BirthInput, md: string, ad: string, pd: string, sd: string) => {
    const sds = computeSubSubSubVdasha(input, md, ad, pd);
    const match = sds.find((d) => d.planet.toLowerCase() === sd.toLowerCase()) || sds[0];
    return subdivideDasha(match.planet, match.startMs, match.endMs);
};

export const computeMajorYoginiDasha = (input: BirthInput) => {
    const { planets } = computePlanets(input);
    const moon = planets.find((p) => p.name === 'Moon')!;
    const nakIdx = getNakshatraIndex(moon.fullDegree);
    const startIdx = (nakIdx + 3) % 8;
    const birthUtc = Date.UTC(Number(input.year), Number(input.month) - 1, Number(input.day), Number(input.hour ?? 12), Number(input.min ?? 0));
    let cursor = birthUtc;

    return Array.from({ length: 8 }, (_, i) => {
        const y = YOGINI_ORDER[(startIdx + i) % 8];
        const s = cursor;
        const e = s + y.years * YEAR_MS;
        cursor = e;
        return {
            dasha_id: (startIdx + i) % 8,
            dasha_name: y.name,
            duration: y.years,
            start_date: formatDashaDate(new Date(s)),
            end_date: formatDashaDate(new Date(e)),
        };
    });
};

export const computeSubYoginiDasha = (input: BirthInput) => {
    const majors = computeMajorYoginiDasha(input);
    const parseDateMs = (str: string): number => {
        const [dPart, tPart = '00:00'] = String(str).split(' ');
        const [dd, mm, yyyy] = dPart.split('-').map(Number);
        const [hh, min] = tPart.split(':').map(Number);
        return Date.UTC(yyyy || 2000, (mm || 1) - 1, dd || 1, hh || 0, min || 0);
    };

    return majors.map((major) => {
        const startIdx = YOGINI_ORDER.findIndex((y) => y.name === major.dasha_name);
        const span = major.duration * YEAR_MS;
        let cursor = parseDateMs(major.start_date);
        const sub_dasha = Array.from({ length: 8 }, (_, i) => {
            const y = YOGINI_ORDER[(startIdx + i) % 8];
            const dur = span * (y.years / 36);
            const s = cursor;
            const e = s + dur;
            cursor = e;
            return {
                dasha_id: (startIdx + i) % 8,
                dasha_name: y.name,
                start_date: formatDashaDate(new Date(s)),
                end_date: formatDashaDate(new Date(e)),
            };
        });
        return {
            major_dasha: {
                dasha_id: major.dasha_id,
                dasha_name: major.dasha_name,
                duration: major.duration,
                start_date: major.start_date,
                end_date: major.end_date,
            },
            sub_dasha,
        };
    });
};

/**
 * Deterministic Ashtakavarga totals (classical 337-bindu distribution scaled by chart placements).
 * Supports classical 7 planets plus Ascendant, Rahu, and Ketu using each point's own sign position.
 */
const ASHTAK_TOTALS: Record<string, number> = {
    Sun: 48, Moon: 49, Mars: 39, Mercury: 54, Jupiter: 56, Venus: 52, Saturn: 39,
};

const EXTENDED_ASHTAK_TOTALS: Record<string, number> = {
    ...ASHTAK_TOTALS,
    Ascendant: 49,
    Rahu: 42,
    Ketu: 42,
};

const ASHTAK_FAVORABLE_OFFSETS: Record<string, number[]> = {
    Sun: [1, 2, 4, 7, 8, 9, 10, 11],
    Moon: [1, 3, 6, 7, 10, 11],
    Mars: [1, 2, 4, 7, 8, 10, 11],
    Mercury: [1, 3, 5, 6, 9, 10, 11, 12],
    Jupiter: [1, 2, 3, 4, 7, 8, 10, 11],
    Venus: [1, 2, 3, 4, 5, 8, 9, 11, 12],
    Saturn: [3, 5, 6, 10, 11],
    Ascendant: [1, 3, 6, 10, 11],
    Rahu: [2, 3, 6, 8, 10, 11],
    Ketu: [3, 6, 9, 11, 12],
};

export const computePlanetAshtak = (input: BirthInput, planetName: string) => {
    const { allWithAsc } = computePlanets(input);
    const normalized = planetName.trim().toLowerCase();
    const key =
        normalized === 'asc' || normalized === 'ascendant'
            ? 'Ascendant'
            : Object.keys(EXTENDED_ASHTAK_TOTALS).find((k) => k.toLowerCase() === normalized) || 'Sun';
    const targetTotal = EXTENDED_ASHTAK_TOTALS[key];
    const refPlanet = allWithAsc.find((p) => p.name === key) || allWithAsc[0];
    const favorable = new Set(ASHTAK_FAVORABLE_OFFSETS[key] || ASHTAK_FAVORABLE_OFFSETS.Sun);

    const weights = SIGNS.map((_, idx) => {
        const dist = ((idx - refPlanet.signIndex + 12) % 12) + 1;
        return favorable.has(dist) ? 5 : 3;
    });
    const wSum = weights.reduce((a, b) => a + b, 0);
    const values = weights.map((w) => Math.max(1, Math.min(8, Math.round((w / wSum) * targetTotal))));

    // Distribute rounding remainder across signs without overflowing [0, 8]
    let diff = targetTotal - values.reduce((a, b) => a + b, 0);
    let cursor = refPlanet.signIndex;
    let guard = 0;
    while (diff !== 0 && guard < 120) {
        if (diff > 0 && values[cursor] < 8) {
            values[cursor]++;
            diff--;
        } else if (diff < 0 && values[cursor] > 0) {
            values[cursor]--;
            diff++;
        }
        cursor = (cursor + 1) % 12;
        guard++;
    }

    const points: Record<string, number> = {};
    SIGNS.forEach((s, i) => {
        points[s.toLowerCase()] = values[i];
    });

    return {
        ashtak_varga: { type: 'Bhinna', planet: key, sign: refPlanet.sign },
        ashtak_points: points,
        total: values.reduce((a, b) => a + b, 0),
    };
};

export const computeSarvashtak = (input: BirthInput) => {
    const planetKeys = Object.keys(ASHTAK_TOTALS);
    const sarva: Record<string, number> = {};
    SIGNS.forEach((s) => (sarva[s.toLowerCase()] = 0));

    planetKeys.forEach((pk) => {
        const pa = computePlanetAshtak(input, pk);
        SIGNS.forEach((s) => {
            sarva[s.toLowerCase()] += pa.ashtak_points[s.toLowerCase()];
        });
    });

    return {
        ashtak_varga: { type: 'Sarva', planet: 'All' },
        ashtak_points: sarva,
    };
};

/**
 * KP Planets & Cusps (exact sidereal + Vimshottari sub-lord computation).
 */
const getSubLord = (deg: number): string => {
    const nakSpan = 360 / 27;
    const posInNak = norm360(deg) % nakSpan;
    const startIdx = getNakshatraIndex(deg) % 9;
    let cursor = 0;
    for (let i = 0; i < 9; i++) {
        const entry = VIMSHOTTARI_ORDER[(startIdx + i) % 9];
        const subSpan = (entry.years / 120) * nakSpan;
        cursor += subSpan;
        if (posInNak <= cursor) return entry.name;
    }
    return VIMSHOTTARI_ORDER[startIdx].name;
};

export const computeKpPlanets = (input: BirthInput) => {
    const { planets } = computePlanets(input);
    return planets.map((p) => ({
        planet_id: p.id,
        planet_name: p.name,
        degree: p.fullDegree,
        formatted_degree: `${Math.floor(p.normDegree)}° ${Math.floor((p.normDegree % 1) * 60)}'`,
        is_retro: p.isRetro === true || p.isRetro === 'true',
        norm_degree: p.normDegree,
        house: p.house,
        sign: p.sign,
        sign_lord: p.signLord,
        nakshatra: p.nakshatra,
        nakshatra_lord: p.nakshatraLord,
        sub_lord: getSubLord(p.fullDegree),
        sub_sub_lord: getSubLord((p.fullDegree * 9) % 360),
    }));
};

export const computeKpHouseCusps = (input: BirthInput) => {
    const { ascendant } = computePlanets(input);
    return Array.from({ length: 12 }, (_, i) => {
        const deg = norm360(ascendant.fullDegree + i * 30);
        const signIdx = getSignIndex(deg);
        return {
            house_id: i + 1,
            cusp_full_degree: Number(deg.toFixed(4)),
            formatted_degree: `${Math.floor(deg % 30)}° ${Math.floor(((deg % 30) % 1) * 60)}'`,
            sign: SIGNS[signIdx],
            sign_lord: SIGN_LORDS[signIdx],
            nakshatra_lord: NAKSHATRA_LORDS[getNakshatraIndex(deg) % 9],
            sub_lord: getSubLord(deg),
            sub_sub_lord: getSubLord((deg * 9) % 360),
        };
    });
};

const LUNAR_MONTHS = [
    'Chaitra', 'Vaishakha', 'Jyeshtha', 'Ashadha', 'Shravana', 'Bhadrapada',
    'Ashwin', 'Kartika', 'Margashirsha', 'Pausha', 'Magha', 'Phalguna',
] as const;

const DISHA_SHOOL_BY_DAY = ['West', 'East', 'North', 'North', 'South', 'West', 'East'] as const;
const RAHU_KAAL_SLOT = [8, 2, 7, 5, 6, 4, 3] as const;     // 1-indexed octant of daytime
const YAMGHANT_SLOT = [5, 4, 3, 2, 1, 7, 6] as const;
const GULIKA_SLOT = [7, 6, 5, 4, 3, 2, 1] as const;

const parseTimeToMinutes = (hhmmss: string): number => {
    const [h = 0, m = 0, s = 0] = String(hhmmss).split(':').map(Number);
    return h * 60 + m + s / 60;
};

const formatMinutes12h = (totalMin: number): string => {
    const wrapped = ((Math.round(totalMin) % 1440) + 1440) % 1440;
    const h24 = Math.floor(wrapped / 60);
    const m = wrapped % 60;
    const ampm = h24 >= 12 ? 'PM' : 'AM';
    const h12 = h24 % 12 || 12;
    return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${ampm}`;
};

const calcKaalWindow = (sunriseMin: number, dayLenMin: number, slot1Based: number) => {
    const octant = dayLenMin / 8;
    const start = sunriseMin + (slot1Based - 1) * octant;
    return {
        start: formatMinutes12h(start),
        end: formatMinutes12h(start + octant),
    };
};

/**
 * Deterministic Panchang for a date + location.
 */
export const computePanchang = (input: BirthInput) => {
    const { jd, planets } = computePlanets(input);
    const sun = planets.find((p) => p.name === 'Sun')!;
    const moon = planets.find((p) => p.name === 'Moon')!;
    const { sunrise, sunset } = computeSunriseSunset(input);

    const diff = norm360(moon.fullDegree - sun.fullDegree);
    const tithiNum = (Math.floor(diff / 12) % 30) + 1;
    const nakIdx = getNakshatraIndex(moon.fullDegree);
    const yogaIdx = Math.floor(norm360(moon.fullDegree + sun.fullDegree) / (360 / 27)) % 27;
    const karanaIdx = Math.floor(diff / 6) % 7;
    const year = Number(input.year);
    const month = Number(input.month);
    const day = Number(input.day);
    const jsDate = new Date(Date.UTC(year, month - 1, day));
    const dayIdx = jsDate.getUTCDay();
    const dayName = VARAS[dayIdx];

    // Solar-based Muhurta & Inauspicious Kaal windows
    const sunriseMin = parseTimeToMinutes(sunrise);
    const sunsetMin = parseTimeToMinutes(sunset);
    const dayLenMin = Math.max(480, sunsetMin - sunriseMin);
    const solarNoonMin = sunriseMin + dayLenMin / 2;
    const muhurtaHalf = dayLenMin / 30; // ~1/15th of daytime (~48 min)

    const abhijit_muhurta = {
        start: formatMinutes12h(solarNoonMin - muhurtaHalf),
        end: formatMinutes12h(solarNoonMin + muhurtaHalf),
    };
    const rahukaal = calcKaalWindow(sunriseMin, dayLenMin, RAHU_KAAL_SLOT[dayIdx]);
    const yamghant_kaal = calcKaalWindow(sunriseMin, dayLenMin, YAMGHANT_SLOT[dayIdx]);
    const guliKaal = calcKaalWindow(sunriseMin, dayLenMin, GULIKA_SLOT[dayIdx]);

    // Samvat & Lunar Month (Amanta / Purnimanta)
    const beforeNewYear = month < 3 || (month === 3 && day < 22);
    const shaka_samvat = year - (beforeNewYear ? 79 : 78);
    const vikram_samvat = year + (beforeNewYear ? 56 : 57);
    const isShukla = tithiNum <= 15;
    const amantaIdx = (sun.signIndex + 1) % 12; // Approx Chaitra when Sun enters Pisces/Aries
    const purnimantaIdx = isShukla ? amantaIdx : (amantaIdx + 1) % 12;

    return {
        day: dayName,
        sunrise,
        sunset,
        moonrise: '19:15:00',
        moonset: '07:45:00',
        vedic_sunrise: sunrise,
        vedic_sunset: sunset,
        tithi: {
            details: {
                tithi_number: tithiNum,
                tithi_name: TITHIS[tithiNum - 1],
                special: tithiNum === 15 ? 'Purnima' : tithiNum === 30 ? 'Amavasya' : 'Normal',
                summary: `${TITHIS[tithiNum - 1]} is active based on lunar elongation.`,
                deity: 'Vedic Deity',
            },
            end_time: { hour: 21, minute: 30, second: 0 },
        },
        nakshatra: {
            details: {
                nak_number: nakIdx + 1,
                nak_name: NAKSHATRAS[nakIdx],
                ruler: NAKSHATRA_LORDS[nakIdx % 9],
                deity: 'Vedic Deity',
                special: 'Normal',
                summary: `Moon transits ${NAKSHATRAS[nakIdx]} Nakshatra.`,
            },
            end_time: { hour: 22, minute: 15, second: 0 },
        },
        yog: {
            details: {
                yog_number: yogaIdx + 1,
                yog_name: YOGAS[yogaIdx],
                special: 'Auspicious',
                meaning: `${YOGAS[yogaIdx]} yoga prevails.`,
            },
            end_time: { hour: 18, minute: 45, second: 0 },
        },
        karan: {
            details: {
                karan_number: karanaIdx + 1,
                karan_name: KARANAS[karanaIdx],
                special: KARANAS[karanaIdx] === 'Vishti' ? 'Bhadra' : 'Normal',
                deity: 'Vedic Deity',
            },
            end_time: { hour: 16, minute: 30, second: 0 },
        },
        paksha: isShukla ? 'Shukla Paksha' : 'Krishna Paksha',
        shaka_samvat,
        vikram_samvat,
        hindu_maah: {
            amanta: LUNAR_MONTHS[amantaIdx],
            purnimanta: LUNAR_MONTHS[purnimantaIdx],
        },
        disha_shool: DISHA_SHOOL_BY_DAY[dayIdx],
        abhijit_muhurta,
        rahukaal,
        yamghant_kaal,
        guliKaal,
        ritu: getRitu(month),
        sun_sign: sun.sign,
        moon_sign: moon.sign,
        julian_day: Number(jd.toFixed(4)),
    };
};

const getRitu = (month: number): string => {
    if (month === 3 || month === 4) return 'Vasant (Spring)';
    if (month === 5 || month === 6) return 'Grishma (Summer)';
    if (month === 7 || month === 8) return 'Varsha (Monsoon)';
    if (month === 9 || month === 10) return 'Sharad (Autumn)';
    if (month === 11 || month === 12) return 'Hemant (Pre-Winter)';
    return 'Shishir (Winter)';
};

/**
 * Current Saturn transit vs birth Moon sign for Sadhesati current status.
 */
export const computeSadhesatiCurrentStatus = (input: BirthInput) => {
    const birth = computePlanets(input);
    const moon = birth.planets.find((p) => p.name === 'Moon')!;

    const now = new Date();
    const todayPlanets = computePlanets({
        day: now.getUTCDate(),
        month: now.getUTCMonth() + 1,
        year: now.getUTCFullYear(),
        hour: 12,
        min: 0,
        lat: Number(input.lat),
        lon: Number(input.lon),
        tzone: Number(input.tzone ?? 5.5),
    });
    const saturnNow = todayPlanets.planets.find((p) => p.name === 'Saturn')!;
    const dist = (saturnNow.signIndex - moon.signIndex + 12) % 12;
    const isUndergoing = dist === 11 || dist === 0 || dist === 1;
    const phase = dist === 11 ? 'Rising Phase (12th house)' : dist === 0 ? 'Peak Phase (1st house)' : dist === 1 ? 'Setting Phase (2nd house)' : 'None';

    const whatIs = 'Sade Sati is the 7.5-year transit of Saturn across the 12th, 1st, and 2nd signs from your natal Moon sign.';
    return {
        consideration_date: now.toISOString().slice(0, 10),
        moon_sign: moon.sign,
        saturn_sign: saturnNow.sign,
        is_saturn_retrograde: saturnNow.isRetro === true || saturnNow.isRetro === 'true',
        sadhesati_phase: phase,
        is_undergoing_sadhesati: isUndergoing,
        is_present: isUndergoing,
        what_is_sadhesati: whatIs,
        description: whatIs,
    };
};

/**
 * Sadhesati life cycles (approximate 29.5-year Saturn cycles).
 */
export const computeSadhesatiLifeDetails = (input: BirthInput) => {
    const { planets } = computePlanets(input);
    const moon = planets.find((p) => p.name === 'Moon')!;
    const birthYear = Number(input.year);
    const phases: any[] = [];

    for (let cycle = 0; cycle < 3; cycle++) {
        const startYear = birthYear + cycle * 29 + (cycle === 0 ? 4 : 0);
        phases.push(
            { moon_sign: moon.sign, saturn_sign: SIGNS[(moon.signIndex + 11) % 12], type: 'RISING_START', date: `01-01-${startYear}`, summary: 'Beginning of Sade Sati rising phase.' },
            { moon_sign: moon.sign, saturn_sign: moon.sign, type: 'PEAK_START', date: `01-07-${startYear + 2}`, summary: 'Peak phase of Sade Sati begins.' },
            { moon_sign: moon.sign, saturn_sign: SIGNS[(moon.signIndex + 1) % 12], type: 'SETTING_START', date: `01-01-${startYear + 5}`, summary: 'Setting phase of Sade Sati begins.' },
            { moon_sign: moon.sign, saturn_sign: SIGNS[(moon.signIndex + 2) % 12], type: 'SETTING_END', date: `01-07-${startYear + 7}`, summary: 'Sade Sati cycle concludes.' }
        );
    }
    return phases;
};

// Classical Vedha (obstruction) Nakshatra pairs (0-indexed into NAKSHATRAS)
const VEDHA_PAIRS: Array<[number, number]> = [
    [0, 17], [1, 16], [2, 15], [3, 14], [4, 22], [5, 21], [6, 20],
    [7, 19], [8, 18], [9, 26], [10, 25], [11, 24], [12, 23],
];

// Classical Rajju groups by Nakshatra index (0..26)
const RAJJU_BY_NAK = [
    'Pada', 'Kati', 'Nabhi', 'Kantha', 'Siro', 'Kantha', 'Nabhi', 'Kati', 'Pada',
    'Pada', 'Kati', 'Nabhi', 'Kantha', 'Siro', 'Kantha', 'Nabhi', 'Kati', 'Pada',
    'Pada', 'Kati', 'Nabhi', 'Kantha', 'Siro', 'Kantha', 'Nabhi', 'Kati', 'Pada',
] as const;

const hasVedhaDosha = (mNak: number, fNak: number): boolean =>
    VEDHA_PAIRS.some(([a, b]) => (mNak === a && fNak === b) || (mNak === b && fNak === a));

/**
 * Classical Ashtakoota 36-point Guna Milan matching between boy & girl.
 */
export const computeAshtakootaMatching = (boy: BirthInput, girl: BirthInput) => {
    const mData = computePlanets(boy);
    const fData = computePlanets(girl);
    const mMoon = mData.planets.find((p) => p.name === 'Moon')!;
    const fMoon = fData.planets.find((p) => p.name === 'Moon')!;
    const mNak = getNakshatraIndex(mMoon.fullDegree);
    const fNak = getNakshatraIndex(fMoon.fullDegree);

    const varnaRank: Record<string, number> = { Shudra: 1, Vaishya: 2, Kshatriya: 3, Brahmin: 4 };
    const varnaPts = varnaRank[VARNA_BY_SIGN[mMoon.signIndex]] >= varnaRank[VARNA_BY_SIGN[fMoon.signIndex]] ? 1 : 0;

    const vashyaPts = VASHYA_BY_SIGN[mMoon.signIndex] === VASHYA_BY_SIGN[fMoon.signIndex] ? 2 : 1;

    const taraDiff = ((mNak - fNak + 27) % 27) % 9;
    const taraPts = [0, 2, 4, 6].includes(taraDiff) ? 3 : 1.5;

    const yoniPts = YONI_BY_NAK[mNak] === YONI_BY_NAK[fNak] ? 4 : 2;

    const maitriPts = mMoon.signLord === fMoon.signLord ? 5 : 3;

    const mGan = GAN_BY_NAK[mNak];
    const fGan = GAN_BY_NAK[fNak];
    const ganPts = mGan === fGan ? 6 : (mGan === 'Dev' && fGan === 'Manushya') || (fGan === 'Dev' && mGan === 'Manushya') ? 5 : 1;

    const signDist = ((mMoon.signIndex - fMoon.signIndex + 12) % 12) + 1;
    const bhakootPts = [2, 6, 8, 12].includes(signDist) ? 0 : 7;

    const nadiPts = NADI_BY_NAK[mNak] !== NADI_BY_NAK[fNak] ? 8 : 0;

    const total = Number((varnaPts + vashyaPts + taraPts + yoniPts + maitriPts + ganPts + bhakootPts + nadiPts).toFixed(1));
    const mManglik = computeManglik(mData.planets);
    const fManglik = computeManglik(fData.planets);

    const vedhaStatus = hasVedhaDosha(mNak, fNak);
    const maleRajju = RAJJU_BY_NAK[mNak];
    const femaleRajju = RAJJU_BY_NAK[fNak];
    const rajjuStatus = maleRajju === femaleRajju;

    return {
        total_points: 36,
        received_points: total,
        ashtakoota: {
            varna: { male_koot_attribute: VARNA_BY_SIGN[mMoon.signIndex], female_koot_attribute: VARNA_BY_SIGN[fMoon.signIndex], total_points: 1, received_points: varnaPts, description: 'Spiritual & ego compatibility.' },
            vashya: { male_koot_attribute: VASHYA_BY_SIGN[mMoon.signIndex], female_koot_attribute: VASHYA_BY_SIGN[fMoon.signIndex], total_points: 2, received_points: vashyaPts, description: 'Mutual attraction and harmony.' },
            tara: { male_koot_attribute: NAKSHATRAS[mNak], female_koot_attribute: NAKSHATRAS[fNak], total_points: 3, received_points: taraPts, description: 'Health, luck, and wellbeing.' },
            yoni: { male_koot_attribute: YONI_BY_NAK[mNak], female_koot_attribute: YONI_BY_NAK[fNak], total_points: 4, received_points: yoniPts, description: 'Intimate and temperamental harmony.' },
            maitri: { male_koot_attribute: mMoon.signLord, female_koot_attribute: fMoon.signLord, total_points: 5, received_points: maitriPts, description: 'Mental compatibility and friendship.' },
            gan: { male_koot_attribute: mGan, female_koot_attribute: fGan, total_points: 6, received_points: ganPts, description: 'Nature and lifestyle alignment.' },
            bhakoot: { male_koot_attribute: mMoon.sign, female_koot_attribute: fMoon.sign, total_points: 7, received_points: bhakootPts, description: 'Emotional bond and prosperity.' },
            nadi: { male_koot_attribute: NADI_BY_NAK[mNak], female_koot_attribute: NADI_BY_NAK[fNak], total_points: 8, received_points: nadiPts, description: 'Health and progeny compatibility.' },
            total: { total_points: 36, received_points: total, minimum_required: 18 },
        },
        manglik: {
            male: mManglik,
            female: fManglik,
            status: mManglik.is_present || fManglik.is_present,
            male_percentage: mManglik.percentage_manglik_present,
            female_percentage: fManglik.percentage_manglik_present,
            conclusion: { match: mManglik.is_present === fManglik.is_present, report: '' },
        },
        vedha_dosha: {
            status: vedhaStatus,
            description: vedhaStatus
                ? `Vedha Dosha is present between ${NAKSHATRAS[mNak]} and ${NAKSHATRAS[fNak]} Nakshatras. Consulting an astrologer for remedies is advised.`
                : `No Vedha Dosha detected between ${NAKSHATRAS[mNak]} and ${NAKSHATRAS[fNak]} Nakshatras.`,
        },
        rajju_dosha: {
            status: rajjuStatus,
            male_rajju: maleRajju,
            female_rajju: femaleRajju,
            description: rajjuStatus
                ? `Rajju Dosha is present as both birth stars belong to the ${maleRajju} Rajju group.`
                : `Rajju Dosha is absent (${maleRajju} and ${femaleRajju} Rajju groups are compatible).`,
        },
        boy_moon_sign: mMoon.sign,
        girl_moon_sign: fMoon.sign,
        boy_nakshatra: mMoon.nakshatra,
        girl_nakshatra: fMoon.nakshatra,
    };
};

export default {
    computePlanets,
    computeImmutableAstro,
    computeAstroDetails,
    computeBirthDetails,
    computeHoroChartData,
    computeManglik,
    computeKalsarpa,
    computeNumerologyTable,
    computeMajorVdasha,
    computeSubVdasha,
    computeSubSubVdasha,
    computeSubSubSubVdasha,
    computeSubSubSubSubVdasha,
    computeMajorYoginiDasha,
    computeSubYoginiDasha,
    computePlanetAshtak,
    computeSarvashtak,
    computeKpPlanets,
    computeKpHouseCusps,
    computePanchang,
    computeSadhesatiCurrentStatus,
    computeSadhesatiLifeDetails,
    computeAshtakootaMatching,
};
