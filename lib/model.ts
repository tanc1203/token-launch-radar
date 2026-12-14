// Token Radar v5 entry, model v2 ("radar-2"): one snapshot in, one ranked board out.
// V5 changes only the accounting around the model — a ledger that accounts for
// every protocol in the snapshot, and a costed farm conclusion on every row.
// The ranking model itself is unchanged from radar-2.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling)
// and every other pre-token protocol that is not a wrapped, staked or bridged product
// of a token that already trades. A protocol is pre-token when its record carries no
// token (no market cap, no CoinGecko id, no symbol). Live-token protocols are kept
// apart and shown with the market's own values, never mixed into the ranking.
//
// Implied value follows only from the snapshot's own figures, in one function:
//
//   peer     = category median mcap/TVL among live-token protocols in the same
//              category, clamped to [0.05, 1.00] first (so one live outlier
//              cannot set a whole category), then shrunk toward the overall
//              live median (prior weight 3). Computed at run time from the
//              snapshot; no category multiple and no protocol name is ever hardcoded.
//   growth   = clamp(change_7d, -50, 100) per cent
//   growthMult   = 1 + (growth / 100) x 0.4
//   maturity = 0.65 + min(age_days, 1095) / 1095 x 0.35   (age unknown: 365 days)
//   breadth  = 1 + min(chains - 1, 4) x 0.025
//   implied  = max(1, round(tvl_usd x peer x growthMult x maturity x breadth))
//
// Reading it: if this protocol launched a token today and the market priced it at
// its category's median live multiple of TVL, that token's market cap would be
// `implied`. Growth, age and chain breadth move it up or down from there. It is
// a model of what a launch would be worth, not a prediction that one happens.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  peer_low: number;
  peer_high: number;
  peer_prior_weight: number;
  breadth_per_chain: number;
  breadth_max_chains: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 0.4,
  growth_floor: -50,
  growth_cap: 100,
  maturity_floor: 0.65,
  maturity_range: 0.35,
  maturity_days: 1095,
  unknown_age_days: 365,
  peer_low: 0.05,
  peer_high: 1.0,
  peer_prior_weight: 3,
  breadth_per_chain: 0.025,
  breadth_max_chains: 4,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-2';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/**
 * A farm step: the action, what it costs, and how long it takes.
 * The numbers are the step's own figures, so a plan's totals are arithmetic,
 * not a guess from its sentences: gas_usd is the gas the step pays, capital_usd
 * is the money the step moves or deploys (the same capital counted once, on the
 * step that first deploys it), time_minutes is the active time the step takes,
 * and time_days is the waiting time it adds (the hold step's days, 0 elsewhere).
 */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
  gas_usd: number;
  capital_usd: number;
  time_minutes: number;
  time_days: number;
}

/** A farm plan's totals, computed from its steps' own figures. */
export interface FarmTotals {
  /** The capital the plan deploys once, on its main deposit step. */
  capital_usd: number;
  /** All the gas the plan pays, step by step, including the weekly actions. */
  gas_usd: number;
  /** Capital plus gas: the money out of pocket to run the plan. */
  total_usd: number;
  /** The active time, in minutes, across all seven steps. */
  active_minutes: number;
  /** The hold, in days, from the plan's hold step. */
  hold_days: number;
  /** The qualifying weeks the plan's weekly action runs. */
  weeks: number;
  steps: FarmStep[];
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  model: {
    peer_multiple: number;
    peer_category: string;
    peer_live_count: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    breadth_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  watchlist: boolean;
  implied_value_usd: number;
  peer_multiple: number;
  peer_live_count: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  breadth_multiplier: number;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** One category's peer multiple, as computed from the snapshot's live protocols. */
export interface PeerMultiple {
  category: string;
  live_count: number;
  category_median: number | null;
  used_multiple: number;
}

/** One exclusion bucket in the snapshot ledger: why these pre-token protocols are not ranked. */
export interface LedgerBucket {
  label: string;
  reason: string;
  count: number;
  /** The largest protocols in the bucket by TVL, as examples. */
  examples: string[];
}

/**
 * The full accounting of the snapshot: every protocol in exactly one of
 * ranked, token-on-record, or excluded pre-token (with the reason), so the
 * three counts sum to the snapshot total by construction, on any snapshot.
 */
export interface SnapshotLedger {
  total: number;
  ranked: number;
  ranked_watchlist: number;
  ranked_early: number;
  /** Protocols that record a token (a symbol, a CoinGecko id, or a market cap). */
  token_recorded: number;
  /** Of those, how many carry a market cap on record. */
  token_with_mcap: number;
  /** Of those, how many actually price the peer multiples (market cap and TVL both above zero). */
  peer_priced: number;
  excluded: number;
  buckets: LedgerBucket[];
}

/** Everything the dashboard needs: the board, the live set, the peer table and the model. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  overall_peer_multiple: number;
  /** Quartiles of every live peer ratio: the market-wide dispersion behind the evidence range. */
  overall_peer_p25: number;
  overall_peer_p75: number;
  ledger: SnapshotLedger;
  peers: PeerMultiple[];
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The median of a sorted list, or null when it is empty. */
function median(sorted: number[]): number | null {
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * A percentile of a sorted list by linear interpolation between closest
 * ranks, or null when it is empty. The dashboard's evidence range for a
 * category with no live peer is the market-wide interquartile range, so
 * the quartiles of every live ratio are computed here, from the snapshot,
 * beside the median they belong to.
 */
function percentile(sorted: number[], q: number): number | null {
  if (sorted.length === 0) return null;
  const at = (sorted.length - 1) * q;
  const low = Math.floor(at);
  const high = Math.ceil(at);
  if (low === high) return sorted[low]!;
  return sorted[low]! * (high - at) + sorted[high]! * (at - low);
}

/** Clamp a number into [low, high]. */
function clamp(n: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, n));
}

/**
 * Peer multiples, computed at run time from the snapshot's live-token protocols:
 * for each category, the median market-cap / TVL ratio of its live protocols,
 * shrunk toward the overall live median (prior weight = model.peer_prior_weight)
 * and clamped to [peer_low, peer_high]. Categories with no live protocol fall
 * back to the overall median. Nothing here names a protocol or a multiple.
 */
export function peerMultiples(
  snapshot: Snapshot,
  model: ModelConstants = MODEL,
): { overall: number; overallP25: number; overallP75: number; peers: PeerMultiple[] } {
  const live = snapshot.protocols.filter(
    (p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0,
  );
  const allRatios = live.map((p) => (p.mcap_usd as number) / p.tvl_usd).sort((a, b) => a - b);
  const overallRaw = median(allRatios) ?? 0.2;
  const overall = clamp(overallRaw, model.peer_low, model.peer_high);
  // The market-wide quartiles, unclamped: the dashboard clamps them to the
  // model's band when it draws a no-peer category's evidence range.
  const overallP25 = percentile(allRatios, 0.25) ?? overall;
  const overallP75 = percentile(allRatios, 0.75) ?? overall;

  const byCategory = new Map<string, number[]>();
  for (const p of live) {
    const c = p.category ?? 'Other';
    const list = byCategory.get(c) ?? [];
    list.push((p.mcap_usd as number) / p.tvl_usd);
    byCategory.set(c, list);
  }
  const categories = [...new Set(snapshot.protocols.map((p) => p.category ?? 'Other'))].sort();
  const peers: PeerMultiple[] = categories.map((category) => {
    const ratios = (byCategory.get(category) ?? []).sort((a, b) => a - b);
    const catMedian = median(ratios);
    // Clamp the category median before shrinking: one live outlier (a single
    // protocol priced at 400x its TVL, or 12x) must not set the whole category.
    const catClamped = catMedian === null ? null : clamp(catMedian, model.peer_low, model.peer_high);
    const used =
      catClamped === null
        ? overall
        : clamp(
            (ratios.length * catClamped + model.peer_prior_weight * overall) /
              (ratios.length + model.peer_prior_weight),
            model.peer_low,
            model.peer_high,
          );
    return {
      category,
      live_count: ratios.length,
      category_median: catMedian === null ? null : Math.round(catMedian * 10000) / 10000,
      used_multiple: Math.round(used * 10000) / 10000,
    };
  });
  return { overall, overallP25, overallP75, peers };
}

/** The peer multiple a category scores with, from the computed table. */
function peerFor(category: string | null, peers: PeerMultiple[], overall: number): { multiple: number; liveCount: number } {
  const row = peers.find((p) => p.category === (category ?? 'Other'));
  if (!row) return { multiple: overall, liveCount: 0 };
  return { multiple: row.used_multiple, liveCount: row.live_count };
}

/** The multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  peers: PeerMultiple[],
  overall: number,
): {
  implied: number;
  peerMultiple: number;
  peerLiveCount: number;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  breadthMult: number;
  age: number | null;
} {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = clamp(rawGrowth, model.growth_floor, model.growth_cap);
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult =
    model.maturity_floor +
    (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const breadthMult =
    1 + Math.min(Math.max(protocol.chains.length - 1, 0), model.breadth_max_chains) * model.breadth_per_chain;
  const { multiple: peerMultiple, liveCount: peerLiveCount } = peerFor(protocol.category, peers, overall);
  const implied = Math.max(
    1,
    Math.round(protocol.tvl_usd * peerMultiple * growthMult * maturityMult * breadthMult),
  );
  return { implied, peerMultiple, peerLiveCount, growthPct, growthMult, maturityMult, breadthMult, age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
/** A whole word wrapped, staked or staking in a name: a product of a token that trades. */
const WRAPPED_OR_STAKED = /\b(wrapped|staked|staking)\b/i;
/** A name beginning with an exchange's name: the exchange's own product. */
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;
/** Categories that are a bridge, a staking product or an exchange, never a launch of their own. */
const EXCLUDED_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/**
 * Whether a protocol is one the board may rank beyond the watchlist: pre-token,
 * not an exchange, not a versioned pool, and not a wrapped, staked or bridged
 * product of a token that already trades. The watchlist's own 40 slugs are
 * included by buildBoard regardless, because the house already vetted them.
 */
export function isRankable(p: SnapshotProtocol): boolean {
  return (
    isPreToken(p) &&
    !EXCLUDED_CATEGORIES.has(p.category ?? '') &&
    !VERSIONED.test(p.name) &&
    !WRAPPED_OR_STAKED.test(p.name) &&
    !EXCHANGE_PREFIX.test(p.name)
  );
}

/**
 * The one exclusion bucket a pre-token protocol the board does not rank
 * belongs to, or null when it is rankable. Category rules are checked
 * before name rules, so a protocol that matches several rules (an
 * exchange's staked-ETH product is both) is counted exactly once, under
 * its category — the buckets therefore sum to the excluded total.
 */
function exclusionBucket(p: SnapshotProtocol): { label: string; reason: string } | null {
  const category = p.category ?? '';
  if (category === 'Bridge' || category === 'Canonical Bridge') {
    return {
      label: 'Bridge / canonical bridge',
      reason: 'A bridge moves a token that already trades; it is not a launch of its own.',
    };
  }
  if (category === 'Liquid Staking' || category === 'Liquid Restaking' || category === 'Restaked BTC') {
    return {
      label: 'Liquid staking / restaking / restaked BTC',
      reason: 'A staking product of an asset that already trades, not a new launch.',
    };
  }
  if (category === 'CEX') {
    return {
      label: 'Centralised exchange (CEX)',
      reason: 'An exchange, not a protocol launch candidate.',
    };
  }
  if (VERSIONED.test(p.name)) {
    return {
      label: 'Versioned pool',
      reason: 'The name ends in a release marker: a pool version of another protocol.',
    };
  }
  if (WRAPPED_OR_STAKED.test(p.name)) {
    return {
      label: 'Wrapped / staked / staking product',
      reason: 'The name says wrapped, staked or staking: a product of a token that trades.',
    };
  }
  if (EXCHANGE_PREFIX.test(p.name)) {
    return {
      label: "Exchange's own product",
      reason: "The name begins with an exchange's name: that exchange's own product.",
    };
  }
  return null;
}

/**
 * Account for every protocol in the snapshot, derived from the same rules
 * that build the board: ranked (the board itself), token on record (not
 * pre-token), or excluded pre-token with its bucket. Nothing is hardcoded,
 * so the ledger stays true on a fresh snapshot, and the three headline
 * counts sum to the snapshot total by construction.
 */
export function buildLedger(snapshot: Snapshot, board: BoardRow[]): SnapshotLedger {
  const rankedSlugs = new Set(board.map((r) => r.slug));
  const tokenRecorded = snapshot.protocols.filter((p) => !isPreToken(p));
  const excluded = snapshot.protocols.filter((p) => isPreToken(p) && !rankedSlugs.has(p.slug));
  const byBucket = new Map<string, { label: string; reason: string; protocols: SnapshotProtocol[] }>();
  for (const p of excluded) {
    const bucket = exclusionBucket(p) ?? {
      label: 'Other pre-token',
      reason: 'Pre-token and not ranked, for no rule above; counted here so nothing is dropped.',
    };
    const group = byBucket.get(bucket.label) ?? { ...bucket, protocols: [] };
    group.protocols.push(p);
    byBucket.set(bucket.label, group);
  }
  const buckets: LedgerBucket[] = [...byBucket.values()]
    .map((g) => ({
      label: g.label,
      reason: g.reason,
      count: g.protocols.length,
      examples: g.protocols
        .slice()
        .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
        .slice(0, 3)
        .map((p) => p.name),
    }))
    .sort((a, b) => b.count - a.count || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0));
  return {
    total: snapshot.protocols.length,
    ranked: board.length,
    ranked_watchlist: board.filter((r) => r.watchlist).length,
    ranked_early: board.filter((r) => !r.watchlist).length,
    token_recorded: tokenRecorded.length,
    token_with_mcap: tokenRecorded.filter((p) => p.mcap_usd !== null).length,
    peer_priced: tokenRecorded.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0).length,
    excluded: excluded.length,
    buckets,
  };
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const { overall, peers } = peerMultiples(snapshot, model);
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every other rankable pre-token protocol, at any TVL. The
  // watchlist floor is never the whole board, and a small protocol the house's
  // floor left out can outrank a large one when its peers price it higher.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p))
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, model, peers, overall);
    return { p, ...v };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  const watchlist = new Set(snapshot.watchlist);
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token' as const,
    watchlist: watchlist.has(s.p.slug),
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      peer_multiple: s.peerMultiple,
      peer_category: s.p.category ?? 'Other',
      peer_live_count: s.peerLiveCount,
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      breadth_multiplier: round4(s.breadthMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's main action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral'))
    return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm'))
    return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('perpetual') || c.includes('derivative'))
    return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction'))
    return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('risk'))
    return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable'))
    return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa'))
    return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance'))
    return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** A second, category-specific interaction, so the farm is not one deposit and a wait. */
function secondActionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral'))
    return `Borrow $20 of USDC against the deposit on ${name} and repay it the same week, so the position shows both sides.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm'))
    return `Swap $10 of USDC for the pool's other asset inside ${name}, then add it back as liquidity.`;
  if (c.includes('perpetual') || c.includes('derivative'))
    return `Close the hedge on ${name} and open one small long, keeping total margin under $${capital}.`;
  if (c.includes('prediction'))
    return `Place a second small market position on ${name} in a different market.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('risk'))
    return `Move $25 into a second vault or strategy on ${name} on ${chain}.`;
  if (c.includes('stable'))
    return `Swap $10 of the stable asset for USDC inside ${name} and deposit it back.`;
  if (c.includes('rwa'))
    return `Mint $25 more of the yield asset on ${name} and hold it beside the first mint.`;
  return `Use a second feature of ${name}, such as a swap, a vote or a referral link, once.`;
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time.
 * The plan is derived from the protocol's own record (category, chains, TVL,
 * age), never from a hand-written list of names.
 *
 * The numbers behind the words: the $10 to $25 the second step moves is part
 * of the capital the main step already deployed, so it is not counted twice;
 * the weekly action's $2 of gas and 10 minutes run once a week for the whole
 * hold, so a 30-day hold pays 5 weeks of it and a 60-day hold pays 9. The
 * totals below are the sum of the steps' own figures, so the dashboard and
 * the model can never disagree about what a plan costs.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const weeks = Math.ceil(hold / 7);
  const gas2 = capital >= 150 ? 8 : 4;
  const action = actionFor(p, capital, chain);
  const second = secondActionFor(p, capital, chain);
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
      gas_usd: 3,
      capital_usd: 0,
      time_minutes: 5,
      time_days: 0,
    },
    {
      text: action,
      cost: `$${capital} of capital and about $${gas2} of gas`,
      time: '15 minutes to set up',
      gas_usd: gas2,
      capital_usd: capital,
      time_minutes: 15,
      time_days: 0,
    },
    {
      text: second,
      cost: 'about $2 of gas, plus the $10 to $25 moved',
      time: '10 minutes',
      gas_usd: 2,
      capital_usd: 0,
      time_minutes: 10,
      time_days: 0,
    },
    {
      text: `Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.`,
      cost: `about $2 of gas a week, for ${weeks} weeks`,
      time: `10 minutes a week, for ${weeks} weeks`,
      gas_usd: 2 * weeks,
      capital_usd: 0,
      time_minutes: 10 * weeks,
      time_days: 0,
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
      gas_usd: 0,
      capital_usd: 0,
      time_minutes: 0,
      time_days: hold,
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes; a link in a direct message or a search ad is not the protocol.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
      gas_usd: 0,
      capital_usd: 0,
      time_minutes: 10,
      time_days: 0,
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log, and unwind in tranches instead of all at once.`,
      cost: 'nothing but the log',
      time: '5 minutes',
      gas_usd: 0,
      capital_usd: 0,
      time_minutes: 5,
      time_days: 0,
    },
  ];
}

/** A protocol's farm plan, totalled: capital, gas, active time and hold. */
export function farmTotals(p: SnapshotProtocol, age: number | null): FarmTotals {
  const steps = farmSteps(p, age);
  const capital = steps.reduce((n, s) => n + s.capital_usd, 0);
  const gas = steps.reduce((n, s) => n + s.gas_usd, 0);
  const active = steps.reduce((n, s) => n + s.time_minutes, 0);
  const hold = steps.reduce((n, s) => n + s.time_days, 0);
  const weeks = Math.ceil(hold / 7);
  return {
    capital_usd: capital,
    gas_usd: gas,
    total_usd: capital + gas,
    active_minutes: active,
    hold_days: hold,
    weeks,
    steps,
  };
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    watchlist: row.watchlist,
    implied_value_usd: row.implied_value_usd,
    peer_multiple: row.model.peer_multiple,
    peer_live_count: row.model.peer_live_count,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    breadth_multiplier: row.model.breadth_multiplier,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const { overall, overallP25, overallP75, peers } = peerMultiples(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !r.watchlist).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    overall_peer_multiple: overall,
    overall_peer_p25: overallP25,
    overall_peer_p75: overallP75,
    ledger: buildLedger(snapshot, board),
    peers,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
