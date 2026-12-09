// Hornear máscaras (capas Clipper). El FlxAnimate de Psych Engine no recorta capas, así que cada capa recortada
// se renderiza frame a frame (ya recortada por su máscara) y se guarda como sprite nuevo en un spritemap extra.
// La capa recortada y su máscara se sustituyen por una capa normal con esos sprites.
(function (g) {
  const I = [1, 0, 0, 1, 0, 0], MAXDIM = 4096, PAD = 2, PAGE = 4096;
  const mul = (p, c) => [p[0]*c[0]+p[2]*c[1], p[1]*c[0]+p[3]*c[1], p[0]*c[2]+p[2]*c[3], p[1]*c[2]+p[3]*c[3],
                         p[0]*c[4]+p[2]*c[5]+p[4], p[1]*c[4]+p[3]*c[5]+p[5]];
  const mat = o => o.M3D ? [o.M3D[0], o.M3D[1], o.M3D[4], o.M3D[5], o.M3D[12], o.M3D[13]] : (o.MX || I);
  const lens = new WeakMap();
  const tlLen = tl => { let n = lens.get(tl); if (!n) lens.set(tl, n = Math.max(1, ...(tl.L || []).map(l => Math.max(0, ...(l.FR || []).map(f => f.I + f.DU))))); return n; };
  const frameAt = (ly, f) => (ly.FR || []).find(x => f >= x.I && f < x.I + x.DU);
  const localFrame = (si, rel, tl) => {
    const len = tlLen(tl), ff = si.FF || 0, lp = si.LP || 'LP';
    return lp === 'SF' ? ff : lp === 'PO' ? Math.min(ff + rel, len - 1) : (ff + rel) % len;
  };
  const BAKED_MAP = { name: 'baked', mismatch: false };

  // ---------- transformaciones de color (CA / T / CBRT / AD), acumuladas de hijo a padre ----------
  const num = (v, d) => typeof v === 'number' ? v : d;
  function fxOf(c) {
    if (!c) return null;
    const f = { rm: 1, gm: 1, bm: 1, am: 1, ro: 0, go: 0, bo: 0, ao: 0 };
    if (c.M === 'CA') f.am = num(c.AM, 1);
    else if (c.M === 'AD') {
      f.rm = num(c.RM, 1); f.gm = num(c.GM, 1); f.bm = num(c.BM, 1); f.am = num(c.AM, 1);
      f.ro = num(c.RO, 0); f.go = num(c.GO, 0); f.bo = num(c.BO, 0); f.ao = num(c.AO, 0);
    } else if (c.M === 'T') {
      const m = /^#?([0-9a-f]{6})/i.exec(c.TC || ''), v = m ? parseInt(m[1], 16) : 0, k = num(c.TM, 0);
      f.rm = f.gm = f.bm = 1 - k; f.ro = (v >> 16 & 255) * k; f.go = (v >> 8 & 255) * k; f.bo = (v & 255) * k;
    } else if (c.M === 'CBRT') {
      const b = num(c.BRT, 0);
      if (b >= 0) { f.rm = f.gm = f.bm = 1 - b; f.ro = f.go = f.bo = 255 * b; } else f.rm = f.gm = f.bm = 1 + b;
    }
    return f;
  }
  const fxMul = (p, c) => !p ? c : !c ? p : {
    rm: p.rm*c.rm, gm: p.gm*c.gm, bm: p.bm*c.bm, am: p.am*c.am,
    ro: p.rm*c.ro + p.ro, go: p.gm*c.go + p.go, bo: p.bm*c.bo + p.bo, ao: p.am*c.ao + p.ao };
  const fxId = f => !f || (f.rm === 1 && f.gm === 1 && f.bm === 1 && f.am === 1 && !f.ro && !f.go && !f.bo && !f.ao);

  // ---------- ¿se puede hornear? (sin modos de mezcla ni filtros dentro de la capa) ----------
  function problems(sym, ly) {
    const out = new Set(), seen = new Set();
    (function walk(o) {
      if (Array.isArray(o)) return o.forEach(walk);
      if (!o || typeof o !== 'object') return;
      if (o.SI) {
        const si = o.SI;
        if (si.B !== undefined && si.B !== null && si.B !== 0 && si.B !== 'N') out.add('modo de mezcla ' + si.B + ' en «' + si.SN + '»');
        if (si.F && Object.keys(si.F).length) out.add('filtros en «' + si.SN + '»');
        if (si.SN && !seen.has(si.SN)) { seen.add(si.SN); const t = sym.get(si.SN); if (t) walk(t); }
      }
      Object.values(o).forEach(walk);
    })(ly);
    return [...out];
  }

  // ---------- renderizador ----------
  class Rend {
    constructor(sym, idx) { this.sym = sym; this.idx = idx; this.bufs = []; this.cd = 0; }

    // Cajas: recorre la capa y acumula las esquinas de cada sprite (sin máscaras: es un superconjunto)
    bounds(ly, f, m) {
      const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
      const rec = (layer, f, m, depth) => {
        const fr = frameAt(layer, f); if (!fr) return;
        for (const e of fr.E || []) {
          if (e.SI) {
            const t = this.sym.get(e.SI.SN); if (!t || depth > 24) continue;
            const g = localFrame(e.SI, f - fr.I, t), mm = mul(m, mat(e.SI));
            for (const l of t.L || []) if (l.LT !== 'Clp' && l.LT !== 'Fld') rec(l, g, mm, depth + 1);
          } else if (e.ASI) {
            const s = this.idx.get(e.ASI.N); if (!s) continue;
            const T = mul(m, mat(e.ASI));
            [[0, 0], [s.w, 0], [s.w, s.h], [0, s.h]].forEach(([x, y]) => {
              if (s.rot) [x, y] = [y, s.w - x];
              const X = T[0]*x + T[2]*y + T[4], Y = T[1]*x + T[3]*y + T[5];
              b.x0 = Math.min(b.x0, X); b.y0 = Math.min(b.y0, Y); b.x1 = Math.max(b.x1, X); b.y1 = Math.max(b.y1, Y);
            });
          }
        }
      };
      rec(ly, f, m, 0);
      return b.x0 === Infinity ? null : b;
    }

    begin(w, h) {
      this.w = w; this.h = h; this.cd = 0;
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      this.ctx = c.getContext('2d'); return c;
    }
    buf(i) {
      const b = this.bufs[i] || (this.bufs[i] = document.createElement('canvas'));
      if (b.width !== this.w || b.height !== this.h) { b.width = this.w; b.height = this.h; }
      const c = b.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, this.w, this.h);
      return b;
    }
    drawTL(tl, f, m, fx, depth) {
      if (!tl || depth > 24) return;
      const L = tl.L || [];
      for (let i = L.length - 1; i >= 0; i--) {
        const ly = L[i]; if (ly.LT === 'Clp' || ly.LT === 'Fld') continue;
        const clip = ly.Clpb && L.find(x => x.LT === 'Clp' && x.LN === ly.Clpb);
        if (clip) this.drawClipped(ly, clip, f, m, fx, depth); else this.drawLayer(ly, f, m, fx, depth);
      }
    }
    drawLayer(ly, f, m, fx, depth) {
      const fr = frameAt(ly, f); if (!fr) return;
      for (const e of fr.E || []) {
        if (e.SI) {
          const t = this.sym.get(e.SI.SN); if (!t) continue;
          this.drawTL(t, localFrame(e.SI, f - fr.I, t), mul(m, mat(e.SI)), fxMul(fx, fxOf(e.SI.C)), depth + 1);
        } else if (e.ASI) this.drawASI(e.ASI, m, fx);
      }
    }
    drawClipped(ly, clip, f, m, fx, depth) {
      const dst = this.ctx, k = this.cd; this.cd += 2;
      const A = this.buf(k), B = this.buf(k + 1);
      this.ctx = A.getContext('2d'); this.drawLayer(ly, f, m, fx, depth);
      this.ctx = B.getContext('2d'); this.drawLayer(clip, f, m, null, depth);
      const c = A.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'destination-in'; c.drawImage(B, 0, 0);
      c.globalCompositeOperation = 'source-over';
      this.ctx = dst; dst.setTransform(1, 0, 0, 1, 0, 0); dst.drawImage(A, 0, 0);
      this.cd = k;
    }
    drawASI(a, m, fx) {
      const s = this.idx.get(a.N); if (!s || !s.img) return;
      const c = this.ctx; let src = s.img, sx = s.px, sy = s.py;
      if (!fxId(fx)) {
        const t = document.createElement('canvas'); t.width = s.pw; t.height = s.ph;
        const tc = t.getContext('2d'); tc.drawImage(s.img, s.px, s.py, s.pw, s.ph, 0, 0, s.pw, s.ph);
        const id = tc.getImageData(0, 0, s.pw, s.ph), d = id.data;
        for (let i = 0; i < d.length; i += 4) {
          d[i] = d[i]*fx.rm + fx.ro; d[i+1] = d[i+1]*fx.gm + fx.go; d[i+2] = d[i+2]*fx.bm + fx.bo; d[i+3] = d[i+3]*fx.am + fx.ao;
        }
        tc.putImageData(id, 0, 0); src = t; sx = sy = 0;
      }
      c.setTransform(...mul(m, mat(a)));
      if (s.rot) c.transform(0, -1, 1, 0, 0, s.w);
      c.drawImage(src, sx, sy, s.pw, s.ph, 0, 0, s.w, s.h);
    }
  }

  const hash = d => { let h = 2166136261; for (let i = 0; i < d.length; i++) { h ^= d[i]; h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + d.length.toString(36); };

  // Renderiza «ly recortada por clip» en el frame f. Devuelve null (nada visible) o { name, bx, by }.
  function renderFrame(st, rend, ly, clip, f) {
    const bC = rend.bounds(ly, f, I), bK = rend.bounds(clip, f, I); if (!bC || !bK) return null;
    const x0 = Math.max(bC.x0, bK.x0), y0 = Math.max(bC.y0, bK.y0), x1 = Math.min(bC.x1, bK.x1), y1 = Math.min(bC.y1, bK.y1);
    if (x1 - x0 <= 0 || y1 - y0 <= 0) return null;
    const bx = Math.floor(x0), by = Math.floor(y0), w = Math.ceil(x1) - bx, h = Math.ceil(y1) - by;
    if (w > MAXDIM || h > MAXDIM) throw new Error('sprite de ' + w + '×' + h + ' px (máx. ' + MAXDIM + ')');
    const cv = rend.begin(w, h);
    rend.drawClipped(ly, clip, f, [1, 0, 0, 1, -bx, -by], null, 0);
    // recorta el espacio transparente
    const d = cv.getContext('2d').getImageData(0, 0, w, h).data;
    let l = w, t = h, r = -1, b = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 0) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y; }
    if (r < 0) return null;
    const cw = r - l + 1, ch = b - t + 1, out = document.createElement('canvas'); out.width = cw; out.height = ch;
    out.getContext('2d').drawImage(cv, l, t, cw, ch, 0, 0, cw, ch);
    const hs = hash(out.getContext('2d').getImageData(0, 0, cw, ch).data);
    let e = st.byHash.get(hs);
    if (!e) {
      const name = 'mask_' + st.n++;
      e = { name, x: 0, y: 0, w: cw, h: ch, rot: false, img: out, px: 0, py: 0, pw: cw, ph: ch, kx: 1, ky: 1, map: BAKED_MAP, baked: true };
      st.byHash.set(hs, e); st.byName.set(name, e);
    }
    return { name: e.name, bx: bx + l, by: by + t };
  }

  // Hornea las máscaras de anim (ya clonado). mode: 'bake' | 'bakedrop'. Devuelve { pairs, baked, dropped, frames }.
  function bake(anim, atlas, mode, log) {
    const st = atlas._bake || (atlas._bake = { byHash: new Map(), byName: new Map(), render: new Map(), n: 0 });
    const sym = new Map(); Object.entries(atlas.lib || {}).forEach(([k, tl]) => sym.set(k, tl));
    ((anim.SD && anim.SD.S) || []).forEach(s => sym.set(s.SN, s.TL));
    const tls = [['(timeline principal)', anim.AN && anim.AN.TL]].concat(((anim.SD && anim.SD.S) || []).map(s => [s.SN, s.TL])).filter(x => x[1] && x[1].L);
    const rend = new Rend(sym, atlas.spriteIdx), res = { pairs: 0, baked: 0, dropped: 0, frames: 0 };
    for (const [tname, tl] of tls) {
      const L = tl.L;
      const pairs = L.filter(l => l.Clpb).map(l => ({ ly: l, clip: L.find(x => x.LT === 'Clp' && x.LN === l.Clpb) })).filter(p => p.clip);
      for (const { ly, clip } of pairs) {
        res.pairs++;
        const why = problems(sym, ly).concat(problems(sym, clip));
        if (why.length) {
          if (mode === 'bakedrop') { ly._drop = true; res.dropped++; log('! ' + tname + '/' + ly.LN + ': no se puede hornear (' + [...new Set(why)].join(', ') + '); se quitó la capa y su máscara'); }
          else { log('! ' + tname + '/' + ly.LN + ': no se puede hornear (' + [...new Set(why)].join(', ') + '); se deja la máscara tal cual'); }
          continue;
        }
        try {
          const f0 = Math.min(...ly.FR.map(x => x.I)), f1 = Math.max(...ly.FR.map(x => x.I + x.DU)), FR = [];
          for (let f = f0; f < f1; f++) {
            const fr = frameAt(ly, f); if (!fr || !(fr.E || []).length) continue;
            const key = tname + '|' + ly.LN + '|' + f; let r = st.render.get(key);
            if (r === undefined) { r = renderFrame(st, rend, ly, clip, f); st.render.set(key, r); }
            res.frames++;
            if (!r) continue;
            const last = FR[FR.length - 1];
            if (last && last.I + last.DU === f && last._n === r.name && last._x === r.bx && last._y === r.by) last.DU++;
            else FR.push({ I: f, DU: 1, E: [{ ASI: { N: r.name, MX: [1, 0, 0, 1, r.bx, r.by] } }], _n: r.name, _x: r.bx, _y: r.by });
          }
          FR.forEach(x => { delete x._n; delete x._x; delete x._y; });
          ly.FR = FR; delete ly.Clpb; res.baked++;
        } catch (e) {
          log('! ' + tname + '/' + ly.LN + ': no se pudo hornear (' + e.message + ')');
        }
      }
      // quita las capas máscara que ya no recortan nada (sus capas se hornearon o se soltaron)
      const clips = new Set(pairs.map(p => p.clip)), alive = L.filter(l => !l._drop);
      tl.L = alive.filter(l => !(clips.has(l) && !alive.some(x => x.Clpb === l.LN)));
    }
    // deja disponibles los sprites nuevos para la vista previa y la comprobación de sprites
    st.byName.forEach((e, n) => atlas.spriteIdx.set(n, e));
    return res;
  }

  // Cuenta las máscaras (pares recortada/máscara) de un Animation.json.
  function count(anim) {
    let n = 0;
    (function w(o) {
      if (Array.isArray(o)) return o.forEach(w);
      if (!o || typeof o !== 'object') return;
      if (Array.isArray(o.L)) n += o.L.filter(l => l && l.Clpb).length;
      Object.values(o).forEach(w);
    })(anim);
    return n;
  }


  // Sprites horneados que usa el Animation.json final.
  function usedEntries(st, anim) {
    const used = new Set();
    (function w(o) {
      if (Array.isArray(o)) return o.forEach(w);
      if (!o || typeof o !== 'object') return;
      if (o.ASI && st.byName.has(o.ASI.N)) used.add(o.ASI.N);
      Object.values(o).forEach(w);
    })(anim);
    return [...used].map(n => st.byName.get(n)).sort((a, b) => b.w * b.h - a.w * a.h);
  }

  // Mete los sprites horneados DENTRO del primer spritemap (mismo .json y .png): primero en los huecos libres del
  // atlas y, si no caben, ampliando la imagen hacia abajo. fit = opción de ajuste de tamaño ('json' | 'img' | 'off').
  // Devuelve { json, canvas, added, w, h } o null si no hay nada que añadir / no hay imagen.
  function merge(atlas, anim, fit) {
    const st = atlas._bake, map = atlas.maps && atlas.maps[0];
    if (!st || !map || !map.img || !map.imgName) return null;
    const ents = usedEntries(st, anim); if (!ents.length) return null;
    const up = fit === 'img' && map.mismatch;                       // imagen estirada al tamaño del JSON
    const bw = up ? map.metaSize.w : map.img.width, bh = up ? map.metaSize.h : map.img.height;
    const occ = map.rects.map(e => up ? [e.x, e.y, e.w, e.h] : [e.px, e.py, e.pw, e.ph]);
    const jr = map.rects.map(e => (up || (map.mismatch && fit !== 'json')) ? [e.x, e.y, e.w, e.h] : [e.px, e.py, e.pw, e.ph]);
    const G = 8, EXT = 4096, gw = Math.ceil(bw / G), gh = Math.ceil(bh / G) + EXT / G, grid = new Uint8Array(gw * gh);
    const mark = (x, y, w, h) => {
      const x0 = Math.max(0, Math.floor(x / G)), y0 = Math.max(0, Math.floor(y / G)), x1 = Math.min(gw, Math.ceil((x + w) / G)), y1 = Math.min(gh, Math.ceil((y + h) / G));
      for (let cy = y0; cy < y1; cy++) for (let cx = x0; cx < x1; cx++) grid[cy * gw + cx] = 1;
    };
    occ.forEach(r => mark(r[0] - PAD, r[1] - PAD, r[2] + 2 * PAD, r[3] + 2 * PAD));
    let sat = new Int32Array((gw + 1) * (gh + 1));
    const build = () => {
      for (let y = 1; y <= gh; y++) { let row = 0; for (let x = 1; x <= gw; x++) { row += grid[(y - 1) * gw + x - 1]; sat[y * (gw + 1) + x] = sat[(y - 1) * (gw + 1) + x] + row; } }
    };
    const free = (cx, cy, cw, ch) => { const W = gw + 1; return sat[(cy + ch) * W + cx + cw] - sat[cy * W + cx + cw] - sat[(cy + ch) * W + cx] + sat[cy * W + cx] === 0; };
    build();
    const placed = []; let H = bh;
    for (const e of ents) {
      const cw = Math.ceil((e.w + 2 * PAD) / G), ch = Math.ceil((e.h + 2 * PAD) / G); let hit = null;
      for (let cy = 0; cy + ch <= gh && !hit; cy++) for (let cx = 0; cx + cw <= gw; cx++) if (free(cx, cy, cw, ch)) { hit = [cx, cy]; break; }
      if (!hit) throw new Error('no hay sitio para ' + e.name + ' (' + e.w + '×' + e.h + ')');
      const x = hit[0] * G + PAD, y = hit[1] * G + PAD;
      mark(x - PAD, y - PAD, e.w + 2 * PAD, e.h + 2 * PAD); build();
      placed.push({ e, x, y }); H = Math.max(H, y + e.h + PAD);
    }
    const cv = document.createElement('canvas'); cv.width = bw; cv.height = H;
    const c = cv.getContext('2d'); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    c.drawImage(map.img, 0, 0, bw, bh);
    placed.forEach(({ e, x, y }) => c.drawImage(e.img, x, y));
    const wrapped = !!(map.data.ATLAS.SPRITES[0] && map.data.ATLAS.SPRITES[0].SPRITE);
    const line = o => JSON.stringify(wrapped ? { SPRITE: o } : o);
    const lines = map.sprites.map((s, i) => line(Object.assign({}, s, { x: jr[i][0], y: jr[i][1], w: jr[i][2], h: jr[i][3] })))
      .concat(placed.map(({ e, x, y }) => line({ name: e.name, x, y, w: e.w, h: e.h, rotated: false })));
    const meta = JSON.parse(JSON.stringify(map.data.meta || {})); meta.size = { w: bw, h: H };
    const rest = JSON.parse(JSON.stringify(map.data)); delete rest.ATLAS; delete rest.meta;
    const extra = Object.keys(rest).map(k => ',' + JSON.stringify(k) + ':' + JSON.stringify(rest[k])).join('');
    return { json: '{"ATLAS":{"SPRITES":[\n' + lines.join(',\n') + '\n]},"meta":' + JSON.stringify(meta) + extra + '}',
      canvas: cv, added: placed.length, w: bw, h: H, grew: H > bh };
  }

  // Alternativa sin spritemap previo: empaqueta en páginas (spritemapN.png/json) los sprites horneados que usa el Animation.json final.
  function pages(atlas, anim, taken) {
    const st = atlas._bake; if (!st) return [];
    const used = new Set();
    (function w(o) {
      if (Array.isArray(o)) return o.forEach(w);
      if (!o || typeof o !== 'object') return;
      if (o.ASI && st.byName.has(o.ASI.N)) used.add(o.ASI.N);
      Object.values(o).forEach(w);
    })(anim);
    const ents = [...used].map(n => st.byName.get(n)).sort((a, b) => b.h - a.h || b.w - a.w), out = [];
    let cur = null, x = PAD, y = PAD, rowH = 0, k = 1;
    const nextName = () => { while (taken.has(('spritemap' + k).toLowerCase())) k++; taken.add(('spritemap' + k).toLowerCase()); return 'spritemap' + (k++); };
    const newPage = () => { cur = { base: nextName(), items: [], w: 0, h: 0 }; out.push(cur); x = PAD; y = PAD; rowH = 0; };
    for (const e of ents) {
      if (!cur) newPage();
      if (x + e.w + PAD > PAGE) { x = PAD; y += rowH + PAD; rowH = 0; }
      if (y + e.h + PAD > PAGE) { newPage(); }
      cur.items.push({ e, x, y }); x += e.w + PAD; rowH = Math.max(rowH, e.h);
      cur.w = Math.max(cur.w, x); cur.h = Math.max(cur.h, y + rowH + PAD);
    }
    return out.map(p => {
      const cv = document.createElement('canvas'); cv.width = p.w; cv.height = p.h; const c = cv.getContext('2d');
      p.items.forEach(({ e, x, y }) => c.drawImage(e.img, x, y));
      const lines = p.items.map(({ e, x, y }) => JSON.stringify({ SPRITE: { name: e.name, x, y, w: e.w, h: e.h, rotated: false } }));
      const meta = { app: 'AdobeAnimate-AtlasToolFixer', version: '1', image: p.base + '.png', format: 'RGBA8888', size: { w: p.w, h: p.h }, resolution: '1' };
      return { base: p.base, canvas: cv, json: '{"ATLAS":{"SPRITES":[\n' + lines.join(',\n') + '\n]},"meta":' + JSON.stringify(meta) + '}', count: p.items.length };
    });
  }

  g.Masks = { bake, count, pages, merge };
})(window);
