// AdobeAnimate-AtlasToolFixer
// Port a JS de convertir_atlas_psych.py: formato largo -> corto, LIBRARY -> SD.S, MX -> M3D, renombrado de animaciones.
(function (g) {
  const clone = o => JSON.parse(JSON.stringify(o));

  // ---------- Formato "largo" de Adobe Animate / BTA (ANIMATION, SYMBOL_DICTIONARY, ...) -> formato "corto" (AN, SD, ...) ----------
  const KEYS = {
    ANIMATION: 'AN', name: 'N', SYMBOL_name: 'SN', STAGE_INSTANCE: 'STI', TIMELINE: 'TL', LAYERS: 'L',
    Layer_name: 'LN', Layer_type: 'LT', Clipped_by: 'Clpb', Frames: 'FR', index: 'I', duration: 'DU', elements: 'E',
    SYMBOL_Instance: 'SI', ATLAS_SPRITE_instance: 'ASI', Instance_Name: 'IN', symbolType: 'ST', firstFrame: 'FF',
    loop: 'LP', transformationPoint: 'TRP', Matrix: 'MX', Matrix3D: 'M3D', DecomposedMatrix: 'DMT',
    Position: 'POS', Rotation: 'RT', Scaling: 'SC', color: 'C', mode: 'M', brightness: 'BRT', tintColor: 'TC',
    tintMultiplier: 'TM', alphaMultiplier: 'AM', RedMultiplier: 'RM', redMultiplier: 'RM', greenMultiplier: 'GM',
    blueMultiplier: 'BM', redOffset: 'RO', greenOffset: 'GO', blueOffset: 'BO', alphaOffset: 'AO',
    filters: 'F', GlowFilter: 'GF', BlurFilter: 'BLF', DropShadowFilter: 'DSF', BevelFilter: 'BF',
    GradientGlowFilter: 'GGF', GradientBevelFilter: 'GBF', AdjustColorFilter: 'ACF', blurX: 'BLX', blurY: 'BLY', quality: 'Q',
    SYMBOL_DICTIONARY: 'SD', Symbols: 'S', metadata: 'MD', version: 'V', backgroundColor: 'BGC',
    width: 'W', height: 'H', asVersion: 'ASV', framerate: 'FRT'
  };
  const VALS = {
    ST: { graphic: 'G', movieclip: 'MC', button: 'B' },
    LP: { loop: 'LP', playonce: 'PO', singleframe: 'SF' },
    LT: { Clipper: 'Clp', Folder: 'Fld' },
    M: { Brightness: 'CBRT', Tint: 'T', Alpha: 'CA', Advanced: 'AD' }
  };

  function matrix3dToArray(m) {
    if (Array.isArray(m)) return m;
    const k = []; for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) k.push(m['m' + r + c]);
    return k.every(v => typeof v === 'number') ? k : null;
  }

  // Devuelve { out, renamed }. Si ya viene en formato corto no cambia nada (renamed = 0).
  function normalize(root) {
    let renamed = 0;
    const out = (function w(o) {
      if (Array.isArray(o)) return o.map(w);
      if (!o || typeof o !== 'object') return o;
      const r = {};
      for (const k of Object.keys(o)) {
        const nk = KEYS[k] || k; let v = o[k];
        if (nk !== k) renamed++;
        if (nk === 'M3D' && v && typeof v === 'object' && !Array.isArray(v)) v = matrix3dToArray(v) || v;
        v = w(v);
        if (typeof v === 'string' && VALS[nk] && VALS[nk][v]) { v = VALS[nk][v]; renamed++; }
        r[nk] = v;
      }
      return r;
    })(root);
    return { out, renamed };
  }

  // Normaliza anim + LIBRARY de un atlas en el sitio. Deja avisos en a.notes.
  function prepare(a) {
    a.notes = [];
    const r = normalize(a.anim);
    if (r.renamed) {
      a.anim = r.out;
      a.notes.push('formato largo de Adobe Animate detectado → convertido al formato corto (AN / SD / MD): ' + r.renamed + ' cambios');
    }
    Object.keys(a.lib).forEach(k => {
      let t = normalize(a.lib[k]).out;
      if (t && t.TL && !t.L) t = t.TL;
      a.lib[k] = t;
    });
    if (!a.anim.AN) a.notes.push('! no encontré la timeline principal (AN)');
    return a;
  }

  function mxToM3d(mx) {
    const [a, b, c, d, tx, ty] = mx;
    return [a, b, 0, 0, c, d, 0, 0, 0, 0, 1, 0, tx, ty, 0, 1];
  }

  function convertMatrices(o) {
    let n = 0;
    if (Array.isArray(o)) { o.forEach(v => n += convertMatrices(v)); return n; }
    if (!o || typeof o !== 'object') return 0;
    if (Array.isArray(o.MX) && o.MX.length === 6) {
      const copy = {};
      for (const k of Object.keys(o)) { if (k === 'MX') { copy.M3D = mxToM3d(o.MX); n++; } else copy[k] = o[k]; }
      for (const k of Object.keys(o)) delete o[k];
      Object.assign(o, copy);
    }
    Object.values(o).forEach(v => n += convertMatrices(v));
    return n;
  }

  function symbolNames(o, set) {
    if (Array.isArray(o)) o.forEach(v => symbolNames(v, set));
    else if (o && typeof o === 'object') {
      if (o.SI && o.SI.SN) set.add(o.SI.SN);
      Object.values(o).forEach(v => symbolNames(v, set));
    }
  }

  function mergeLibrary(anim, lib, log) {
    if (!Object.keys(lib).length) return 0;
    anim.SD = anim.SD || {};
    const list = anim.SD.S = anim.SD.S || [];
    const have = new Map(list.map(s => [s.SN, s]));
    const pending = new Set(); symbolNames(anim, pending);
    const seen = new Set(); let added = 0;
    while (pending.size) {
      const sn = pending.values().next().value; pending.delete(sn);
      if (seen.has(sn)) continue; seen.add(sn);
      if (have.has(sn)) { symbolNames(have.get(sn).TL, pending); continue; }
      if (!lib[sn]) { log('! falta símbolo: ' + sn); continue; }
      const tl = clone(lib[sn]);
      const s = { SN: sn, TL: tl }; list.push(s); have.set(sn, s); added++;
      symbolNames(tl, pending);
    }
    return added;
  }

  function walkFrames(o, fn) {
    if (Array.isArray(o)) o.forEach(v => walkFrames(v, fn));
    else if (o && typeof o === 'object') {
      if (Array.isArray(o.FR)) o.FR.forEach(fr => { if (typeof fr.N === 'string') fn(fr); });
      Object.values(o).forEach(v => walkFrames(v, fn));
    }
  }

  function missingSprites(anim, idx) {
    const miss = new Set();
    (function w(o) {
      if (Array.isArray(o)) o.forEach(w);
      else if (o && typeof o === 'object') {
        if (o.ASI && o.ASI.N != null && !idx.has(o.ASI.N)) miss.add(o.ASI.N);
        Object.values(o).forEach(w);
      }
    })(anim);
    return [...miss];
  }

  // Animaciones de la timeline principal: etiqueta de frame (FR.N) o, si no hay, el símbolo que se muestra (SI.SN).
  function labels(anim) {
    const out = new Map(), layers = (anim.AN && anim.AN.TL && anim.AN.TL.L) || [];
    layers.forEach(l => (l.FR || []).forEach(fr => {
      let name = null, kind = null;
      if (typeof fr.N === 'string') { name = fr.N; kind = 'L'; }
      else { const e = (fr.E || []).find(x => x.SI && x.SI.SN); if (e) { name = e.SI.SN; kind = 'S'; } }
      if (name === null) return;
      const key = kind + ':' + name;
      if (!out.has(key)) out.set(key, { key, kind, name, start: fr.I, du: fr.DU });
    }));
    return [...out.values()].sort((a, b) => a.start - b.start);
  }

  function applyRenames(anim, ren) {
    const lr = {}, sr = {};
    Object.entries(ren).forEach(([k, v]) => (k[0] === 'L' ? lr : sr)[k.slice(2)] = v);
    walkFrames(anim, fr => { if (lr[fr.N] !== undefined) fr.N = lr[fr.N]; });
    (function w(o) {
      if (Array.isArray(o)) o.forEach(w);
      else if (o && typeof o === 'object') {
        if (o.SI && sr[o.SI.SN] !== undefined) o.SI.SN = sr[o.SI.SN];
        Object.values(o).forEach(w);
      }
    })(anim);
    ((anim.SD && anim.SD.S) || []).forEach(s => { if (sr[s.SN] !== undefined) s.SN = sr[s.SN]; });
  }

  function convert(atlas, opts) {
    const log = (atlas.notes || []).slice(), anim = clone(atlas.anim);
    if (!anim.MD && atlas.meta) anim.MD = clone(atlas.meta);
    if (opts.merge) log.push('símbolos juntados: ' + mergeLibrary(anim, atlas.lib, m => log.push(m)));
    if (opts.m3d) log.push('matrices MX→M3D: ' + convertMatrices(anim));
    const ren = atlas.renames || {};
    if (Object.keys(ren).length) { applyRenames(anim, ren); log.push('animaciones renombradas: ' + Object.keys(ren).length); }
    const miss = missingSprites(anim, atlas.spriteIdx);
    if (miss.length) log.push('! sprites sin spritemap: ' + miss.slice(0, 8).join(', ') + (miss.length > 8 ? '…' : ''));
    if (!anim.MD) log.push('! sin metadata (MD): Psych usará FPS por defecto');
    return { anim, log };
  }

  g.Conv = { convert, labels, mxToM3d, normalize, prepare };
})(window);
