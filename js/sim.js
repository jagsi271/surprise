/* Mohalla: simulation core.
   Pure logic, no DOM. Works in the browser (window.Mohalla) and in Node (module.exports).
   A toy model: every number here is illustrative, not calibrated to any real place. */
(function (root) {
  'use strict';

  // ---------- seeded randomness ----------
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hashSeed(s) {
    let h = 2166136261;
    for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  // ---------- names ----------
  const SURNAMES = ['Sharma', 'Yadav', 'Chauhan', 'Gupta', 'Singh', 'Verma', 'Rawat', 'Tomar',
    'Malik', 'Dahiya', 'Sehgal', 'Arora', 'Bansal', 'Jain', 'Kumar', 'Saini', 'Bhati', 'Negi',
    'Mehra', 'Kapoor', 'Agarwal', 'Rana', 'Lohia', 'Chaudhary', 'Mittal', 'Khanna', 'Thakur',
    'Bisht', 'Pandey', 'Mishra', 'Tiwari', 'Ansari', 'Qureshi', 'Paswan', 'Kashyap', 'Solanki',
    'Dhillon', 'Gill', 'Sethi', 'Bhatia', 'Ahuja', 'Dagar', 'Phogat', 'Sangwan', 'Lamba'];
  const FIRST = ['Ramesh', 'Suresh', 'Sunita', 'Kamla', 'Rajbir', 'Om Prakash', 'Satbir', 'Pushpa',
    'Mahesh', 'Rekha', 'Jagdish', 'Usha', 'Dharam', 'Sushila', 'Naresh', 'Savitri', 'Krishan',
    'Bimla', 'Anil', 'Santosh', 'Mohd. Iqbal', 'Shabana', 'Harpal', 'Gurmeet'];
  const PG_PRE = ['Shree', 'Sai', 'Maa Durga', 'Royal', 'Comfort', 'Krishna', 'Balaji', 'Galaxy',
    'Sunshine', 'Om', 'Happy Home', 'Green View', 'Sky', 'Shivam', 'Ganpati', 'New Delhi', 'Elite',
    'Golden', 'Prince', 'Jai Mata Di', 'Sapphire', 'Silver Oak', 'Nest', 'Home Away'];
  const PG_SUF = ['PG', 'PG', 'PG', 'Residency', 'Boys PG', 'Girls PG', 'PG for Girls', 'PG for Boys',
    'Hostel', 'Rooms', 'Living'];
  const SHOP_FMT = {
    kirana: ['{s} General Store', '{s} Kirana', 'Jai Ambe Provision', 'New {s} Store', '{s} Departmental'],
    xerox: ['{s} Photostat', '{s} Xerox & Lamination', 'Print Point', 'Om Photostat', 'Speed Xerox', 'Notes & Xerox'],
    eatery: ['{s} Dhaba', 'Paratha Corner', 'Maggi Point', 'Momos Hut', '{s} Bhojnalaya', 'Rolls & Momos', 'Thali House'],
    chai: ['{s} Tea Stall', 'Chai Point', 'Tapri', 'Kulhad Chai', 'Chai Adda', 'Bun Maska Stall'],
    books: ['{s} Book Depot', 'Guide Books', 'Old & New Books', 'Exam Books Corner'],
    tiffin: ['{s} Tiffin Service', 'Ghar Ka Khana', 'Maa Ki Rasoi Tiffin'],
    cafe: ['Third Wave Coffee House', 'The Reading Room Cafe', 'Brew & Books', 'Cafe Lumos', 'The Terrace Cafe', 'Bean There'],
    laundry: ['{s} Laundry', 'Press Wala', 'Quick Wash'],
  };
  const COACH_FMT = ['{s} Classes', 'Lakshya IAS Academy', 'Vidya Coaching Centre', 'Pinnacle Tutorials',
    'Udaan Academy', 'Excel NET/JRF Classes', 'Disha Coaching', 'Target Classes', 'Sankalp Academy'];

  const SHOP_LABEL = {
    kirana: 'General store', xerox: 'Photostat shop', eatery: 'Cheap eatery', chai: 'Tea stall',
    books: 'Bookshop', tiffin: 'Tiffin service', cafe: 'Upmarket café', laundry: 'Laundry'
  };
  const SHOP_HI = { kirana: 'किराना', xerox: 'फ़ोटोस्टेट', eatery: 'ढाबा', chai: 'चाय', books: 'किताबें',
    tiffin: 'टिफ़िन', cafe: 'कैफ़े', laundry: 'धुलाई' };

  // ---------- default policy ----------
  const DEFAULT_POLICY = {
    intakeGrowth: 6,   // % per year growth in enrolment
    hostelShare: 35,   // % of students housed on campus
    rentControl: 0,    // 0..100 strength
    zoning: 10,        // 0..100 protection of family housing
    floorCap: 4,       // max storeys allowed
    metro: false,      // metro station opens (in year metroYear)
    coaching: true,    // coaching economy present
  };

  const START_YEAR = 2026;
  const QUARTERS = 80; // 20 years
  const N = 26;

  function fmtINR(n) {
    n = Math.round(n);
    const s = String(n);
    if (s.length <= 3) return '₹' + s;
    const last3 = s.slice(-3);
    const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    return '₹' + rest + ',' + last3;
  }

  function quarterLabel(t) {
    const y = START_YEAR + Math.floor(t / 4);
    return y + ' Q' + ((t % 4) + 1);
  }

  // ---------- world generation ----------
  function createWorld(seed, policy) {
    const rng = mulberry32(hashSeed(seed));
    const pick = (arr) => arr[Math.floor(rng() * arr.length)];
    const P = Object.assign({}, DEFAULT_POLICY, policy || {});
    const tiles = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) tiles.push({ x, y, kind: 'plot' });
    const T = (x, y) => (x >= 0 && y >= 0 && x < N && y < N) ? tiles[y * N + x] : null;

    // arterial road (horizontal) and a cross road (vertical)
    const artY = 9 + Math.floor(rng() * 3);
    const crossX = 13 + Math.floor(rng() * 3);
    for (let x = 0; x < N; x++) T(x, artY).kind = 'road';
    for (let y = 0; y < N; y++) T(crossX, y).kind = 'road';
    // lanes (galis)
    const laneXs = [], laneYs = [];
    for (let x = 3 + Math.floor(rng() * 2); x < N; x += 4 + Math.floor(rng() * 2)) if (Math.abs(x - crossX) > 1) laneXs.push(x);
    for (let y = 2 + Math.floor(rng() * 2); y < N; y += 4 + Math.floor(rng() * 2)) if (Math.abs(y - artY) > 1) laneYs.push(y);
    laneXs.forEach(x => { for (let y = 0; y < N; y++) if (T(x, y).kind === 'plot') T(x, y).kind = 'lane'; });
    laneYs.forEach(y => { for (let x = 0; x < N; x++) if (T(x, y).kind === 'plot') T(x, y).kind = 'lane'; });

    // campus: a big block north of the arterial, west of the cross road
    const cw = 8, ch = Math.min(artY - 1, 8);
    const cx0 = Math.max(0, crossX - cw - 1 - Math.floor(rng() * 2)), cy0 = artY - ch;
    for (let y = cy0; y < artY; y++) for (let x = cx0; x < cx0 + cw; x++) {
      const t = T(x, y); if (t && x < crossX) t.kind = 'campus';
    }
    const gate = { x: cx0 + Math.floor(cw / 2), y: artY - 1 };
    T(gate.x, gate.y).kind = 'gate';
    // campus interior: buildings and lawns
    for (let y = cy0; y < artY; y++) for (let x = cx0; x < cx0 + cw; x++) {
      const t = T(x, y); if (!t || t.kind !== 'campus') continue;
      const edge = (y === cy0 || x === cx0 || x === cx0 + cw - 1);
      t.campusKind = ((x + y) % 3 === 0 && !edge) ? 'lawn' : (rng() < 0.55 ? 'block' : 'lawn');
      if (t.campusKind === 'block') t.floors = 2 + Math.floor(rng() * 3);
      t.trees = t.campusKind === 'lawn' ? 1 + Math.floor(rng() * 3) : 0;
      t.hostel = false;
    }
    // metro station east along the arterial
    const metro = { x: Math.min(N - 3, crossX + 6 + Math.floor(rng() * 3)), y: artY };

    // urban village core (lal dora): dense old houses south of the arterial near campus
    const vx = cx0 + Math.floor(rng() * 4), vy = artY + 3 + Math.floor(rng() * 3);

    // parks, temple
    const specials = [];
    function placeSpecial(kind, nearX, nearY) {
      for (let tries = 0; tries < 60; tries++) {
        const x = nearX + Math.floor(rng() * 9) - 4, y = nearY + Math.floor(rng() * 9) - 4;
        const t = T(x, y); if (t && t.kind === 'plot') { t.kind = kind; specials.push(t); return t; }
      }
    }
    placeSpecial('park', N - 6, N - 6); placeSpecial('park', 4, N - 4); placeSpecial('park', N - 5, 4);
    placeSpecial('temple', vx, vy); placeSpecial('park', crossX + 4, artY - 5);
    specials.forEach(t => { if (t.kind === 'park') t.trees = 2 + Math.floor(rng() * 3); });

    // plots
    let plotNo = 0;
    for (const t of tiles) {
      if (t.kind !== 'plot') continue;
      plotNo++;
      const dv = Math.abs(t.x - vx) + Math.abs(t.y - vy);
      const village = dv <= 3 && t.y > artY;
      t.plotNo = plotNo;
      t.village = village;
      t.owner = pick(SURNAMES);
      t.ownerFirst = pick(FIRST);
      t.built = village ? 1960 + Math.floor(rng() * 25) : 1978 + Math.floor(rng() * 40);
      t.floors = village ? 2 + Math.floor(rng() * 2) : 1 + Math.floor(rng() * 3);
      t.use = 'home';
      t.ownerHome = true;
      // tenant families on upper floors
      t.tenants = Math.max(0, t.floors - 1 - (rng() < 0.4 ? 1 : 0));
      t.beds = 0;
      t.ground = null;
      t.hist = [{ t: -1, y: t.built, text: `Built by the ${t.owner} family${village ? ' in the old village core' : ''}.` }];
      t.tanks = 1 + (t.floors > 2 ? 1 : 0);
      t.seedR = rng();
    }
    // road frontage
    for (const t of tiles) {
      if (t.kind !== 'plot') continue;
      const nb = [T(t.x + 1, t.y), T(t.x - 1, t.y), T(t.x, t.y + 1), T(t.x, t.y - 1)];
      t.onRoad = nb.some(n => n && n.kind === 'road');
      t.onLane = nb.some(n => n && n.kind === 'lane');
      // initial ground-floor shops on the main roads
      if (t.onRoad && rng() < 0.45) {
        t.ground = rng() < 0.7 ? 'kirana' : (rng() < 0.5 ? 'chai' : 'eatery');
        t.groundName = shopName(t.ground, t.owner, pick);
        t.hist.push({ t: -1, y: t.built + 3, text: `${t.groundName} opens on the ground floor.` });
      }
    }
    // a few PGs already exist next to the gate
    const near = tiles.filter(t => t.kind === 'plot' && Math.abs(t.x - gate.x) + Math.abs(t.y - gate.y) < 7);
    for (let i = 0; i < 14 && near.length; i++) {
      const t = near.splice(Math.floor(rng() * near.length), 1)[0];
      t.use = 'pg'; t.ownerHome = false; t.tenants = 0; t.floors = Math.max(t.floors, 2); t.beds = t.floors * 4;
      t.name = pgName(pick);
      t.hist.push({ t: -1, y: 2015 + Math.floor(rng() * 9), text: `Rented out as ${t.name}, ${t.beds} beds.` });
    }

    const world = {
      seed: String(seed), N, tiles, gate, metro, artY, crossX, village: { x: vx, y: vy },
      t: 0, rng, policy: P,
      students: 9000,
      bedRent: 6500,        // ₹ per bed per month, at access 1
      floorRent: 14000,     // ₹ per floor per month for a family
      bedRent0: 6500, floorRent0: 14000,
      displaced: 0, ownersLeft: 0,
      events: [], series: [],
      metroOpen: false,
      metroYear: 2031,
      unmet: 0,
    };
    world.T = T;
    world.pick = pick;
    computeAccess(world);
    world.families0 = countFamilies(world);
    // calibrate: in 2026 the mohalla is just about full
    world.demandK = 1.12 * stats(world).beds / (world.students * (1 - DEFAULT_POLICY.hostelShare / 100));
    recordSeries(world);
    return world;
  }

  function pgName(pick) { return pick(PG_PRE) + ' ' + pick(PG_SUF); }
  function shopName(kind, surname, pick) { return pick(SHOP_FMT[kind]).replace('{s}', surname); }

  function computeAccess(w) {
    const { gate, metro } = w;
    for (const t of w.tiles) {
      const dg = Math.abs(t.x - gate.x) + Math.abs(t.y - gate.y);
      let a = Math.exp(-dg / 6.5);
      if (w.metroOpen) {
        const dm = Math.abs(t.x - metro.x) + Math.abs(t.y - metro.y);
        a = Math.max(a, 0.85 * Math.exp(-dm / 4.5)) + 0.15 * Math.exp(-dm / 4.5);
      }
      if (t.onRoad) a *= 1.08;
      t.access = Math.min(1.2, a);
    }
  }

  function countFamilies(w) {
    let f = 0;
    for (const t of w.tiles) if (t.kind === 'plot') f += (t.ownerHome ? 1 : 0) + (t.tenants || 0);
    return f;
  }

  function stats(w) {
    const s = { pg: 0, beds: 0, coaching: 0, homes: 0, families: 0, shops: {}, plots: 0, floors: 0 };
    for (const k of Object.keys(SHOP_LABEL)) s.shops[k] = 0;
    for (const t of w.tiles) {
      if (t.kind !== 'plot') continue;
      s.plots++; s.floors += t.floors;
      if (t.use === 'pg') { s.pg++; s.beds += t.beds; }
      else if (t.use === 'coaching') s.coaching++;
      else s.homes++;
      s.families += (t.ownerHome ? 1 : 0) + (t.tenants || 0);
      if (t.ground) s.shops[t.ground]++;
    }
    return s;
  }

  function recordSeries(w) {
    const s = stats(w);
    w.series.push({
      t: w.t, label: quarterLabel(w.t), students: Math.round(w.students),
      bedRent: Math.round(w.bedRent), floorRent: Math.round(w.floorRent),
      rentIndex: w.bedRent / w.bedRent0, familyRentIndex: w.floorRent / w.floorRent0,
      families: s.families, familiesShare: s.families / w.families0,
      pg: s.pg, beds: s.beds, coaching: s.coaching, homes: s.homes,
      displaced: w.displaced, unmet: Math.round(w.unmet), floors: s.floors,
      shops: Object.assign({}, s.shops),
    });
  }

  function log(w, t, text, kind) {
    const e = { t: w.t, label: quarterLabel(w.t), text, kind: kind || 'info', x: t ? t.x : null, y: t ? t.y : null };
    w.events.push(e);
    if (t) t.hist.push({ t: w.t, y: START_YEAR + Math.floor(w.t / 4), text });
    return e;
  }

  // ---------- one quarter ----------
  function step(w) {
    if (w.t >= QUARTERS) return false;
    const P = w.policy, rng = w.rng, pick = w.pick;
    w.t++;
    const year = START_YEAR + Math.floor(w.t / 4);

    // metro opens
    if (P.metro && !w.metroOpen && year >= w.metroYear) {
      w.metroOpen = true; computeAccess(w);
      const mt = w.T(w.metro.x, w.metro.y);
      log(w, null, `The metro station opens on the main road. Plots near it are suddenly "10 minutes from campus".`, 'big');
      if (mt) mt.station = true;
    }
    if (!P.metro && w.metroOpen) { w.metroOpen = false; computeAccess(w); }

    // students
    w.students *= Math.pow(1 + P.intakeGrowth / 100, 0.25);
    const hostel = P.hostelShare / 100;
    const demand = w.students * (1 - hostel) * w.demandK; // beds wanted in this mohalla
    const s = stats(w);
    const supply = Math.max(1, s.beds);
    const pressure = demand / supply;
    w.unmet = Math.max(0, demand - supply);
    w.pressure = pressure;

    // rents, in constant 2026 rupees (inflation left out on purpose)
    const prem = Math.max(-0.03, Math.min(0.04, 0.09 * (pressure - 1)));
    const rc = P.rentControl / 100;
    w.bedRent *= 1 + (prem > 0 ? prem * (1 - rc) : prem);
    // land-value spillover lifts family rents too, a bit less
    w.floorRent *= 1 + (prem > 0 ? prem * 0.4 : prem * 0.2);

    const zoning = P.zoning / 100;
    const plots = w.tiles.filter(t => t.kind === 'plot');

    for (const t of plots) {
      const a = t.access;
      const m = 0.55 + 0.6 * a;
      // ---- conversions: home -> pg
      if (t.use === 'home') {
        const pgIncome = t.floors * 4 * w.bedRent * m * 0.85; // 15% vacancy & wear
        const famIncome = (t.floors - (t.ownerHome ? 1 : 0)) * w.floorRent * (0.8 + 0.3 * a) + (t.ownerHome ? w.floorRent * 0.9 : 0);
        const ratio = pgIncome / Math.max(1, famIncome);
        const sticky = t.ownerHome ? (t.village ? 0.35 : 0.55) : 1;
        let p = 0.12 * Math.max(0, ratio - 1.08) * a * sticky * (1 - zoning) * (pressure > 1 ? 1 : 0.15);
        if (rng() < p) {
          const out = t.tenants + (t.ownerHome ? 1 : 0);
          const ownerLeft = t.ownerHome;
          t.use = 'pg'; t.beds = t.floors * 4; t.name = pgName(pick);
          w.displaced += t.tenants;
          if (ownerLeft) w.ownersLeft++;
          const who = t.tenants === 0 ? '' : (t.tenants === 1 ? ' One tenant family moves out.' : ` ${t.tenants} tenant families move out.`);
          const ow = ownerLeft ? ` The ${t.owner}s move to a flat further out and live off the rent.` : '';
          log(w, t, `The ${t.owner} house becomes ${t.name}, ${t.beds} beds at ${fmtINR(w.bedRent * m)} a month.${who}${ow}`, 'pg');
          t.tenants = 0; t.ownerHome = false;
          continue;
        }
        // homes slowly add floors as land values rise
        if (t.floors < P.floorCap && rng() < 0.0012 + 0.006 * Math.max(0, w.floorRent / w.floorRent0 - 1) * a) {
          t.floors++; t.tenants++;
          log(w, t, `The ${t.owner}s add a floor and rent it to a family.`, 'build');
        }
      }
      // ---- pg dynamics
      else if (t.use === 'pg') {
        if (t.floors < P.floorCap && pressure > 1.05 && rng() < 0.05 * a * (1 - zoning * 0.5)) {
          t.floors++; t.beds += 4; t.tanks = Math.min(4, (t.tanks || 1) + 1);
          log(w, t, `${t.name} adds floor ${t.floors}. Now ${t.beds} beds.`, 'build');
        } else if (pressure > 1.25 && t.beds < t.floors * 6 && rng() < 0.03 * a) {
          t.beds += t.floors; // rooms subdivided
          log(w, t, `${t.name} partitions its rooms: ${t.beds} beds in the same building.`, 'squeeze');
        } else if (pressure < 0.75 && rng() < 0.03 * (1.1 - a)) {
          // oversupply: back to family rentals
          t.use = 'home'; t.ownerHome = false; t.tenants = t.floors; t.beds = 0;
          log(w, t, `${t.name} can't fill its beds and goes back to renting floors to families.`, 'revert');
          t.name = null;
        }
        // coaching
        if (P.coaching && t.onRoad && w.t > 8 && rng() < 0.004 * a) {
          t.use = 'coaching'; t.beds = 0; t.coachName = pick(COACH_FMT).replace('{s}', t.owner);
          log(w, t, `${t.name} is leased whole to ${t.coachName}. Signboards cover the front.`, 'coaching');
        }
      }
      else if (t.use === 'coaching') {
        if (!P.coaching && rng() < 0.08) {
          t.use = 'pg'; t.beds = t.floors * 4; t.name = pgName(pick);
          log(w, t, `${t.coachName} shuts. The building becomes ${t.name}.`, 'pg');
        }
      }

      // ---- ground floor shops (road and lane frontage)
      if (t.onRoad || (t.onLane && a > 0.35)) {
        // footfall: student beds within radius 3 + campus gate
        let foot = 0;
        for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
          const n = w.T(t.x + dx, t.y + dy); if (!n) continue;
          if (n.use === 'pg') foot += n.beds / (1 + Math.abs(dx) + Math.abs(dy));
          if (n.use === 'coaching') foot += 25 / (1 + Math.abs(dx) + Math.abs(dy));
        }
        foot += 40 * a;
        if (!t.onRoad) foot *= 0.6;
        t.foot = foot;
        const rentIdx = w.bedRent / w.bedRent0;
        if (!t.ground && foot > 25 && rng() < 0.03) {
          const k = weighted(rng, [['xerox', 3], ['eatery', 3], ['chai', 2], ['tiffin', 1], ['laundry', 1], ['books', P.coaching ? 1.5 : 0.5]]);
          t.ground = k; t.groundName = shopName(k, t.owner, pick);
          log(w, t, `${t.groundName} opens in the front room of the ${t.owner} building.`, 'shop');
        } else if (t.ground === 'kirana' && foot > 30 && rng() < 0.025) {
          const old = t.groundName;
          const k = weighted(rng, [['xerox', 3], ['eatery', 3], ['chai', 1], ['books', P.coaching ? 1.5 : 0.3]]);
          t.ground = k; t.groundName = shopName(k, t.owner, pick);
          log(w, t, `${old} closes after decades. ${t.groundName} takes the shutter.`, 'shop');
        } else if (t.ground && t.ground !== 'cafe' && t.onRoad && rentIdx > 1.28 && foot > 38 && rng() < 0.012) {
          const old = t.groundName;
          t.ground = 'cafe'; t.groundName = pick(SHOP_FMT.cafe);
          log(w, t, `${old} is priced out. ${t.groundName} opens, with cold brew at ${fmtINR(160 * rentIdx)}.`, 'cafe');
        } else if (t.ground === 'kirana' && famNear(w, t) < 6 && rng() < 0.03) {
          log(w, t, `${t.groundName} loses its old customers as families move away, and shuts.`, 'close');
          t.ground = null; t.groundName = null;
        } else if (t.ground && t.ground !== 'kirana' && foot < 8 && rng() < 0.02) {
          log(w, t, `${t.groundName} downs its shutter for good.`, 'close');
          t.ground = null; t.groundName = null;
        }
      }
    }

    // milestones
    const r = w.bedRent / w.bedRent0;
    [1.5, 2, 3, 4].forEach(k => {
      if (r >= k && !w['ms' + k]) { w['ms' + k] = 1; log(w, null, `A PG bed now costs ${k}× what it did in 2026 (${fmtINR(w.bedRent)} a month near the gate).`, 'big'); }
    });
    if (pressure > 1.3 && !w.msShort) { w.msShort = 1; log(w, null, `Beds run short. Students start sharing rooms three to a bed space, or commuting from far.`, 'big'); }
    if (w.t % 20 === 0) log(w, null, `${year}: about ${Math.round(w.students).toLocaleString('en-IN')} students enrolled, ${Math.round(P.hostelShare)}% in campus hostels.`, 'year');

    recordSeries(w);
    return w.t < QUARTERS;
  }

  function famNear(w, t) {
    let f = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const n = w.T(t.x + dx, t.y + dy); if (n && n.kind === 'plot') f += (n.ownerHome ? 1 : 0) + (n.tenants || 0);
    }
    return f;
  }

  function weighted(rng, pairs) {
    const tot = pairs.reduce((a, p) => a + p[1], 0);
    let r = rng() * tot;
    for (const [k, wt] of pairs) { r -= wt; if (r <= 0) return k; }
    return pairs[0][0];
  }

  function summary(w) {
    const a = w.series[0], b = w.series[w.series.length - 1];
    const s = stats(w);
    return {
      years: Math.round(w.t / 4),
      rentX: b.rentIndex, familyRentX: b.familyRentIndex,
      displaced: w.displaced, ownersLeft: w.ownersLeft,
      familiesKept: b.families / w.families0,
      pgFrom: a.pg, pgTo: b.pg, bedsTo: b.beds,
      coaching: b.coaching, shops: s.shops, unmet: b.unmet,
      floorsAdded: b.floors - a.floors,
    };
  }

  const api = { createWorld, step, stats, summary, quarterLabel, fmtINR, DEFAULT_POLICY, START_YEAR, QUARTERS, SHOP_LABEL, SHOP_HI };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Mohalla = api;
})(typeof window !== 'undefined' ? window : globalThis);
