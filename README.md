# Token Radar v2

[![make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/tanc1203/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/tanc1203/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01)

A token launch radar for make.fun's [`token-radar-01` bounty](https://make.fun/bounty/token-radar-01). It reads a sealed
DefiLlama snapshot of every protocol, ranks the ones that record no token by
what a launch would be worth, and shows a dashboard with the board, a detail
view for every protocol, and a costed farm plan for each one.

## Model (`radar-2`)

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
versioned pool of a token that already trades. Live-token protocols are set
aside in their own view, shown with their market caps.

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

## Methodology — how the ranking is built

The ranking is built from the sealed snapshot alone. No protocol name,
multiple, or rank is hardcoded anywhere in the code, and no external data
is fetched at run time. The steps, in order, are:

1. **Collect the universe.** Every protocol in the snapshot is read, with
   its TVL, 7-day change, chains, category, listing age, and token status
   (a token address, a market cap, or null for no token).
2. **Split live from pre-token.** A protocol with a traded token is live:
   it is set aside for the peer table and the live-token view, with its
   market cap shown. It is never ranked as a launch candidate.
3. **Exclude products that are not launches.** Bridges, liquid-staking
   and restaking products, centralised exchanges, versioned pools, and
   wrapped or staked products of a token that already trades are excluded
   from the board, because issuing a token for them would not be a new
   launch. 144 pre-token protocols were excluded on this rule in the
   sealed snapshot, including wrapped BTC, staked ETH products, and
   exchange tokens.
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
`app.js`, fed by `data.js` written beside it. Search, category and chain
filters, a watchlist-only toggle, sortable columns, a category summary strip
(the 8 strongest categories by total implied value, each clickable to
filter the board), a Top 10 spotlight, a Top 10 bar chart with pure CSS
bars proportional to rank 1, a "How to read this board" explainer on the
page itself, a farm-cost summary above the board (median plan total $73
and median hold 45 days across the 198 rows, cheapest $69, most expensive
$173, and how many rows sit on a thin peer sample), a per-protocol detail
view (model breakdown with a step-by-step recompute check, the row's own
peer row with its live peers and a plain-words note whenever the peer
sample is thin, and a farm plan with totals and a cost breakdown per step),
a live-token view, and a peer-multiples table covering every category the
board scores — including categories with one live peer or none, which fall
back to the overall live median.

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
`1-board.png` (the board), `2-detail.png` (a protocol's detail view),
`3-filtered.png` (a filtered view).

## License

MIT — see `LICENSE`.
