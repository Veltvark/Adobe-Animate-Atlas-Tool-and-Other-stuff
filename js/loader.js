// Carga carpetas / zips / archivos sueltos y los agrupa en atlas (cada carpeta con Animation.json).
(function (g) {
  const strip = t => t.replace(/^\uFEFF/, '');
  const parse = async b => { try { return JSON.parse(strip(await b.text())); } catch (e) { return null; } };

  async function unzip(f) {
    const z = await JSZip.loadAsync(f), out = [];
    for (const [p, e] of Object.entries(z.files)) if (!e.dir) out.push({ path: p, blob: await e.async('blob') });
    return out;
  }

  async function walk(entry, out) {
    if (entry.isFile) {
      const f = await new Promise(r => entry.file(r));
      if (/\.zip$/i.test(f.name)) out.push(...await unzip(f));
      else out.push({ path: entry.fullPath.replace(/^\//, ''), blob: f });
    } else {
      const rd = entry.createReader(); let batch;
      do { batch = await new Promise((ok, no) => rd.readEntries(ok, no)); for (const e of batch) await walk(e, out); } while (batch.length);
    }
  }

  // Garantiza una carpeta raiz comun para todas las rutas.
  function normalize(list, hint) {
    const first = list.map(e => e.path.split('/')[0]);
    const common = list.every(e => e.path.includes('/')) && first.every(x => x === first[0]);
    if (!common) list.forEach(e => e.path = (hint || 'atlas') + '/' + e.path);
    return list;
  }

  async function fromInput(files) {
    const out = []; let hint = '';
    for (const f of files) {
      if (/\.zip$/i.test(f.name)) { hint = f.name.replace(/\.zip$/i, ''); out.push(...await unzip(f)); }
      else out.push({ path: f.webkitRelativePath || f.name, blob: f });
    }
    return normalize(out, hint);
  }

  async function fromDrop(dt) {
    const ents = [...dt.items].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean), out = [];
    for (const e of ents) await walk(e, out);
    return normalize(out);
  }

  function loadImage(blob) {
    return new Promise(res => {
      const img = new Image(); img.onload = () => res(img); img.onerror = () => res(null);
      img.src = URL.createObjectURL(blob);
    });
  }


  // ¿El PNG es totalmente opaco (sin canal alfa útil)? Se mira una versión reducida.
  function isOpaque(img) {
    try {
      const k = Math.min(1, 1024 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
      const x = c.getContext('2d'); x.drawImage(img, 0, 0, c.width, c.height);
      const d = x.getImageData(0, 0, c.width, c.height).data;
      for (let i = 3; i < d.length; i += 4) if (d[i] < 255) return false;
      return true;
    } catch (e) { return false; }
  }

  // Registra un spritemap (json + imagen). Si la imagen no mide lo mismo que meta.size del JSON
  // (p. ej. el PNG se redujo para que cupiera en memoria), calcula el rectángulo real de cada sprite
  // en la imagen (px,py,pw,ph) y el factor (kx,ky) con el que hay que compensar las matrices.
  function registerMap(a, jsonName, imgName, data, img) {
    const sprites = (data.ATLAS.SPRITES || []).map(s => s.SPRITE || s);
    const ms = data.meta && data.meta.size && data.meta.size.w > 0 && data.meta.size.h > 0 ? data.meta.size : null;
    const sx = ms && img ? img.width / ms.w : 1, sy = ms && img ? img.height / ms.h : 1;
    const mismatch = !!(ms && img && (Math.abs(sx - 1) > 0.0005 || Math.abs(sy - 1) > 0.0005));
    const map = { name: jsonName, imgName, img, data, sprites, sx, sy, mismatch, metaSize: ms ? { w: ms.w, h: ms.h } : null,
      opaque: img ? isOpaque(img) : false, rects: [] };
    sprites.forEach(s => {
      const px = Math.round(s.x * sx), py = Math.round(s.y * sy);
      const pw = Math.max(1, Math.round((s.x + s.w) * sx) - px), ph = Math.max(1, Math.round((s.y + s.h) * sy) - py);
      const rot = !!s.rotated;
      // si el sprite está girado en el atlas, sus ejes locales quedan intercambiados
      const e = { x: s.x, y: s.y, w: s.w, h: s.h, rot, img, px, py, pw, ph,
        kx: rot ? s.h / ph : s.w / pw, ky: rot ? s.w / pw : s.h / ph, map };
      a.spriteIdx.set(s.name, e); map.rects.push(e);
    });
    a.maps.push(map);
  }

  async function loadMaps(a) {
    for (const j of a.assets.filter(x => /\.json$/i.test(x.name))) {
      const data = await parse(j.blob); if (!data || !data.ATLAS) continue;
      const base = j.name.replace(/\.json$/i, '');
      const pics = a.assets.filter(x => /\.(png|webp)$/i.test(x.name)), jsons = a.assets.filter(x => /\.json$/i.test(x.name));
      // por nombre; si hay un solo json y una sola imagen, se emparejan aunque se llamen distinto
      const imgAsset = a.assets.find(x => x.name.toLowerCase().startsWith(base.toLowerCase() + '.') && !/\.json$/i.test(x.name)) ||
        (pics.length === 1 && jsons.length === 1 ? pics[0] : null);
      const img = imgAsset ? await loadImage(imgAsset.blob) : null;
      registerMap(a, j.name, imgAsset && imgAsset.name, data, img);
    }
  }

  async function group(entries) {
    const byPath = new Map(entries.map(e => [e.path, e.blob])), dirs = new Set();
    for (const p of byPath.keys()) {
      const parts = p.split('/');
      if (parts.pop().toLowerCase() === 'animation.json' && !parts.includes('LIBRARY')) dirs.add(parts.join('/'));
    }
    const atlases = [];
    for (const dir of [...dirs].sort()) {
      const pre = dir + '/';
      const a = { dir, root: dir.split('/')[0], rel: dir.split('/').slice(1).join('/'), name: dir.split('/').pop(),
        lib: {}, assets: [], maps: [], spriteIdx: new Map(), renames: {}, anim: null, meta: null };
      for (const [p, b] of byPath) {
        if (!p.startsWith(pre)) continue;
        const r = p.slice(pre.length);
        if (r.toLowerCase() === 'animation.json') a.anim = await parse(b);
        else if (r === 'metadata.json') a.meta = await parse(b);
        else if (/^LIBRARY\/.+\.json$/i.test(r)) { const t = await parse(b); if (t) a.lib[r.slice(8, -5)] = t; }
        else if (/^spritemap[^/]*\.(json|png|webp)$/i.test(r)) a.assets.push({ name: r, blob: b });
      }
      if (!a.anim) continue;
      await loadMaps(a); atlases.push(a);
    }
    return atlases;
  }

  // Charts FNF: cualquier .json con song.notes[].sectionNotes
  async function charts(entries) {
    const out = [];
    for (const e of entries) {
      const n = e.path.split('/').pop();
      if (!/\.json$/i.test(n) || /^(spritemap|animation|metadata)/i.test(n) || e.path.includes('/LIBRARY/')) continue;
      const d = await parse(e.blob);
      const s = d && (d.song && typeof d.song === 'object' ? d.song : d);
      if (s && Array.isArray(s.notes) && s.notes.some(x => x && Array.isArray(x.sectionNotes))) out.push({ name: n, data: d });
    }
    return out;
  }

  // Animation + spritemap json + png sueltos, con cualquier nombre (se detectan por contenido).
  async function looseAtlas(entries) {
    let anim = null; const maps = [], imgs = [];
    for (const e of entries) {
      const n = e.path.split('/').pop();
      if (/\.(png|webp)$/i.test(n)) imgs.push({ name: n, blob: e.blob });
      else if (/\.json$/i.test(n)) {
        const d = await parse(e.blob); if (!d) continue;
        if (d.ATLAS) maps.push({ name: n, blob: e.blob, data: d }); else if ((d.AN || d.ANIMATION) && !anim) anim = d;
      }
    }
    if (!anim) return null;
    const a = { dir: 'atlas', root: 'atlas', rel: '', name: (anim.AN && anim.AN.N) || (anim.ANIMATION && anim.ANIMATION.name) || 'atlas', lib: {}, assets: [],
      maps: [], spriteIdx: new Map(), renames: {}, anim, meta: null };
    for (const m of maps) {
      const base = m.name.replace(/\.json$/i, '').toLowerCase();
      const im = imgs.find(i => i.name.toLowerCase().replace(/\.(png|webp)$/, '') === base) || (maps.length === 1 ? imgs[0] : null);
      a.assets.push({ name: m.name, blob: m.blob });
      let img = null; if (im) { a.assets.push(im); img = await loadImage(im.blob); }
      registerMap(a, m.name, im && im.name, m.data, img);
    }
    return a;
  }

  g.Loader = { fromInput, fromDrop, group, charts, looseAtlas };
})(window);
