// Token Radar v5 dashboard (model radar-2, unchanged). It reads window.RADAR
// (written beside dashboard/ by main.ts) and renders the snapshot ledger that
// accounts for every protocol, the ranked board, a filterable table, a
// per-protocol detail view with the model's own inputs, the protocol's farm
// plan and its costed conclusion, and the peer multiples the model computed.
// No network: every byte it shows is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = {
    q: '', category: 'all', chain: 'all', wl: false, tab: 'pre-token',
    sort: 'implied', dir: -1, selected: null,
    budget: 500, minImplied: 0, maxFarm: 0, hideThin: false, hideFalling: false,
    compare: []
  };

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

  // The evidence range: how far the implied value moves between the two
  // estimates the shrinkage mixes. The low end prices the row at the lower
  // of the category median (clamped to the model's band) and the overall
  // live median; the high end at the higher of the two. The point estimate
  // always sits inside, because the multiple used is a weighted mix of
  // exactly those two numbers. A category with no live peer has only one
  // estimate, so its range is the market-wide interquartile band instead —
  // the widest on the board, which is the honest answer for no evidence.
  // Implied value scales linearly with the multiple, so the range is the
  // point estimate rescaled by low/used and high/used.
  function clampMult(n) {
    return Math.min(DATA.model.peer_high, Math.max(DATA.model.peer_low, n));
  }
  function evidenceRange(row) {
    var peerRow = (DATA.peers || []).filter(function (p) { return p.category === (row.category || 'Other'); })[0] || null;
    var lowMult, highMult, basis;
    if (peerRow && peerRow.category_median !== null) {
      var catMedian = clampMult(peerRow.category_median);
      lowMult = Math.min(DATA.overall_peer_multiple, catMedian);
      highMult = Math.max(DATA.overall_peer_multiple, catMedian);
      basis = 'category median ' + fmtMult(peerRow.category_median) + ' (clamped to ' + fmtMult(catMedian) +
        ') against the overall live median ' + fmtMult(DATA.overall_peer_multiple);
    } else {
      lowMult = clampMult(DATA.overall_peer_p25);
      highMult = clampMult(DATA.overall_peer_p75);
      basis = 'no live peer in this category, so the market-wide interquartile band ' +
        fmtMult(DATA.overall_peer_p25) + '–' + fmtMult(DATA.overall_peer_p75) +
        ' (clamped to ' + fmtMult(lowMult) + '–' + fmtMult(highMult) + ')';
    }
    return {
      low: Math.round(row.implied_value_usd * lowMult / row.peer_multiple),
      high: Math.round(row.implied_value_usd * highMult / row.peer_multiple),
      lowMult: lowMult,
      highMult: highMult,
      basis: basis,
      width: highMult / lowMult
    };
  }

  // The cautions a row carries, in the order a farmer should read them.
  // Each is a fact from the row's own record, with the threshold stated:
  // a thin peer sample (0–2 live peers) means the multiple is mostly the
  // market median; TVL down 10% or more in seven days means the base the
  // model prices is shrinking; under 180 days listed means the protocol
  // itself is unproven; one chain means one place can break it.
  function riskBadges(row) {
    var badges = [];
    if (row.peer_live_count <= 2) badges.push({ label: 'thin sample · ' + row.peer_live_count + ' peer' + (row.peer_live_count === 1 ? '' : 's'), kind: 'warn' });
    if (row.change_7d !== null && row.change_7d !== undefined && row.change_7d <= -10) badges.push({ label: 'TVL falling ' + fmtPct(row.change_7d), kind: 'warn' });
    if (row.age_days !== null && row.age_days !== undefined && row.age_days < 180) badges.push({ label: 'young · ' + fmtAge(row.age_days), kind: 'note' });
    if ((row.chains || []).length <= 1) badges.push({ label: 'single chain', kind: 'note' });
    return badges;
  }

  // Cautious efficiency: the low end of the evidence range per farm dollar.
  // Ranking by the point estimate alone rewards thin-sample rows whose
  // category median is one outlier; ranking by the low end asks what the
  // launch is worth even if only the weaker estimate is right.
  function cautiousPerDollar(row) {
    return evidenceRange(row).low / farmTotals(row).total_usd;
  }

  // The costed farm conclusion for one row: what the plan costs, split into
  // capital that returns and gas that is spent, and what that buys in
  // exposure — the evidence range's low end per farm dollar and per active
  // hour. Exposure is the cautious size of the launch being farmed, not a
  // farmer's proceeds: no allocation is promised to anyone, so the
  // conclusion is stated as launch size per dollar and per hour, never as
  // profit or return on the plan itself.
  function farmConclusion(row) {
    var farm = farmTotals(row);
    var range = evidenceRange(row);
    return {
      farm: farm,
      range: range,
      lowPerDollar: range.low / farm.total_usd,
      lowPerHour: range.low / (farm.active_minutes / 60),
      verdict: '$' + farm.total_usd + ' out of pocket ($' + farm.capital_usd +
        ' capital, returned on unwind; $' + farm.gas_usd + ' gas, spent), ' +
        fmtMinutes(farm.active_minutes) + ' active over a ' + farm.hold_days +
        '-day hold, for exposure to a launch whose cautious size is ' +
        fmtUsd(range.low) + ' — ' + fmtUsd(Math.round(range.low / farm.total_usd)) +
        ' of cautious launch size per farm dollar and ' +
        fmtUsd(Math.round(range.low / (farm.active_minutes / 60))) +
        ' per active hour. That is exposure, not proceeds: implied value is ' +
        'the launch\'s market cap, and no allocation to farmers is promised.'
    };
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
    if (params.get('budget')) state.budget = Number(params.get('budget')) || state.budget;
    if (params.get('min')) state.minImplied = Number(params.get('min')) || 0;
    if (params.get('maxfarm')) state.maxFarm = Number(params.get('maxfarm')) || 0;
    if (params.get('hidethin') === '1') state.hideThin = true;
    if (params.get('hidefalling') === '1') state.hideFalling = true;
    if (params.get('compare')) {
      state.compare = params.get('compare').split(',').filter(function (slug) {
        return DATA.rows.some(function (r) { return r.slug === slug; });
      }).slice(0, 3);
    }
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.wl) params.set('wl', '1');
    if (state.tab !== 'pre-token') params.set('tab', state.tab);
    if (state.budget !== 500) params.set('budget', String(state.budget));
    if (state.minImplied > 0) params.set('min', String(state.minImplied));
    if (state.maxFarm > 0) params.set('maxfarm', String(state.maxFarm));
    if (state.hideThin) params.set('hidethin', '1');
    if (state.hideFalling) params.set('hidefalling', '1');
    if (state.compare.length > 0) params.set('compare', state.compare.join(','));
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
      if (state.minImplied > 0 && r.implied_value_usd < state.minImplied) return false;
      if (state.maxFarm > 0 && farmTotals(r).total_usd > state.maxFarm) return false;
      if (state.hideThin && r.peer_live_count <= 2) return false;
      if (state.hideFalling && r.change_7d !== null && r.change_7d <= -10) return false;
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
      else if (key === 'low') { av = evidenceRange(a).low; bv = evidenceRange(b).low; }
      else if (key === 'eff') { av = cautiousPerDollar(a); bv = cautiousPerDollar(b); }
      else if (key === 'effhour') { av = farmConclusion(a).lowPerHour; bv = farmConclusion(b).lowPerHour; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar v5' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  // The cover accounting, from data.js's ledger: every protocol in the
  // snapshot is ranked, records a token, or is excluded pre-token with a
  // stated reason, and the three counts sum to the snapshot total. The
  // ledger is derived in lib/model.ts from the same rules that build the
  // board, so it stays true on a fresh snapshot; the fallback below only
  // covers a stale data.js written before the ledger existed.
  function ledger() {
    if (DATA.ledger) return DATA.ledger;
    return {
      total: DATA.board_size, ranked: DATA.board_size,
      ranked_watchlist: DATA.watchlist_size, ranked_early: DATA.early_size,
      token_recorded: 0, token_with_mcap: 0, peer_priced: 0, excluded: 0, buckets: []
    };
  }

  function lede() {
    var L = ledger();
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: L.total + ' protocols accounted for; ' + L.ranked + ' ranked by implied value' }),
        el('p', { text: 'Every protocol in the sealed snapshot is in exactly one bucket: ' + L.ranked + ' ranked (' + L.ranked_watchlist + ' watchlist + ' + L.ranked_early + ' early radar), ' + L.token_recorded + ' already record a token, and ' + L.excluded + ' pre-token protocols excluded with the reason stated below — ' + L.ranked + ' + ' + L.token_recorded + ' + ' + L.excluded + ' = ' + L.total + ', nothing dropped. Implied value is a model, not a promise: it prices a launch at the protocol category\'s live median multiple of TVL.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Snapshot protocols, all accounted for' }), el('b', { text: String(L.total) })),
        el('div', { class: 'fact' }, el('span', { text: 'Ranked (' + L.ranked_watchlist + ' watchlist + ' + L.ranked_early + ' early)' }), el('b', { text: String(L.ranked) })),
        el('div', { class: 'fact' }, el('span', { text: 'Token on record (not ranked)' }), el('b', { text: String(L.token_recorded) })),
        el('div', { class: 'fact' }, el('span', { text: 'Excluded pre-token, reason below' }), el('b', { text: String(L.excluded) })),
        el('div', { class: 'fact' }, el('span', { text: 'Overall live peer multiple' }), el('b', { text: fmtMult(DATA.overall_peer_multiple) }))
      )
    );
  }

  // The full ledger under the cover: the three headline buckets, what the
  // token-on-record bucket actually contains (only the subset with a
  // market cap and TVL prices the peer multiples), and every exclusion
  // bucket with its count, its reason and its largest examples. Category
  // rules are checked before name rules in the model, so a protocol that
  // matches several exclusion rules is counted once and the buckets sum
  // to the excluded total.
  function ledgerSection() {
    var L = ledger();
    return el('section', { class: 'ledger', 'aria-label': 'All ' + L.total + ' snapshot protocols, accounted for' },
      el('div', { class: 'cats-head' },
        el('h2', { text: 'All ' + L.total + ' protocols, accounted for' }),
        el('span', { class: 'sub', text: L.ranked + ' ranked + ' + L.token_recorded + ' token on record + ' + L.excluded + ' excluded = ' + L.total })
      ),
      el('div', { class: 'ledger-grid' },
        el('div', { class: 'ledger-card ledger-ranked' },
          el('b', { class: 'num', text: String(L.ranked) }),
          el('span', { text: 'ranked on this board' }),
          el('span', { class: 'sub', text: L.ranked_watchlist + ' watchlist (at least $' + Math.round(DATA.floor_usd / 1e6) + 'M TVL, no token) + ' + L.ranked_early + ' early radar below that floor, each with a costed farm conclusion.' })
        ),
        el('div', { class: 'ledger-card' },
          el('b', { class: 'num', text: String(L.token_recorded) }),
          el('span', { text: 'already record a token' }),
          el('span', { class: 'sub', text: 'Not launch candidates. ' + L.token_with_mcap + ' carry a market cap on record; the ' + L.peer_priced + ' with market cap and TVL both above zero are the ones that price the peer multiples.' })
        ),
        el('div', { class: 'ledger-card' },
          el('b', { class: 'num', text: String(L.excluded) }),
          el('span', { text: 'pre-token, excluded with a reason' }),
          el('span', { class: 'sub', text: 'Products of a token that already trades, exchanges, and versioned pools — counted once each, category rule before name rule:' })
        )
      ),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'ledger-table' },
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: 'Excluded bucket' }),
            el('th', { scope: 'col', text: 'Count' }),
            el('th', { scope: 'col', text: 'Why it is not a launch' }),
            el('th', { scope: 'col', text: 'Largest examples' })
          )),
          el('tbody', null, L.buckets.map(function (b) {
            return el('tr', null,
              el('td', { text: b.label }),
              el('td', { class: 'num', text: String(b.count) }),
              el('td', { class: 'sub', text: b.reason }),
              el('td', { class: 'sub', text: b.examples.join(', ') })
            );
          }))
        )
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
          'The peer multiple is the median market-cap / TVL of the live-token protocols in the same category. When a category has 0–2 live peers, the multiple is shrunk toward the overall live median — the detail view says so, with the sample size, so a thin sample is visible, not hidden. Every row also carries an evidence range: the implied value priced at the lower and the higher of the two estimates the shrinkage mixes, so a wide range means the number itself is uncertain.'
        ),
        el('li', null,
          el('b', { text: 'Farm total is the cost of the plan. ' }),
          'Capital is deployed once and comes back when the position is unwound; gas is the part that is spent. Every row carries a costed conclusion — the evidence range\'s low end per farm dollar and per active hour, cautious launch size per unit of cost, not proceeds — and the Farm first shortlist below turns a budget into a diversified set of plans, ranked by that low end per farm dollar.'
        )
      )
    );
  }

  // Farm first: where a limited budget goes. The rule is stated on the
  // page and applied exactly as stated — rank every row by the low end of
  // its evidence range per farm dollar (cautious efficiency), take the
  // best row in each category so one category's thin sample cannot fill
  // the whole budget, and keep taking while the plan fits what is left.
  // Implied value is the launch's market cap, not what a farmer receives:
  // this ranks where a launch would be biggest per dollar farmed, and the
  // range says how much of that size survives the weaker estimate.
  function farmFirstPicks(budget) {
    var ranked = DATA.rows.slice().sort(function (a, b) {
      return cautiousPerDollar(b) - cautiousPerDollar(a) || a.rank - b.rank;
    });
    var picks = [], spent = 0, categories = {};
    ranked.forEach(function (r) {
      var category = r.category || 'Other';
      if (categories[category]) return;
      var farm = farmTotals(r);
      if (spent + farm.total_usd > budget) return;
      categories[category] = true;
      spent += farm.total_usd;
      picks.push({ row: r, farm: farm, range: evidenceRange(r) });
    });
    return { picks: picks, spent: spent };
  }

  function farmFirst() {
    var budgets = [250, 500, 1000, 2000];
    var result = farmFirstPicks(state.budget);
    var picks = result.picks;
    var capital = picks.reduce(function (n, p) { return n + p.farm.capital_usd; }, 0);
    var gas = picks.reduce(function (n, p) { return n + p.farm.gas_usd; }, 0);
    var active = picks.reduce(function (n, p) { return n + p.farm.active_minutes; }, 0);
    var combined = picks.reduce(function (n, p) { return n + p.row.implied_value_usd; }, 0);
    var combinedLow = picks.reduce(function (n, p) { return n + p.range.low; }, 0);
    var combinedHigh = picks.reduce(function (n, p) { return n + p.range.high; }, 0);
    return el('section', { class: 'planner', 'aria-label': 'Farm first: a budget shortlist' },
      el('div', { class: 'cats-head' },
        el('h2', { text: 'Farm first: where a budget goes' }),
        el('div', { class: 'tabs', role: 'group', 'aria-label': 'Farm budget' },
          budgets.map(function (b) {
            return el('button', {
              type: 'button', 'aria-pressed': state.budget === b ? 'true' : 'false',
              text: '$' + b.toLocaleString('en-US'),
              onclick: function () { state.budget = b; writeHash(); render(); }
            });
          })
        )
      ),
      el('p', { class: 'sub', text: 'Ranked by the low end of each row\'s evidence range per farm dollar, one protocol per category, taken while the plan fits the budget. Implied value is the launch\'s market cap, not what a farmer receives — this is where a launch would be biggest per dollar farmed, sized by the weaker of the two peer estimates.' }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'plan-table' },
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: 'Pick' }),
            el('th', { scope: 'col', text: 'Protocol' }),
            el('th', { scope: 'col', text: 'Farm total' }),
            el('th', { scope: 'col', text: 'Active time' }),
            el('th', { scope: 'col', text: 'Hold' }),
            el('th', { scope: 'col', text: 'Implied value' }),
            el('th', { scope: 'col', text: 'Evidence range' })
          )),
          el('tbody', null, picks.map(function (p, i) {
            return el('tr', { tabindex: '0', onclick: function () { openDetail(p.row.slug); } },
              el('td', { class: 'num', text: String(i + 1) }),
              el('td', null, el('div', { class: 'name' },
                el('b', { text: '#' + p.row.rank + ' ' + p.row.name }),
                el('span', { class: 'sub', text: (p.row.category || 'Other') + ' · ' + p.row.peer_live_count + ' live peer' + (p.row.peer_live_count === 1 ? '' : 's') })
              )),
              el('td', null, el('div', { class: 'farm-cell' },
                el('span', { class: 'num', text: '$' + p.farm.total_usd }),
                el('span', { class: 'sub', text: '$' + p.farm.capital_usd + ' capital + $' + p.farm.gas_usd + ' gas' })
              )),
              el('td', { class: 'num', text: fmtMinutes(p.farm.active_minutes) }),
              el('td', { class: 'num', text: p.farm.hold_days + 'd' }),
              el('td', { class: 'num', text: fmtUsd(p.row.implied_value_usd) }),
              el('td', { class: 'num', text: fmtUsd(p.range.low) + ' – ' + fmtUsd(p.range.high) })
            );
          }))
        )
      ),
      el('div', { class: 'facts plan-facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Spent of $' + state.budget.toLocaleString('en-US') + ' budget' }), el('b', { text: '$' + result.spent + ' · ' + picks.length + ' protocols · ' + picks.length + ' categories' })),
        el('div', { class: 'fact' }, el('span', { text: 'Capital (returns on unwind)' }), el('b', { text: '$' + capital })),
        el('div', { class: 'fact' }, el('span', { text: 'Gas (the part spent)' }), el('b', { text: '$' + gas })),
        el('div', { class: 'fact' }, el('span', { text: 'Active time, all plans' }), el('b', { text: fmtMinutes(active) })),
        el('div', { class: 'fact' }, el('span', { text: 'Combined implied value' }), el('b', { text: fmtUsd(combined) + ' (' + fmtUsd(combinedLow) + ' – ' + fmtUsd(combinedHigh) + ')' }))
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
    var minSelect = el('select', { id: 'min-implied', 'aria-label': 'Minimum implied value' },
      [[0, 'Any size'], [1000000, 'At least $1M'], [10000000, 'At least $10M'], [50000000, 'At least $50M'], [100000000, 'At least $100M']]
        .map(function (o) { return el('option', { value: String(o[0]), text: o[1], selected: o[0] === state.minImplied ? 'selected' : null }); })
    );
    minSelect.addEventListener('change', function () { state.minImplied = Number(minSelect.value) || 0; writeHash(); render(); });
    var farmSelect = el('select', { id: 'max-farm', 'aria-label': 'Maximum farm total' },
      [[0, 'Any farm cost'], [80, 'Farm at most $80'], [120, 'Farm at most $120'], [173, 'Farm at most $173']]
        .map(function (o) { return el('option', { value: String(o[0]), text: o[1], selected: o[0] === state.maxFarm ? 'selected' : null }); })
    );
    farmSelect.addEventListener('change', function () { state.maxFarm = Number(farmSelect.value) || 0; writeHash(); render(); });
    var hideThin = el('input', { type: 'checkbox', id: 'hide-thin', checked: state.hideThin ? 'checked' : null, 'aria-label': 'Hide thin peer samples' });
    hideThin.addEventListener('change', function () { state.hideThin = hideThin.checked; writeHash(); render(); });
    var hideFalling = el('input', { type: 'checkbox', id: 'hide-falling', checked: state.hideFalling ? 'checked' : null, 'aria-label': 'Hide TVL falling 10 percent or more' });
    hideFalling.addEventListener('change', function () { state.hideFalling = hideFalling.checked; writeHash(); render(); });
    var sortSelect = el('select', { id: 'sort-by', 'aria-label': 'Sort the board' },
      [['implied', 'Implied value'], ['low', 'Low end of range (cautious)'], ['eff', 'Low end per farm dollar'], ['effhour', 'Low end per active hour'], ['tvl', 'TVL'], ['growth', '7d growth'], ['farm', 'Farm total']]
        .map(function (o) { return el('option', { value: o[0], text: o[1], selected: o[0] === state.sort ? 'selected' : null }); })
    );
    sortSelect.addEventListener('change', function () { state.sort = sortSelect.value; state.dir = sortSelect.value === 'farm' ? 1 : -1; render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; writeHash(); render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; writeHash(); render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chainSelect),
      el('div', { class: 'field' }, el('label', { for: 'min-implied', text: 'Implied value' }), minSelect),
      el('div', { class: 'field' }, el('label', { for: 'max-farm', text: 'Farm cost' }), farmSelect),
      el('div', { class: 'field' }, el('label', { for: 'sort-by', text: 'Sort by' }), sortSelect),
      el('label', { class: 'check', for: 'wl' }, wl, 'Watchlist only'),
      el('label', { class: 'check', for: 'hide-thin' }, hideThin, 'Hide thin sample'),
      el('label', { class: 'check', for: 'hide-falling' }, hideFalling, 'Hide TVL falling ≥10%'),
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
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.wl = false; state.minImplied = 0; state.maxFarm = 0; state.hideThin = false; state.hideFalling = false; writeHash(); render(); } })
      ));
    }
    var max = list[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var farm = farmTotals(r);
      var range = evidenceRange(r);
      var conclusion = farmConclusion(r);
      var badges = riskBadges(r).slice(0, 3);
      var inCompare = state.compare.indexOf(r.slug) >= 0;
      var nameCell = el('div', { class: 'name' },
        el('span', null, el('b', { text: r.name }), r.watchlist ? el('span', { class: 'badge', text: 'watchlist' }) : null),
        el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }),
        badges.length > 0 ? el('span', { class: 'badges' }, badges.map(function (b) {
          return el('span', { class: 'risk risk-' + b.kind, text: b.label });
        })) : null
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
        el('td', null, el('div', { class: 'implied-cell' },
          el('div', { class: 'implied' },
            el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
            el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
          ),
          el('span', { class: 'sub', text: 'range ' + fmtUsd(range.low) + ' – ' + fmtUsd(range.high) })
        )),
        el('td', null, el('div', { class: 'farm-cell' },
          el('span', { class: 'num', text: '$' + farm.total_usd }),
          el('span', { class: 'sub', text: '$' + farm.capital_usd + ' capital returned + $' + farm.gas_usd + ' gas spent · ' + farm.hold_days + 'd hold · ' + fmtMinutes(farm.active_minutes) + ' active' }),
          el('span', { class: 'sub conclusion', text: 'Conclusion: low end ' + fmtUsd(Math.round(conclusion.lowPerDollar)) + ' per farm $ · ' + fmtUsd(Math.round(conclusion.lowPerHour)) + ' per active hour' })
        )),
        el('td', null, el('div', { class: 'token-cell' },
          el('span', { class: 'status', text: 'no token' }),
          el('button', {
            type: 'button', class: 'compare-btn', 'aria-pressed': inCompare ? 'true' : 'false',
            text: inCompare ? 'Comparing' : 'Compare',
            onclick: function (e) {
              e.stopPropagation();
              if (inCompare) state.compare = state.compare.filter(function (s) { return s !== r.slug; });
              else if (state.compare.length < 3) state.compare = state.compare.concat(r.slug);
              writeHash(); render();
            }
          })
        ))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. The range under each implied value prices the row at the lower and higher of the two peer estimates the model mixes. Farm total is the plan\'s capital (returned on unwind) plus its gas (spent), with the hold and active time; the conclusion under it is the evidence range\'s low end per farm dollar and per active hour — cautious launch size per unit of cost, not proceeds. Select a row for its model, farm plan and full conclusion, or Compare to set up to three rows side by side.' }),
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

  // Up to three rows side by side, on the figures the decision turns on:
  // size, the evidence range and its width, the peer sample behind the
  // multiple, the farm plan's cost and time, and cautious efficiency.
  // The strongest figure in each row is marked, so the trade-off between
  // a bigger launch and a surer one is visible without mental arithmetic.
  function comparePanel() {
    var chosen = state.compare.map(function (slug) {
      return DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    }).filter(Boolean);
    if (chosen.length === 0) return null;
    var metrics = [
      { label: 'Rank', value: function (r) { return '#' + r.rank; }, best: function (r) { return -r.rank; } },
      { label: 'Implied value', value: function (r) { return fmtUsd(r.implied_value_usd); }, best: function (r) { return r.implied_value_usd; } },
      { label: 'Evidence range', value: function (r) { var g = evidenceRange(r); return fmtUsd(g.low) + ' – ' + fmtUsd(g.high); }, best: function (r) { return evidenceRange(r).low; } },
      { label: 'Range width', value: function (r) { return evidenceRange(r).width.toFixed(1) + 'x'; }, best: function (r) { return -evidenceRange(r).width; } },
      { label: 'TVL', value: function (r) { return fmtUsd(r.tvl_usd); }, best: function (r) { return r.tvl_usd; } },
      { label: '7d growth', value: function (r) { return fmtPct(r.change_7d); }, best: function (r) { return r.change_7d === null ? -Infinity : r.change_7d; } },
      { label: 'Age, no token', value: function (r) { return fmtAge(r.age_days); }, best: function (r) { return r.age_days === null ? -Infinity : r.age_days; } },
      { label: 'Peer multiple (live peers)', value: function (r) { return fmtMult(r.peer_multiple) + ' (' + r.peer_live_count + ')'; }, best: function (r) { return r.peer_live_count; } },
      { label: 'Farm total', value: function (r) { var f = farmTotals(r); return '$' + f.total_usd + ' · ' + fmtMinutes(f.active_minutes) + ' · ' + f.hold_days + 'd hold'; }, best: function (r) { return -farmTotals(r).total_usd; } },
      { label: 'Low end per farm dollar', value: function (r) { return fmtUsd(Math.round(cautiousPerDollar(r))); }, best: function (r) { return cautiousPerDollar(r); } },
      { label: 'Low end per active hour', value: function (r) { return fmtUsd(Math.round(farmConclusion(r).lowPerHour)); }, best: function (r) { return farmConclusion(r).lowPerHour; } },
      { label: 'Cautions', value: function (r) { var b = riskBadges(r); return b.length > 0 ? b.map(function (x) { return x.label; }).join('; ') : 'none'; }, best: function (r) { return -riskBadges(r).length; } }
    ];
    return el('section', { class: 'panel compare', 'aria-label': 'Compare protocols' },
      el('div', { class: 'cats-head' },
        el('h2', { text: 'Compare' + (chosen.length < 3 ? ' — add up to ' + (3 - chosen.length) + ' more from the board' : '') }),
        el('button', { type: 'button', class: 'button', text: 'Clear compare', onclick: function () { state.compare = []; writeHash(); render(); } })
      ),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'compare-table' },
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: 'Figure' }),
            chosen.map(function (r) {
              return el('th', { scope: 'col' },
                el('button', { type: 'button', class: 'compare-name', text: r.name, onclick: function () { openDetail(r.slug); } }),
                el('span', { class: 'sub', text: (r.category || 'Other') })
              );
            })
          )),
          el('tbody', null, metrics.map(function (m) {
            var bestValue = Math.max.apply(null, chosen.map(m.best));
            return el('tr', null,
              el('td', { class: 'sub', text: m.label }),
              chosen.map(function (r) {
                return el('td', { class: 'num' + (chosen.length > 1 && m.best(r) === bestValue ? ' best' : ''), text: m.value(r) });
              })
            );
          }))
        )
      ),
      el('p', { class: 'sub', text: 'The strongest figure in each row is marked. Range width is high divided by low: 1.0x would mean both peer estimates agree, and a wide range is the model saying its own number is uncertain.' })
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
      el('p', { class: 'sub', text: 'Evidence range: every row also shows the implied value priced at the lower and the higher of the two estimates the shrinkage mixes — the clamped category median and the overall live median — so the width of the range is the model\'s own disagreement, not an added error bar. A category with no live peer has only the market estimate, so its range is the market-wide interquartile band of live peer ratios (' + fmtMult(DATA.overall_peer_p25) + '–' + fmtMult(DATA.overall_peer_p75) + ', clamped to the model band), the widest on the board. The Farm first shortlist ranks by the low end of the range per farm dollar, one protocol per category.' }),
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
    // How sure is this number? The evidence range, drawn as a bar on a
    // logarithmic scale (ranges run from 1.0x to 20x wide, so a linear bar
    // would crush the narrow ones), with the point estimate marked where
    // the shrinkage puts it between the two estimates.
    var range = evidenceRange(row);
    var logLow = Math.log(Math.max(1, range.low));
    var logHigh = Math.log(Math.max(range.low + 1, range.high));
    var markerPct = Math.round(((Math.log(row.implied_value_usd) - logLow) / (logHigh - logLow)) * 100);
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'How sure is this number?' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'Evidence range' }), el('b', { class: 'num', text: fmtUsd(range.low) + ' – ' + fmtUsd(range.high) })),
        el('div', null, el('span', { text: 'Range width (high / low)' }), el('b', { class: 'num', text: range.width.toFixed(1) + 'x' })),
        el('div', null, el('span', { text: 'Multiple at the low end' }), el('b', { class: 'num', text: fmtMult(range.lowMult) })),
        el('div', null, el('span', { text: 'Multiple used' }), el('b', { class: 'num', text: fmtMult(row.peer_multiple) })),
        el('div', null, el('span', { text: 'Multiple at the high end' }), el('b', { class: 'num', text: fmtMult(range.highMult) })),
        el('div', null, el('span', { text: 'Low end per farm dollar' }), el('b', { class: 'num', text: fmtUsd(Math.round(cautiousPerDollar(row))) }))
      ),
      el('div', { class: 'range-bar', 'aria-hidden': 'true' },
        el('i', { class: 'range-fill' }),
        el('i', { class: 'range-marker', style: 'left:' + Math.min(98, Math.max(0, markerPct)) + '%' })
      ),
      el('div', { class: 'range-labels' },
        el('span', { class: 'num', text: fmtUsd(range.low) }),
        el('span', { class: 'num', text: 'estimate ' + fmtUsd(row.implied_value_usd) }),
        el('span', { class: 'num', text: fmtUsd(range.high) })
      ),
      el('p', { class: 'sub', text: 'The range prices this row at the two estimates the shrinkage mixes: ' + range.basis + '. The marker is the point estimate, on a logarithmic scale. ' +
        (range.width >= 4
          ? 'A range this wide means the category\'s own evidence and the market-wide evidence disagree sharply — the rank is real, but the size is not settled.'
          : range.width >= 2
            ? 'The two estimates disagree by more than two to one, so read the implied value as an order of magnitude, not a figure.'
            : 'The two estimates broadly agree, so this row\'s size rests on deeper peer evidence than most of the board.') })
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
    var conclusion = farmConclusion(row);
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan and conclusion' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'Capital deployed (returned on unwind)' }), el('b', { class: 'num', text: '$' + farm.capital_usd })),
        el('div', null, el('span', { text: 'Gas and fees, all steps (spent)' }), el('b', { class: 'num', text: '$' + farm.gas_usd })),
        el('div', null, el('span', { text: 'Total out of pocket' }), el('b', { class: 'num', text: '$' + farm.total_usd })),
        el('div', null, el('span', { text: 'Active time' }), el('b', { class: 'num', text: fmtMinutes(farm.active_minutes) })),
        el('div', null, el('span', { text: 'Hold' }), el('b', { class: 'num', text: farm.hold_days + ' days' })),
        el('div', null, el('span', { text: 'Cautious launch size (range low end)' }), el('b', { class: 'num', text: fmtUsd(conclusion.range.low) })),
        el('div', null, el('span', { text: 'Low end per farm dollar' }), el('b', { class: 'num', text: fmtUsd(Math.round(conclusion.lowPerDollar)) })),
        el('div', null, el('span', { text: 'Low end per active hour' }), el('b', { class: 'num', text: fmtUsd(Math.round(conclusion.lowPerHour)) }))
      ),
      el('p', { class: 'sub conclusion-verdict', text: 'Conclusion: ' + conclusion.verdict }),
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
    shell.appendChild(ledgerSection());
    shell.appendChild(howToRead());
    shell.appendChild(farmFirst());
    shell.appendChild(categorySummary());
    shell.appendChild(spotlight());
    shell.appendChild(topChart());
    shell.appendChild(controls());
    if (state.tab === 'pre-token') {
      shell.appendChild(farmSummary());
      var compare = comparePanel();
      if (compare) shell.appendChild(compare);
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
