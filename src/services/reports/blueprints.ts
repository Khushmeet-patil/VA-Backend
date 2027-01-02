/**
 * Report blueprints — one per catalog product.
 *
 * Each blueprint defines WHAT the report must contain and which classical Vedic method backs each
 * chapter (houses, planets, divisional charts, dashas, transits). The generator computes the chart
 * facts deterministically, hands each chapter ONLY the facts it is about, and asks the language model
 * to interpret them — so every report reads as specific to the product and to the person.
 */

export type ReportKind = 'single' | 'couple' | 'numerology';

/** Extra computed datasets a chapter can request (see facts.ts / datasets.ts) */
export type DataKey =
    | 'dasha' | 'yogas' | 'navamsa' | 'dasamsa' | 'saptamsa' | 'transits12' | 'transits90'
    | 'sadesati' | 'muhurat' | 'manglik' | 'kalsarpa' | 'weakPlanets' | 'gems' | 'nakshatra'
    | 'karmic' | 'match' | 'numerology' | 'partner';

export interface Chapter {
    heading: string;
    /** What the chapter must explain, and the classical principle it rests on */
    focus: string;
    houses?: number[];
    planets?: string[];
    data?: DataKey[];
}

export type Visual = 'chart' | 'navamsa' | 'dasamsa' | 'saptamsa' | 'dashaBar' | 'gunaBars' | 'loshu' | 'partnerCharts';

export interface Blueprint {
    slug: string;
    title: string;
    kind: ReportKind;
    /** One line: who this report is for and the question it answers */
    purpose: string;
    /** Method statement shown under "How this report was prepared" */
    method: string;
    chapters: Chapter[];
    visuals: Visual[];
    /** Planets whose remedies are always included (plus any weak/afflicted planet found in the chart) */
    remedyPlanets?: string[];
    /** Guidance for the personalised practice plan at the end */
    practiceFocus: string;
    /** Extra sensitive-topic guardrail added to the disclaimer */
    guardrail?: string;
}

const c = (heading: string, focus: string, extra: Partial<Chapter> = {}): Chapter => ({ heading, focus, ...extra });

const BASE_METHOD =
    'Planetary positions are computed with the Lahiri (Chitra-paksha) ayanamsa from your exact birth date, time and place. Interpretation follows the Parashari system (houses, lords, aspects, Vimshottari dasha).';

export const BLUEPRINTS: Blueprint[] = [
    {
        slug: 'complete-kundli',
        title: 'Complete Kundli Report',
        kind: 'single',
        purpose: 'A full life reading: personality, career, money, relationships, family, health and timing.',
        method: BASE_METHOD + ' Includes the D1 birth chart, D9 Navamsa and the full Vimshottari timeline.',
        visuals: ['chart', 'navamsa', 'dashaBar'],
        remedyPlanets: ['Sun', 'Moon'],
        practiceFocus: 'a balanced daily routine addressing the weakest planet and the current dasha lord',
        chapters: [
            c('Ascendant, Moon & Birth Star', 'Explain the ascendant (lagna), its lord and placement, Moon sign and birth nakshatra, and how the chart is structured. This is the foundation for everything that follows.', { houses: [1], planets: ['Sun', 'Moon'], data: ['nakshatra'] }),
            c('Personality & Life Approach', 'Describe temperament, strengths, habits and first impressions from the 1st house, its lord, the Sun (soul) and the Moon (mind).', { houses: [1], planets: ['Sun', 'Moon'] }),
            c('Mind, Emotions & Inner Life', 'Moon sign, Moon nakshatra, 4th house: emotional needs, stress response, sources of peace.', { houses: [4], planets: ['Moon'] }),
            c('Education & Intellect', '4th and 5th houses with Mercury and Jupiter: learning style, aptitude, suitable subjects, periods of study.', { houses: [4, 5], planets: ['Mercury', 'Jupiter'] }),
            c('Career & Public Life', '10th house, its lord, Saturn (karma) and Sun (authority), plus the D10 hint from the 6th and 11th houses: suitable fields, work style, rise and obstacles.', { houses: [10, 6, 11], planets: ['Saturn', 'Sun', 'Mercury'] }),
            c('Wealth & Financial Nature', '2nd and 11th houses (income, savings), 5th and 9th (fortune), Jupiter and Venus: earning pattern, saving habits, leakages (12th).', { houses: [2, 11, 5, 9, 12], planets: ['Jupiter', 'Venus'], data: ['yogas'] }),
            c('Marriage & Relationships', '7th house, its lord and Venus: partner profile, relationship style, timing tendencies; Navamsa supports the reading.', { houses: [7, 2], planets: ['Venus', 'Jupiter'], data: ['navamsa', 'manglik'] }),
            c('Family, Home & Children', '4th (home, mother), 9th (father, guidance), 5th (children), 3rd (siblings).', { houses: [4, 9, 5, 3], planets: ['Moon', 'Jupiter'] }),
            c('Health & Vitality', '1st, 6th, 8th and 12th houses with the Sun and Moon: constitution, sensitive areas and lifestyle emphasis. Non-medical, general guidance only.', { houses: [1, 6, 8, 12], planets: ['Sun', 'Moon', 'Mars', 'Saturn'] }),
            c('Yogas & Doshas in Your Chart', 'Explain each detected yoga and dosha in plain language: what it promises, what it demands, and how strongly it appears.', { data: ['yogas', 'manglik', 'kalsarpa'] }),
            c('Planetary Strengths', 'Go planet by planet: sign, house, dignity, retrogression and combustion; which planets are your allies and which need support.', { data: ['weakPlanets'], planets: ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Rahu', 'Ketu'] }),
            c('Your Life Timeline (Vimshottari Dasha)', 'Explain the running mahadasha and antardasha, what the current period emphasises, and the themes of the next two periods.', { data: ['dasha'] }),
        ],
    },
    {
        slug: 'love-relationships',
        title: 'Love & Relationships Report',
        kind: 'single',
        purpose: 'How you love, what you need, what attracts you, and when relationships flourish or stall.',
        method: BASE_METHOD + ' Focus: 5th house (romance), 7th house (partnership), Venus, Moon and Navamsa.',
        visuals: ['chart', 'navamsa'],
        remedyPlanets: ['Venus', 'Moon'],
        practiceFocus: 'habits and rituals that improve emotional balance and relationship harmony',
        chapters: [
            c('Your Love Nature', 'Venus sign and house, Moon, 5th house: how you express affection, what romance means to you.', { houses: [5], planets: ['Venus', 'Moon'] }),
            c('What Attracts You', '5th and 7th house signs, their lords and nakshatras; the kind of partner energy that draws you.', { houses: [5, 7], planets: ['Venus', 'Mars'] }),
            c('Emotional Needs & Attachment Style', 'Moon condition, 4th house, Venus-Moon relationship: security needs, jealousy or trust patterns.', { houses: [4, 8], planets: ['Moon', 'Venus'] }),
            c('Your Ideal Partner Profile', '7th house sign, lord, occupants and aspects, plus Navamsa lagna and Venus/Jupiter: temperament and background tendencies of a compatible partner.', { houses: [7], planets: ['Venus', 'Jupiter'], data: ['navamsa'] }),
            c('Challenges in Love', 'Afflictions from Mars, Saturn, Rahu or Ketu to the 5th, 7th, 8th or 12th; Manglik influence; recurring patterns and how to handle them.', { houses: [5, 7, 8, 12], planets: ['Mars', 'Saturn', 'Rahu', 'Ketu'], data: ['manglik'] }),
            c('Timing of Love & Commitment', 'Dasha and antardasha of the 5th/7th lords and Venus, and Jupiter transit influence: when relationships are favoured.', { data: ['dasha'], houses: [5, 7], planets: ['Venus', 'Jupiter'] }),
            c('Strengthening Your Relationships', 'Practical, chart-aware habits for communication, patience and emotional safety.', { planets: ['Venus', 'Moon', 'Mercury'] }),
        ],
    },
    {
        slug: 'career-business',
        title: 'Career & Business Report',
        kind: 'single',
        purpose: 'Your professional direction: best fields, job versus business, growth timing and obstacles.',
        method: BASE_METHOD + ' Focus: 10th house, D10 Dasamsa, Saturn, Sun, Mercury and the dasha sequence.',
        visuals: ['chart', 'dasamsa', 'dashaBar'],
        remedyPlanets: ['Saturn', 'Sun'],
        practiceFocus: 'focus, discipline and networking habits that support career growth',
        chapters: [
            c('Your Career DNA', '10th house sign, lord, occupants and nakshatra; Sun and Saturn: the core nature of your vocation.', { houses: [10], planets: ['Sun', 'Saturn'] }),
            c('Strengths & Work Style', '1st, 3rd and 6th houses, Mars and Mercury: initiative, skills, how you work with teams and under pressure.', { houses: [1, 3, 6], planets: ['Mars', 'Mercury'] }),
            c('Best Fields & Roles', 'Map the 10th lord, planets in the 10th, and the strongest planets to suitable industries and roles.', { houses: [10], planets: ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn'] }),
            c('Job or Business?', '6th (service), 7th (partnership/trade), 10th and 11th houses, Mercury and Rahu: whether employment, independent practice or business suits you.', { houses: [6, 7, 10, 11], planets: ['Mercury', 'Rahu'] }),
            c('Career Strength in the D10 (Dasamsa)', 'Read the D10 lagna and where the planets fall in the Dasamsa: professional reputation and the quality of achievement.', { data: ['dasamsa'] }),
            c('Growth, Obstacles & Reputation', 'Saturn and Rahu influences, 6th/8th/12th factors, and the role of the 11th house in recognition and gains.', { houses: [8, 11, 12], planets: ['Saturn', 'Rahu', 'Ketu'] }),
            c('Career Timeline', 'Running and upcoming dashas in terms of career themes: promotions, changes, consolidation periods.', { data: ['dasha'] }),
        ],
    },
    {
        slug: 'wealth-yoga',
        title: 'Wealth & Dhana Yoga Report',
        kind: 'single',
        purpose: 'The wealth potential in your chart: income sources, savings, investments and financial timing.',
        method: BASE_METHOD + ' Focus: 2nd, 5th, 9th and 11th houses, Dhana yogas, Jupiter and Venus.',
        visuals: ['chart', 'dashaBar'],
        remedyPlanets: ['Jupiter', 'Venus'],
        practiceFocus: 'money habits and rituals that support steady accumulation',
        chapters: [
            c('Your Wealth Houses', '2nd (accumulation), 5th (speculation and merit), 9th (fortune) and 11th (gains): their signs, lords and placements.', { houses: [2, 5, 9, 11], planets: ['Jupiter'] }),
            c('Dhana Yogas & Wealth Combinations', 'Explain detected wealth yogas (lords of 2/5/9/11 linked, Gajakesari, Raja yogas) and what they mean for actual money.', { data: ['yogas'] }),
            c('Sources of Income', '11th house and lord, Mercury, Venus, Jupiter, Saturn: salary, business, investments, property and unconventional income.', { houses: [11, 10, 2], planets: ['Mercury', 'Venus', 'Saturn', 'Rahu'] }),
            c('Saving & Retention', '2nd and 12th houses, Moon and Saturn: saving behaviour, expenses, and where money leaks.', { houses: [2, 12], planets: ['Moon', 'Saturn'] }),
            c('Investments & Risk Temperament', '5th house, Mercury, Rahu: appetite for risk; suitability of steady versus speculative assets; property (4th house). No specific financial advice.', { houses: [5, 4, 8], planets: ['Mercury', 'Rahu', 'Mars'] }),
            c('Sudden Gains, Inheritance & Loss Risks', '8th house, 6th house debts, Rahu/Ketu: inheritance, windfalls, debt and litigation tendencies.', { houses: [8, 6], planets: ['Rahu', 'Ketu'] }),
            c('Financial Timeline', 'Dasha periods that favour earning, consolidating or caution.', { data: ['dasha'] }),
        ],
    },
    {
        slug: 'marriage-partner',
        title: 'Marriage & Life Partner Report',
        kind: 'single',
        purpose: 'Marriage prospects, partner profile, timing windows and married-life harmony.',
        method: BASE_METHOD + ' Focus: 7th house, Venus, Jupiter, Navamsa (D9), Manglik analysis and dasha timing.',
        visuals: ['chart', 'navamsa'],
        remedyPlanets: ['Venus', 'Jupiter', 'Mars'],
        practiceFocus: 'rituals and attitudes that prepare for and protect marriage',
        chapters: [
            c('Marriage Prospects', '7th house, its lord, Venus and Jupiter (karaka), 2nd and 8th: overall promise of marriage and the nature of commitment.', { houses: [7, 2, 8], planets: ['Venus', 'Jupiter'] }),
            c('Your Life Partner Profile', '7th sign, lord and nakshatra, Darakaraka tendencies: nature, background, temperament and appearance cues (general).', { houses: [7], planets: ['Venus', 'Mars', 'Jupiter'] }),
            c('Timing of Marriage', 'Antardashas of the 7th lord, Venus, Jupiter and the lagna lord, and Jupiter/Saturn transit influence: favourable windows and delays.', { data: ['dasha'], houses: [7], planets: ['Venus', 'Jupiter', 'Saturn'] }),
            c('Manglik Analysis', 'State clearly whether Mars creates Manglik influence from lagna, Moon and Venus, its severity, any classical cancellations, and what it does and does not mean.', { data: ['manglik'], planets: ['Mars'] }),
            c('Married Life & Harmony', '2nd (family), 4th (home peace), 7th, 8th (intimacy, in-laws) and 12th (bed pleasures): day-to-day harmony and friction points.', { houses: [2, 4, 7, 8, 12], planets: ['Venus', 'Moon'] }),
            c('Navamsa (D9) Insights', 'D9 lagna, the 7th house of D9, Venus and Jupiter in D9: the real quality and maturity of marriage.', { data: ['navamsa'] }),
            c('Obstacles & Delays', 'Saturn, Rahu, Ketu or Mars on the 7th/2nd, or the 7th lord in a dusthana: what causes delay and how to handle it.', { houses: [7, 6, 8, 12], planets: ['Saturn', 'Rahu', 'Ketu', 'Mars'] }),
        ],
        guardrail: 'Marital outcomes depend on choices, communication and circumstances; chart tendencies are not guarantees.',
    },
    {
        slug: 'annual-horoscope',
        title: 'Annual Horoscope (Varshaphal)',
        kind: 'single',
        purpose: 'Your next twelve months: the theme of the year, month-by-month influences and best windows.',
        method: BASE_METHOD + ' Uses your running dasha/antardasha plus the actual monthly transit of Jupiter, Saturn, Rahu, Ketu and Mars from your Moon and Lagna.',
        visuals: ['chart', 'dashaBar'],
        remedyPlanets: ['Saturn', 'Jupiter'],
        practiceFocus: 'a year-long routine matched to the running dasha and major transits',
        chapters: [
            c('Theme of Your Year', 'Synthesise the running mahadasha/antardasha with Jupiter, Saturn and Rahu/Ketu transits over the coming 12 months.', { data: ['dasha', 'transits12'] }),
            c('Career & Finance This Year', 'Transits over the 10th, 11th and 2nd houses from Lagna and Moon, and the dasha lord’s role.', { houses: [10, 11, 2], data: ['transits12', 'dasha'] }),
            c('Love, Family & Home This Year', 'Transits over the 4th, 5th and 7th houses; Venus and Moon influence.', { houses: [4, 5, 7], data: ['transits12'] }),
            c('Health & Energy This Year', 'Transits over the 1st, 6th, 8th and 12th; Saturn and Mars influence. Non-medical guidance.', { houses: [1, 6, 8, 12], data: ['transits12'] }),
            c('Education, Travel & Growth', 'Jupiter transit, 3rd/9th/12th themes.', { houses: [3, 9, 12], data: ['transits12'] }),
            c('Favourable Windows & Cautions', 'Name the strongest and weakest months from the transit table and what to do in each.', { data: ['transits12'] }),
        ],
    },
    {
        slug: 'kundli-milan',
        title: 'Kundli Milan – Marriage Compatibility',
        kind: 'couple',
        purpose: 'Guna Milan and deeper compatibility for two people considering marriage.',
        method: 'Ashtakoota Guna Milan (36 points) from both Moon nakshatras, plus Manglik, Nadi and Bhakoot checks and a comparison of both ascendant charts. ' + BASE_METHOD,
        visuals: ['gunaBars', 'partnerCharts'],
        remedyPlanets: ['Venus', 'Moon', 'Mars'],
        practiceFocus: 'a shared routine that strengthens understanding and resolves the chart’s friction points',
        chapters: [
            c('Compatibility Score & Verdict', 'Explain the total Guna score against the 18-point minimum and what the number does and does not tell.', { data: ['match'] }),
            c('The Eight Kootas Explained', 'Walk through Varna, Vashya, Tara, Yoni, Graha Maitri, Gana, Bhakoot and Nadi using the actual attributes of both partners.', { data: ['match'] }),
            c('Manglik Compatibility', 'Compare Manglik status of both charts, severity and cancellation, and whether it matters for this pair.', { data: ['match', 'partner'] }),
            c('Nadi, Bhakoot & Rajju–Vedha Checks', 'Explain whether Nadi, Bhakoot, Rajju or Vedha doshas appear, their classical cancellations, and real-life meaning.', { data: ['match'] }),
            c('Mind, Emotions & Communication', 'Moon signs, nakshatras and Mercury of both partners: temperament match and communication.', { data: ['partner'] }),
            c('Lifestyle, Values & Family', 'Ascendants, 4th and 7th houses of both charts: home, values, family roles.', { data: ['partner'] }),
            c('Strengths, Friction Points & Guidance', 'Summarise the pair’s natural strengths, likely friction and constructive guidance for the decision.', { data: ['match', 'partner'] }),
        ],
        guardrail: 'Guna Milan is one traditional input. Compatibility is shaped by people, not numbers; use this as guidance alongside personal judgement.',
    },
    {
        slug: 'dasha-timeline',
        title: 'Dasha Timeline Report',
        kind: 'single',
        purpose: 'Your Vimshottari life timeline: every major period, the present phase and what comes next.',
        method: BASE_METHOD + ' All period dates are computed from the Moon’s exact position at birth.',
        visuals: ['chart', 'dashaBar'],
        remedyPlanets: [],
        practiceFocus: 'working with the current dasha lord through conduct, service and mantra',
        chapters: [
            c('How the Vimshottari Dasha Works', 'Briefly explain the 120-year system, how your birth nakshatra set the starting period and why it matters.', { data: ['dasha', 'nakshatra'] }),
            c('Your Major Periods (Mahadashas)', 'Describe each mahadasha lord in YOUR chart (house, sign, dignity) and the themes it brings across the life timeline.', { data: ['dasha'], planets: ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Rahu', 'Ketu'] }),
            c('Current Period in Depth', 'The running mahadasha and antardasha: exact dates, what to expect by life area, and how to use the period.', { data: ['dasha'] }),
            c('The Next Antardashas', 'Walk through the next sub-periods with dates and one practical focus for each.', { data: ['dasha'] }),
            c('Life-Area Windows', 'Across the timeline, which periods favour career, relationships, finances, health and learning; which call for patience.', { data: ['dasha'], houses: [10, 7, 2, 6, 5] }),
            c('Working with Your Dasha Lords', 'Constructive conduct for the current and upcoming dasha lords.', { data: ['dasha'] }),
        ],
    },
    {
        slug: 'remedies-upay',
        title: 'Personalised Remedies (Upay) Report',
        kind: 'single',
        purpose: 'Specific, simple remedies for the planets and doshas that actually need support in your chart.',
        method: BASE_METHOD + ' Weak, debilitated, combust and afflicted planets are identified first; remedies are then matched to each.',
        visuals: ['chart'],
        remedyPlanets: [],
        practiceFocus: 'a realistic weekly plan of mantra, charity, fasting and conduct',
        chapters: [
            c('What Your Chart Asks For', 'Diagnose which planets are weak, debilitated, combust, retrograde or afflicted, and what areas of life each affects.', { data: ['weakPlanets'] }),
            c('Planet-by-Planet Remedies', 'For each planet needing support: the reason, the area of life, and the kind of remedy (mantra, charity, conduct, fasting).', { data: ['weakPlanets'] }),
            c('Doshas & Their Remedies', 'Manglik and Kalsarpa (and other afflictions found): what they mean and the traditional remedial practices.', { data: ['manglik', 'kalsarpa', 'yogas'] }),
            c('Gemstones — Guidance & Caution', 'Which gemstone may suit and which to avoid, with the caution that gems act strongly and should be trial-tested.', { data: ['gems'] }),
            c('Daily & Weekly Routine', 'A simple routine: morning practice, weekday observances, donations, conduct.', { data: ['weakPlanets'] }),
            c('Do’s and Don’ts', 'Constructive guidance on habits, speech, diet and relationships aligned with the remedies.', { data: ['weakPlanets'] }),
        ],
        guardrail: 'Remedies are traditional practices of faith and discipline. They are not substitutes for medical, legal or financial professional advice.',
    },
    {
        slug: 'karmic-themes',
        title: 'Karmic Themes & Soul Purpose',
        kind: 'single',
        purpose: 'The deeper pattern of your chart: Rahu–Ketu axis, Saturn’s lessons, past-life merit and soul direction.',
        method: BASE_METHOD + ' Uses Rahu–Ketu axis, Saturn, the 5th/9th (purva-punya) and 8th/12th houses, and the Atmakaraka.',
        visuals: ['chart', 'navamsa'],
        remedyPlanets: ['Rahu', 'Ketu', 'Saturn'],
        practiceFocus: 'contemplative and service practices that work with the Rahu–Ketu axis',
        chapters: [
            c('The Rahu–Ketu Axis', 'Rahu (desire, growth edge) and Ketu (mastery, detachment) by sign and house: what the soul is moving toward and away from.', { planets: ['Rahu', 'Ketu'], data: ['karmic'] }),
            c('Saturn — Your Karmic Teacher', 'Saturn’s sign, house, dignity and aspects: the lessons, delays and eventual strengths.', { planets: ['Saturn'] }),
            c('Past-Life Merit (5th & 9th Houses)', 'Purva-punya: talents, blessings and guidance that come naturally.', { houses: [5, 9], planets: ['Jupiter'] }),
            c('Hidden Patterns (8th & 12th Houses)', 'Transformation, subconscious patterns, solitude and release.', { houses: [8, 12] }),
            c('The Atmakaraka — Soul Significator', 'The planet at the highest degree in its sign, and what it says about the soul’s central theme.', { data: ['karmic'] }),
            c('Your Soul Purpose & Path Forward', 'Bring everything together into a direction for growth.', { data: ['karmic', 'dasha'] }),
        ],
    },
    {
        slug: 'navamsa-d9',
        title: 'Navamsa (D9) Report',
        kind: 'single',
        purpose: 'The inner strength of your chart: dharma, marriage, and the true potential of each planet.',
        method: BASE_METHOD + ' Compares D1 and D9 placements, identifies Vargottama planets and reads the Navamsa lagna.',
        visuals: ['chart', 'navamsa'],
        remedyPlanets: ['Venus', 'Jupiter'],
        practiceFocus: 'practices that develop the planets strongest in the Navamsa',
        chapters: [
            c('Why the Navamsa Matters', 'Explain D9 as the fruit of the birth chart and how it confirms or modifies D1 promise.', { data: ['navamsa'] }),
            c('Your Navamsa Lagna', 'Navamsa ascendant sign, its lord and what it says about the character that matures with age.', { data: ['navamsa'] }),
            c('Vargottama & Strong Planets', 'Planets in the same sign in D1 and D9 (Vargottama) and planets in exaltation/own sign in D9: where you are unusually strong.', { data: ['navamsa', 'weakPlanets'] }),
            c('D1 vs D9: Planet by Planet', 'For each planet, compare the birth-chart and Navamsa sign and what the difference means.', { data: ['navamsa'], planets: ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn'] }),
            c('Marriage & Dharma in D9', 'Venus and Jupiter in D9, the 7th house of D9.', { data: ['navamsa'], planets: ['Venus', 'Jupiter'] }),
            c('Using Your Navamsa Strengths', 'Practical direction: how to lean into the strongest planets over the years.', { data: ['navamsa', 'dasha'] }),
        ],
    },
    {
        slug: 'sade-sati',
        title: 'Sade Sati & Saturn Report',
        kind: 'single',
        purpose: 'Where you stand in Saturn’s 7½-year cycle, your full life history of it, and how to move through it well.',
        method: BASE_METHOD + ' Phases are computed from Saturn’s actual sidereal transit relative to your natal Moon sign, sampled monthly across your lifetime.',
        visuals: ['chart'],
        remedyPlanets: ['Saturn', 'Moon'],
        practiceFocus: 'steady Saturday practices and discipline suited to the current Saturn phase',
        chapters: [
            c('Your Sade Sati Status Today', 'State whether Sade Sati or Dhaiyya is running, the phase, Saturn’s current sign versus your Moon sign, and the dates.', { data: ['sadesati'] }),
            c('Your Lifetime Saturn Cycles', 'Walk through past, current and future Sade Sati and Dhaiyya periods with dates and what they tend to mean at that age.', { data: ['sadesati'] }),
            c('Saturn & Moon in Your Birth Chart', 'Saturn’s natal sign, house, dignity and aspects, and Moon’s strength: these decide how harsh or kind Saturn is to you.', { planets: ['Saturn', 'Moon'], houses: [1, 4, 8, 12] }),
            c('Effects by Phase', 'Rising (12th), peak (1st) and setting (2nd) phases: typical themes in work, money, health and relationships.', { data: ['sadesati'] }),
            c('Life-Area Guidance', 'Practical guidance for career, finances, health and family through the current phase.', { data: ['sadesati', 'dasha'] }),
            c('Making Saturn Your Ally', 'Conduct, service and discipline that Saturn rewards.', { planets: ['Saturn'] }),
        ],
        guardrail: 'Sade Sati is often feared more than it deserves; outcomes vary widely with the whole chart.',
    },
    {
        slug: 'child-potential',
        title: 'Child & Progeny Potential Report',
        kind: 'single',
        purpose: 'The chart’s indications on children, timing windows and the parenting journey.',
        method: BASE_METHOD + ' Focus: 5th house, Jupiter (putra-karaka), D7 Saptamsa and dasha timing.',
        visuals: ['chart', 'saptamsa'],
        remedyPlanets: ['Jupiter', 'Moon'],
        practiceFocus: 'supportive practices and lifestyle focus for the parenting journey',
        chapters: [
            c('The 5th House & Progeny Promise', '5th house sign, lord, occupants and aspects; Jupiter as putra-karaka.', { houses: [5], planets: ['Jupiter'] }),
            c('D7 Saptamsa Reading', 'The Saptamsa chart’s lagna and 5th house.', { data: ['saptamsa'] }),
            c('Timing Windows', 'Dashas of the 5th lord, Jupiter and the lagna lord, and supportive Jupiter transits.', { data: ['dasha'], houses: [5], planets: ['Jupiter'] }),
            c('Challenges & How to Read Them', 'Saturn, Mars, Rahu or Ketu on the 5th, and the 5th lord in 6/8/12: describe constructively, never as a verdict.', { houses: [5, 6, 8, 12], planets: ['Saturn', 'Mars', 'Rahu', 'Ketu'] }),
            c('Parenting Style & Bond', 'Moon, Jupiter and 4th/5th houses: the emotional style you bring to parenting.', { houses: [4, 5], planets: ['Moon', 'Jupiter'] }),
            c('Supportive Practices', 'Gentle traditional practices and lifestyle guidance.', { planets: ['Jupiter', 'Moon'] }),
        ],
        guardrail: 'This report is not medical advice and does not predict fertility. Please consult qualified doctors for health questions.',
    },
    {
        slug: 'gemstone-rudraksha',
        title: 'Gemstone & Rudraksha Guidance',
        kind: 'single',
        purpose: 'Which gemstones and Rudraksha suit your chart, which to avoid, and how to wear them.',
        method: BASE_METHOD + ' Stones are considered for the lagna lord, 5th and 9th lords (benefics), then filtered for dignity, combustion and lordship of 6/8/12.',
        visuals: ['chart'],
        remedyPlanets: [],
        practiceFocus: 'a safe trial-and-observation routine before committing to any stone',
        chapters: [
            c('How Gemstones Are Chosen', 'Explain the logic: lagna lord, trikona lords, strength and affliction, and why a wrong stone can harm.', { data: ['gems'] }),
            c('Your Primary (Life) Stone', 'The lagna lord stone: reason, wearing details, expected effect.', { data: ['gems'] }),
            c('Supportive Stones for Fortune & Growth', '5th and 9th lord stones and whether they are advisable given dignity.', { data: ['gems'] }),
            c('Stones to Avoid', 'Stones of planets ruling 6/8/12 or in enmity with your lagna lord, and why.', { data: ['gems'] }),
            c('Rudraksha Recommendations', 'Suggested mukhi beads for the relevant planets and their intended benefit.', { data: ['gems'] }),
            c('Wearing Rules & Precautions', 'Metal, finger, day, weight, mantra, trial period, and a reminder to consult a practitioner.', { data: ['gems'] }),
        ],
        guardrail: 'Gemstones are traditional aids; try any stone for a short observation period and consult a qualified practitioner before buying an expensive one.',
    },
    {
        slug: 'business-partnership',
        title: 'Business Partnership Compatibility',
        kind: 'couple',
        purpose: 'How two people’s charts work together in business: roles, money, conflict and timing.',
        method: 'Compares both ascendants, Moon signs, Mercury, Jupiter and the 7th, 10th, 11th houses of each chart, plus Guna Milan as a temperament check. ' + BASE_METHOD,
        visuals: ['partnerCharts', 'gunaBars'],
        remedyPlanets: ['Mercury', 'Jupiter'],
        practiceFocus: 'working agreements and rituals that keep the partnership aligned',
        chapters: [
            c('Partnership Overview & Score', 'Overall compatibility picture and temperament score.', { data: ['match', 'partner'] }),
            c('Roles: Who Leads, Who Manages', 'Sun/Mars (leadership), Mercury (operations), Jupiter (strategy), Saturn (discipline) in each chart.', { data: ['partner'] }),
            c('Money & Profit Sharing', '2nd and 11th houses of both charts: attitudes to money and fairness.', { data: ['partner'] }),
            c('Decision-Making & Communication', 'Mercury and Moon of each person: how decisions are made and conflicts raised.', { data: ['partner'] }),
            c('Risks & Friction Points', '6th, 8th, 12th factors, Saturn/Rahu influence, and where disputes may arise.', { data: ['partner', 'match'] }),
            c('Best Structure & Agreements', 'Recommended structure, responsibility split and safeguards.', { data: ['partner'] }),
            c('Timing of Your Partnership', 'Running dashas of both partners and whether they move in supportive or conflicting directions.', { data: ['partner'] }),
        ],
        guardrail: 'This is not legal or financial advice; use written agreements and professional counsel for any business partnership.',
    },
    {
        slug: 'name-numerology',
        title: 'Name & Birth-Date Numerology Report',
        kind: 'numerology',
        purpose: 'Your core numbers, name vibration, Lo Shu grid and personal year in Vedic-style numerology.',
        method: 'Radical (Mulank), Destiny (Bhagyank) and Name numbers using the Chaldean-style letter values, with planetary rulers and a Lo Shu grid built from your birth date.',
        visuals: ['loshu'],
        remedyPlanets: [],
        practiceFocus: 'colours, days and mantras aligned with your ruling number',
        chapters: [
            c('Your Core Numbers', 'Mulank (birth-day number), Bhagyank (destiny number) and Name number: what each represents and their ruling planets.', { data: ['numerology'] }),
            c('Personality & Strengths', 'Traits from the Mulank and ruling planet.', { data: ['numerology'] }),
            c('Career & Money', 'Suitable fields and money temperament from Mulank, Bhagyank and Name number.', { data: ['numerology'] }),
            c('Relationships & Compatible Numbers', 'Friendly, neutral and challenging numbers and how they show up in relationships.', { data: ['numerology'] }),
            c('Your Lo Shu Grid', 'Read present, missing and repeated numbers in the grid and the qualities they add or lack.', { data: ['numerology'] }),
            c('Name Vibration Analysis', 'Whether the name number supports the destiny number, and gentle guidance.', { data: ['numerology'] }),
            c('Your Personal Year', 'The personal-year number for the current year and the theme it brings.', { data: ['numerology'] }),
        ],
    },
    {
        slug: 'manglik-dosha',
        title: 'Manglik Dosha Report',
        kind: 'single',
        purpose: 'A clear, balanced analysis of Mars’ placement, its severity, cancellations and remedies.',
        method: BASE_METHOD + ' Mars is examined from the Lagna, Moon and Venus; classical cancellation rules are then applied.',
        visuals: ['chart'],
        remedyPlanets: ['Mars'],
        practiceFocus: 'Mars-balancing practices and marriage-planning guidance',
        chapters: [
            c('Is Manglik Dosha Present?', 'State the result from Lagna, Moon and Venus and explain what Manglik means in plain language.', { data: ['manglik'], planets: ['Mars'] }),
            c('Severity & Cancellations', 'Apply the classical exemptions (own/exalted Mars, benefic aspects, house-sign exemptions) and state the net severity.', { data: ['manglik'], planets: ['Mars', 'Jupiter'] }),
            c('Effect on Marriage & Temperament', 'Realistic effects: temper, haste, friction; avoid fear-based claims.', { houses: [1, 2, 4, 7, 8, 12], planets: ['Mars'] }),
            c('Choosing a Partner', 'Guidance about compatibility with Manglik or non-Manglik partners and age-related moderation.', { data: ['manglik'] }),
            c('Traditional Remedies', 'Mangal Shanti, Tuesday observances, Hanuman worship, charity and conduct.', { planets: ['Mars'] }),
            c('Living Well with Mars', 'Channel Mars’ energy: exercise, patience, boundaries.', { planets: ['Mars'] }),
        ],
        guardrail: 'Manglik Dosha is widely over-emphasised. Treat it as one factor among many, not as a barrier.',
    },
    {
        slug: 'd10-leadership',
        title: 'D10 Dasamsa & Leadership Report',
        kind: 'single',
        purpose: 'Your professional identity in the D10 chart and your leadership potential.',
        method: BASE_METHOD + ' Reads the Dasamsa (D10) chart with the Sun, Mars, Saturn and Jupiter as leadership indicators.',
        visuals: ['chart', 'dasamsa'],
        remedyPlanets: ['Sun', 'Saturn'],
        practiceFocus: 'habits that build authority, clarity and trust',
        chapters: [
            c('The D10 Dasamsa Chart', 'Explain what D10 shows and read its lagna and 10th house.', { data: ['dasamsa'] }),
            c('Leadership Indicators', 'Sun, Mars, Jupiter and Saturn in D1 and D10, plus 1st/10th/11th houses: natural leadership style.', { planets: ['Sun', 'Mars', 'Jupiter', 'Saturn'], houses: [1, 10, 11], data: ['dasamsa'] }),
            c('Reputation & Recognition', '10th and 11th houses, Sun and Rahu: how the world perceives you.', { houses: [10, 11], planets: ['Sun', 'Rahu'] }),
            c('Raja Yogas & Authority', 'Explain detected Raja yogas and authority combinations.', { data: ['yogas'] }),
            c('Risks & Blind Spots', 'Saturn/Rahu/Ketu pressures, 6th/8th/12th influences on career stability.', { houses: [6, 8, 12], planets: ['Saturn', 'Rahu', 'Ketu'] }),
            c('Leadership Timeline', 'Dasha periods that favour visibility, promotion or consolidation.', { data: ['dasha'] }),
        ],
    },
    {
        slug: 'nakshatra-profile',
        title: 'Nakshatra Profile Report',
        kind: 'single',
        purpose: 'A deep reading of your birth star: nature, strengths, shadows and auspicious guidance.',
        method: BASE_METHOD + ' Based on the Moon’s exact nakshatra and pada, with the lagna and Sun nakshatras for context.',
        visuals: ['chart'],
        remedyPlanets: ['Moon'],
        practiceFocus: 'practices aligned with the ruling deity and lord of the birth nakshatra',
        chapters: [
            c('Your Janma Nakshatra', 'Name, ruling planet, deity, symbol and the basic character of your birth star and pada.', { data: ['nakshatra'] }),
            c('Core Personality', 'Temperament, motivations and instincts of the nakshatra.', { data: ['nakshatra'], planets: ['Moon'] }),
            c('Strengths & Shadows', 'Natural gifts and recurring weaknesses.', { data: ['nakshatra'] }),
            c('Relationships & Compatibility', 'Gana, Yoni, Nadi and which nakshatras are harmonious (Tara bala).', { data: ['nakshatra'] }),
            c('Career & Life Direction', 'Fields and roles that fit the nakshatra’s nature.', { data: ['nakshatra'], houses: [10] }),
            c('Your Lagna & Sun Nakshatras', 'What your ascendant and Sun nakshatras add to the picture.', { data: ['nakshatra'] }),
            c('Auspicious Guidance', 'Name syllables, lucky colour/day, deity and mantra.', { data: ['nakshatra'] }),
        ],
    },
    {
        slug: 'home-property',
        title: 'Home, Property & Vehicle Report',
        kind: 'single',
        purpose: 'Your chart’s promise for owning property and vehicles, timing windows and precautions.',
        method: BASE_METHOD + ' Focus: 4th house, Mars (land), Saturn, Venus (comfort) and dasha timing.',
        visuals: ['chart', 'dashaBar'],
        remedyPlanets: ['Mars', 'Moon'],
        practiceFocus: 'steps that support stability at home and sound property decisions',
        chapters: [
            c('The 4th House & Home Promise', '4th house sign, lord, occupants and aspects, and Moon.', { houses: [4], planets: ['Moon'] }),
            c('Land & Property (Mars & Saturn)', 'Mars as karaka of land; Saturn for delay or durability.', { planets: ['Mars', 'Saturn'], houses: [4, 11] }),
            c('Vehicles & Comforts', 'Venus and the 4th house: vehicles and lifestyle comforts.', { planets: ['Venus'], houses: [4] }),
            c('Ancestral Property & Inheritance', '9th, 8th and Sun: family property and inheritance.', { houses: [9, 8, 4], planets: ['Sun'] }),
            c('Timing of Purchase', 'Dashas/antardashas of the 4th lord, Mars, Venus and Saturn: windows for buying or building.', { data: ['dasha'] }),
            c('Risks & Precautions', '6th/8th/12th involvement, Rahu, disputes and loans.', { houses: [6, 8, 12], planets: ['Rahu'] }),
            c('Creating a Stable Home', 'Practical non-superstitious guidance for the home environment.', { houses: [4] }),
        ],
        guardrail: 'Not legal or financial advice. Verify titles, valuations and loan terms with professionals.',
    },
    {
        slug: 'foreign-travel',
        title: 'Foreign Travel & Settlement Report',
        kind: 'single',
        purpose: 'Whether your chart supports travel or living abroad, and when.',
        method: BASE_METHOD + ' Focus: 12th, 9th, 3rd and 7th houses, Rahu, movable signs and dasha timing.',
        visuals: ['chart', 'dashaBar'],
        remedyPlanets: ['Rahu', 'Moon'],
        practiceFocus: 'preparation habits and rituals for smooth travel and relocation',
        chapters: [
            c('The Foreign-Travel Houses', '12th (foreign lands), 9th (long journeys), 3rd (short travel) and 7th (foreign partners/trade).', { houses: [12, 9, 3, 7] }),
            c('Rahu & the Movable Factors', 'Rahu’s position and movable-sign placements supporting distant living.', { planets: ['Rahu', 'Moon'], data: ['karmic'] }),
            c('Short Trips, Study Abroad or Settlement?', 'Which kind of foreign connection the chart favours.', { houses: [3, 9, 12, 5], planets: ['Jupiter', 'Rahu'] }),
            c('Timing Windows', 'Dashas/antardashas of the 12th lord, 9th lord, Rahu and Moon; transits.', { data: ['dasha'] }),
            c('Obstacles & Preparation', 'What delays travel (Saturn, Ketu, 12th-lord issues) and how to prepare.', { houses: [12, 8], planets: ['Saturn', 'Ketu'] }),
            c('Making the Most of It', 'Career, relationships and adaptation abroad.', { houses: [10, 7] }),
        ],
        guardrail: 'Visa and immigration outcomes depend on rules and documentation; the chart shows tendency, not approval.',
    },
    {
        slug: 'shubh-muhurat',
        title: 'Personal Shubh Muhurat Calendar',
        kind: 'single',
        purpose: 'The most auspicious days for you over the next 45 days, for major activities.',
        method: 'Each day is scored from your birth Moon using Tara Bala and Chandra Bala, plus tithi, weekday and nakshatra suitability for the activity. ' + BASE_METHOD,
        visuals: ['chart'],
        remedyPlanets: ['Moon'],
        practiceFocus: 'preparing for an auspicious start with simple rituals',
        chapters: [
            c('How Your Muhurat Is Chosen', 'Explain Tara Bala, Chandra Bala, tithi and weekday, and why muhurat is personal.', { data: ['muhurat', 'nakshatra'] }),
            c('Best Days to Start a Business or New Work', 'Use the computed dates for this activity.', { data: ['muhurat'] }),
            c('Best Days for Property, Vehicle & Big Purchases', 'Use the computed dates for this activity.', { data: ['muhurat'] }),
            c('Best Days for Travel', 'Use the computed dates for this activity.', { data: ['muhurat'] }),
            c('Best Days for Important Conversations & Commitments', 'Use the computed dates for this activity.', { data: ['muhurat'] }),
            c('Days to Avoid & General Cautions', 'Explain the days scored low and how to handle unavoidable activities.', { data: ['muhurat'] }),
        ],
        guardrail: 'Muhurat improves timing but does not replace preparation; avoid Rahu Kaal on the chosen day.',
    },
    {
        slug: 'spiritual-dharma',
        title: 'Spiritual Path & Dharma Report',
        kind: 'single',
        purpose: 'Your natural spiritual temperament, Ishta devata indications and practices that suit you.',
        method: BASE_METHOD + ' Focus: 9th and 12th houses, Jupiter, Ketu, Moon and the Atmakaraka.',
        visuals: ['chart', 'navamsa'],
        remedyPlanets: ['Jupiter', 'Ketu'],
        practiceFocus: 'a sustainable sadhana: mantra, meditation and service',
        chapters: [
            c('Your Spiritual Temperament', '9th house, Jupiter and Moon: faith, wisdom and how you seek meaning.', { houses: [9, 5], planets: ['Jupiter', 'Moon'] }),
            c('The 12th House & Moksha', '12th house, Ketu: solitude, surrender and liberation.', { houses: [12], planets: ['Ketu'] }),
            c('Ishta Devata Indications', 'Deity indications from the Atmakaraka and 5th/9th lords (traditional method, offered as guidance).', { data: ['karmic'], houses: [5, 9] }),
            c('Practices That Suit You', 'Mantra, meditation, pilgrimage and service practices for your planetary temperament.', { planets: ['Jupiter', 'Ketu', 'Moon', 'Saturn'] }),
            c('Obstacles on the Path', 'Rahu, Saturn and Mars influences: restlessness, doubt, ego.', { planets: ['Rahu', 'Saturn', 'Mars'] }),
            c('Spiritual Timeline', 'Dasha periods favouring inner work and retreat.', { data: ['dasha'] }),
        ],
    },
    {
        slug: 'family-parenthood',
        title: 'Family & Parenthood Report',
        kind: 'single',
        purpose: 'Relationships with parents, siblings, spouse and children, and how to nurture family harmony.',
        method: BASE_METHOD + ' Focus: 2nd, 3rd, 4th, 5th, 7th and 9th houses with Sun, Moon and Jupiter.',
        visuals: ['chart'],
        remedyPlanets: ['Sun', 'Moon'],
        practiceFocus: 'rituals and habits that strengthen family bonds',
        chapters: [
            c('Mother & Home (4th House)', '4th house and Moon: relationship with mother, home peace.', { houses: [4], planets: ['Moon'] }),
            c('Father & Guidance (9th House)', '9th house and Sun: relationship with father and mentors.', { houses: [9], planets: ['Sun'] }),
            c('Siblings & Close Circle (3rd House)', '3rd house and Mars: siblings and support network.', { houses: [3], planets: ['Mars'] }),
            c('Spouse & Partnership (7th House)', '7th house and Venus: the partnership at the heart of family life.', { houses: [7], planets: ['Venus'] }),
            c('Children & Parenting (5th House)', '5th house and Jupiter: children and parenting style.', { houses: [5], planets: ['Jupiter'] }),
            c('Family Wealth & Speech (2nd House)', '2nd house: family values, speech and shared resources.', { houses: [2] }),
            c('Harmony Timeline & Guidance', 'Dashas that strengthen or test family relationships and what to do.', { data: ['dasha'] }),
        ],
    },
    {
        slug: 'ninety-day-forecast',
        title: '90-Day Forecast',
        kind: 'single',
        purpose: 'A focused three-month outlook with key dates, themes and practical advice.',
        method: BASE_METHOD + ' Uses your running dasha/antardasha and actual planetary transits from today, including ingresses, retrogrades and lunar phases.',
        visuals: ['chart'],
        remedyPlanets: ['Moon'],
        practiceFocus: 'a short 90-day routine matched to the transits ahead',
        chapters: [
            c('The Next 90 Days at a Glance', 'Overall theme from the running dasha and the main transits of the coming three months.', { data: ['transits90', 'dasha'] }),
            c('Days 1–30', 'First month: transits, focus areas, opportunities and cautions.', { data: ['transits90'] }),
            c('Days 31–60', 'Second month: transits, focus areas, opportunities and cautions.', { data: ['transits90'] }),
            c('Days 61–90', 'Third month: transits, focus areas, opportunities and cautions.', { data: ['transits90'] }),
            c('Career, Money & Relationships', 'Synthesis by life area using transits over the 2nd, 7th, 10th and 11th houses.', { data: ['transits90'], houses: [2, 7, 10, 11] }),
            c('Key Dates to Note', 'Retrograde windows, new and full moons and sign changes from the table.', { data: ['transits90'] }),
        ],
    },
];

export const getBlueprint = (slug: string): Blueprint | undefined =>
    BLUEPRINTS.find((b) => b.slug === slug);
