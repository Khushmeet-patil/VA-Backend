/**
 * Deterministic North Indian Kundli SVG renderer.
 * Runs in < 1ms with ZERO Gemini tokens and never clips or breaks XML.
 */

export interface ChartHouse {
    sign: number;
    sign_name: string;
    planet: string[];
    planet_small?: string[];
}

// Center coordinates for each of the 12 houses in a 350x350 North Indian diamond chart
const HOUSE_CENTERS: Array<{ x: number; y: number; signX: number; signY: number }> = [
    { x: 175, y: 88,  signX: 175, signY: 148 }, // House 1 (top center)
    { x: 92,  y: 48,  signX: 92,  signY: 74  }, // House 2
    { x: 42,  y: 95,  signX: 70,  signY: 95  }, // House 3
    { x: 92,  y: 175, signX: 148, signY: 175 }, // House 4 (left center)
    { x: 42,  y: 255, signX: 70,  signY: 255 }, // House 5
    { x: 92,  y: 302, signX: 92,  signY: 278 }, // House 6
    { x: 175, y: 262, signX: 175, signY: 204 }, // House 7 (bottom center)
    { x: 258, y: 302, signX: 258, signY: 278 }, // House 8
    { x: 308, y: 255, signX: 280, signY: 255 }, // House 9
    { x: 258, y: 175, signX: 202, signY: 175 }, // House 10 (right center)
    { x: 308, y: 95,  signX: 280, signY: 95  }, // House 11
    { x: 258, y: 48,  signX: 258, signY: 74  }, // House 12
];

const PLANET_ABBR: Record<string, string> = {
    Sun: 'Su',
    Moon: 'Mo',
    Mars: 'Ma',
    Mercury: 'Me',
    Jupiter: 'Ju',
    Venus: 'Ve',
    Saturn: 'Sa',
    Rahu: 'Ra',
    Ketu: 'Ke',
    Ascendant: 'As',
};

export const renderNorthIndianChartSvg = (houses: ChartHouse[]): string => {
    const lineColor = '#C97B2B';
    const bgColor = '#FFF9F0';
    const textColor = '#3E2208';
    const signColor = '#9A4E10';

    const houseLabels = houses.slice(0, 12).map((h, idx) => {
        const c = HOUSE_CENTERS[idx];
        const abbrs = (h.planet || []).map((p) => PLANET_ABBR[p] || p.slice(0, 2));
        const planetText = abbrs.join(' ');
        const lines: string[] = [];

        // Wrap into 2 lines if more than 3 planets occupy the same house
        if (abbrs.length > 3) {
            lines.push(abbrs.slice(0, 3).join(' '));
            lines.push(abbrs.slice(3).join(' '));
        } else if (planetText) {
            lines.push(planetText);
        }

        const planetSvg = lines
            .map(
                (line, li) =>
                    `<text x="${c.x}" y="${c.y + (li - (lines.length - 1) / 2) * 14}" text-anchor="middle" dominant-baseline="middle" font-family="sans-serif" font-size="12" font-weight="600" fill="${textColor}">${line}</text>`
            )
            .join('');

        return `
            <text x="${c.signX}" y="${c.signY}" text-anchor="middle" dominant-baseline="middle" font-family="sans-serif" font-size="10" font-weight="700" fill="${signColor}">${h.sign}</text>
            ${planetSvg}
        `;
    }).join('');

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 350 350" width="350" height="350">
        <rect x="2" y="2" width="346" height="346" fill="${bgColor}" stroke="${lineColor}" stroke-width="2.5" rx="4"/>
        <line x1="2" y1="2" x2="348" y2="348" stroke="${lineColor}" stroke-width="1.5"/>
        <line x1="348" y1="2" x2="2" y2="348" stroke="${lineColor}" stroke-width="1.5"/>
        <polygon points="175,2 348,175 175,348 2,175" fill="none" stroke="${lineColor}" stroke-width="1.8"/>
        ${houseLabels}
    </svg>`;
};

export default {
    renderNorthIndianChartSvg,
};
