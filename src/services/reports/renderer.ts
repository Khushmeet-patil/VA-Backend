/** Print-grade HTML for catalog reports (A4, cover page, contents, chapters, tables, charts). */
import { TableSpec } from './datasets';

export interface RenderSection {
    heading: string;
    paragraphs: string[];
    keyPoints: string[];
    tables: TableSpec[];
    visuals: string[];
}

export interface RenderDoc {
    title: string;
    subtitle: string;
    lang: 'en' | 'hi';
    metaLines: string[];
    summary: string;
    highlights: string[];
    glanceVisuals: string[];
    glanceTables: TableSpec[];
    sections: RenderSection[];
    remediesTable: TableSpec | null;
    practice: string[];
    method: string;
    disclaimer: string[];
    generatedOn: string;
}

export const esc = (s: unknown): string =>
    String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const LABELS = {
    en: { contents: 'Contents', glance: 'Your Chart at a Glance', takeaways: 'Key takeaways', summary: 'Summary', highlights: 'Highlights', remedies: 'Recommended Remedies', practice: 'Your Personal Practice Plan', method: 'How this report was prepared', notes: 'Important notes', by: 'Prepared by VedicAstro', on: 'Generated on' },
    hi: { contents: 'विषय सूची', glance: 'आपकी कुंडली एक नज़र में', takeaways: 'मुख्य बातें', summary: 'सारांश', highlights: 'मुख्य बिंदु', remedies: 'अनुशंसित उपाय', practice: 'आपकी व्यक्तिगत साधना योजना', method: 'यह रिपोर्ट कैसे बनी', notes: 'महत्वपूर्ण सूचना', by: 'VedicAstro द्वारा तैयार', on: 'तिथि' },
};

const tableHtml = (t: TableSpec): string => {
    const emptyHead = t.head.every((h) => !h);
    const head = emptyHead ? '' : `<thead><tr>${t.head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>`;
    const body = t.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('');
    return `<div class="tblwrap">${t.title ? `<h4>${esc(t.title)}</h4>` : ''}<table class="${emptyHead ? 'grid3' : ''}">${head}<tbody>${body}</tbody></table>${t.note ? `<p class="note">${esc(t.note)}</p>` : ''}</div>`;
};

const MANDALA = `<svg viewBox="0 0 200 200" width="190" height="190" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
<g fill="none" stroke="#E5CD8F" stroke-width="1.2" opacity="0.9">
<circle cx="100" cy="100" r="92"/><circle cx="100" cy="100" r="74"/><circle cx="100" cy="100" r="52"/><circle cx="100" cy="100" r="20"/>
${Array.from({ length: 12 }, (_, i) => `<ellipse cx="100" cy="38" rx="9" ry="26" transform="rotate(${i * 30} 100 100)"/>`).join('')}
${Array.from({ length: 8 }, (_, i) => `<path d="M100 100 L100 8" transform="rotate(${i * 45} 100 100)" stroke-dasharray="2 5"/>`).join('')}
</g></svg>`;

export const renderCatalogReportHtml = (d: RenderDoc): string => {
    const L = LABELS[d.lang];
    const toc = d.sections.map((s, i) => `<li><span>${i + 1}.</span> ${esc(s.heading)}</li>`).join('');
    const sections = d.sections.map((s, i) => `
<section class="chapter">
  <h2><em>${i + 1}</em>${esc(s.heading)}</h2>
  ${s.visuals.join('')}
  ${s.paragraphs.map((p) => (p.indexOf('## ') === 0 ? `<h3>${esc(p.slice(3))}</h3>` : `<p>${esc(p)}</p>`)).join('')}
  ${s.tables.map(tableHtml).join('')}
  ${s.keyPoints.length ? `<div class="callout"><strong>${esc(L.takeaways)}</strong><ul>${s.keyPoints.map((k) => `<li>${esc(k)}</li>`).join('')}</ul></div>` : ''}
</section>`).join('');

    return `<!DOCTYPE html>
<html lang="${d.lang}">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${esc(d.title)}</title>
<style>
@page { size: A4; margin: 16mm 14mm 18mm; }
* { box-sizing: border-box; }
body { margin: 0; font-family: 'Inter','Noto Sans Devanagari','Segoe UI',Arial,sans-serif; color: #2A1A16; background: #fff; line-height: 1.65; font-size: 14px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { max-width: 820px; margin: 0 auto; padding: 0 18px 40px; }
.cover { background: linear-gradient(160deg,#3B1219 0%,#5A1A2B 55%,#7A1F3D 100%); color: #FBF5EC; text-align: center; padding: 70px 30px 60px; border-radius: 0 0 18px 18px; page-break-after: always; min-height: 880px; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.cover .brand { letter-spacing: 6px; font-size: 12px; color: #E5CD8F; text-transform: uppercase; }
.cover h1 { font-size: 34px; line-height: 1.2; margin: 26px 0 8px; font-weight: 700; color: #FFF7E6; }
.cover .sub { font-size: 17px; color: #E5CD8F; margin-bottom: 28px; }
.cover .meta { margin-top: 26px; font-size: 13px; line-height: 1.9; color: #F1DFC0; border-top: 1px solid rgba(229,205,143,.45); padding-top: 18px; width: 80%; }
.toc { page-break-after: always; padding-top: 24px; }
.toc h2, .glance h2, .final h2 { font-size: 22px; color: #7A1F3D; border-bottom: 2px solid #E5CD8F; padding-bottom: 8px; }
.toc ol { list-style: none; padding: 0; margin: 14px 0 0; }
.toc li { padding: 9px 0; border-bottom: 1px dashed #E8D8BC; font-size: 15px; }
.toc li span { display: inline-block; width: 30px; color: #B08D3C; font-weight: 700; }
.summary { background: #FFF7E6; border-left: 4px solid #C9A24B; padding: 16px 18px; border-radius: 6px; margin: 22px 0; font-size: 15px; }
.highlights { margin: 0 0 20px; padding-left: 20px; }
.highlights li { margin: 6px 0; }
.chapter { margin-top: 30px; page-break-inside: auto; }
.chapter h2 { font-size: 21px; color: #7A1F3D; margin: 0 0 12px; padding-bottom: 8px; border-bottom: 2px solid #E5CD8F; page-break-after: avoid; }
.chapter h2 em { font-style: normal; display: inline-block; min-width: 32px; height: 32px; line-height: 32px; text-align: center; margin-right: 10px; border-radius: 50%; background: #7A1F3D; color: #FFF7E6; font-size: 14px; }
.chapter p { margin: 0 0 12px; text-align: justify; }
.chapter h3 { font-size: 15.5px; color: #5A1A2B; margin: 18px 0 6px; page-break-after: avoid; }
.callout { background: #F8F1FF; border-left: 4px solid #7A1F3D; border-radius: 6px; padding: 12px 16px; margin: 14px 0; page-break-inside: avoid; }
.callout ul { margin: 6px 0 0; padding-left: 18px; }
.tblwrap { margin: 16px 0; page-break-inside: avoid; }
.tblwrap h4 { margin: 0 0 6px; font-size: 14px; color: #5A1A2B; }
table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
th { background: #5A1A2B; color: #FFF7E6; text-align: left; padding: 7px 9px; font-weight: 600; }
td { padding: 7px 9px; border-bottom: 1px solid #EBDDC6; vertical-align: top; }
tbody tr:nth-child(even) td { background: #FFFBF2; }
table.grid3 td { text-align: center; font-size: 22px; font-weight: 700; color: #7A1F3D; width: 33%; height: 64px; border: 1px solid #C9A24B; background: #FFFBF2; }
.note { font-size: 11.5px; color: #6B5B4B; margin: 6px 0 0; }
figure.chart { margin: 14px auto; text-align: center; page-break-inside: avoid; }
figure.chart.wide { flex-basis: 100%; }
figure.chart.wide svg { width: 100%; height: auto; }
figure.chart figcaption { font-size: 12px; color: #6B5B4B; margin-top: 4px; }
.charts { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; }
.bars { margin: 14px 0; }
.bigscore { font-size: 34px; font-weight: 700; color: #7A1F3D; text-align: center; margin-bottom: 10px; }
.bar { display: flex; align-items: center; gap: 10px; margin: 6px 0; font-size: 13px; }
.bl { width: 110px; } .bt { flex: 1; height: 12px; background: #F1E4CC; border-radius: 6px; overflow: hidden; } .bt i { display: block; height: 100%; background: linear-gradient(90deg,#C9A24B,#7A1F3D); } .bv { width: 44px; text-align: right; font-weight: 600; }
.final { margin-top: 34px; page-break-before: auto; }
.remedy { background: #FFF7E6; border: 1px solid #E5CD8F; border-radius: 8px; padding: 14px 18px; margin-top: 16px; }
.plan li { margin: 7px 0; }
.disc { font-size: 11.5px; color: #6B5B4B; border-top: 1px solid #E8D8BC; margin-top: 26px; padding-top: 12px; }
.foot { text-align: center; font-size: 11.5px; color: #8A7866; margin-top: 18px; }
.noprint .dl { position: fixed; right: 14px; top: 14px; background: #7A1F3D; color: #FFF7E6; text-decoration: none; padding: 10px 16px; border-radius: 22px; font-size: 13px; font-weight: 600; box-shadow: 0 4px 14px rgba(0,0,0,.25); z-index: 9; }
@media print { .noprint { display: none; } .page { padding: 0; } .cover { border-radius: 0; min-height: 250mm; } }
</style>
</head>
<body>
<div class="noprint"><!--ACTIONS--></div>
<div class="page">
  <div class="cover">
    <div class="brand">VedicAstro</div>
    <div style="margin:28px 0 6px">${MANDALA}</div>
    <h1>${esc(d.title)}</h1>
    <div class="sub">${esc(d.subtitle)}</div>
    <div class="meta">${d.metaLines.map((m) => `<div>${esc(m)}</div>`).join('')}</div>
  </div>

  <div class="toc">
    <h2>${esc(L.contents)}</h2>
    <ol><li><span>★</span> ${esc(L.glance)}</li>${toc}<li><span>✦</span> ${esc(L.remedies)} &amp; ${esc(L.practice)}</li></ol>
    <div class="summary"><strong>${esc(L.summary)}</strong><br/>${esc(d.summary)}</div>
    ${d.highlights.length ? `<strong>${esc(L.highlights)}</strong><ul class="highlights">${d.highlights.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>` : ''}
  </div>

  <section class="glance">
    <h2>${esc(L.glance)}</h2>
    <div class="charts">${d.glanceVisuals.join('')}</div>
    ${d.glanceTables.map(tableHtml).join('')}
  </section>

  ${sections}

  <section class="final">
    ${d.remediesTable ? `<h2>${esc(L.remedies)}</h2>${tableHtml(d.remediesTable)}` : ''}
    ${d.practice.length ? `<div class="remedy"><strong>${esc(L.practice)}</strong><ol class="plan">${d.practice.map((p) => `<li>${esc(p)}</li>`).join('')}</ol></div>` : ''}
    <div class="disc"><strong>${esc(L.method)}.</strong> ${esc(d.method)}<br/><br/><strong>${esc(L.notes)}.</strong> ${d.disclaimer.map((x) => esc(x)).join(' ')}</div>
    <div class="foot">${esc(L.by)} &bull; ${esc(L.on)} ${esc(d.generatedOn)}</div>
  </section>
</div>
</body>
</html>`;
};
