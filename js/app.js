/* Mohalla: app wiring (controls, charts, stories, touch). */
(function () {
  'use strict';
  const M = window.Mohalla;
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));

  // ---------- policy controls ----------
  const SLIDERS = [
    { k: 'intakeGrowth', label: 'Enrolment growth', min: 0, max: 12, step: 1, fmt: v => v + '% a year',
      why: 'How fast the university admits more students.' },
    { k: 'hostelShare', label: 'Students in campus hostels', min: 0, max: 90, step: 5, fmt: v => v + '%',
      why: 'Everyone else needs a bed in the mohalla.' },
    { k: 'rentControl', label: 'Rent control on PG beds', min: 0, max: 100, step: 10, fmt: v => v === 0 ? 'none' : v + '%',
      why: 'How much of a shortage landlords are not allowed to pass on.' },
    { k: 'zoning', label: 'Protection for family housing', min: 0, max: 90, step: 10, fmt: v => v === 0 ? 'none' : v + '%',
      why: 'Zoning and enforcement that slow conversions to PGs.' },
    { k: 'floorCap', label: 'Height limit', min: 2, max: 6, step: 1, fmt: v => v + ' storeys',
      why: 'Higher caps let buildings add floors instead of pushing out families.' },
  ];
  const PRESETS = [
    { name: 'Default', p: {} },
    { name: 'Hostels first', p: { hostelShare: 75, intakeGrowth: 4 } },
    { name: 'Admissions boom', p: { intakeGrowth: 10, hostelShare: 20 } },
    { name: 'Metro arrives', p: { metro: true } },
    { name: 'Rent control', p: { rentControl: 80 } },
    { name: 'Protect families', p: { zoning: 70, floorCap: 5 } },
  ];
  const SHORT = { intakeGrowth: 'ig', hostelShare: 'hs', rentControl: 'rc', zoning: 'z', floorCap: 'fc', metro: 'm', coaching: 'c' };

  let policy = Object.assign({}, M.DEFAULT_POLICY);
  let seed = randomSeed();
  // read state from URL
  const q = new URLSearchParams(location.search);
  if (q.get('s')) seed = q.get('s').slice(0, 24);
  for (const [k, s] of Object.entries(SHORT)) {
    if (q.has(s)) {
      const v = q.get(s);
      policy[k] = (k === 'metro' || k === 'coaching') ? v === '1' : Math.max(0, Math.min(100, Number(v) || 0));
    }
  }

  function randomSeed() {
    const a = ['ber', 'kamla', 'gali', 'chowk', 'mandi', 'kothi', 'nagar', 'vihar', 'puri', 'bagh', 'ganj', 'pur'];
    return a[Math.floor(Math.random() * a.length)] + '-' + Math.floor(Math.random() * 9000 + 1000);
  }

  // ---------- world + renderer ----------
  const canvas = $('#view');
  const R = new window.MohallaRenderer(canvas);
  let W, playing = false, speedIdx = 1, acc = 0, lastEventSeen = 0, endShown = false;
  const SPEEDS = [1, 2, 4, 8];

  function newWorld(keepSeed) {
    if (!keepSeed) seed = randomSeed();
    W = M.createWorld(seed, policy);
    R.setWorld(W); R.selected = null; R.fit();
    lastEventSeen = 0; endShown = false;
    $('#plotcard').classList.add('hidden');
    $('#ticker').innerHTML = '';
    updateUI(true);
    syncURL();
  }

  function syncURL() {
    const p = new URLSearchParams();
    p.set('s', seed);
    for (const [k, s] of Object.entries(SHORT)) p.set(s, typeof policy[k] === 'boolean' ? (policy[k] ? 1 : 0) : policy[k]);
    history.replaceState(null, '', location.pathname + '?' + p.toString());
  }

  // ---------- build policy panel ----------
  const sl = $('#sliders');
  SLIDERS.forEach(s => {
    const d = document.createElement('div'); d.className = 'slider';
    d.innerHTML = `<div class="top"><b>${s.label}</b><span class="val" id="v-${s.k}"></span></div>
      <input type="range" id="r-${s.k}" min="${s.min}" max="${s.max}" step="${s.step}" aria-label="${s.label}">
      <div class="why">${s.why}</div>`;
    sl.appendChild(d);
    const inp = d.querySelector('input');
    inp.value = policy[s.k];
    inp.addEventListener('input', () => { policy[s.k] = Number(inp.value); applyPolicy(); });
  });
  $('#metro').checked = policy.metro; $('#coaching').checked = policy.coaching;
  $('#metro').addEventListener('change', e => { policy.metro = e.target.checked; applyPolicy(); });
  $('#coaching').addEventListener('change', e => { policy.coaching = e.target.checked; applyPolicy(); });

  const pr = $('#presets');
  PRESETS.forEach(p => {
    const b = document.createElement('button'); b.textContent = p.name;
    b.addEventListener('click', () => {
      policy = Object.assign({}, M.DEFAULT_POLICY, p.p);
      refreshPolicyControls();
      $$('#presets button').forEach(x => x.classList.toggle('on', x === b));
      newWorld(true); play(true);
      toast(`${p.name}: same neighbourhood, new rules. Playing from 2026.`);
    });
    pr.appendChild(b);
  });

  function refreshPolicyControls() {
    SLIDERS.forEach(s => { $('#r-' + s.k).value = policy[s.k]; $('#v-' + s.k).textContent = s.fmt(policy[s.k]); });
    $('#metro').checked = policy.metro; $('#coaching').checked = policy.coaching;
  }
  function applyPolicy() {
    refreshPolicyControls();
    if (W) { W.policy = Object.assign({}, policy); R.dirty = true; }
    $$('#presets button').forEach(x => x.classList.remove('on'));
    syncURL();
  }
  refreshPolicyControls();

  // ---------- tabs, lenses ----------
  $$('.tabs button').forEach(b => b.addEventListener('click', () => {
    $$('.tabs button').forEach(x => x.classList.toggle('on', x === b));
    $$('.tab').forEach(t => t.classList.toggle('on', t.id === 'tab-' + b.dataset.tab));
    if (b.dataset.tab === 'numbers') drawCharts();
    if (b.dataset.tab === 'stories') renderFeed();
  }));
  $$('.lenses button[data-lens]').forEach(b => b.addEventListener('click', () => {
    $$('.lenses button[data-lens]').forEach(x => x.classList.toggle('on', x === b));
    R.lens = b.dataset.lens; R.dirty = true; renderLegend();
  }));
  $('#night').addEventListener('click', () => { R.night = !R.night; $('#night').classList.toggle('on', R.night); R.dirty = true; });

  function renderLegend() {
    const L = $('#legend'), C = window.MohallaColors;
    let h = '';
    if (R.lens === 'use') h = `<span><i style="background:#e9cf98"></i>owner lives here</span><span><i style="background:#c9a86a"></i>rented to families</span><span><i style="background:${C.USE_COL.pg}"></i>PG</span><span><i style="background:${C.USE_COL.coaching}"></i>coaching</span>`;
    else if (R.lens === 'rent') h = `<span>cheap</span><i class="grad" style="background:linear-gradient(90deg,${[0, .2, .4, .6, .8, 1].map(C.ramp).join(',')})"></i><span>dear</span><span style="color:#777">· what a bed here would fetch now</span>`;
    else if (R.lens === 'people') h = `<span><i style="background:#e0a030"></i>families</span><i class="grad" style="background:linear-gradient(90deg,#e0a030,#2f7fbf)"></i><span><i style="background:#2f7fbf"></i>students</span>`;
    L.innerHTML = h; L.classList.toggle('show', !!h);
  }

  // ---------- play controls ----------
  function play(on) {
    playing = on === undefined ? !playing : on;
    if (W && W.t >= M.QUARTERS && playing) { newWorld(true); }
    $('#play').textContent = playing ? '❚❚' : '▶';
    $('#play').setAttribute('aria-label', playing ? 'Pause' : 'Play');
  }
  $('#play').addEventListener('click', () => play());
  $('#stepBtn').addEventListener('click', () => { play(false); tick(); });
  $('#speed').addEventListener('click', () => { speedIdx = (speedIdx + 1) % SPEEDS.length; $('#speed').textContent = SPEEDS[speedIdx] + '×'; });
  $('#restart').addEventListener('click', () => { newWorld(false); play(false); toast('A new neighbourhood: ' + seed); });
  document.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') return;
    if (e.code === 'Space') { e.preventDefault(); play(); }
    if (e.key === 'n') { R.night = !R.night; $('#night').classList.toggle('on', R.night); R.dirty = true; }
    if (e.key === 'Escape') { $('#plotcard').classList.add('hidden'); R.selected = null; R.dirty = true; }
  });

  function tick() {
    if (!W || W.t >= M.QUARTERS) return;
    M.step(W);
    R.dirty = true;
    updateUI();
    if (W.t >= M.QUARTERS) { play(false); setTimeout(showEnd, 600); }
  }

  // ---------- UI updates ----------
  function updateUI(full) {
    const s = W.series[W.series.length - 1];
    $('#date').textContent = M.quarterLabel(W.t);
    $('#progress').style.width = (100 * W.t / M.QUARTERS) + '%';
    // ticker
    const fresh = W.events.slice(lastEventSeen);
    lastEventSeen = W.events.length;
    const notable = fresh.filter(e => ['big', 'coaching', 'cafe', 'revert'].includes(e.kind) || (e.kind === 'pg' && Math.random() < 0.6));
    notable.slice(-2).forEach(pushTicker);
    const flashOn = fresh.filter(e => e.x != null).pop();
    if (flashOn) R.flash = { t: W.T(flashOn.x, flashOn.y), life: 1 };
    renderKPIs(s);
    if ($('#tab-numbers').classList.contains('on')) drawCharts();
    if ($('#tab-stories').classList.contains('on') && (full || fresh.length)) renderFeed();
    if (R.selected) showPlot(R.selected, true);
  }

  function pushTicker(e) {
    const tk = $('#ticker');
    const d = document.createElement('div'); d.className = 'item ' + e.kind;
    d.innerHTML = `<small>${e.label}</small>${escapeHTML(e.text)}`;
    tk.prepend(d);
    while (tk.children.length > 3) tk.lastChild.remove();
    setTimeout(() => { d.style.transition = 'opacity .8s'; d.style.opacity = '0'; setTimeout(() => d.remove(), 800); }, 6500);
  }

  function renderKPIs(s) {
    const rent = s.bedRent, x = s.rentIndex;
    const kp = [
      { n: M.fmtINR(rent), l: 'a PG bed near the gate, per month', hot: x > 1.3 },
      { n: '×' + x.toFixed(2), l: 'bed rent since 2026', hot: x > 1.3 },
      { n: s.displaced, l: 'tenant families moved out', hot: s.displaced > 20 },
      { n: Math.round(s.familiesShare * 100) + '%', l: 'of 2026 households still here', hot: s.familiesShare < 0.85 },
      { n: s.pg, l: 'PGs, with ' + s.beds + ' beds' },
      { n: s.unmet, l: 'students still looking for a bed', hot: s.unmet > 60 },
    ];
    $('#kpis').innerHTML = kp.map(k => `<div class="tile ${k.hot ? 'hot' : ''}"><div class="n">${k.n}</div><div class="l">${k.l}</div></div>`).join('');
    const sh = s.shops, s0 = W.series[0].shops, C = window.MohallaColors;
    $('#shops').innerHTML = Object.keys(M.SHOP_LABEL).map(k => {
      const d = sh[k] - s0[k];
      return `<div><span><i style="background:${C.SHOP_COL[k]}"></i>${M.SHOP_LABEL[k]}</span><span><b>${sh[k]}</b><span class="d ${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${d > 0 ? '+' + d : d < 0 ? d : ''}</span></span></div>`;
    }).join('');
  }

  // ---------- charts ----------
  function prep(cv) {
    const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = Number(cv.getAttribute('height'));
    if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.height = h + 'px'; }
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    return { g, w, h };
  }
  function axes(g, w, h, maxY, fmt) {
    g.strokeStyle = '#eee5d6'; g.fillStyle = '#8a8170'; g.font = '10px Inter, sans-serif'; g.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = 10 + (h - 30) * i / 4;
      g.beginPath(); g.moveTo(36, y); g.lineTo(w - 8, y); g.stroke();
      g.fillText(fmt(maxY * (1 - i / 4)), 2, y + 3);
    }
    for (let yr = 0; yr <= 20; yr += 5) {
      const x = 36 + (w - 44) * yr / 20;
      g.fillText(String(2026 + yr), Math.min(w - 30, x - 12), h - 6);
    }
  }
  function line(g, w, h, vals, maxY, col, width) {
    g.strokeStyle = col; g.lineWidth = width || 2.2; g.lineJoin = 'round'; g.beginPath();
    vals.forEach((v, i) => { const x = 36 + (w - 44) * i / M.QUARTERS, y = 10 + (h - 30) * (1 - v / maxY); i ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.stroke();
  }
  function drawCharts() {
    const S = W.series;
    { const { g, w, h } = prep($('#chartRent'));
      const a = S.map(s => s.rentIndex), b = S.map(s => s.familyRentIndex);
      const mx = Math.max(2, ...a, ...b) * 1.1;
      axes(g, w, h, mx, v => '×' + v.toFixed(1));
      const y1 = 10 + (h - 30) * (1 - 1 / mx);
      g.strokeStyle = '#cfc3ad'; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(36, y1); g.lineTo(w - 8, y1); g.stroke(); g.setLineDash([]);
      line(g, w, h, b, mx, '#e0a030'); line(g, w, h, a, mx, '#c2513c');
    }
    { const { g, w, h } = prep($('#chartPeople'));
      const a = S.map(s => s.familiesShare * 100);
      const b = S.map(s => 100 * s.beds / Math.max(1, s.beds + s.unmet));
      axes(g, w, h, 120, v => Math.round(v) + '%');
      line(g, w, h, a, 120, '#e0a030'); line(g, w, h, b, 120, '#2f7fbf');
    }
    { const { g, w, h } = prep($('#chartUse'));
      const tot = S[0].homes + S[0].pg + S[0].coaching;
      const bw = (w - 44) / (M.QUARTERS + 1);
      g.fillStyle = '#8a8170'; g.font = '10px Inter, sans-serif';
      for (let yr = 0; yr <= 20; yr += 5) g.fillText(String(2026 + yr), Math.min(w - 30, 36 + (w - 44) * yr / 20 - 12), h - 6);
      S.forEach((s, i) => {
        const x = 36 + i * bw; let y = h - 20; const H = h - 30;
        [[s.homes, '#e7c98e'], [s.pg, '#2f9e8f'], [s.coaching, '#d9534f']].forEach(([v, c]) => {
          const hh = H * v / tot; g.fillStyle = c; g.fillRect(x, y - hh, Math.max(1, bw - 0.6), hh); y -= hh;
        });
      });
      g.fillText('100%', 4, 14); g.fillText('0', 18, h - 20);
    }
  }

  // ---------- stories ----------
  let feedFilter = 'all';
  const FILTERS = [['all', 'All'], ['pg', 'New PGs'], ['shop', 'Shops'], ['coaching', 'Coaching'], ['big', 'Milestones'], ['build', 'Building']];
  $('#filters').innerHTML = FILTERS.map(([k, l]) => `<button data-f="${k}" class="${k === 'all' ? 'on' : ''}">${l}</button>`).join('');
  $$('#filters button').forEach(b => b.addEventListener('click', () => {
    feedFilter = b.dataset.f; $$('#filters button').forEach(x => x.classList.toggle('on', x === b)); renderFeed();
  }));
  function renderFeed() {
    const match = (e) => feedFilter === 'all' || e.kind === feedFilter || (feedFilter === 'shop' && ['shop', 'cafe', 'close'].includes(e.kind)) || (feedFilter === 'build' && ['build', 'squeeze', 'revert'].includes(e.kind));
    const ev = W.events.filter(match).slice(-250).reverse();
    $('#feed').innerHTML = ev.length ? ev.map((e, i) => `<li class="${e.kind}" data-x="${e.x}" data-y="${e.y}"><small>${e.label}</small>${escapeHTML(e.text)}</li>`).join('')
      : '<li style="cursor:default;color:#8a8170">Nothing yet. Press play.</li>';
    $$('#feed li[data-x]').forEach(li => li.addEventListener('click', () => {
      if (li.dataset.x === 'null') return;
      const t = W.T(Number(li.dataset.x), Number(li.dataset.y));
      if (t) { focusTile(t); showPlot(t); }
    }));
  }
  function focusTile(t) {
    const [px, py] = [(t.x - t.y) * 32, (t.x + t.y + 1) * 16];
    R.cam.x = px; R.cam.y = py - 20; R.cam.z = Math.max(R.cam.z, 1.4);
    R.selected = t; R.dirty = true;
  }

  // ---------- plot card ----------
  function showPlot(t, quiet) {
    const card = $('#plotcard');
    if (!t || t.kind !== 'plot') {
      const desc = { road: 'The main road. Autos, e-rickshaws and everyone walking to class.', lane: 'A gali. Too narrow for cars, wide enough for a scooter and a vegetable cart.',
        campus: 'The university campus.', gate: 'The campus gate, where the day starts for thousands of students.', park: 'A neighbourhood park. Morning walkers, evening cricket.',
        temple: 'The old village temple, older than the university.' };
      if (t && desc[t.kind]) {
        card.innerHTML = `<button class="x" aria-label="Close">×</button><h3>${t.kind === 'gate' ? 'Main gate' : t.kind[0].toUpperCase() + t.kind.slice(1)}</h3><div class="sub">${desc[t.kind]}</div>`;
        card.classList.remove('hidden'); card.querySelector('.x').onclick = closePlot;
      } else closePlot();
      return;
    }
    const C = window.MohallaColors;
    const title = t.use === 'pg' ? t.name : t.use === 'coaching' ? t.coachName : `The ${t.owner} house`;
    const now = t.use === 'pg' ? 'Paying-guest house for students' : t.use === 'coaching' ? 'Coaching institute' :
      (t.ownerHome ? `${t.ownerFirst} ${t.owner}'s family lives here` : 'Rented out to families; the owners live elsewhere');
    const m = 0.55 + 0.6 * t.access;
    const facts = [
      ['Storeys', t.floors],
      t.use === 'pg' ? ['Beds', t.beds] : t.use === 'home' ? ['Households', (t.ownerHome ? 1 : 0) + t.tenants] : ['Classrooms', t.floors * 2],
      ['A bed here would fetch', M.fmtINR(W.bedRent * m) + '/mo'],
      ['Walk to the gate', Math.round((Math.abs(t.x - W.gate.x) + Math.abs(t.y - W.gate.y)) * 1.5 + 1) + ' min'],
    ];
    const sign = t.ground ? `<span class="sign" style="background:${C.SHOP_COL[t.ground]}">${escapeHTML(t.groundName)} · ${M.SHOP_HI[t.ground]}</span>` : '';
    const hist = t.hist.map(h => `<li><b>${h.y}</b>${escapeHTML(h.text)}</li>`).reverse().join('');
    card.innerHTML = `<button class="x" aria-label="Close">×</button>
      <h3>${escapeHTML(title)}</h3><div class="sub">Plot ${t.plotNo} · ${now}${t.village ? ' · old village core' : ''}</div>
      ${sign}
      <div class="facts">${facts.map(f => `<div>${f[0]}<b>${f[1]}</b></div>`).join('')}</div>
      <ol class="timeline">${hist}</ol>`;
    card.classList.remove('hidden');
    card.querySelector('.x').onclick = closePlot;
    if (!quiet) { R.selected = t; R.dirty = true; }
  }
  function closePlot() { $('#plotcard').classList.add('hidden'); R.selected = null; R.dirty = true; }

  // ---------- end card ----------
  function showEnd() {
    if (endShown) return; endShown = true;
    const s = M.summary(W), last = W.series[W.series.length - 1];
    const cafes = s.shops.cafe, xerox = s.shops.xerox, kirana = s.shops.kirana, k0 = W.series[0].shops.kirana;
    const verdict = s.rentX > 2 ? 'The mohalla became a student town, and an expensive one.'
      : s.rentX < 0.95 ? 'Supply caught up. Rents fell, and some PGs went back to families.'
      : s.pgTo > s.pgFrom * 2.5 ? 'Students arrived in large numbers, and landlords kept pace.'
      : 'The mohalla changed, but slowly. Most of it would still recognise itself.';
    $('#endBody').innerHTML = `
      <p><b>${verdict}</b></p>
      <div class="big3">
        <div><b>×${s.rentX.toFixed(1)}</b><span>PG bed rent, in 2026 rupees (${M.fmtINR(last.bedRent)} a month)</span></div>
        <div><b>${s.displaced}</b><span>tenant families moved out; ${s.ownersLeft} owner families left too</span></div>
        <div><b>${s.pgFrom} → ${s.pgTo}</b><span>PGs, holding ${s.bedsTo} beds</span></div>
      </div>
      <p>General stores went from ${k0} to ${kirana}. There are ${xerox} photostat shops, ${s.coaching} coaching building${s.coaching === 1 ? '' : 's'}${cafes ? ` and ${cafes} upmarket café${cafes > 1 ? 's' : ''}` : ''}. Buildings added ${s.floorsAdded} floors between them.
      ${s.unmet > 50 ? `Even so, about ${s.unmet} students still can't find a bed here.` : 'Almost every student who wanted a bed here found one.'}</p>
      <p class="note">Try the same neighbourhood with different rules, or tap buildings to read what happened to them.</p>`;
    $('#endcard').classList.remove('hidden');
  }
  $('#closeEnd').addEventListener('click', () => $('#endcard').classList.add('hidden'));
  $('#again').addEventListener('click', () => {
    $('#endcard').classList.add('hidden'); newWorld(true);
    document.querySelector('.tabs button[data-tab="policy"]').click();
    toast('Same neighbourhood from 2026. Change a rule, then press play.');
  });
  $('#fresh').addEventListener('click', () => { $('#endcard').classList.add('hidden'); newWorld(false); play(true); });
  $('#share').addEventListener('click', async () => {
    syncURL();
    try { await navigator.clipboard.writeText(location.href); toast('Link copied. It opens the same neighbourhood with the same rules.'); }
    catch (e) { prompt('Copy this link', location.href); }
  });

  // ---------- CSV ----------
  $('#csv').addEventListener('click', () => {
    const cols = ['label', 'students', 'bedRent', 'floorRent', 'rentIndex', 'families', 'familiesShare', 'pg', 'beds', 'coaching', 'homes', 'displaced', 'unmet', 'floors'];
    const shopKeys = Object.keys(M.SHOP_LABEL);
    let out = cols.concat(shopKeys.map(k => 'shops_' + k)).join(',') + '\n';
    W.series.forEach(s => { out += cols.map(c => typeof s[c] === 'number' ? +s[c].toFixed(4) : s[c]).concat(shopKeys.map(k => s.shops[k])).join(',') + '\n'; });
    out += '\n"quarter","event"\n' + W.events.map(e => `"${e.label}","${e.text.replace(/"/g, '""')}"`).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([out], { type: 'text/csv' }));
    a.download = `mohalla-${seed}.csv`; a.click();
  });

  // ---------- pointer: pan, pinch, tap ----------
  const pts = new Map(); let pinch = null, moved = 0, downAt = null;
  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved = 0; downAt = { x: e.clientX, y: e.clientY };
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: R.cam.z };
    }
    $('#hint').classList.add('gone');
  });
  canvas.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return;
    const p = pts.get(e.pointerId), dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (pts.size === 1) { R.cam.x -= dx / R.cam.z; R.cam.y -= dy / R.cam.z; moved += Math.abs(dx) + Math.abs(dy); }
    else if (pts.size === 2 && pinch) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, pinch.z * d / pinch.d / R.cam.z);
      moved += 10;
    }
  });
  const up = e => {
    if (pts.size === 1 && moved < 8 && downAt) {
      const r = canvas.getBoundingClientRect();
      const t = R.pickTile(downAt.x - r.left, downAt.y - r.top);
      showPlot(t);
    }
    pts.delete(e.pointerId); if (pts.size < 2) pinch = null;
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0015));
  }, { passive: false });
  canvas.addEventListener('dblclick', e => { const r = canvas.getBoundingClientRect(); zoomAt(e.clientX - r.left, e.clientY - r.top, 1.6); });
  function zoomAt(sx, sy, f) {
    const r = canvas.getBoundingClientRect();
    const sxx = sx - (pinch ? r.left : 0), syy = sy - (pinch ? r.top : 0);
    const [wx, wy] = R.toWorld(sxx, syy);
    R.cam.z = Math.max(0.3, Math.min(5, R.cam.z * f));
    const [wx2, wy2] = R.toWorld(sxx, syy);
    R.cam.x += wx - wx2; R.cam.y += wy - wy2;
  }
  window.addEventListener('resize', () => { R.fit(); drawChartsIfOpen(); });
  function drawChartsIfOpen() { if ($('#tab-numbers').classList.contains('on')) drawCharts(); }

  // ---------- helpers ----------
  function escapeHTML(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }
  let toastT;
  function toast(msg) {
    let el = document.querySelector('.toast'); if (!el) { el = document.createElement('div'); el.className = 'toast'; document.body.appendChild(el); }
    el.textContent = msg; el.style.display = 'block'; clearTimeout(toastT); toastT = setTimeout(() => el.style.display = 'none', 3200);
  }

  // ---------- loop ----------
  let last = performance.now();
  function loop(now) {
    const dt = Math.min(4, (now - last) / 16.67); last = now;
    if (playing) {
      acc += dt * SPEEDS[speedIdx] / 50; // ~1.2 quarters a second at 1×
      while (acc >= 1) { acc -= 1; tick(); if (!playing) break; }
    }
    R.frame(dt);
    requestAnimationFrame(loop);
  }

  newWorld(true);
  renderLegend();
  requestAnimationFrame(loop);
  setTimeout(() => $('#hint').classList.add('gone'), 9000);
  window.__mohalla = { get world() { return W; }, R, play, tick };

  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
