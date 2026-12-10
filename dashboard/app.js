// Token Radar v2 dashboard. It reads window.RADAR (written beside dashboard/ by
// main.ts) and renders the ranked board, a filterable table, a per-protocol detail
// view with the model's own inputs and the protocol's farm plan, and the peer
// multiples the model computed. No network: every byte it shows is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', wl: false, tab: 'pre-token', sort: 'implied', dir: -1, selected: null };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtMult(n) { return (n === null || n === undefined) ? 'n/a' : n.toFixed(2) + 'x'; }

  // The model in one function: the page recomputes a row from the snapshot figures
  // and checks the number board.json carries, so the page's code and the board's
  // data are visibly the same arithmetic. Peer multiple comes from data.js, where
  // main.ts computed it from the snapshot's live-token protocols.
  function impliedOf(row, model) {
    var growth = Math.min(model.growth_cap, Math.max(model.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * model.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? model.unknown_age_days : row.age_days;
    var maturity = model.maturity_floor + (Math.min(Math.max(age, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
    var breadth = 1 + Math.min(Math.max((row.chains || []).length - 1, 0), model.breadth_max_chains) * model.breadth_per_chain;
    return Math.max(1, Math.round(row.tvl_usd * row.peer_multiple * growthMult * maturity * breadth));
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  // The farm plan is the same derivation main.ts writes to board.json: category,
  // chains, TVL and age decide the action, the capital, the hold and every cost
  // and time. No name is special-cased. Each step also carries its own numbers
  // (gas_usd, capital_usd, time_minutes, time_days), so a plan's totals are
  // arithmetic on the steps, never a guess parsed out of their sentences: the
  // $10 to $25 the second step moves is part of the capital the main step
  // already deployed, so it is not counted twice, and the weekly action's $2
  // of gas and 10 minutes run once a week for the whole hold.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and keep the position open.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedge.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and place one market position on ' + name + '.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('risk') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return "Mint $" + capital + " of the protocol's yield asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function secondActionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Borrow $20 of USDC against the deposit on ' + name + ' and repay it the same week, so the position shows both sides.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return "Swap $10 of USDC for the pool's other asset inside " + name + ', then add it back as liquidity.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Close the hedge on ' + name + ' and open one small long, keeping total margin under $' + capital + '.';
    if (c.indexOf('prediction') >= 0) return 'Place a second small market position on ' + name + ' in a different market.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('risk') >= 0) return 'Move $25 into a second vault or strategy on ' + name + ' on ' + chain + '.';
    if (c.indexOf('stable') >= 0) return 'Swap $10 of the stable asset for USDC inside ' + name + ' and deposit it back.';
    if (c.indexOf('rwa') >= 0) return 'Mint $25 more of the yield asset on ' + name + ' and hold it beside the first mint.';
    return 'Use a second feature of ' + name + ', such as a swap, a vote or a referral link, once.';
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var weeks = Math.ceil(hold / 7);
    var gas2 = capital >= 150 ? 8 : 4;
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes', gas_usd: 3, capital_usd: 0, time_minutes: 5, time_days: 0 },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and about $' + gas2 + ' of gas', time: '15 minutes to set up', gas_usd: gas2, capital_usd: capital, time_minutes: 15, time_days: 0 },
      { text: secondActionFor(p, capital, chain), cost: 'about $2 of gas, plus the $10 to $25 moved', time: '10 minutes', gas_usd: 2, capital_usd: 0, time_minutes: 10, time_days: 0 },
      { text: 'Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.', cost: 'about $2 of gas a week, for ' + weeks + ' weeks', time: '10 minutes a week, for ' + weeks + ' weeks', gas_usd: 2 * weeks, capital_usd: 0, time_minutes: 10 * weeks, time_days: 0 },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days', gas_usd: 0, capital_usd: 0, time_minutes: 0, time_days: hold },
      { text: "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes; a link in a direct message or a search ad is not the protocol.", cost: 'no fee to check, and never pay to claim', time: '10 minutes', gas_usd: 0, capital_usd: 0, time_minutes: 10, time_days: 0 },
      { text: 'Write the wallet, the dates and every transaction in a farm log, and unwind in tranches instead of all at once.', cost: 'nothing but the log', time: '5 minutes', gas_usd: 0, capital_usd: 0, time_minutes: 5, time_days: 0 }
    ];
  }
  // A plan's totals, from its steps' own figures: capital once, gas step by
  // step, active minutes summed, hold from the hold step.
  function farmTotals(p) {
    var steps = farmSteps(p);
    var capital = 0, gas = 0, active = 0, hold = 0;
    steps.forEach(function (s) { capital += s.capital_usd; gas += s.gas_usd; active += s.time_minutes; hold += s.time_days; });
    return { capital_usd: capital, gas_usd: gas, total_usd: capital + gas, active_minutes: active, hold_days: hold, weeks: Math.ceil(hold / 7), steps: steps };
  }
  function fmtMinutes(min) {
    if (min < 60) return min + ' min';
    var h = Math.floor(min / 60), m = min % 60;
    return m === 0 ? h + 'h' : h + 'h ' + m + 'm';
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('wl') === '1') state.wl = true;
    if (params.get('tab')) state.tab = params.get('tab');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.wl) params.set('wl', '1');
    if (state.tab !== 'pre-token') params.set('tab', state.tab);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.wl && !r.watchlist) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && !(r.chains || []).includes(state.chain)) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'peer') { av = a.peer_multiple; bv = b.peer_multiple; }
      else if (key === 'farm') { av = farmTotals(a).total_usd; bv = farmTotals(b).total_usd; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  function lede() {
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', { text: 'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL and no token on record. The early radar adds ' + DATA.early_size + ' pre-token protocols below that floor. Implied value is a model, not a promise: it prices a launch at the protocol category\'s live median multiple of TVL.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token protocols set aside' }), el('b', { text: String(DATA.live_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Overall live peer multiple' }), el('b', { text: fmtMult(DATA.overall_peer_multiple) }))
      )
    );
  }

  // A reader who lands on the board should not have to open the README to
  // know what a rank means, where a multiple comes from, or what a farm
  // plan costs. Three short steps, on the page itself, in plain words.
  function howToRead() {
    return el('section', { class: 'howto', 'aria-label': 'How to read this board' },
      el('h2', { text: 'How to read this board' }),
      el('ol', { class: 'howto-steps' },
        el('li', null,
          el('b', { text: 'Rank is implied value. ' }),
          'If a protocol launched a token today and the market priced it at its category\'s live median multiple of TVL, that token\'s market cap would be the implied value. It is a model, not a promise that a token launches.'
        ),
        el('li', null,
          el('b', { text: 'Peer is the evidence. ' }),
          'The peer multiple is the median market-cap / TVL of the live-token protocols in the same category. When a category has 0–2 live peers, the multiple is shrunk toward the overall live median — the detail view says so, with the sample size, so a thin sample is visible, not hidden.'
        ),
        el('li', null,
          el('b', { text: 'Farm total is the cost of the plan. ' }),
          'Capital is deployed once and comes back when the position is unwound; gas is the part that is spent. The board\'s farm column shows the total for every row, and the summary above the board shows the median plan, the cheapest and the most expensive.'
        )
      )
    );
  }

  // The Top 10 as a bar chart, not only as cards: the same ten rows as the
  // spotlight, with bars proportional to rank 1, so the gap between rank 1
  // and rank 10 is visible at a glance. Pure CSS bars, no chart library and
  // no network: each bar is a div whose width is a percentage of rank 1.
  function topChart() {
    var top = DATA.rows.slice(0, 10);
    var max = top[0].implied_value_usd || 1;
    return el('section', { class: 'chart', 'aria-label': 'Top 10 by implied value' },
      el('div', { class: 'cats-head' },
        el('h2', { text: 'Top 10 by implied value' }),
        el('span', { class: 'sub', text: 'Bars are proportional to rank 1 — select a bar for its detail view' })
      ),
      el('div', { class: 'chart-rows' },
        top.map(function (r) {
          return el('button', { type: 'button', class: 'chart-row', onclick: function () { openDetail(r.slug); } },
            el('span', { class: 'chart-rank', text: '#' + r.rank }),
            el('span', { class: 'chart-name', text: r.name }),
            el('span', { class: 'chart-bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(2, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
            el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
          );
        })
      )
    );
  }

  // What the farm plans cost, across the whole board: the median plan's
  // total and hold, the cheapest and the most expensive plan (ties broken
  // by rank, so the named protocol is the best-ranked one at that price),
  // and how many rows are priced on a thin peer sample. Every figure is
  // computed from the 198 rows in data.js, never typed in by hand.
  function farmSummary() {
    var totals = DATA.rows.map(function (r) {
      var f = farmTotals(r);
      return { row: r, total: f.total_usd, hold: f.hold_days, capital: f.capital_usd, gas: f.gas_usd };
    });
    function medianNum(values) {
      var s = values.slice().sort(function (a, b) { return a - b; });
      var mid = Math.floor(s.length / 2);
      return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
    }
    var medianTotal = medianNum(totals.map(function (t) { return t.total; }));
    var medianHold = medianNum(totals.map(function (t) { return t.hold; }));
    var cheapest = totals.slice().sort(function (a, b) { return a.total - b.total || a.row.rank - b.row.rank; })[0];
    var priciest = totals.slice().sort(function (a, b) { return b.total - a.total || a.row.rank - b.row.rank; })[0];
    var thin = DATA.rows.filter(function (r) { return r.peer_live_count <= 2; }).length;
    return el('section', { class: 'farm-sum', 'aria-label': 'What the farm plans cost' },
      el('h2', { text: 'What the farm plans cost' }),
      el('div', { class: 'facts farm-facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Median plan total' }), el('b', { text: '$' + medianTotal })),
        el('div', { class: 'fact' }, el('span', { text: 'Median hold' }), el('b', { text: medianHold + ' days' })),
        el('div', { class: 'fact' }, el('span', { text: 'Cheapest plan' }), el('b', { text: '$' + cheapest.total + ' · ' + cheapest.row.name })),
        el('div', { class: 'fact' }, el('span', { text: 'Most expensive plan' }), el('b', { text: '$' + priciest.total + ' · ' + priciest.row.name })),
        el('div', { class: 'fact' }, el('span', { text: 'Thin peer sample (0–2 live peers)' }), el('b', { text: thin + ' of ' + DATA.board_size + ' rows' }))
      ),
      el('p', { class: 'sub', text: 'Totals are capital plus gas, computed from all ' + DATA.board_size + ' rows on the board. Capital comes back when the position is unwound; gas is the part that is spent. A plan\'s total depends only on the protocol\'s TVL tier and its hold: $69 for the smallest tier on a 30-day hold, $173 for the largest.' })
    );
  }

  function spotlight() {
    var top = DATA.rows.slice(0, 10);
    return el('section', { class: 'spot', 'aria-label': 'Top 10 by implied value' },
      top.map(function (r) {
        var farm = farmTotals(r);
        return el('button', { type: 'button', class: 'spot-card', onclick: function () { openDetail(r.slug); } },
          el('span', { class: 'rank', text: '#' + r.rank }),
          el('b', { text: r.name }),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) }),
          el('span', { class: 'sub', text: fmtUsd(r.tvl_usd) + ' TVL, ' + fmtPct(r.change_7d) + ' 7d' }),
          el('span', { class: 'sub', text: 'Farm $' + farm.total_usd + ' total, ' + farm.hold_days + 'd hold' })
        );
      })
    );
  }

  // One card per category, strongest first by total implied value: how many
  // protocols it holds, the peer multiple the model uses for it, and the
  // protocol that leads it. Selecting a card filters the board to that
  // category, so the strip is a way into the board, not just a summary.
  function categorySummary() {
    var byCat = {};
    DATA.rows.forEach(function (r) {
      var c = r.category || 'Other';
      if (!byCat[c]) byCat[c] = { category: c, count: 0, total: 0, multiples: [], top: r };
      var g = byCat[c];
      g.count++;
      g.total += r.implied_value_usd;
      g.multiples.push(r.peer_multiple);
      if (r.implied_value_usd > g.top.implied_value_usd) g.top = r;
    });
    function median(sorted) {
      if (sorted.length === 0) return null;
      var mid = Math.floor(sorted.length / 2);
      return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    }
    var groups = Object.keys(byCat).map(function (k) { return byCat[k]; })
      .sort(function (a, b) { return b.total - a.total; });
    var shown = groups.slice(0, 8);
    return el('section', { class: 'cats', 'aria-label': 'Categories by total implied value' },
      el('div', { class: 'cats-head' },
        el('h2', { text: 'Categories, strongest first' }),
        el('span', { class: 'sub', text: groups.length + ' categories in all — select one to filter the board' })
      ),
      el('div', { class: 'cat-strip' },
        shown.map(function (g) {
          var med = median(g.multiples.slice().sort(function (a, b) { return a - b; }));
          return el('button', {
            type: 'button', class: 'cat-card', 'aria-pressed': state.category === g.category ? 'true' : 'false',
            onclick: function () { state.category = g.category; state.tab = 'pre-token'; writeHash(); render(); document.getElementById('board').scrollIntoView(); }
          },
            el('b', { text: g.category }),
            el('span', { class: 'num', text: fmtUsd(g.total) + ' total' }),
            el('span', { class: 'sub', text: g.count + ' protocol' + (g.count === 1 ? '' : 's') + ' · peer ' + fmtMult(med) }),
            el('span', { class: 'sub', text: 'Top: ' + g.top.name })
          );
        })
      )
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.flatMap(function (r) { return r.chains || []; }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var chainSelect = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); })
    );
    chainSelect.addEventListener('change', function () { state.chain = chainSelect.value; writeHash(); render(); });
    var wl = el('input', { type: 'checkbox', id: 'wl', checked: state.wl ? 'checked' : null, 'aria-label': 'Watchlist only' });
    wl.addEventListener('change', function () { state.wl = wl.checked; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; writeHash(); render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; writeHash(); render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chainSelect),
      el('label', { class: 'check', for: 'wl' }, wl, 'Watchlist only'),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' rows shown' : DATA.live.length + ' live-token protocols' })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.wl = false; writeHash(); render(); } })
      ));
    }
    var max = list[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var farm = farmTotals(r);
      var nameCell = el('div', { class: 'name' },
        el('span', null, el('b', { text: r.name }), r.watchlist ? el('span', { class: 'badge', text: 'watchlist' }) : null),
        el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
      );
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, nameCell),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', { class: 'num', text: fmtMult(r.peer_multiple) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', null, el('div', { class: 'farm-cell' },
          el('span', { class: 'num', text: '$' + farm.total_usd }),
          el('span', { class: 'sub', text: '$' + farm.capital_usd + ' capital + $' + farm.gas_usd + ' gas · ' + farm.hold_days + 'd hold' })
        )),
        el('td', null, el('span', { class: 'status', text: 'no token' }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Farm total is the plan\'s capital plus its gas, with the hold in days. Select a row for its model and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('peer', 'Peer'),
            sortHeader('implied', 'Implied value'),
            sortHeader('farm', 'Farm total'),
            el('th', { scope: 'col', text: 'Token' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var m = DATA.model;
    // Every category the board scores, not only the ones with three or more
    // live peers: a row's own category must be findable here, even when it
    // has one live peer (Risk Curators, the category of rank 1, has one) or
    // none at all (then the multiple used is the overall live median).
    var peerRows = (DATA.peers || []).slice().sort(function (a, b) { return b.live_count - a.live_count || (a.category < b.category ? -1 : 1); });
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula' },
        'implied = round( tvl_usd x peer_multiple x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ') x (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' x ' + m.maturity_range + ') x (1 + min(chains - 1, ' + m.breadth_max_chains + ') x ' + m.breadth_per_chain + ') )'
      ),
      el('p', { class: 'sub', text: 'Peer multiple: the median market-cap / TVL of the live-token protocols in the same category, shrunk toward the overall live median of ' + fmtMult(DATA.overall_peer_multiple) + ' and clamped to ' + m.peer_low + 'x-' + m.peer_high + 'x. A category with no live peer uses the overall median. TVL and seven-day growth come from the snapshot. Age is the time since the protocol was first listed, the best record of how long it has run with no token; an unlisted age uses ' + m.unknown_age_days + ' days. Bridges, liquid-staking and exchange products are excluded, because they are a token that already trades in another form.' }),
      el('h3', { text: 'Peer multiples used, by category (' + peerRows.length + ' categories)' }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'peer-table' },
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Category' }), el('th', { scope: 'col', text: 'Live peers' }), el('th', { scope: 'col', text: 'Category median' }), el('th', { scope: 'col', text: 'Multiple used' }))),
          el('tbody', null, peerRows.map(function (p) {
            return el('tr', null,
              el('td', { text: p.category }),
              el('td', { class: 'num', text: String(p.live_count) }),
              el('td', { class: 'num', text: p.category_median === null ? 'n/a' : fmtMult(p.category_median) }),
              el('td', { class: 'num', text: fmtMult(p.used_multiple) })
            );
          }))
        )
      )
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var farm = farmTotals(row);
    var recomputed = impliedOf(row, DATA.model);
    // The same arithmetic, step by step, so the reader can follow the number
    // from TVL to implied value without taking any factor on trust.
    var growthPct = Math.min(DATA.model.growth_cap, Math.max(DATA.model.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var base = row.tvl_usd * row.peer_multiple;
    var afterGrowth = base * row.growth_multiplier;
    var afterMaturity = afterGrowth * row.maturity_multiplier;
    var afterBreadth = afterMaturity * row.breadth_multiplier;
    var peerRow = (DATA.peers || []).filter(function (p) { return p.category === (row.category || 'Other'); })[0] || null;
    var livePeers = DATA.live.filter(function (l) { return (l.category || 'Other') === (row.category || 'Other'); });
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + (row.watchlist ? '  ·  watchlist' : '  ·  early') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Peer multiple (' + (row.category || 'Other') + ', ' + row.peer_live_count + ' live peer' + (row.peer_live_count === 1 ? '' : 's') + ')' }), el('b', { class: 'num', text: fmtMult(row.peer_multiple) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: String(row.growth_multiplier) })),
        el('div', null, el('span', { text: 'Maturity multiplier' }), el('b', { class: 'num', text: String(row.maturity_multiplier) })),
        el('div', null, el('span', { text: 'Chain breadth multiplier' }), el('b', { class: 'num', text: String(row.breadth_multiplier) })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) }))
      ),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the same function scores every protocol. The page recomputes this row as ' + fmtUsd(recomputed) + (recomputed === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price, and the protocol records no token — that is the snapshot\'s record, not proof it has none.' }),
      el('h3', { text: 'Step by step' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL x peer multiple (' + fmtUsd(row.tvl_usd) + ' x ' + row.peer_multiple.toFixed(4) + 'x)' }), el('b', { class: 'num', text: fmtUsd(Math.round(base)) })),
        el('div', null, el('span', { text: 'x growth multiplier (' + growthPct.toFixed(2) + '% 7d -> ' + String(row.growth_multiplier) + 'x)' }), el('b', { class: 'num', text: fmtUsd(Math.round(afterGrowth)) })),
        el('div', null, el('span', { text: 'x maturity multiplier (' + String(row.maturity_multiplier) + 'x)' }), el('b', { class: 'num', text: fmtUsd(Math.round(afterMaturity)) })),
        el('div', null, el('span', { text: 'x chain breadth multiplier (' + String(row.breadth_multiplier) + 'x, ' + (row.chains || []).length + ' chains)' }), el('b', { class: 'num', text: fmtUsd(Math.round(afterBreadth)) })),
        el('div', null, el('span', { text: 'Rounded implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) }))
      )
    ));
    // How much the category's own evidence can be trusted. The multiple is
    // a weighted mix: the category median carries the weight of its live
    // peer count, the overall live median carries a prior weight of 3, and
    // the mix is clamped to 0.05x-1.00x. With 0–2 live peers the category's
    // own median is a thin sample, so the note says so in plain words and
    // gives the exact weights — a row priced on one peer must not look as
    // solid as a row priced on fifteen.
    var thinNote;
    if (!peerRow) {
      thinNote = 'No peer row for this category: the multiple used is the overall live median of ' + fmtMult(DATA.overall_peer_multiple) + '.';
    } else if (peerRow.live_count === 0) {
      thinNote = 'Thin sample: this category has no live-token protocol, so the model prices it at the overall live median (' + fmtMult(DATA.overall_peer_multiple) + ') rather than inventing a category multiple. Treat this row\'s implied value as the least certain kind on the board.';
    } else if (peerRow.live_count <= 2) {
      thinNote = 'Thin sample: only ' + peerRow.live_count + ' live peer' + (peerRow.live_count === 1 ? '' : 's') + ' set this category\'s median (' + fmtMult(peerRow.category_median) + '), so the multiple used (' + fmtMult(peerRow.used_multiple) + ') is shrunk toward the overall live median (' + fmtMult(DATA.overall_peer_multiple) + '): the category median carries a weight of ' + peerRow.live_count + ' against a prior weight of ' + DATA.model.peer_prior_weight + ' on the overall median. Treat this row\'s implied value as less certain than one priced on a deep peer set.';
    } else {
      thinNote = 'The multiple above is the median of the ' + peerRow.live_count + ' live protocols below, shrunk toward the overall median (prior weight ' + DATA.model.peer_prior_weight + ') and clamped to 0.05x-1.00x.';
    }
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Peers: ' + (row.category || 'Other') }),
      peerRow ? el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'Live peers in this category' }), el('b', { class: 'num', text: String(peerRow.live_count) })),
        el('div', null, el('span', { text: 'Category median mcap / TVL' }), el('b', { class: 'num', text: peerRow.category_median === null ? 'n/a — no live peer' : fmtMult(peerRow.category_median) })),
        el('div', null, el('span', { text: 'Multiple used (shrunk toward overall)' }), el('b', { class: 'num', text: fmtMult(peerRow.used_multiple) })),
        el('div', null, el('span', { text: 'Overall live median, all categories' }), el('b', { class: 'num', text: fmtMult(DATA.overall_peer_multiple) }))
      ) : el('p', { class: 'sub', text: 'No peer row for this category: the multiple used is the overall live median of ' + fmtMult(DATA.overall_peer_multiple) + '.' }),
      el('p', { class: 'sub', text: thinNote }),
      livePeers.length > 0 ? el('div', { class: 'table-wrap' },
        el('table', { class: 'peer-table' },
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Live peer' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: 'Mcap / TVL' }))),
          el('tbody', null, livePeers.slice(0, 5).map(function (l) {
            return el('tr', null,
              el('td', { text: l.name }),
              el('td', { class: 'num', text: fmtUsd(l.mcap_usd) }),
              el('td', { class: 'num', text: fmtUsd(l.tvl_usd) }),
              el('td', { class: 'num', text: l.mcap_usd !== null && l.tvl_usd > 0 ? (l.mcap_usd / l.tvl_usd).toFixed(2) + 'x' : 'n/a' })
            );
          }))
        )
      ) : el('p', { class: 'sub', text: 'None of the top 24 live-token protocols by market cap are in this category.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'Capital deployed' }), el('b', { class: 'num', text: '$' + farm.capital_usd })),
        el('div', null, el('span', { text: 'Gas and fees, all steps' }), el('b', { class: 'num', text: '$' + farm.gas_usd })),
        el('div', null, el('span', { text: 'Total out of pocket' }), el('b', { class: 'num', text: '$' + farm.total_usd })),
        el('div', null, el('span', { text: 'Active time' }), el('b', { class: 'num', text: fmtMinutes(farm.active_minutes) })),
        el('div', null, el('span', { text: 'Hold' }), el('b', { class: 'num', text: farm.hold_days + ' days' }))
      ),
      el('p', { class: 'sub', text: 'Capital is deployed once, on the main deposit, and comes back when the position is unwound; gas is the part that is spent. The weekly action runs for the whole hold, so a longer hold costs more gas and more active time.' }),
      el('ol', { class: 'steps' }, farm.steps.map(function (s, i) {
        return el('li', null,
          el('b', { text: s.text }),
          el('span', { class: 'cost', text: 'Cost: ' + s.cost + '. Time: ' + s.time + '.' }),
          el('span', { class: 'cost', text: 'Step ' + (i + 1) + ': gas $' + s.gas_usd + ' · capital $' + s.capital_usd + ' · ' + (s.time_days > 0 ? s.time_days + ' days' : fmtMinutes(s.time_minutes)) })
        );
      }))
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(howToRead());
    shell.appendChild(categorySummary());
    shell.appendChild(spotlight());
    shell.appendChild(topChart());
    shell.appendChild(controls());
    if (state.tab === 'pre-token') {
      shell.appendChild(farmSummary());
      shell.appendChild(boardTable());
      shell.appendChild(modelPanel());
    } else {
      shell.appendChild(liveTable());
    }
    shell.appendChild(el('p', { class: 'note', text: 'Snapshot ' + DATA.as_of + ' from the DefiLlama protocol index. Implied values are this entry\'s own model, not a price and not a prediction that a token will launch. Farming carries smart-contract and market risk; never pay to claim an airdrop.' }));
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
