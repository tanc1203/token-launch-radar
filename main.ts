// Token Radar v5 entry (model "radar-2", unchanged): a working token-radar-01
// entry (Node 22, standard library only). V5 adds the full snapshot ledger
// (every protocol ranked, token-on-record, or excluded with a reason) and a
// costed farm conclusion on every row; the ranking model does not change.
//
// The program reads the sealed snapshot from /input/snapshot.json (or --input <file|dir>),
// scores every rankable pre-token protocol with the model in lib/model.ts, writes the
// ranked board to /output/board.json, and copies this repository's dashboard/ and
// screenshots/ to /output. Last, it writes /output/dossier.json, the summary the
// judge reads, with the vendored make.fun library.
//
// The dashboard is a static page, no framework and no network: dashboard/index.html,
// dashboard/app.css and dashboard/app.js read /output/data.js, which this program
// writes from the same board. The model is peer-based: each category's implied
// multiple is the median market-cap / TVL of its live-token protocols, computed
// from the snapshot at run time, so a future snapshot re-prices every row.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input kit/input/snapshot.json
// The program is deterministic: the same snapshot bytes always write the same bytes.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, farmTotals, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

/** The scorer's own caps (reference/gate.json): the text cap shapes the bytes, the rest refuse. */
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** --name <value> out of the arguments, or the fallback. */
function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const { board, radar } = buildRadar(snapshot);

/**
 * A second, independent check of the board before anything is written.
 * This mirrors the gate the judge runs, so a bad board fails here with a
 * clear message instead of silently scoring zero on the server:
 * - at least 100 rows, and every watchlist slug present exactly once
 * - ranks 1..N with no gaps and no duplicates
 * - implied values strictly decreasing down the board, all distinct
 * - every row carries 3 to 12 farm steps, each 20 to 600 characters
 * - no slug, name or farm step is empty, and no two rows share a slug
 * - every row's farm plan totals agree: capital $50/$100/$150/$250, gas
 *   above $0, total = capital + gas, active time above 0, hold 30/45/60 days
 * The check is deterministic and uses only the board and the snapshot,
 * so it can never make two runs of the same input disagree.
 */
function validateBoard(rows: typeof board, watchlist: string[]): string | null {
  if (rows.length < 100) return `only ${rows.length} rows, the gate needs at least 100`;
  const seen = new Set<string>();
  for (const row of rows) {
    if (seen.has(row.slug)) return `duplicate slug ${row.slug}`;
    seen.add(row.slug);
    if (!row.name.trim()) return `row ${row.slug} has an empty name`;
    if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd <= 0) {
      return `row ${row.slug} has a non-positive implied value`;
    }
    if (!Array.isArray(row.farm_steps) || row.farm_steps.length < 3 || row.farm_steps.length > 12) {
      return `row ${row.slug} has ${row.farm_steps?.length ?? 0} farm steps, the gate needs 3 to 12`;
    }
    for (const step of row.farm_steps) {
      const text = step.trim();
      if (text.length < 20 || text.length > 600) return `row ${row.slug} has a farm step of ${text.length} characters, the gate needs 20 to 600`;
    }
    // The farm totals the dashboard shows must be the plan's own figures:
    // rebuild the plan from the row's own record and check the sums.
    const totals = farmTotals(
      {
        slug: row.slug,
        name: row.name,
        category: row.category,
        chains: row.chains,
        tvl_usd: row.tvl_usd,
        change_7d: row.change_7d,
        mcap_usd: row.mcap_usd,
        listed_at: row.listed_at,
        gecko_id: row.gecko_id,
        symbol: row.symbol,
      },
      row.age_days,
    );
    if (![50, 100, 150, 250].includes(totals.capital_usd)) return `row ${row.slug} has farm capital $${totals.capital_usd}`;
    if (totals.gas_usd <= 0) return `row ${row.slug} has farm gas $${totals.gas_usd}`;
    if (totals.total_usd !== totals.capital_usd + totals.gas_usd) return `row ${row.slug} farm total does not add up`;
    if (totals.active_minutes <= 0) return `row ${row.slug} has farm active time ${totals.active_minutes} minutes`;
    if (![30, 45, 60].includes(totals.hold_days)) return `row ${row.slug} has farm hold ${totals.hold_days} days`;
  }
  for (let i = 0; i < rows.length; i++) {
    if (rows[i]!.rank !== i + 1) return `row ${rows[i]!.slug} has rank ${rows[i]!.rank}, expected ${i + 1}`;
    if (i > 0 && rows[i]!.implied_value_usd >= rows[i - 1]!.implied_value_usd) {
      return `implied value does not strictly decrease at rank ${i + 1}`;
    }
  }
  for (const slug of watchlist) {
    if (!seen.has(slug)) return `watchlist slug ${slug} is missing from the board`;
  }
  return null;
}

const validation = validateBoard(board, snapshot.watchlist);
if (validation !== null) {
  process.stderr.write(`token radar: board validation failed: ${validation}\n`);
  process.exit(1);
}

const issue = boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write(`token radar: the model wrote a board the gate refuses: ${issue}\n`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(out, 'data.js'), dataScript(radar));

/** Copy one directory's regular files into `to`, skipping names that start with a dot. */
function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) {
  process.stderr.write(`token radar: screenshots/ holds ${shots.length} image${shots.length === 1 ? '' : 's'}: hand in 3, the board, a detail view and a filtered view\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`token radar: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters\n`);
    process.exit(1);
  }
}

// The dossier is written last: the scorer rebuilds it from this /output and compares bytes.
writeFileSync(join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SCREENSHOT_CAPS, dashboard: { max_files: 400, max_bytes: 4_194_304 } }));

process.stdout.write(
  `token radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows scored (${radar.early_size} early, ${radar.live_size} live set aside)\n` +
    `token radar: wrote ${join(out, 'board.json')}, ${join(out, 'data.js')}, ${join(out, 'dashboard')} (3 files), ${join(out, 'screenshots')} (${shots.length} images) and ${join(out, 'dossier.json')}\n`,
);
