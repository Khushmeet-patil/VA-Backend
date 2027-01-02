/** Inline SVG visuals for reports: North-Indian chart, dasha timeline bar, score bars. */
import { ChartFacts, fmtDate } from './facts';
import { SIGNS } from '../vedicMathEngine';

const ABBR: Record<string, string> = { Sun: 'Su', Moon: 'Mo', Mars: 'Ma', Mercury: 'Me', Jupiter: 'Ju', Venus: 'Ve', Saturn: 'Sa', Rahu: 'Ra', Ketu: 'Ke', Ascendant: 'As' };
const esc = (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Centre of each house cell in a 400×400 North-Indian chart */
const CENTRES: Array<[number, number]> = [
    [200, 92], [100, 40], [40, 100], [92, 200], [40, 300], [100, 360], [200, 308], [300, 360], [360, 300], [308, 200], [360, 100], [300, 40],
];

/**
 * North-Indian style chart. `houses[i]` = planet names in house i+1; `lagnaSignIndex` decides the sign
 * number printed in each house.
 */
export const northChartSvg = (title: string, lagnaSignIndex: number, houses: string[][], size = 300): string => {
    const cells = CENTRES.map(([cx, cy], i) => {
        const signNo = ((lagnaSignIndex + i) % 12) + 1;
        const planets = houses[i] || [];
        const lines = planets.map((p, k) => `<text x="${cx}" y="${cy + 12 + k * 14}" text-anchor="middle" font-size="13" font-weight="700" fill="#4A1020">${ABBR[p] || p.slice(0, 2)}</text>`).join('');
        const numY = planets.length > 2 ? cy - 4 : cy;
        return `<text x="${cx}" y="${numY}" text-anchor="middle" font-size="11" fill="#B08D3C">${signNo}</text>${lines}`;
    }).join('');
    return `<figure class="chart"><svg viewBox="0 0 400 400" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
<rect x="2" y="2" width="396" height="396" fill="#FFFBF2" stroke="#7A1F3D" stroke-width="3"/>
<line x1="2" y1="2" x2="398" y2="398" stroke="#7A1F3D" stroke-width="1.6"/>
<line x1="398" y1="2" x2="2" y2="398" stroke="#7A1F3D" stroke-width="1.6"/>
<polygon points="200,2 398,200 200,398 2,200" fill="none" stroke="#7A1F3D" stroke-width="1.6"/>
${cells}
</svg><figcaption>${esc(title)}</figcaption></figure>`;
};

export const chartFromFacts = (f: ChartFacts, title: string): string => {
    const houses: string[][] = Array.from({ length: 12 }, () => []);
    f.planets.forEach((p) => houses[p.house - 1].push(p.name));
    houses[0].unshift('Ascendant');
    return northChartSvg(title, f.ascendant.signIndex, houses);
};

export const divisionalChart = (f: ChartFacts, id: 'D9' | 'D10' | 'D7', title: string): string => {
    const d = f.divisional[id];
    const houses: string[][] = Array.from({ length: 12 }, () => []);
    Object.keys(d.planets).forEach((pn) => {
        const signIdx = SIGNS.indexOf(d.planets[pn] as any);
        const house = ((signIdx - d.lagnaIndex + 12) % 12);
        houses[house].push(pn);
    });
    houses[0].unshift('Ascendant');
    return northChartSvg(title, d.lagnaIndex, houses);
};

const PLANET_COLORS: Record<string, string> = { Ketu: '#8B6F47', Venus: '#C2578A', Sun: '#D4861A', Moon: '#6E8FB5', Mars: '#B3261E', Rahu: '#4A4E69', Jupiter: '#C9A227', Saturn: '#2F3E46', Mercury: '#3C8D5A' };

export const dashaBarSvg = (f: ChartFacts): string => {
    const tl = f.dasha.timeline;
    if (!tl.length) return '';
    const total = tl[tl.length - 1].endMs - tl[0].startMs;
    const W = 720;
    let x = 0;
    const nowMs = Date.now();
    const segs = tl.map((d) => {
        const w = ((d.endMs - d.startMs) / total) * W;
        const x0 = x;
        x += w;
        const year = new Date(d.startMs).getUTCFullYear();
        return `<rect x="${x0.toFixed(1)}" y="20" width="${w.toFixed(1)}" height="34" fill="${PLANET_COLORS[d.planet] || '#999'}" opacity="${d.startMs <= nowMs && nowMs < d.endMs ? 1 : 0.78}" stroke="#fff"/>
<text x="${(x0 + w / 2).toFixed(1)}" y="42" text-anchor="middle" font-size="11" font-weight="700" fill="#fff">${d.planet.slice(0, w < 40 ? 2 : 9)}</text>
<text x="${(x0 + 2).toFixed(1)}" y="70" font-size="9" fill="#6B5B4B">${year}</text>`;
    }).join('');
    const nowX = Math.max(0, Math.min(W, ((nowMs - tl[0].startMs) / total) * W));
    return `<figure class="chart wide"><svg viewBox="0 0 ${W} 84" width="100%" xmlns="http://www.w3.org/2000/svg">${segs}
<line x1="${nowX.toFixed(1)}" y1="10" x2="${nowX.toFixed(1)}" y2="58" stroke="#111" stroke-width="2"/>
<text x="${nowX.toFixed(1)}" y="8" text-anchor="middle" font-size="10" font-weight="700" fill="#111">Today</text></svg>
<figcaption>Vimshottari timeline — ${esc(fmtDate(tl[0].startMs))} to ${esc(fmtDate(tl[tl.length - 1].endMs))}</figcaption></figure>`;
};

export const scoreBarsHtml = (rows: Array<{ label: string; got: number; max: number }>, total?: string): string => {
    const bars = rows.map((r) => `<div class="bar"><span class="bl">${esc(r.label)}</span><span class="bt"><i style="width:${Math.max(0, Math.min(100, (r.got / r.max) * 100)).toFixed(0)}%"></i></span><span class="bv">${r.got}/${r.max}</span></div>`).join('');
    return `<div class="bars">${total ? `<div class="bigscore">${esc(total)}</div>` : ''}${bars}</div>`;
};
