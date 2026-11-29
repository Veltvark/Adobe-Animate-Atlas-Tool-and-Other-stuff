// Port a JS de convertir_atlas_psych.py: LIBRARY -> SD.S, MX -> M3D, renombrado de animaciones.
(function (g) {
  const clone = o => JSON.parse(JSON.stringify(o));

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
    const log = [], anim = clone(atlas.anim);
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

  g.Conv = { convert, labels, mxToM3d };
})(window);
