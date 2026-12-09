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


  // ---------- Spritemap con imagen de otro tamaño que meta.size ----------
  const r6 = v => Math.round(v * 1e6) / 1e6;

  // Compensa la matriz de un ASI para que el sprite siga viéndose igual de grande tras reescalar su rectángulo.
  function compensate(asi, kx, ky) {
    const m = asi.M3D || asi.MX;
    if (!m) { asi.MX = [r6(kx), 0, 0, r6(ky), 0, 0]; return; }
    if (asi.M3D) { m[0] = r6(m[0] * kx); m[1] = r6(m[1] * kx); m[4] = r6(m[4] * ky); m[5] = r6(m[5] * ky); }
    else { m[0] = r6(m[0] * kx); m[1] = r6(m[1] * kx); m[2] = r6(m[2] * ky); m[3] = r6(m[3] * ky); }
  }

  function fitMatrices(anim, idx) {
    let n = 0;
    (function w(o) {
      if (Array.isArray(o)) return o.forEach(w);
      if (!o || typeof o !== 'object') return;
      if (o.ASI && o.ASI.N != null) {
        const s = idx.get(o.ASI.N);
        if (s && s.map && s.map.mismatch) { compensate(o.ASI, s.kx, s.ky); n++; }
      }
      Object.values(o).forEach(w);
    })(anim);
    return n;
  }

  // spritemap.json con los rectángulos ya en píxeles de la imagen real y meta.size = tamaño de la imagen.
  function spritemapJson(map) {
    const wrapped = !!(map.data.ATLAS.SPRITES[0] && map.data.ATLAS.SPRITES[0].SPRITE);
    const lines = map.rects.map((e, i) => {
      const o = Object.assign({}, map.sprites[i], { x: e.px, y: e.py, w: e.pw, h: e.ph });
      return JSON.stringify(wrapped ? { SPRITE: o } : o);
    });
    const meta = clone(map.data.meta || {});
    meta.size = { w: map.img.width, h: map.img.height };
    const rest = clone(map.data); delete rest.ATLAS; delete rest.meta;
    const extra = Object.keys(rest).map(k => ',' + JSON.stringify(k) + ':' + JSON.stringify(rest[k])).join('');
    return '{"ATLAS":{"SPRITES":[\n' + lines.join(',\n') + '\n]},"meta":' + JSON.stringify(meta) + extra + '}';
  }

  // Alternativa: dejar el JSON intacto y estirar la imagen hasta meta.size (más pesada y algo más borrosa).
  function upscaleImage(map) {
    const c = document.createElement('canvas'); c.width = map.metaSize.w; c.height = map.metaSize.h;
    const x = c.getContext('2d'); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.drawImage(map.img, 0, 0, c.width, c.height);
    return new Promise(res => c.toBlob(res, 'image/png'));
  }

  function mapNotes(atlas, fit, log) {
    (atlas.maps || []).forEach(m => {
      const nm = m.name.replace(/\.json$/i, '');
      if (!m.img) { log.push('! ' + nm + ': no encontré la imagen del spritemap'); return; }
      if (m.mismatch) {
        log.push('! ' + nm + ': la imagen mide ' + m.img.width + '×' + m.img.height + ' pero el JSON dice ' + m.metaSize.w + '×' + m.metaSize.h +
          ' (escala ' + m.sx.toFixed(4) + ')');
        log.push(fit === 'json' ? '  → corregido: spritemap y matrices ajustados a la imagen (usa «Descargar ZIP» o «Spritemap»)'
          : fit === 'img' ? '  → corregido: la imagen se estirará al tamaño del JSON (solo en «Descargar ZIP»)'
          : '  → sin corregir: los sprites saldrán desplazados en el engine');
      }
      if (m.opaque) log.push('! ' + nm + ': el PNG no tiene transparencia (fondo opaco); cada sprite tendrá un recuadro de fondo. Reexpórtalo con fondo transparente.');
    });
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
    // Máscaras (Clipper): el FlxAnimate de Psych no recorta capas -> se hornean en sprites nuevos
    let nBaked = 0;
    const nMask = g.Masks ? g.Masks.count(anim) : 0, mm = opts.mask || 'bake';
    if (nMask) {
      if (mm === 'keep') log.push('! ' + nMask + ' capa(s) recortada(s) por máscara (Clipper). Psych Engine (FlxAnimate) no soporta máscaras; flixel-animate / Codename sí. Activa «Hornear máscaras» para Psych.');
      else if (!opts.merge && Object.keys(atlas.lib).length) log.push('! ' + nMask + ' capa(s) con máscara sin hornear: activa «Juntar LIBRARY en Animation.json».');
      else {
        const r = g.Masks.bake(anim, atlas, mm, m => log.push(m)); nBaked = r.baked;
        log.push('máscaras horneadas: ' + r.baked + ' de ' + r.pairs + (r.dropped ? ' (' + r.dropped + ' sin recorte)' : '') + ' · ' + r.frames + ' frames');
        if (r.baked) log.push('  → «Descargar ZIP» (o «Spritemap») trae el spritemap con los sprites horneados metidos dentro');
      }
    }
    const fit = opts.fit || 'json', fitted = fit === 'json' && (atlas.maps || []).some(m => m.mismatch);
    mapNotes(atlas, fit, log);
    if (fitted) log.push('matrices de sprites compensadas: ' + fitMatrices(anim, atlas.spriteIdx));
    if (opts.m3d) log.push('matrices MX→M3D: ' + convertMatrices(anim));
    const ren = atlas.renames || {};
    if (Object.keys(ren).length) { applyRenames(anim, ren); log.push('animaciones renombradas: ' + Object.keys(ren).length); }
    const miss = missingSprites(anim, atlas.spriteIdx);
    if (miss.length) log.push('! sprites sin spritemap: ' + miss.slice(0, 8).join(', ') + (miss.length > 8 ? '…' : ''));
    if (!anim.MD) log.push('! sin metadata (MD): Psych usará FPS por defecto');
    return { anim, log, fitted, baked: nBaked };
  }

  g.Conv = { convert, labels, mxToM3d, normalize, prepare, spritemapJson, upscaleImage };
})(window);
