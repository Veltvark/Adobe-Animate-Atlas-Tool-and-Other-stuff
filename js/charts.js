// Limpieza / conversión de charts FNF (formato Psych: { song: { notes: [ {sectionNotes,...} ] } }).
(function (g) {
  const r3 = x => Math.round(x * 1000) / 1000;
  const dec = x => { const s = String(x), i = s.indexOf('.'); return i < 0 ? 0 : s.length - i - 1; };
  const FOREIGN = ['format', 'lanes', 'keys', 'arrowSkins'];
  const SONG_KEYS = ['player2', 'gfVersion', 'stage', 'speed', 'bpm', 'needsVoices', 'events'];
  const SEC_KEYS = ['sectionNotes', 'sectionBeats', 'mustHitSection', 'gfSection', 'altAnim', 'changeBPM', 'bpm'];
  const songOf = d => (d && d.song && typeof d.song === 'object') ? d.song : d;

  // Inicio (ms) de cada seccion, respetando cambios de BPM.
  function starts(s) {
    let bpm = +s.bpm || 100, t = 0;
    return (s.notes || []).map(sec => {
      if (sec.changeBPM && sec.bpm) bpm = +sec.bpm;
      const st = t; t += (sec.sectionBeats || 4) * 60000 / bpm; return st;
    });
  }

  function analyze(data, name) {
    const s = songOf(data), w = [], st = starts(s), seen = new Set();
    let extra = 0, uns = 0, noisy = 0, dup = 0, out = 0, tot = 0, badSec = 0, noBpm = 0;
    if (!data.song) w.push(['err', 'Falta la envoltura "song".']);
    (s.notes || []).forEach((sec, i) => {
      const n = sec.sectionNotes || [], end = st[i + 1] === undefined ? Infinity : st[i + 1];
      if (SEC_KEYS.some(k => sec[k] === undefined)) badSec++;
      if (sec.changeBPM && !sec.bpm) noBpm++;
      if (n.some((x, j) => j && x[0] < n[j - 1][0])) uns++;
      n.forEach(x => {
        tot++;
        if (x.length > 4) extra++;
        if (dec(x[0]) > 3 || dec(x[2] || 0) > 3) noisy++;
        const k = Math.round(x[0]) + '|' + x[1]; if (seen.has(k)) dup++; seen.add(k);
        if (x[0] < st[i] - 1 || x[0] >= end - 1) out++;
      });
    });
    if (extra) w.push(['warn', extra + ' notas con valores extra (p. ej. un 5.º valor true) además de [tiempo, columna, sustain, tipo].']);
    if (uns) w.push(['warn', uns + ' secciones con las notas desordenadas por tiempo.']);
    if (noisy) w.push(['warn', noisy + ' notas con decimales larguísimos en tiempo/sustain.']);
    if (dup) w.push(['warn', dup + ' notas duplicadas (mismo tiempo y columna).']);
    if (out) w.push(['warn', out + ' notas fuera de la sección que les toca según el BPM.']);
    if (badSec) w.push(['warn', badSec + ' secciones sin campos estándar (gfSection, altAnim, changeBPM, bpm…).']);
    if (noBpm) w.push(['err', noBpm + ' secciones con changeBPM activo pero sin bpm.']);
    const miss = SONG_KEYS.filter(k => s[k] === undefined); if (miss.length) w.push(['warn', 'Faltan campos de la canción: ' + miss.join(', ') + '.']);
    const fo = FOREIGN.filter(k => s[k] !== undefined); if (fo.length) w.push(['info', 'Campos de otro engine: ' + fo.join(', ') + '.']);
    if (s.song && name && !name.toLowerCase().includes(String(s.song).toLowerCase()))
      w.push(['warn', 'song = "' + s.song + '" no parece corresponder al archivo ' + name + '.']);
    if (!w.length) w.push(['ok', 'No se detectaron problemas.']);
    return { issues: w, total: tot, bpm: s.bpm };
  }

  function process(data, meta, o, fname) {
    const s = JSON.parse(JSON.stringify(songOf(data)));
    Object.keys(meta || {}).forEach(k => { if (meta[k] !== '' && meta[k] != null) s[k] = meta[k]; });
    if (o.fill) {
      const D = { player1: 'bf', player2: 'dad', gfVersion: 'gf', stage: 'stage', speed: 1, bpm: 100, needsVoices: true,
        song: fname.replace(/\.json$/i, ''), events: [] };
      Object.keys(D).forEach(k => { if (s[k] === undefined) s[k] = D[k]; });
    }
    if (o.strip) FOREIGN.forEach(k => delete s[k]);
    const stats = { in: 0, out: 0, dup: 0, moved: 0 };
    let bpm = +s.bpm || 100;
    const cn = x => {
      const t = o.round ? r3(+x[0]) : x[0], su = Math.max(0, o.round ? r3(+x[2] || 0) : (+x[2] || 0));
      return o.clean ? [t, x[1], su, x[3] === undefined ? '' : x[3]] : [t, x[1], su, ...x.slice(3)];
    };
    // 1) secciones normalizadas
    let secs = (s.notes || []).map(sec => {
      if (sec.changeBPM && sec.bpm) bpm = +sec.bpm;
      const n = (sec.sectionNotes || []).filter(x => Array.isArray(x) && x.length >= 2);
      stats.in += n.length;
      if (!o.fill) return Object.assign({}, sec, { sectionNotes: n.map(cn) });
      return { sectionNotes: n.map(cn), sectionBeats: sec.sectionBeats || 4,
        mustHitSection: sec.mustHitSection !== undefined ? sec.mustHitSection : true,
        gfSection: !!sec.gfSection, altAnim: !!sec.altAnim, changeBPM: !!sec.changeBPM,
        bpm: sec.bpm !== undefined ? sec.bpm : bpm };
    });
    // 2) reubicar notas en su seccion segun el tiempo
    if (o.bucket && secs.length) {
      const st = starts(Object.assign({}, s, { notes: secs })), all = [];
      secs.forEach((sec, i) => sec.sectionNotes.forEach(n => all.push([n, i])));
      secs.forEach(sec => sec.sectionNotes = []);
      all.forEach(([n, from]) => {
        let k = 0; while (k + 1 < st.length && st[k + 1] <= n[0] + 0.001) k++;
        if (k !== from) stats.moved++;
        secs[k].sectionNotes.push(n);
      });
    }
    // 3) duplicados y orden
    const dk = new Set();
    secs.forEach((sec, i) => {
      let n = sec.sectionNotes;
      if (o.dedupe) n = n.filter(x => { const k = Math.round(x[0]) + '|' + x[1]; if (dk.has(k)) { stats.dup++; return false; } dk.add(k); return true; });
      if (o.sort) n = n.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      sec.sectionNotes = n; stats.out += n.length;
    });
    s.notes = secs;
    return { chart: { song: s }, song: s, stats };
  }

  g.Charts = { analyze, process };
})(window);
