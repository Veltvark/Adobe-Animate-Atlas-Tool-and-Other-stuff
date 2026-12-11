// Exportar cada personaje del atlas como atlas Sparrow (PNG + XML).
// Un "personaje" = una carpeta de capas de la timeline principal; las capas que no están en ninguna carpeta forman otro personaje.
(function (g) {
  const GENERIC = /^(carpeta|folder|capa|layer|dossier|ordner|cartella|pasta)[ _-]*\d*$/i;
  const clean = s => String(s).trim().replace(/[^\w\-.]+/g, '_') || 'personaje';
  const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const frameAt = (l, f) => (l.FR || []).find(x => f >= x.I && f < x.I + x.DU);

  // Nombre probable cuando la carpeta no tiene un nombre útil: prefijo más largo compartido por la mitad de los símbolos usados.
  function guess(layers) {
    const names = new Set();
    layers.forEach(l => (l.FR || []).forEach(fr => (fr.E || []).forEach(e => {
      if (e.SI && e.SI.SN && !/^_bta_asi/i.test(e.SI.SN)) names.add(e.SI.SN.toLowerCase());
    })));
    const n = names.size; if (n < 2) return null;
    const cnt = new Map();
    names.forEach(s => { for (let i = 2; i <= Math.min(12, s.length); i++) { const p = s.slice(0, i); cnt.set(p, (cnt.get(p) || 0) + 1); } });
    let best = null;
    cnt.forEach((c, p) => { if (c >= n / 2 && /^[a-z0-9]+$/.test(p) && (!best || p.length > best.length)) best = p; });
    return best;
  }

  // Personajes de la timeline principal: [{ key, name, layers }]. key = nombre de la carpeta ('' = capas sin carpeta).
  function chars(anim) {
    const L = (anim.AN && anim.AN.TL && anim.AN.TL.L) || [], fold = n => L.find(x => x.LT === 'Fld' && x.LN === n);
    const top = l => { let p = l.PL, i = 0; while (p && i++ < 20) { const f = fold(p); if (!f || !f.PL) return p; p = f.PL; } return ''; };
    const groups = new Map();
    L.forEach(l => { if (l.LT === 'Fld') return; const k = top(l); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(l); });
    const out = [];
    groups.forEach((layers, key) => {
      if (!layers.some(l => (l.FR || []).some(fr => (fr.E || []).length))) return;   // carpetas vacías fuera
      const name = key && !GENERIC.test(key) ? key : (guess(layers) || key || 'principal');
      out.push({ key, name: clean(name).toLowerCase(), layers });
    });
    return out;
  }

  // Animaciones sugeridas: tramos de frames con contenido, cortados por etiquetas de frame si las hay.
  function detect(name, layers) {
    const total = Math.max(0, ...layers.map(l => Math.max(0, ...(l.FR || []).map(f => f.I + f.DU))));
    const lab = new Map();
    layers.forEach(l => (l.FR || []).forEach(fr => { if (typeof fr.N === 'string' && !lab.has(fr.I)) lab.set(fr.I, fr.N); }));
    const runs = []; let cur = null;
    for (let f = 0; f < total; f++) {
      const vis = layers.some(l => l.LT !== 'Clp' && (fr => fr && (fr.E || []).length)(frameAt(l, f)));
      if (!vis) { cur = null; continue; }
      if (!cur || lab.has(f)) { cur = { name: lab.get(f) || '', start: f, end: f }; runs.push(cur); } else cur.end = f;
    }
    const unl = runs.filter(r => !r.name).length; let n = 0;
    runs.forEach(r => { if (!r.name) r.name = unl > 1 ? name + (++n) : name; });
    return runs;
  }

  // ---- bounding box y hash de un frame renderizado ----
  function bounds(u, w, h) {
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) {
      const o = y * w; let a = -1, b = -1;
      for (let x = 0; x < w; x++) if (u[o + x] >>> 24) { a = x; break; }
      if (a < 0) continue;
      for (let x = w - 1; x >= a; x--) if (u[o + x] >>> 24) { b = x; break; }
      if (a < x0) x0 = a; if (b > x1) x1 = b; if (y < y0) y0 = y; y1 = y;
    }
    return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }
  function hash(u, w, b) {
    let h1 = 2166136261 >>> 0, h2 = 5381;
    for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x, o = y * w; x < b.x + b.w; x++) {
      const v = u[o + x]; h1 = Math.imul(h1 ^ v, 16777619) >>> 0; h2 = (Math.imul(h2, 33) + v) >>> 0;
    }
    return b.w + 'x' + b.h + ':' + h1 + ':' + h2;
  }

  // ---- empaquetado por estantes: prueba varios anchos y se queda con el de menor área que quepa en max×max ----
  function pack(rs, max, gap) {
    const order = rs.map((_, i) => i).sort((a, b) => rs[b].h - rs[a].h);
    const area = rs.reduce((s, r) => s + (r.w + gap) * (r.h + gap), 0), minW = Math.max(...rs.map(r => r.w));
    let best = null;
    for (let W = Math.max(minW, Math.ceil(Math.sqrt(area))); W <= max; W = Math.ceil(W * 1.12)) {
      let x = 0, y = 0, rowH = 0; const pos = [];
      for (const i of order) {
        const r = rs[i]; if (x + r.w > W) { x = 0; y += rowH + gap; rowH = 0; }
        pos[i] = { x, y }; x += r.w + gap; rowH = Math.max(rowH, r.h);
      }
      const H = y + rowH;
      if (H <= max && (!best || W * H < best.W * best.H)) best = { W, H, pos };
      if (W >= max) break;
    }
    return best;
  }

  const tick = () => new Promise(r => setTimeout(r));

  // anims: [{name,start,end}]. Devuelve { png, xml, info }.
  async function build(player, atlas, ch, o, say) {
    const md = atlas.out.anim.MD || {}, W = md.W || 1920, H = md.H || 1080;
    const pad = Math.round(Math.max(W, H) * .15), RW = W + 2 * pad, RH = H + 2 * pad;
    const cv = document.createElement('canvas'); cv.width = RW; cv.height = RH;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    const items = []; ch.anims.forEach(a => { for (let f = a.start; f <= a.end; f++) items.push({ a, f, i: f - a.start }); });
    if (!items.length) throw new Error('sin animaciones');

    // pasada 1: caja de contenido de cada frame y frames idénticos
    const uniq = new Map();
    for (let n = 0; n < items.length; n++) {
      const it = items[n];
      player.renderLayers(cv, ch.layers, it.f, [1, 0, 0, 1, pad, pad]);
      const d = cx.getImageData(0, 0, RW, RH), u = new Uint32Array(d.data.buffer);
      it.b = bounds(u, RW, RH);
      if (it.b) { it.key = hash(u, RW, it.b); if (!uniq.has(it.key)) uniq.set(it.key, { f: it.f, b: it.b }); }
      if (n % 6 === 0) { say(ch.name + ': analizando ' + (n + 1) + '/' + items.length); await tick(); }
    }
    const us = [...uniq.values()]; if (!us.length) throw new Error('no hay nada visible en ese rango');
    const blank = items.some(it => !it.b);

    // escala: la pedida, bajándola hasta que todo quepa en el tamaño máximo
    let k = o.scale, P = null;
    for (let t = 0; t < 40 && !P; t++) {
      const SW = Math.ceil(RW * k), SH = Math.ceil(RH * k);
      us.forEach(u => {
        const x0 = Math.max(0, Math.floor(u.b.x * k)), y0 = Math.max(0, Math.floor(u.b.y * k));
        u.r = { x0, y0, w: Math.max(1, Math.min(SW, Math.ceil((u.b.x + u.b.w) * k)) - x0), h: Math.max(1, Math.min(SH, Math.ceil((u.b.y + u.b.h) * k)) - y0) };
      });
      const rs = us.map(u => ({ w: u.r.w, h: u.r.h })); if (blank) rs.push({ w: 1, h: 1 });
      P = pack(rs, o.max, 2);
      if (!P) k *= .9;
    }
    if (!P) throw new Error('no cabe ni reduciendo la escala');
    us.forEach((u, i) => u.pos = P.pos[i]);

    // posición de cada frame dentro de su "marco" común (la unión de todos los frames del personaje)
    items.forEach(it => {
      if (!it.b) return;
      const u = uniq.get(it.key);
      it.tx = u.r.x0 + Math.round((it.b.x - u.b.x) * k); it.ty = u.r.y0 + Math.round((it.b.y - u.b.y) * k); it.u = u;
    });
    const vis = items.filter(it => it.b);
    const ux = Math.min(...vis.map(it => it.tx)), uy = Math.min(...vis.map(it => it.ty));
    const fw = Math.max(...vis.map(it => it.tx + it.u.r.w)) - ux, fh = Math.max(...vis.map(it => it.ty + it.u.r.h)) - uy;

    // pasada 2: dibuja solo los frames distintos, ya a la escala final
    const sheet = document.createElement('canvas'); sheet.width = P.W; sheet.height = P.H; const sx = sheet.getContext('2d');
    const sc = document.createElement('canvas'); sc.width = Math.ceil(RW * k); sc.height = Math.ceil(RH * k);
    for (let n = 0; n < us.length; n++) {
      const u = us[n];
      player.renderLayers(sc, ch.layers, u.f, [k, 0, 0, k, pad * k, pad * k]);
      sx.drawImage(sc, u.r.x0, u.r.y0, u.r.w, u.r.h, u.pos.x, u.pos.y, u.r.w, u.r.h);
      if (n % 6 === 0) { say(ch.name + ': dibujando ' + (n + 1) + '/' + us.length); await tick(); }
    }

    const bp = blank ? P.pos[us.length] : null, L = ['<?xml version="1.0" encoding="utf-8"?>', '<TextureAtlas imagePath="' + esc(ch.name) + '.png">'];
    items.forEach(it => {
      const nm = esc(it.a.name) + String(it.i).padStart(4, '0');
      if (it.b) L.push('\t<SubTexture name="' + nm + '" x="' + it.u.pos.x + '" y="' + it.u.pos.y + '" width="' + it.u.r.w + '" height="' + it.u.r.h +
        '" frameX="' + (ux - it.tx) + '" frameY="' + (uy - it.ty) + '" frameWidth="' + fw + '" frameHeight="' + fh + '"/>');
      else L.push('\t<SubTexture name="' + nm + '" x="' + bp.x + '" y="' + bp.y + '" width="1" height="1" frameX="0" frameY="0" frameWidth="' + fw + '" frameHeight="' + fh + '"/>');
    });
    L.push('</TextureAtlas>');
    const png = await new Promise(r => sheet.toBlob(r, 'image/png'));
    return { png, xml: L.join('\n') + '\n', info: ch.name + ': ' + items.length + ' frames (' + us.length + ' distintos) · hoja ' + P.W + '×' + P.H +
      ' · escala ' + Math.round(k * 100) + ' %' + (k < o.scale - 1e-6 ? ' (reducida para que quepa en ' + o.max + ')' : '') };
  }

  g.Sparrow = { chars, detect, build, clean };
})(window);
