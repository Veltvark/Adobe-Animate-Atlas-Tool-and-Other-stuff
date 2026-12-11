// Vista previa: reproductor de animacion (canvas 2D) y visor del atlas.
(function (g) {
  const I = [1, 0, 0, 1, 0, 0];
  const mul = (p, c) => [p[0]*c[0]+p[2]*c[1], p[1]*c[0]+p[3]*c[1], p[0]*c[2]+p[2]*c[3], p[1]*c[2]+p[3]*c[3],
                         p[0]*c[4]+p[2]*c[5]+p[4], p[1]*c[4]+p[3]*c[5]+p[5]];
  const mat = o => o.M3D ? [o.M3D[0], o.M3D[1], o.M3D[4], o.M3D[5], o.M3D[12], o.M3D[13]] : (o.MX || I);
  const tlLen = tl => Math.max(1, ...(tl.L || []).map(l => Math.max(0, ...(l.FR || []).map(f => f.I + f.DU))));

  function fit(cv) {
    const w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  }

  class Player {
    constructor(cv, onFrame) {
      this.cv = cv; this.ctx = cv.getContext('2d'); this.onFrame = onFrame;
      this.view = { x: 0, y: 0, z: 1 }; this.playing = true; this.loop = true; this.fps = 24;
      this.range = { start: 0, du: 0 }; this.pos = 0; this.atlas = null; this.last = 0; this.bufs = []; this.cd = 0;
      let drag = null;
      cv.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, vx: this.view.x, vy: this.view.y }; cv.setPointerCapture(e.pointerId); });
      cv.addEventListener('pointermove', e => { if (drag) { this.view.x = drag.vx + e.clientX - drag.x; this.view.y = drag.vy + e.clientY - drag.y; } });
      cv.addEventListener('pointerup', () => drag = null);
      cv.addEventListener('wheel', e => { e.preventDefault(); this.view.z = Math.min(8, Math.max(.1, this.view.z * (e.deltaY < 0 ? 1.1 : .9))); }, { passive: false });
      requestAnimationFrame(t => this.tick(t));
    }
    // Encuadra el escenario completo (MD.W × MD.H) en el canvas; sin metadata vuelve a 0,0.
    center() {
      const md = this.atlas && this.atlas.out.anim.MD, cv = this.cv;
      if (md && md.W > 0 && md.H > 0 && cv.clientWidth > 0) {
        const z = Math.min(cv.clientWidth / md.W, cv.clientHeight / md.H, 1) * .95;
        this.view = { x: -md.W / 2 * z, y: -md.H / 2 * z, z };
      } else this.view = { x: 0, y: 0, z: 1 };
    }
    setAtlas(a) {
      this.atlas = a; this.sym = new Map();
      Object.entries(a.lib).forEach(([k, tl]) => this.sym.set(k, tl));
      ((a.out.anim.SD && a.out.anim.SD.S) || []).forEach(s => this.sym.set(s.SN, s.TL));
      this.main = a.out.anim.AN && a.out.anim.AN.TL;
      this.total = this.main ? tlLen(this.main) : 1;
      const md = a.out.anim.MD; this.fps = (md && md.FRT) || this.fps;
    }
    setRange(start, du) { this.range = { start, du: du || this.total }; this.pos = 0; this.playing = true; }
    tick(t) {
      const dt = this.last ? (t - this.last) / 1000 : 0; this.last = t;
      if (this.atlas && this.main) {
        const { start, du } = this.range, d = du || this.total;
        if (this.playing) {
          this.pos += dt * this.fps;
          if (this.pos >= d) { if (this.loop) this.pos %= d; else { this.pos = d - 1; this.playing = false; } }
        }
        this.frame = start + Math.floor(this.pos);
        this.draw();
        this.onFrame && this.onFrame(this.frame, this.playing);
      }
      requestAnimationFrame(t2 => this.tick(t2));
    }
    draw() {
      fit(this.cv); this.ctx = this.cv.getContext('2d'); this.cd = 0; const c = this.ctx;
      c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.cv.width, this.cv.height);
      const v = this.view;
      this.drawTL(this.main, this.frame, [v.z, 0, 0, v.z, this.cv.width / 2 + v.x, this.cv.height / 2 + v.y], 0);
    }
    drawTL(tl, f, m, depth) {
      if (!tl || depth > 24) return;
      const L = tl.L || [];
      for (let i = L.length - 1; i >= 0; i--) {
        const ly = L[i];
        if (ly.LT === 'Clp' || ly.LT === 'Fld') continue;          // la capa máscara no se dibuja sola
        const clip = ly.Clpb && L.find(x => x.LT === 'Clp' && x.LN === ly.Clpb);
        if (clip) this.drawClipped(ly, clip, f, m, depth); else this.drawLayer(ly, f, m, depth);
      }
    }
    drawLayer(ly, f, m, depth) {
      const fr = (ly.FR || []).find(x => f >= x.I && f < x.I + x.DU); if (!fr) return;
      for (const e of fr.E || []) {
        if (e.SI) this.drawSI(e.SI, f - fr.I, m, depth);
        else if (e.ASI) this.drawASI(e.ASI, m);
      }
    }
    // Capa recortada por una capa máscara (Clipper): se dibuja aparte y se queda solo lo que cae dentro de la máscara.
    buf(i) {
      const w = this.cv.width, h = this.cv.height, b = this.bufs[i] || (this.bufs[i] = document.createElement('canvas'));
      if (b.width !== w || b.height !== h) { b.width = w; b.height = h; }
      const c = b.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, w, h);
      return b;
    }
    drawClipped(ly, clip, f, m, depth) {
      const dst = this.ctx, k = this.cd; this.cd += 2;
      const A = this.buf(k), B = this.buf(k + 1);
      this.ctx = A.getContext('2d'); this.drawLayer(ly, f, m, depth);
      this.ctx = B.getContext('2d'); this.drawLayer(clip, f, m, depth);
      const c = A.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'destination-in'; c.drawImage(B, 0, 0);
      c.globalCompositeOperation = 'source-over';
      this.ctx = dst; dst.setTransform(1, 0, 0, 1, 0, 0); dst.drawImage(A, 0, 0);
      this.cd = k;
    }
    // Dibuja solo un subconjunto de capas de la timeline principal en un canvas aparte (lo usa la exportación Sparrow).
    renderLayers(cv, layers, f, m) {
      const sv = { cv: this.cv, ctx: this.ctx, cd: this.cd, bufs: this.bufs };
      this.cv = cv; this.ctx = cv.getContext('2d'); this.cd = 0; this.bufs = [];
      this.ctx.setTransform(1, 0, 0, 1, 0, 0); this.ctx.clearRect(0, 0, cv.width, cv.height);
      try { this.drawTL({ L: layers }, f, m, 0); } finally { Object.assign(this, sv); }
    }
    drawSI(si, rel, m, depth) {
      const tl = this.sym.get(si.SN); if (!tl) return;
      const len = tlLen(tl), ff = si.FF || 0, lp = si.LP || 'LP';
      const f = lp === 'SF' ? ff : lp === 'PO' ? Math.min(ff + rel, len - 1) : (ff + rel) % len;
      this.drawTL(tl, f, mul(m, mat(si)), depth + 1);
    }
    drawASI(a, m) {
      const s = this.atlas.spriteIdx.get(a.N); if (!s || !s.img) return;
      const t = mul(m, mat(a)), c = this.ctx;
      // Si el JSON se ajustó a la imagen, el sprite se dibuja a su tamaño real en píxeles (las matrices ya compensan);
      // si no, se estira el recorte de la imagen al tamaño que dice el JSON.
      const fitted = this.atlas.out.fitted && s.map.mismatch, dw = fitted ? s.pw : s.w, dh = fitted ? s.ph : s.h;
      c.setTransform(...t);
      if (s.rot) c.transform(0, -1, 1, 0, 0, dw);   // sprite guardado girado 90° horario en el atlas: se endereza girando 90° antihorario
      c.drawImage(s.img, s.px, s.py, s.pw, s.ph, 0, 0, dw, dh);
    }
  }

  function drawAtlas(cv, map, boxes) {
    fit(cv); const c = cv.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height);
    if (!map || !map.img) return;
    const k = Math.min(cv.width / map.img.width, cv.height / map.img.height, 1) * .96;
    const ox = (cv.width - map.img.width * k) / 2, oy = (cv.height - map.img.height * k) / 2;
    c.drawImage(map.img, ox, oy, map.img.width * k, map.img.height * k);
    if (boxes) {
      c.strokeStyle = '#00e676'; c.lineWidth = 1;
      (map.rects || []).forEach(s => c.strokeRect(ox + s.px * k, oy + s.py * k, s.pw * k, s.ph * k));
    }
  }

  g.Preview = { Player, drawAtlas };
})(window);
