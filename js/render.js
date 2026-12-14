/* Mohalla: isometric renderer. Draws the world onto a cached canvas, then
   composites people, the metro train and the selection on top each frame. */
(function (root) {
  'use strict';
  const TW = 64, TH = 32, FH = 13; // tile width/height, floor height (px at scale 1)

  // palettes
  const PLASTER = ['#efe2c8', '#f2d7c6', '#ead9a6', '#d9e4cf', '#f1e6d8', '#e8cfbf', '#dcd7e8', '#f3dfb0'];
  const PG_PAINT = ['#f6f4ef', '#e8f1f2', '#f5efe0', '#eef0e6'];
  const TRIM = ['#2f8f8b', '#c2513c', '#3f6aa8', '#7c4d9c', '#d08a1e'];
  const SHOP_COL = { kirana: '#3b7d3a', xerox: '#1f5fa8', eatery: '#c8432f', chai: '#a8642a', books: '#6b3fa0',
    tiffin: '#d07a1a', cafe: '#1d1d1d', laundry: '#2b8fbf' };
  const USE_COL = { home: '#e7c98e', pg: '#2f9e8f', coaching: '#d9534f' };

  function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    if (f < 1) { r *= f; g *= f; b *= f; } else { r += (255 - r) * (f - 1); g += (255 - g) * (f - 1); b += (255 - b) * (f - 1); }
    return 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ')';
  }
  function mix(a, b, t) {
    const A = parseInt(a.slice(1), 16), B = parseInt(b.slice(1), 16);
    const c = (s) => Math.round(((A >> s) & 255) * (1 - t) + ((B >> s) & 255) * t);
    return '#' + ((1 << 24) + (c(16) << 16) + (c(8) << 8) + c(0)).toString(16).slice(1);
  }
  function ramp(v) { // 0..1 -> cool to hot
    const stops = ['#2c5d8a', '#4f9bb0', '#e9d8a6', '#ee9b00', '#ca3e2b', '#7a1c1c'];
    v = Math.max(0, Math.min(0.9999, v)) * (stops.length - 1);
    const i = Math.floor(v); return mix(stops[i], stops[i + 1], v - i);
  }

  function iso(x, y) { return [(x - y) * TW / 2, (x + y) * TH / 2]; }

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas; this.ctx = canvas.getContext('2d');
      this.cache = document.createElement('canvas');
      this.cctx = this.cache.getContext('2d');
      this.cam = { x: 0, y: 0, z: 1 };
      this.lens = 'street'; this.night = false;
      this.dirty = true; this.cacheScale = 0;
      this.people = []; this.selected = null; this.flash = null;
      this.trainT = 0;
    }

    setWorld(w) {
      this.w = w; this.dirty = true;
      const N = w.N;
      this.minX = -N * TW / 2 - TW; this.maxX = N * TW / 2 + TW;
      this.minY = -FH * 8 - 60; this.maxY = N * TH + TH;
      this.initPeople();
    }

    fit() {
      const cw = this.canvas.clientWidth, ch = this.canvas.clientHeight;
      const ww = this.maxX - this.minX, wh = this.maxY - this.minY;
      const z = Math.min(cw / ww, ch / wh) * 1.02;
      this.cam.z = z;
      this.cam.x = (this.minX + this.maxX) / 2;
      this.cam.y = (this.minY + this.maxY) / 2 + 10;
    }

    // ---- world -> screen
    toScreen(px, py) {
      const c = this.cam, cw = this.canvas.clientWidth, ch = this.canvas.clientHeight;
      return [(px - c.x) * c.z + cw / 2, (py - c.y) * c.z + ch / 2];
    }
    toWorld(sx, sy) {
      const c = this.cam, cw = this.canvas.clientWidth, ch = this.canvas.clientHeight;
      return [(sx - cw / 2) / c.z + c.x, (sy - ch / 2) / c.z + c.y];
    }
    pickTile(sx, sy) {
      const [px, py] = this.toWorld(sx, sy);
      // check tall buildings first: walk tiles front to back and hit-test their footprint + height
      const w = this.w; let best = null;
      for (const t of w.tiles) {
        const [cx, cy] = iso(t.x + 0.5, t.y + 0.5);
        const h = this.heightOf(t);
        const dx = Math.abs(px - cx) / (TW / 2), top = cy - h;
        const inTop = dx + Math.abs(py - top) / (TH / 2) <= 1;
        const inBody = dx <= 1 && py >= top && py <= cy + TH / 2 * (1 - dx);
        if (inTop || inBody) { if (!best || (t.x + t.y) > (best.x + best.y)) best = t; }
      }
      return best;
    }
    heightOf(t) {
      if (t.kind === 'plot') return t.floors * FH + 4;
      if (t.kind === 'campus' && t.campusKind === 'block') return t.floors * FH + 4;
      if (t.kind === 'temple') return 30;
      return 0;
    }

    // ---- cache
    ensureCache() {
      const dpr = window.devicePixelRatio || 1;
      const want = Math.min(3.2, Math.max(0.8, this.cam.z * dpr));
      const ratio = want / (this.cacheScale || 1);
      if (!this.dirty && this.cacheScale && ratio > 0.8 && ratio < 1.25) return;
      this.cacheScale = want;
      const W = Math.ceil((this.maxX - this.minX) * want), H = Math.ceil((this.maxY - this.minY) * want);
      if (this.cache.width !== W || this.cache.height !== H) { this.cache.width = W; this.cache.height = H; }
      const g = this.cctx;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, W, H);
      g.setTransform(want, 0, 0, want, -this.minX * want, -this.minY * want);
      this.drawWorld(g);
      this.dirty = false;
    }

    drawWorld(g) {
      const w = this.w; this.lights = [];
      // ground slab
      const corners = [iso(0, 0), iso(w.N, 0), iso(w.N, w.N), iso(0, w.N)];
      g.fillStyle = this.night ? '#24262e' : '#c9b99a';
      g.beginPath(); corners.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill();
      // slab edges
      g.fillStyle = this.night ? '#15161b' : '#8f7f63';
      g.beginPath(); g.moveTo(...corners[3]); g.lineTo(...corners[2]); g.lineTo(corners[2][0], corners[2][1] + 14); g.lineTo(corners[3][0], corners[3][1] + 14); g.fill();
      g.fillStyle = this.night ? '#1c1d23' : '#a6956f';
      g.beginPath(); g.moveTo(...corners[2]); g.lineTo(...corners[1]); g.lineTo(corners[1][0], corners[1][1] + 14); g.lineTo(corners[2][0], corners[2][1] + 14); g.fill();

      const order = w.tiles.slice().sort((a, b) => (a.x + a.y) - (b.x + b.y) || a.x - b.x);
      for (const t of order) this.drawGround(g, t);
      // metro viaduct line sits under buildings in order; draw buildings + viaduct in sweep
      for (const t of order) {
        this.drawTileObject(g, t);
        if (this.showMetro() && t.y === w.artY) this.drawViaductSpan(g, t);
      }
      if (this.night) {
        g.save();
        g.globalCompositeOperation = 'source-atop'; // darken only what is drawn, not the empty sky
        g.fillStyle = 'rgba(14,20,48,.62)';
        g.fillRect(this.minX, this.minY, this.maxX - this.minX, this.maxY - this.minY);
        g.restore();
        g.save(); g.globalCompositeOperation = 'lighter';
        for (const L of this.lights) {
          if (L.glow) {
            const gr = g.createRadialGradient(L.x, L.y, 0, L.x, L.y, L.r);
            gr.addColorStop(0, L.c); gr.addColorStop(1, 'rgba(0,0,0,0)');
            g.fillStyle = gr; g.beginPath(); g.arc(L.x, L.y, L.r, 0, 6.3); g.fill();
          }
        }
        g.restore();
        for (const L of this.lights) if (L.poly) { g.fillStyle = L.c; poly(g, L.poly); }
      }
    }

    showMetro() { return this.w.policy.metro; }

    tileFill(t) {
      const w = this.w;
      if (this.lens === 'street') return null;
      if (t.kind !== 'plot') return null;
      if (this.lens === 'use') return t.use === 'home' ? (t.ownerHome ? '#e9cf98' : '#c9a86a') : USE_COL[t.use];
      if (this.lens === 'rent') return ramp(((0.55 + 0.6 * t.access) * w.bedRent / w.bedRent0 - 0.5) / 2.2);
      if (this.lens === 'people') {
        const fam = (t.ownerHome ? 1 : 0) + (t.tenants || 0), stu = t.beds || 0;
        if (t.use === 'coaching') return '#d9534f';
        if (stu === 0 && fam === 0) return '#bbb';
        const share = stu / (stu + fam * 4);
        return mix('#e0a030', '#2f7fbf', share);
      }
      return null;
    }

    drawGround(g, t) {
      const [cx, cy] = iso(t.x + 0.5, t.y + 0.5);
      const n = this.night;
      let c;
      switch (t.kind) {
        case 'road': c = n ? '#2b2c33' : '#5a5b63'; break;
        case 'lane': c = n ? '#3a3631' : '#a89a83'; break;
        case 'campus': case 'gate': c = t.campusKind === 'block' ? (n ? '#3f3a33' : '#b9a98a') : (n ? '#26402b' : '#7fae5f'); break;
        case 'park': c = n ? '#24402a' : '#86b765'; break;
        case 'temple': c = n ? '#4a4038' : '#d8c7a6'; break;
        default: c = n ? '#3a3530' : '#cdbb98';
      }
      if (t.kind === 'gate') c = n ? '#3f3a33' : '#bfae8e';
      diamond(g, cx, cy, 1, c);
      if (t.kind === 'road') {
        const w = this.w;
        g.strokeStyle = n ? 'rgba(255,230,160,.35)' : 'rgba(255,255,255,.55)'; g.lineWidth = 1.2; g.setLineDash([5, 5]);
        g.beginPath();
        if (t.y === w.artY && t.x !== w.crossX) { const a = iso(t.x, t.y + 0.5), b = iso(t.x + 1, t.y + 0.5); g.moveTo(...a); g.lineTo(...b); }
        else if (t.x === w.crossX && t.y !== w.artY) { const a = iso(t.x + 0.5, t.y), b = iso(t.x + 0.5, t.y + 1); g.moveTo(...a); g.lineTo(...b); }
        g.stroke(); g.setLineDash([]);
      }
      if (t.kind === 'plot' || t.kind === 'park' || t.kind === 'temple') {
        g.strokeStyle = n ? 'rgba(0,0,0,.25)' : 'rgba(90,70,40,.18)'; g.lineWidth = 0.7;
        diamondStroke(g, cx, cy, 0.96);
      }
    }

    drawTileObject(g, t) {
      const [cx, cy] = iso(t.x + 0.5, t.y + 0.5);
      const w = this.w;
      if (t.kind === 'park' || (t.kind === 'campus' && t.campusKind === 'lawn')) {
        const rs = mulberry(t.x * 31 + t.y * 17);
        for (let i = 0; i < (t.trees || 2); i++) this.tree(g, cx + (rs() - 0.5) * 30, cy + (rs() - 0.5) * 12, 0.8 + rs() * 0.5);
        if (t.kind === 'park' && this.night) this.lights.push({ glow: true, x: cx, y: cy - 10, r: 18, c: 'rgba(255,220,150,.35)' });
        return;
      }
      if (t.kind === 'temple') {
        box(g, cx, cy, 0.62, 14, '#f0e4cf', '#d9c8a8', '#c4b08c');
        // shikhara
        g.fillStyle = '#e9a23b';
        g.beginPath(); g.moveTo(cx - 9, cy - 14); g.lineTo(cx, cy - 40); g.lineTo(cx + 9, cy - 14); g.closePath(); g.fill();
        g.fillStyle = '#d0402b'; g.beginPath(); g.moveTo(cx, cy - 40); g.lineTo(cx + 7, cy - 44); g.lineTo(cx, cy - 47); g.fill();
        g.strokeStyle = '#7a5a2a'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(cx, cy - 40); g.lineTo(cx, cy - 48); g.stroke();
        if (this.night) this.lights.push({ glow: true, x: cx, y: cy - 20, r: 26, c: 'rgba(255,170,80,.45)' });
        return;
      }
      if (t.kind === 'campus' && t.campusKind === 'block') {
        const h = t.floors * FH;
        box(g, cx, cy, 0.86, h, '#c46a4f', '#a2513b', '#8a4431');
        this.windows(g, cx, cy, 0.86, t.floors, (t.x * 7 + t.y * 3) % 10 / 10, '#e8d2b8', true);
        // white cornice band
        g.strokeStyle = 'rgba(255,240,220,.55)'; g.lineWidth = 1;
        const s = 0.86, l = [cx - TW / 2 * s, cy - h], b = [cx, cy + TH / 2 * s - h], r = [cx + TW / 2 * s, cy - h];
        g.beginPath(); g.moveTo(...l); g.lineTo(...b); g.lineTo(...r); g.stroke();
        return;
      }
      if (t.kind === 'gate') {
        // gate arch
        g.fillStyle = this.night ? '#6b3b2e' : '#a8553e';
        const p1 = [cx - 22, cy - 4], p2 = [cx + 22, cy + 6];
        pillar(g, cx - 18, cy - 6, 30); pillar(g, cx + 10, cy + 2, 30);
        g.fillStyle = '#7a3a2a';
        g.beginPath(); g.moveTo(cx - 22, cy - 36); g.lineTo(cx + 16, cy - 26); g.lineTo(cx + 16, cy - 20); g.lineTo(cx - 22, cy - 30); g.fill();
        g.fillStyle = '#f5e6c8'; g.font = 'bold 5px sans-serif';
        g.save(); g.translate(cx - 18, cy - 31); g.transform(1, 0.26, 0, 1, 0, 0); g.fillText('UNIVERSITY', 0, 0); g.restore();
        if (this.night) { this.lights.push({ glow: true, x: cx - 3, y: cy - 30, r: 22, c: 'rgba(255,210,140,.5)' }); }
        return;
      }
      if (t.kind === 'road' && t.station && this.showMetro()) return;
      if (t.kind === 'road' || t.kind === 'lane') {
        // street lights along roads
        if (this.night && t.kind === 'road' && (t.x + t.y) % 3 === 0) this.lights.push({ glow: true, x: cx, y: cy - 6, r: 16, c: 'rgba(255,200,110,.4)' });
        if (t.kind === 'road' && (t.x * 13 + t.y * 7) % 5 === 0 && t.x !== w.crossX) this.rickshaw(g, cx + 6, cy + 1, (t.x + t.y) % 2);
        return;
      }
      if (t.kind !== 'plot') return;

      // ---------- buildings
      const lensCol = this.tileFill(t);
      const s = t.village ? 0.92 : 0.82;
      const h = t.floors * FH;
      let base;
      if (lensCol) base = lensCol;
      else if (t.use === 'pg') base = PG_PAINT[Math.floor(t.seedR * PG_PAINT.length)];
      else if (t.use === 'coaching') base = '#f2efe6';
      else base = PLASTER[Math.floor(t.seedR * PLASTER.length)];
      // PGs get a teal-tinted roof terrace and coaching a red one, so they read in street view too
      const roof = lensCol ? base : t.use === 'pg' ? mix(base, '#2f9e8f', 0.55) : t.use === 'coaching' ? mix(base, '#d9534f', 0.5) : base;
      const top = shade(roof, 0.92), left = shade(base, 0.82), right = shade(base, 0.68);
      box(g, cx, cy, s, h, top, left, right);
      // floor lines + windows
      const trim = TRIM[Math.floor(t.seedR * 97) % TRIM.length];
      this.windows(g, cx, cy, s, t.floors, t.seedR, t.use === 'pg' ? trim : '#5b4a3a', false, t.use === 'pg');
      // ground-floor shop band
      if (t.ground) {
        const col = SHOP_COL[t.ground];
        band(g, cx, cy, s, 0, 7, col, 'left'); band(g, cx, cy, s, 0, 7, shade(col, 0.8), 'right');
        // shutters
        g.fillStyle = 'rgba(255,255,255,.75)';
        const L = faceL(cx, cy, s);
        g.fillRect(L[0] + 8, L[1] + 3 - 1, 0, 0);
        if (this.night) this.lights.push({ glow: true, x: cx - 6, y: cy + 4, r: 14, c: t.ground === 'cafe' ? 'rgba(255,190,120,.55)' : 'rgba(255,240,200,.4)' });
      }
      // parapet
      g.strokeStyle = shade(base, 0.6); g.lineWidth = 0.8;
      diamondStroke(g, cx, cy - h, s * 0.97);
      // rooftop: water tanks, dish, coaching hoardings
      const rs = mulberry(t.plotNo * 7 + t.floors);
      const tanks = t.use === 'pg' ? Math.min(4, 1 + Math.floor(t.beds / 8)) : (t.tanks || 1);
      for (let i = 0; i < tanks; i++) this.tank(g, cx - 10 + i * 7 + rs() * 3, cy - h - 2 + (rs() - 0.5) * 6);
      if (t.use === 'pg' && rs() < 0.7) this.dish(g, cx + 12, cy - h - 2);
      if (t.use === 'home' && rs() < 0.35) this.clothes(g, cx, cy - h);
      if (t.use === 'pg') this.rooftopSign(g, cx, cy - h, 'PG', trim, 10);
      if (t.use === 'coaching') {
        this.hoarding(g, cx, cy, s, h, t);
      }
      if (this.selected === t) {
        g.strokeStyle = '#ffcf3f'; g.lineWidth = 2.2;
        diamondStroke(g, cx, cy - h, s * 1.02);
        diamondStroke(g, cx, cy, s * 1.05);
      }
    }

    windows(g, cx, cy, s, floors, seed, col, campus, balcony) {
      const rs = mulberry(Math.floor(seed * 1e6) + floors);
      for (let f = 0; f < floors; f++) {
        const y0 = f * FH + 4;
        for (const side of ['left', 'right']) {
          for (const u of [0.28, 0.68]) {
            const lit = rs() < (campus ? 0.5 : 0.62);
            const q = faceQuad(cx, cy, s, side, u, 0.17, y0, 6);
            g.fillStyle = col; poly(g, q);
            if (this.night && lit && f + 1 > 0) this.lights.push({ poly: q, c: campus ? 'rgba(255,236,190,.9)' : (balcony ? 'rgba(200,235,255,.95)' : 'rgba(255,214,140,.95)') });
          }
        }
        if (balcony && f > 0) { // little balcony rails on PGs
          g.strokeStyle = 'rgba(40,40,40,.45)'; g.lineWidth = 0.6;
          const a = facePt(cx, cy, s, 'left', 0.12, y0 - 2), b = facePt(cx, cy, s, 'left', 0.88, y0 - 2);
          g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke();
        }
      }
    }

    tank(g, x, y) {
      g.fillStyle = '#1e1e1e'; g.fillRect(x - 2.6, y - 6, 5.2, 6);
      g.fillStyle = '#3a3a3a'; ellipse(g, x, y - 6, 2.6, 1.2);
      g.fillStyle = '#111'; ellipse(g, x, y, 2.6, 1.2);
    }
    dish(g, x, y) {
      g.fillStyle = '#cfcfcf'; ellipse(g, x, y - 4, 3, 2);
      g.strokeStyle = '#888'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(x, y - 3); g.lineTo(x, y); g.stroke();
    }
    clothes(g, x, y) {
      g.strokeStyle = 'rgba(60,60,60,.6)'; g.lineWidth = 0.5;
      g.beginPath(); g.moveTo(x - 12, y - 8); g.lineTo(x + 6, y - 2); g.stroke();
      const cols = ['#d64545', '#2f6fbf', '#f2c230', '#3a9a5b'];
      for (let i = 0; i < 4; i++) { g.fillStyle = cols[i]; g.fillRect(x - 11 + i * 4.3, y - 7.6 + i * 1.4, 2.6, 3.4); }
    }
    rooftopSign(g, x, y, text, col, wdt) {
      g.save(); g.translate(x - 6, y - 7); g.transform(1, 0.5, 0, 1, 0, 0);
      g.fillStyle = col; g.fillRect(0, 0, wdt, 6);
      g.fillStyle = '#fff'; g.font = 'bold 5px sans-serif'; g.fillText(text, 1.4, 4.8); g.restore();
    }
    hoarding(g, cx, cy, s, h, t) {
      // big boards on the left face + rooftop frame: the coaching-street look
      const cols = ['#d9342b', '#f2b705', '#1f5fa8', '#0e7c4a'];
      const rs = mulberry(t.plotNo);
      for (let f = 1; f < t.floors; f++) {
        const q = faceQuad(cx, cy, s, 'left', 0.5, 0.86, f * FH + 2, FH - 3);
        g.fillStyle = cols[Math.floor(rs() * cols.length)]; poly(g, q);
        g.fillStyle = 'rgba(255,255,255,.85)';
        const q2 = faceQuad(cx, cy, s, 'left', 0.5, 0.6, f * FH + 5, 2); poly(g, q2);
      }
      g.save(); g.translate(cx - 14, cy - h - 16); g.transform(1, 0.5, 0, 1, 0, 0);
      g.fillStyle = '#f2b705'; g.fillRect(0, 0, 24, 9);
      g.fillStyle = '#b0201a'; g.font = 'bold 5px sans-serif'; g.fillText('NET/UPSC', 1.5, 6.3); g.restore();
      g.strokeStyle = '#444'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(cx - 10, cy - h - 2); g.lineTo(cx - 10, cy - h - 8); g.moveTo(cx + 6, cy - h + 6); g.lineTo(cx + 6, cy - h); g.stroke();
      if (this.night) this.lights.push({ glow: true, x: cx - 2, y: cy - h - 10, r: 20, c: 'rgba(255,220,120,.5)' });
    }
    tree(g, x, y, k) {
      g.fillStyle = '#5b3d22'; g.fillRect(x - 0.8, y - 7 * k, 1.6, 7 * k);
      g.fillStyle = this.night ? '#1d3a22' : '#3f7d3a'; g.beginPath(); g.arc(x, y - 10 * k, 6 * k, 0, 6.3); g.fill();
      g.fillStyle = this.night ? '#27492b' : '#5c9e4b'; g.beginPath(); g.arc(x - 2 * k, y - 12 * k, 3.6 * k, 0, 6.3); g.fill();
    }
    rickshaw(g, x, y, flip) {
      g.save(); g.translate(x, y); if (flip) g.scale(-1, 1);
      g.fillStyle = '#1f7a4d'; g.fillRect(-4, -6, 8, 4);
      g.fillStyle = '#f2c230'; g.fillRect(-4, -8, 8, 2);
      g.fillStyle = '#111'; g.beginPath(); g.arc(-3, -1.5, 1.2, 0, 6.3); g.arc(3, -1.5, 1.2, 0, 6.3); g.fill();
      g.restore();
    }

    drawViaductSpan(g, t) {
      const [cx, cy] = iso(t.x + 0.5, t.y + 0.5);
      const H = 70; const w = this.w;
      if (t.x % 2 === 0) pillar(g, cx - 2, cy - 2, H, this.night);
      // deck
      const a = iso(t.x, t.y + 0.5), b = iso(t.x + 1, t.y + 0.5);
      g.fillStyle = this.night ? '#55575f' : '#b8b4ac';
      g.beginPath(); g.moveTo(a[0], a[1] - H - 8); g.lineTo(b[0], b[1] - H - 8); g.lineTo(b[0], b[1] - H); g.lineTo(a[0], a[1] - H); g.fill();
      g.fillStyle = this.night ? '#3e4047' : '#8f8b83';
      g.beginPath(); g.moveTo(a[0], a[1] - H); g.lineTo(b[0], b[1] - H); g.lineTo(b[0], b[1] - H + 4); g.lineTo(a[0], a[1] - H + 4); g.fill();
      if (t.x === w.metro.x) {
        // station box
        const s = 1.6; const sy = cy - H + 4;
        box(g, cx, sy, s, 16, this.night ? '#4d4f57' : '#e7e3da', this.night ? '#3c3d44' : '#cfc9bd', this.night ? '#33343a' : '#b8b1a3');
        g.fillStyle = w.metroOpen ? '#c2185b' : '#888';
        g.beginPath(); const L = s * TW / 2, M = s * TH / 2;
        g.moveTo(cx - L, sy - 16); g.lineTo(cx, sy - 16 - M); g.lineTo(cx + L, sy - 16); g.lineTo(cx, sy - 16 + M); g.closePath(); g.fill();
        g.save(); g.translate(cx - 26, sy - 6); g.transform(1, 0.5, 0, 1, 0, 0);
        g.fillStyle = w.metroOpen ? '#c2185b' : '#666'; g.fillRect(0, -6, 30, 8);
        g.fillStyle = '#fff'; g.font = 'bold 5px sans-serif'; g.fillText(w.metroOpen ? 'METRO' : 'COMING', 3, 0); g.restore();
        if (this.night && w.metroOpen) this.lights.push({ glow: true, x: cx, y: sy - 8, r: 40, c: 'rgba(255,120,190,.45)' });
        // stairs
        pillar(g, cx + 30, cy - 6, H - 10, this.night);
      }
    }

    // ---- people: dots walking on streets, more students as the mohalla studentifies
    initPeople() {
      const w = this.w; this.streets = w.tiles.filter(t => t.kind === 'road' || t.kind === 'lane');
      this.people = [];
      const rs = mulberry(42);
      for (let i = 0; i < 220; i++) this.people.push(this.spawn(rs));
    }
    spawn(rs) {
      const t = this.streets[Math.floor(rs() * this.streets.length)];
      const horiz = t.y === this.w.artY || (this.streets.some(s => s.y === t.y && s.x === t.x + 1) && rs() < 0.5);
      const cols = ['#e34b4b', '#2f6fbf', '#f2c230', '#3a9a5b', '#8e44ad', '#ffffff', '#ff7f2a', '#1abc9c'];
      return { x: t.x + 0.2 + rs() * 0.6, y: t.y + 0.2 + rs() * 0.6, hz: horiz, d: rs() < 0.5 ? -1 : 1, v: 0.004 + rs() * 0.006, c: cols[Math.floor(rs() * cols.length)], student: rs() };
    }
    movePeople(dt) {
      const w = this.w, T = w.T;
      for (const p of this.people) {
        const nx = p.x + (p.hz ? p.d * p.v * dt : 0), ny = p.y + (p.hz ? 0 : p.d * p.v * dt);
        const t = T(Math.floor(nx), Math.floor(ny));
        if (t && (t.kind === 'road' || t.kind === 'lane' || t.kind === 'gate')) { p.x = nx; p.y = ny; }
        else { if (Math.random() < 0.5) p.d *= -1; else p.hz = !p.hz; }
        if (Math.random() < 0.002) p.d *= -1;
      }
    }

    frame(dt) {
      const ctx = this.ctx, cv = this.canvas, dpr = window.devicePixelRatio || 1;
      const cw = cv.clientWidth, ch = cv.clientHeight;
      if (cv.width !== Math.round(cw * dpr) || cv.height !== Math.round(ch * dpr)) { cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr); this.dirty = true; }
      this.ensureCache();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      // sky
      const sky = ctx.createLinearGradient(0, 0, 0, cv.height);
      if (this.night) { sky.addColorStop(0, '#0d1226'); sky.addColorStop(1, '#283055'); }
      else { sky.addColorStop(0, '#f4e9d8'); sky.addColorStop(1, '#e8d6bd'); }
      ctx.fillStyle = sky; ctx.fillRect(0, 0, cv.width, cv.height);
      if (this.night) this.stars(ctx, cv);
      const c = this.cam, z = c.z * dpr;
      ctx.setTransform(z, 0, 0, z, (cw / 2 - c.x * c.z) * dpr, (ch / 2 - c.y * c.z) * dpr);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(this.cache, this.minX, this.minY, this.maxX - this.minX, this.maxY - this.minY);

      // people
      const w = this.w;
      const share = Math.min(1, 0.25 + (w.series[w.series.length - 1].beds) / 900);
      const count = Math.round(this.people.length * share * (this.night ? 0.45 : 1));
      this.movePeople(dt);
      for (let i = 0; i < count; i++) {
        const p = this.people[i];
        const [px, py] = iso(p.x, p.y);
        ctx.fillStyle = this.night ? 'rgba(255,240,210,.85)' : p.c;
        ctx.fillRect(px - 0.9, py - 4.2, 1.8, 3.4);
        ctx.fillStyle = this.night ? 'rgba(255,240,210,.85)' : '#3b2a1e';
        ctx.beginPath(); ctx.arc(px, py - 5, 1, 0, 6.3); ctx.fill();
        if (p.student > 0.55 && !this.night) { ctx.fillStyle = '#222'; ctx.fillRect(px + 0.4, py - 4, 1.1, 2); } // backpack
      }
      // train
      if (this.showMetro() && w.metroOpen) {
        this.trainT = (this.trainT + dt * 0.012) % (w.N + 8);
        const tx = this.trainT - 4, H = 70;
        for (let k = 0; k < 4; k++) {
          const x0 = tx + k * 0.95, x1 = x0 + 0.9;
          if (x1 < 0 || x0 > w.N) continue;
          const a = iso(Math.max(0, x0), w.artY + 0.5), b = iso(Math.min(w.N, x1), w.artY + 0.5);
          ctx.fillStyle = '#e8e8ea';
          ctx.beginPath(); ctx.moveTo(a[0], a[1] - H - 8); ctx.lineTo(b[0], b[1] - H - 8); ctx.lineTo(b[0], b[1] - H - 19); ctx.lineTo(a[0], a[1] - H - 19); ctx.fill();
          ctx.fillStyle = '#c2185b';
          ctx.beginPath(); ctx.moveTo(a[0], a[1] - H - 11); ctx.lineTo(b[0], b[1] - H - 11); ctx.lineTo(b[0], b[1] - H - 13); ctx.lineTo(a[0], a[1] - H - 13); ctx.fill();
          ctx.fillStyle = this.night ? '#fff2b0' : '#33415a';
          for (let u = 0.15; u < 0.9; u += 0.25) {
            const wx = a[0] + (b[0] - a[0]) * u, wy = a[1] + (b[1] - a[1]) * u;
            ctx.fillRect(wx - 2, wy - H - 18, 4, 4);
          }
        }
      }
      // flash ring on a tile that just changed
      if (this.flash) {
        const f = this.flash; f.life -= dt / 60;
        if (f.life <= 0) this.flash = null;
        else {
          const t = f.t; const [cx, cy] = iso(t.x + 0.5, t.y + 0.5);
          ctx.strokeStyle = 'rgba(255,207,63,' + f.life + ')'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.ellipse(cx, cy, 40 * (1.6 - f.life), 20 * (1.6 - f.life), 0, 0, 6.3); ctx.stroke();
        }
      }
    }

    stars(ctx, cv) {
      if (!this._stars) { const r = mulberry(7); this._stars = Array.from({ length: 90 }, () => [r(), r() * 0.6, r()]); }
      for (const [x, y, s] of this._stars) {
        ctx.fillStyle = 'rgba(255,255,255,' + (0.3 + s * 0.6) + ')';
        ctx.fillRect(x * cv.width, y * cv.height, 1 + s * 1.5, 1 + s * 1.5);
      }
    }
  }

  // ---------- geometry helpers
  function diamond(g, cx, cy, s, col) {
    g.fillStyle = col; g.beginPath();
    g.moveTo(cx, cy - TH / 2 * s); g.lineTo(cx + TW / 2 * s, cy); g.lineTo(cx, cy + TH / 2 * s); g.lineTo(cx - TW / 2 * s, cy);
    g.closePath(); g.fill();
  }
  function diamondStroke(g, cx, cy, s) {
    g.beginPath();
    g.moveTo(cx, cy - TH / 2 * s); g.lineTo(cx + TW / 2 * s, cy); g.lineTo(cx, cy + TH / 2 * s); g.lineTo(cx - TW / 2 * s, cy);
    g.closePath(); g.stroke();
  }
  function box(g, cx, cy, s, h, top, left, right) {
    const L = [cx - TW / 2 * s, cy], B = [cx, cy + TH / 2 * s], R = [cx + TW / 2 * s, cy], Tp = [cx, cy - TH / 2 * s];
    g.fillStyle = left; poly(g, [L, B, [B[0], B[1] - h], [L[0], L[1] - h]]);
    g.fillStyle = right; poly(g, [B, R, [R[0], R[1] - h], [B[0], B[1] - h]]);
    g.fillStyle = top; poly(g, [[L[0], L[1] - h], [B[0], B[1] - h], [R[0], R[1] - h], [Tp[0], Tp[1] - h]]);
  }
  function poly(g, pts) { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill(); }
  function facePt(cx, cy, s, side, u, yUp) {
    const L = [cx - TW / 2 * s, cy], B = [cx, cy + TH / 2 * s], R = [cx + TW / 2 * s, cy];
    const a = side === 'left' ? L : B, b = side === 'left' ? B : R;
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - yUp];
  }
  function faceL(cx, cy, s) { return [cx - TW / 2 * s, cy]; }
  function faceQuad(cx, cy, s, side, u, wdt, y0, hgt) {
    const p1 = facePt(cx, cy, s, side, u - wdt / 2, y0), p2 = facePt(cx, cy, s, side, u + wdt / 2, y0);
    return [p1, p2, [p2[0], p2[1] - hgt], [p1[0], p1[1] - hgt]];
  }
  function band(g, cx, cy, s, y0, hgt, col, side) { g.fillStyle = col; poly(g, faceQuad(cx, cy, s, side, 0.5, 1, y0, hgt)); }
  function ellipse(g, x, y, rx, ry) { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 6.3); g.fill(); }
  function pillar(g, x, y, h, night) {
    g.fillStyle = night ? '#4a4c54' : '#a9a49a'; g.fillRect(x, y - h, 4, h);
    g.fillStyle = night ? '#3a3c43' : '#8d887e'; g.fillRect(x + 4, y - h + 2, 3, h - 2);
  }
  function mulberry(a) {
    return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  root.MohallaRenderer = Renderer;
  root.MohallaColors = { SHOP_COL, USE_COL, ramp };
})(window);
