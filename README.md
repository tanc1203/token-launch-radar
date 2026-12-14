# Token Radar v5

[![make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/tanc1203/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/tanc1203/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01)

A token launch radar for make.fun's [`token-radar-01` bounty](https://make.fun/bounty/token-radar-01). It reads a sealed
DefiLlama snapshot of every protocol, accounts for all 758 of them, ranks
the 198 that record no token and are not a product of one that trades by
what a launch would be worth, and shows a dashboard with the full ledger,
the board, a detail view for every protocol, and a costed farm plan with
a costed conclusion for each one. V5 adds the ledger and the per-row farm
conclusions; the ranking model (`radar-2`) is unchanged.

## All 758 protocols, accounted for

Nothing in the snapshot is dropped. Every protocol is in exactly one of
three buckets, derived in `lib/model.ts` (`buildLedger`) from the same
rules that build the board, so the ledger stays true on a fresh snapshot
and the counts sum by construction:

| Bucket | Count | What it is |
| --- | ---: | --- |
| Ranked on the board | 198 | 40 watchlist (at least $50M TVL, no token on record) + 158 early radar below that floor |
| Token on record | 416 | Records a token (symbol, CoinGecko id, or market cap), so not a launch candidate |
| Pre-token, excluded | 144 | A product of a token that already trades, an exchange, or a versioned pool — reason below |
| **Snapshot total** | **758** | 198 + 416 + 144 |

The 416 token-on-record protocols are not all priced the same way: 144
carry a market cap on record, and the 128 with market cap and TVL both
above zero are the ones that actually price the peer multiples. The
dashboard's live-token view shows the 24 largest of them by market cap.

The 144 excluded pre-token protocols, grouped by the first rule that
excludes them (category rules before name rules, so a protocol matching
several rules — an exchange's staked-ETH product is both — is counted
exactly once and the buckets sum to 144):

| Excluded bucket | Count | Why it is not a launch | Largest examples |
| --- | ---: | --- | --- |
| Bridge / canonical bridge | 43 | A bridge moves a token that already trades | WBTC, Coinbase Bridge, Binance Bitcoin |
| Liquid staking / restaking / restaked BTC | 43 | A staking product of an asset that already trades | Binance staked ETH, Binance Staked SOL, Liquid Collective |
| Centralised exchange (CEX) | 42 | An exchange, not a protocol launch candidate | Bybit, Bitfinex, Robinhood |
| Versioned pool | 11 | The name ends in a release marker: a pool version of another protocol | RocketSwap Anubis V2, Aera V3, Aera V2 |
| Wrapped / staked / staking product | 5 | The name says wrapped, staked or staking | Starknet BTC Staking, Zircuit Staking, Chiliz Governance Staking |

## Model (`radar-2`, unchanged in v5)

Implied value is computed from the snapshot's own figures only, in one
function in `lib/model.ts` — no protocol name is ever special-cased:

```
implied = round( tvl_usd x peer_multiple
               x (1 + clamp(change_7d, -50, 100) / 100 x 0.4)
               x (0.65 + min(age_days, 1095) / 1095 x 0.35)
               x (1 + min(chains - 1, 4) x 0.025) )
```

`peer_multiple` is the median market-cap / TVL of the live-token protocols in
the same category, clamped to 0.05x–1.00x first (so one live outlier cannot set
a whole category), then shrunk toward the overall live median (prior weight 3).
It is computed at run time from the snapshot, so a new snapshot re-prices
every row. Reading it: if the protocol launched a token today and the market
priced it at its category's median live multiple of TVL, that token's market
cap would be `implied`. It is a model, not a prediction that a token will launch.

The board covers all 40 watchlist protocols plus every other rankable
pre-token protocol (158 more, 198 rows in all). Rankable means: records no
token, and is not a bridge, liquid-staking / restaking product, exchange, or
versioned pool of a token that already trades. The 416 protocols that
record a token are accounted for in the ledger above, never ranked; the
128 of them with a market cap and TVL above zero price the peer multiples,
and the 24 largest by market cap are shown in the live-token view.

Each farm plan has 7 steps, derived from the protocol's category, chains,
TVL and age, each with a cost and a time: a fresh wallet, the main deposit,
a second category-specific interaction, a weekly qualifying action, a hold
period, a points-claim safety check, and a farm log with a tranche unwind.

### What a farm plan costs, in numbers

Every step carries its own figures (gas, capital, active minutes, waiting
days), and the plan's totals are the sum of its steps, so the board, the
detail view and the model can never disagree about a plan's cost:

- **Capital** is deployed once, on the main deposit: $250 for TVL of $5B or
  more, $150 for $1B or more, $100 for $100M or more, $50 below that. The
  $10 to $25 the second step moves is part of that capital, not extra.
- **Gas** is $3 for the first transaction, $8 or $4 for the main deposit
  ($8 when capital is $150 or more), $2 for the second interaction, and $2
  a week for the weekly action, for the whole hold: a 30-day hold pays 5
  weeks ($10), a 45-day hold 7 weeks ($14), a 60-day hold 9 weeks ($18).
  The hold, the claim check and the farm log pay no gas.
- **Total out of pocket** is capital plus gas. Capital comes back when the
  position is unwound; gas is the part that is spent.
- **Active time** is 5 + 15 + 10 + 10 per week + 10 + 5 minutes: 95 minutes
  for a 30-day hold, 115 for 45 days, 135 for 60 days. **Hold** is 60 days
  for a protocol listed under 180 days ago, 45 days under a year, 30 days
  otherwise.

The board shows each row's total and hold, sortable by farm total. The
detail view shows the totals and a cost breakdown for every step, so a
reader can see where the money and the time go before deciding to farm.

### The costed farm conclusion, on every row

A plan's cost alone does not say whether it is worth running. Every row
therefore carries a **conclusion** that puts cost and cautious size in
one statement: the evidence range's low end (below) per farm dollar and
per active hour, beside the capital-versus-gas split and the hold. It is
shown on the board row, in full in the detail view, in the compare tray,
and the board sorts by either figure. Read it as exposure, not proceeds:
implied value is the launch's market cap, no allocation to farmers is
promised, and the conclusion never claims a profit — it states how much
cautious launch size each farm dollar and each active hour is exposed to.

Three rows from the sealed snapshot, exactly as the dashboard computes
them (low end = evidence-range low end; active time over the hold):

| Row | Plan | Low end | Per farm $ | Per active hour |
| --- | --- | ---: | ---: | ---: |
| #1 Steakhouse Financial | $173 ($150 capital returned + $23 gas spent), 95 min, 30d | $528,733,491 | $3,056,263 | $333,936,942 |
| #5 USDD | $173 ($150 + $23), 95 min, 30d | $156,311,237 | $903,533 | $98,722,887 |
| #7 Polymarket International | $119 ($100 + $19), 95 min, 30d | $68,162,195 | $572,792 | $43,049,807 |

The detail view states the same conclusion in one sentence — for
Steakhouse: "$173 out of pocket ($150 capital, returned on unwind; $23
gas, spent), 1h 35m active over a 30-day hold, for exposure to a launch
whose cautious size is $528.7M — $3.1M of cautious launch size per farm
dollar and $333.9M per active hour."

### The evidence range — how sure is each number?

A point estimate hides how much its own inputs disagree, so every row
also carries an **evidence range**: the implied value priced at the lower
and the higher of the two estimates the shrinkage mixes — the clamped
category median and the overall live median (0.21x). The multiple used is
a weighted mix of exactly those two numbers, so the estimate always sits
inside its range, and the range's width (high / low) is the model's own
disagreement, not an added error bar. A category with no live peer has
only the market estimate, so its range is the market-wide interquartile
band of live peer ratios (0.05x–1.05x before clamping, 0.05x–1.00x
after) — the widest on the board, which is the honest answer for no
category evidence.

In the sealed snapshot the median range is 4.3x wide, but that splits
sharply by evidence: the 102 thin-sample rows (0–2 live peers) have a
median width of 4.7x, while the 76 rows priced on 6 or more live peers
have a median width of 1.6x, and 90 of the 198 rows sit under 2.0x.
Steakhouse Financial's range is $528,733,491–$2,472,990,794 around its
$1,014,915,422 estimate — one live peer at 2.97x against a 0.21x market
median is a genuinely unsettled size, and the board now says so on the
row itself, not only in the detail view. The board can also be sorted by
the low end of the range (the cautious ranking) or by the low end per
farm dollar.

### Farm first — where a budget goes

Ranking alone does not answer "I have $500, where does it go?" The
**Farm first** shortlist does, by a rule stated on the page and applied
exactly as stated: rank every row by the **low end of its evidence range
per farm dollar**, take the best row in each category (so one category's
thin sample cannot fill the whole budget), and keep taking while the
plan fits what is left. Budgets of $250 / $500 / $1,000 / $2,000 are one
click apart, and the totals show capital (which returns on unwind),
gas (the part spent), active time, and the combined implied value with
its combined range. Implied value is the launch's market cap, not what a
farmer receives — the shortlist ranks where a launch would be biggest
per dollar farmed, sized by the weaker peer estimate.

At the default $500 in the sealed snapshot, the shortlist is Steakhouse
Financial (Risk Curators, $173), USDD (CDP, $173) and Polymarket
International (Prediction Market, $119): $465 spent, $400 of it capital
and $65 gas, 285 active minutes, combined implied value $1,323,005,805
with a combined range of $753,206,923–$2,989,901,084. Note what the
cautious rule does: Sentora Curator and Gauntlet, ranks 2 and 3, are
passed over because they share Steakhouse's category and its single
live peer, while USDD — 3 live peers, range only 1.3x wide — is taken
second. At $1,000 the shortlist grows to 7 protocols in 7 categories
($953 spent, $800 capital, $153 gas, 705 active minutes, combined
$1,719,100,898, range $947,530,551–$3,528,936,702).

## Methodology — how the ranking is built

The ranking is built from the sealed snapshot alone. No protocol name,
multiple, or rank is hardcoded anywhere in the code, and no external data
is fetched at run time. The steps, in order, are:

1. **Collect the universe.** Every protocol in the snapshot is read, with
   its TVL, 7-day change, chains, category, listing age, and token status
   (a token address, a market cap, or null for no token). In the sealed
   snapshot that is 758 protocols, and every one of them is accounted for
   in the ledger at the top of this README and on the dashboard cover.
2. **Split token-on-record from pre-token.** A protocol that records a
   token (416 in the sealed snapshot) is never ranked as a launch
   candidate. The 128 of them with a market cap and TVL both above zero
   price the peer table; the 24 largest by market cap are shown in the
   live-token view, with their market caps.
3. **Exclude products that are not launches.** Bridges, liquid-staking
   and restaking products, centralised exchanges, versioned pools, and
   wrapped or staked products of a token that already trades are excluded
   from the board, because issuing a token for them would not be a new
   launch. 144 pre-token protocols were excluded on this rule in the
   sealed snapshot — 43 bridges, 43 liquid-staking / restaking /
   restaked-BTC, 42 exchanges, 11 versioned pools and 5 wrapped / staked
   products by name, each counted once under the first rule that matches
   (category before name), with the largest examples named in the ledger.
   The remaining 198 pre-token protocols are the board.
4. **Price each category from its live peers.** For every category, take
   the median market-cap / TVL of its live-token protocols. That median
   is the category's peer multiple. It is clamped to 0.05x–1.00x first,
   so one live outlier at 400x TVL cannot set a whole category, and then
   shrunk toward the overall live median (0.21x, prior weight 3), so a
   category with only one or two live peers does not get a wild multiple.
5. **Adjust for growth, maturity, and breadth.** Growth is the 7-day
   change, clamped to -50% / +100% and weighted at 0.4. Maturity rises
   from 0.65 to 1.00 over the first three years since listing, because a
   protocol that has run for years without a token has had longer to
   build the user base a launch would price. Breadth adds 2.5% per extra
   chain, up to four extra chains, because a multi-chain protocol
   reaches more users than a single-chain one at the same TVL.
6. **Rank by implied value, strictly decreasing.** Implied value is
   TVL x peer multiple x growth x maturity x breadth, rounded to whole
   dollars. Rows are sorted by that value, ranks are 1..N with no gaps,
   and all 198 implied values in the sealed snapshot are distinct.
7. **Write a farm plan for every row.** Each plan has 7 steps: a fresh
   wallet, the main deposit, a second category-specific interaction, a
   weekly qualifying action, a hold period, a points-claim safety check,
   and a farm log with a tranche unwind. Each step names a cost and a
   time, derived from the protocol's category, chains, TVL, and age,
   so a plan for a lending protocol reads differently from one for a
   prediction market or a risk curator.
8. **State the uncertainty, then spend a budget against it.** Each row's
   evidence range prices it at the lower and higher of the two peer
   estimates the shrinkage mixes (the market-wide interquartile band
   when the category has no live peer). Each row's farm conclusion
   divides that range's low end by the plan's total cost and by its
   active hours, beside the capital-returned / gas-spent split. The
   Farm first shortlist ranks by the range's low end per farm dollar,
   one protocol per category, so a budget is allocated on cautious size
   and diversification rather than on the point estimate alone.

### Worked example — Steakhouse Financial, rank 1

Steakhouse is a Risk Curator with $2.75B TVL and no token. Its category
has exactly one live peer, whose market-cap / TVL is 2.97x, so the raw
category median is 2.97x — but the model does not use 2.97x. The median is
clamped to 1.00x first, then shrunk toward the overall live median (0.21x)
with a prior weight of 3 against the single peer's weight of 1, giving the
0.41x multiple actually used. That is the thin-sample rule in action: one
peer cannot set a category. Growth, maturity, and breadth then bring the
$1.13B raw figure to $1,014,915,422 in the sealed snapshot. Sentora
Curator and Gauntlet, the same category at $2.76B and $1.58B TVL, land at
$958,038,950 and $599,810,228, which is the same multiple applied
consistently, not a hand-picked order. The detail view shows this for
every row: the live peer count, the raw category median, the multiple
used, and a note in plain words whenever the sample is thin (0–2 live
peers). 102 of the 198 rows are priced on such a thin sample.

### What the model does not do

It does not predict that a token will launch, or when. It does not use
social signals, team information, or anything outside the snapshot. A
protocol can rank high and still never launch; the board is a ranking of
what a launch would be worth if the market priced it at its category's
live median, nothing more.

## Dashboard

Static page, no network, no framework: `dashboard/index.html`, `app.css`,
`app.js`, fed by `data.js` written beside it. The cover states the full
accounting — 758 protocols, 198 ranked + 416 token on record + 144
excluded — and the ledger section under it breaks the 144 exclusions
into their five buckets with counts, reasons and largest examples, and
states that 128 of the 416 price the peer multiples. Then a "How to
read this board" explainer, the Farm first budget shortlist ($250–$2,000, ranked by the
low end of each row's evidence range per farm dollar, one protocol per
category, with capital / gas / active-time / combined-range totals), a
category summary strip (the 8 strongest categories by total implied
value, each clickable to filter the board), a Top 10 spotlight, a Top 10
bar chart with pure CSS bars proportional to rank 1, search, category
and chain filters, a watchlist-only toggle, minimum implied value and
maximum farm cost filters, hide-thin-sample and hide-TVL-falling
toggles, sorting by implied value, by the cautious low end, by low
end per farm dollar, or by low end per active hour, risk badges on every row (thin peer sample, TVL
falling 10% or more in seven days, listed under 180 days ago, single
chain — 102, 44, 49 and 113 rows respectively in the sealed snapshot),
the evidence range under every implied value, the costed farm conclusion
under every farm total (capital returned versus gas spent, hold, active
time, and the range's low end per farm dollar and per active hour), a
compare tray that sets
up to three rows side by side with the strongest figure in each row
marked, a farm-cost summary above the board (median plan total $73 and
median hold 45 days across the 198 rows, cheapest $69, most expensive
$173, and how many rows sit on a thin peer sample), a per-protocol
detail view (model breakdown with a step-by-step recompute check, a
"How sure is this number?" evidence-range bar on a logarithmic scale
with the estimate marked, the row's own peer row with its live peers
and a plain-words note whenever the peer sample is thin, and a farm
plan with totals, the one-sentence costed conclusion, and a cost
breakdown per step), a live-token view, and
a peer-multiples table covering every category the board scores —
including categories with one live peer or none, which fall back to the
overall live median. Every view is in the URL hash (budget, filters,
compare set, open protocol), so a shortlist or a comparison can be
linked to as-is.

## Run it

Node 22, standard library only, no install:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input kit/input/snapshot.json
```

That writes `out/board.json`, `out/data.js`, `out/dashboard/`,
`out/screenshots/` and `out/dossier.json`. The program is deterministic:
the same snapshot bytes always write the same bytes.

## Screenshots

Rendered from this dashboard at 1440x900 with headless Chromium:
`1-board.png` (the v5 cover: all 758 protocols accounted for, with the
ledger), `2-detail.png` (a protocol's detail view), `3-filtered.png`
(a filtered view).

## License

MIT — see `LICENSE`.
