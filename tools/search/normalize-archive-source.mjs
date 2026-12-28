import { readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const archivePath = resolve(root, 'ships/ships.html');

const html = await readFile(archivePath, 'utf8');

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// The Ship Archive source is authoritative. This script intentionally does
// not rewrite it during builds; it only verifies that source-level metadata and
// search behavior remain internally consistent.
const guideCards = [...html.matchAll(/<article\b[^>]*class=["'][^"']*\bguide-card\b[^"']*["'][^>]*>[\s\S]*?<\/article>/gi)]
  .map(match => match[0]);

const years = guideCards
  .filter(card => !/href=["']\/ships\/tall-ships-guide\.html["']/i.test(card))
  .map(card => card.match(/\bdata-year=["'](\d{4})["']/i)?.[1])
  .filter(Boolean)
  .map(Number)
  .filter(Number.isFinite);

assert(years.length > 0, 'No ocean-liner archive data-year values found.');

const firstYear = Math.min(...years);
const lastYear = Math.max(...years);
const span = `${firstYear}–${lastYear}`;
const expectedDescription = `Browse 350+ ocean liner ship guides spanning ${span}, including Cunard, White Star, French Line, and more—curated with evidence-first standards.`;

assert(
  html.includes(`<meta name="description" content="${expectedDescription}" />`),
  `Ship Archive meta description is stale. Expected liner span ${span} in ships/ships.html.`
);
assert(
  html.includes(`"description": "${expectedDescription}"`),
  `Ship Archive schema description is stale. Expected liner span ${span} in ships/ships.html.`
);
assert(
  /<meta\s+property=["']og:url["']\s+content=["']https:\/\/oceanliners\.net\/ships\/ships["']\s*\/?\s*>/i.test(html),
  'Ship Archive og:url must match https://oceanliners.net/ships/ships.'
);
assert(
  /<div\s+class=["']archive-badge__note["']\s+id=["']badgeNote["']>[\s\S]*?Calculating archive coverage…[\s\S]*?<\/div>/i.test(html),
  'Ship Archive badge note is stale; keep the source-level placeholder and let runtime calculate coverage.'
);
assert(
  /function getSearchText\(card\)[\s\S]*?dataset\.aliases[\s\S]*?guide-desc[\s\S]*?\.join\(" "\)/.test(html),
  'Ship Archive source search must include explicit identity aliases and .guide-desc text.'
);

// Exercise the actual search-folding helper from the inline archive script.
const searchNormSource = html.match(/  function searchNorm\(s\)\{[\s\S]*?\n  \}/)?.[0];
assert(searchNormSource, 'Ship Archive search normalization helper is missing.');
const searchNorm = runInNewContext(searchNormSource + '\nsearchNorm;');
const polishCard = guideCards.find(card => card.includes('href="/ships/ms-pilsudski.html"'));
assert(polishCard?.includes('MS Piłsudski'), 'Preserve the original Polish display name.');
for (const query of ['Pilsudski', 'Piłsudski']) {
  assert(searchNorm('MS Piłsudski').includes(searchNorm(query)), 'Archive search must match both spellings: ' + query);
}
assert(searchNorm('Île de France') === searchNorm('Ile de France'), 'Archive search must fold combining accents.');
assert(/function getSearchText\(card\)\{\s*return searchNorm\(/.test(html), 'Archive haystack must use the search normalization helper.');
assert(/searchNorm\(group\)/.test(html), 'Archive query must use the search normalization helper.');

const requiredIdentityAliases = [
  ['Vaterland', '/ships/ss-leviathan.html'],
  ['Imperator', '/ships/rms-berengaria.html'],
  ['Bismarck', '/ships/rms-majestic.html'],
  ['Columbus', '/ships/rms-homeric.html'],
  ['Tyrrhenia', '/ships/rms-lancastria.html'],
  ['Ypiranga', '/ships/ss-assyria.html'],
  ['Pittsburgh', '/ships/ss-pennland.html'],
  ['Regina', '/ships/ss-westernland.html'],
  ['Achille Lauro', '/ships/ms-willem-ruys.html']
];

for (const [alias, href] of requiredIdentityAliases) {
  const pos = html.indexOf(`href="${href}"`);
  assert(pos >= 0, `Archive card not found for identity alias ${alias}: ${href}`);
  const start = html.lastIndexOf('<article', pos);
  const end = html.indexOf('</article>', pos);
  const card = html.slice(start, end + '</article>'.length);
  assert(card.includes(`data-aliases="`) && card.includes(alias), `Ship Archive identity alias is missing: ${alias} -> ${href}`);
}

// Guard against the historical cross-card regex corruption that once placed a
// Duchess-class description on SS Adriatic (1872).
const adriaticHref = '/ships/ss-adriatic-1872.html';
const adriaticPos = html.indexOf(`href="${adriaticHref}"`);
assert(adriaticPos >= 0, `Archive card not found for ${adriaticHref}.`);
const adriaticStart = html.lastIndexOf('<article', adriaticPos);
const adriaticEnd = html.indexOf('</article>', adriaticPos);
assert(adriaticStart >= 0 && adriaticEnd > adriaticStart, 'Could not isolate SS Adriatic (1872) archive card.');
const adriaticCard = html.slice(adriaticStart, adriaticEnd + '</article>'.length);
assert(!/Duchess-class/i.test(adriaticCard), 'SS Adriatic (1872) archive card contains corrupted Duchess-class copy.');

console.log(`Verified Ship Archive source (${guideCards.length} archive cards; liner span ${span}).`);
console.log('Archive build step is verification-only; ships/ships.html remains authoritative.');
