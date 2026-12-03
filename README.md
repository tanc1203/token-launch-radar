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

## Dashboard

Static page, no network, no framework: `dashboard/index.html`, `app.css`,
`app.js`, fed by `data.js` written beside it. Search, category and chain
filters, a watchlist-only toggle, sortable columns, a Top 5 spotlight, a
per-protocol detail view (model breakdown with a recompute check, farm plan),
a live-token view, and a peer-multiples table.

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
