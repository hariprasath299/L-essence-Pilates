/**
 * Copy verification (phases/PHASE-7-frontend.md task 4).
 *
 * CLAUDE.md makes prototype/ authoritative for marketing copy: ported "verbatim
 * — never paraphrased, never 'improved.'" This script proves it. For each
 * marketing page it pulls every text node out of the prototype HTML and asserts
 * that the same string is present in the rendered page.
 *
 * It is a *subset* check, not a character-for-character diff, because the real
 * pages legitimately carry text the prototype cannot: live counters, real
 * timetable rows, the shared nav. What it catches is the thing that matters —
 * a ported sentence that drifted.
 *
 * Prototype strings we deliberately do not render (its mock data, its
 * relative-link nav, states behind a different route) are listed per page in
 * `allow`, each with a reason. An empty report means every remaining prototype
 * phrase survived the port intact.
 *
 * Usage:  pnpm dev   (in another terminal)
 *         pnpm copy:diff [baseUrl]
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.argv[2] ?? process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
const PROTOTYPE_DIR = join(process.cwd(), 'prototype');

type Allow = { text: string; why: string };
type PageCheck = { prototype: string; route: string; allow: Allow[] };

// A GET as an anonymous visitor cannot reach every state a page has. Each
// exception below was checked by hand against the source file named in its
// reason — the string is ported, it just isn't in *this* render.
const LATER_STEP =
  'checkout step 2 — an anonymous GET renders step 1 only (src/app/(marketing)/checkout/checkout-flow.tsx)';

const PAGES: PageCheck[] = [
  { prototype: 'index.html', route: '/', allow: [] },
  {
    prototype: 'timetable.html',
    route: '/timetable',
    allow: [
      {
        text: 'Nothing matches those filters today. Try another day — Reformer runs every day of the week.',
        why: 'empty state — shown only when the filters match no class (src/app/(marketing)/timetable/timetable-view.tsx)',
      },
    ],
  },
  { prototype: 'pricing.html', route: '/pricing', allow: [] },
  { prototype: 'membership.html', route: '/membership', allow: [] },
  { prototype: 'studio.html', route: '/studio', allow: [] },
  { prototype: 'instructors.html', route: '/instructors', allow: [] },
  { prototype: 'faq.html', route: '/faq', allow: [] },
  { prototype: 'contact.html', route: '/contact', allow: [] },
  { prototype: 'legal.html', route: '/legal', allow: [] },
  {
    prototype: 'presale.html',
    route: '/presale',
    allow: [
      {
        text: "Founding membership #64 of 100. Billing starts 5 October · $42/week · cancel any time from your account, effective end of the paid week · full refund if we don't open by 1 November.",
        why: 'the prototype hardcodes #64; the page renders the live sequence number into the same sentence (presale-flow.tsx)',
      },
    ],
  },
  {
    prototype: 'signup.html',
    route: '/signup',
    allow: [
      {
        text: 'Please fill in your name, a valid email, and a password of at least 8 characters.',
        why: 'validation message — appears only after an invalid submit (src/app/(auth)/signup/signup-form.tsx)',
      },
    ],
  },
  {
    prototype: 'checkout.html',
    route: '/checkout?plan=two',
    allow: [
      { text: 'Signed in as', why: LATER_STEP },
      { text: 'Not you?', why: LATER_STEP },
      { text: 'Please complete your account details and card fields to continue.', why: LATER_STEP },
      {
        text: 'First charge today, then weekly. Cancel from your account any time — effective at the end of the paid week, no exit fee.',
        why: LATER_STEP,
      },
      {
        text: 'Pay — start membership',
        why: "the prototype's static button text; its own script rewrites it to 'Pay $56 — start membership', which is what the page renders (checkout.html:118)",
      },
      {
        text: 'Card number',
        why: 'mock card field — replaced by the Stripe Payment Element, which renders in a cross-origin iframe (Phase 4 deviation)',
      },
      {
        text: 'Expiry',
        why: 'mock card field — replaced by the Stripe Payment Element (Phase 4 deviation)',
      },
    ],
  },
];

// —— HTML → visible text ——

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  mdash: '—',
  ndash: '–',
  middot: '·',
  times: '×',
  hellip: '…',
  deg: '°',
  minus: '−',
  check: '✓',
};

function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(Number.parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? m);
}

/** Drop anything that never reaches the reader, then normalise whitespace. */
function stripNonContent(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<head\b[\s\S]*?<\/head>/gi, ' ');
}

/**
 * Fold quote style before comparing. The prototype's HTML body text uses ASCII
 * apostrophes ("I've", "L'Essence") while its own inline scripts use
 * typographic ones ("You’re paid to…"), and the port renders the
 * typographic form throughout to suit the Classical type system. That is a
 * glyph choice, not a copy change — this check is about wording, so both sides
 * are folded to ASCII first.
 */
const foldQuotes = (s: string) => s.replace(/[’‘‛]/g, "'").replace(/[“”„]/g, '"');

const normalise = (s: string) => foldQuotes(decodeEntities(s)).replace(/\s+/g, ' ').trim();

/** Every text node, in document order. */
function textNodes(html: string): string[] {
  return stripNonContent(html)
    .split(/<[^>]*>/)
    .map(normalise)
    .filter(Boolean);
}

const fullText = (html: string) => normalise(stripNonContent(html).replace(/<[^>]*>/g, ' '));

/**
 * Phrases worth asserting on. Bare numbers, single glyphs and lone separators
 * are noise: they appear everywhere and prove nothing about copy fidelity.
 */
function isMeaningful(text: string): boolean {
  if (text.length < 4) return false;
  if (!/[a-z]{3}/i.test(text)) return false;
  if (/^[\d\s$·.,%–—-]+$/.test(text)) return false;
  return true;
}

// —— run ——

async function main() {
  let misses = 0;
  let checked = 0;
  let allowed = 0;

  for (const page of PAGES) {
    const prototypeHtml = readFileSync(join(PROTOTYPE_DIR, page.prototype), 'utf8');

    let renderedHtml: string;
    try {
      const res = await fetch(`${BASE}${page.route}`, { redirect: 'follow' });
      if (!res.ok) {
        console.log(`\n✗ ${page.route} — HTTP ${res.status} (is \`pnpm dev\` running on ${BASE}?)`);
        misses += 1;
        continue;
      }
      renderedHtml = await res.text();
    } catch (error) {
      console.log(`\n✗ ${page.route} — could not fetch: ${(error as Error).message}`);
      console.log(`  Start the app first:  pnpm dev`);
      process.exitCode = 1;
      return;
    }

    const haystack = fullText(renderedHtml);
    const allowMap = new Map(page.allow.map((a) => [a.text, a.why]));
    const missing: string[] = [];

    for (const phrase of new Set(textNodes(prototypeHtml).filter(isMeaningful))) {
      checked += 1;
      if (haystack.includes(phrase)) continue;
      if (allowMap.has(phrase)) {
        allowed += 1;
        continue;
      }
      missing.push(phrase);
    }

    if (missing.length === 0) {
      console.log(`✓ ${page.route.padEnd(22)} ${page.prototype}`);
    } else {
      misses += missing.length;
      console.log(`\n✗ ${page.route.padEnd(22)} ${page.prototype} — ${missing.length} missing:`);
      for (const m of missing) console.log(`    · ${JSON.stringify(m)}`);
    }
  }

  console.log(
    `\n${checked} prototype phrases checked · ${allowed} allowed by exception · ${misses} missing`,
  );
  if (misses > 0) {
    console.log('\nCOPY DIFF FAILED — the strings above are in the prototype but not on the page.');
    console.log('Port them verbatim, or add an entry to `allow` in this file saying why not.');
    process.exitCode = 1;
  } else {
    console.log('COPY DIFF CLEAN — every ported phrase matches the prototype.');
  }
}

void main();
