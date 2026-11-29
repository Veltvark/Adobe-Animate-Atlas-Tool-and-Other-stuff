// Interfaz de la seccion Charts.
(function () {
  const $ = id => document.getElementById(id);
  const C = { items: [], cur: null, opts: { sort: 1, clean: 1, round: 1, fill: 1, bucket: 1, strip: 1, dedupe: 1, pretty: 1 } };
  const META = ['song', 'player1', 'player2', 'gfVersion', 'stage', 'bpm', 'speed'];
  const run = it => { it.res = Charts.process(it.data, it.meta, C.opts, it.name); };

  function add(list) {
    list.forEach(c => {
      const it = { name: c.name, data: c.data, meta: {}, info: Charts.analyze(c.data, c.name) };
      run(it); C.items = C.items.filter(x => x.name !== c.name); C.items.push(it);
    });
    const bpms = [...new Set(C.items.map(i => i.info.bpm))];
    C.items.forEach(i => i.cross = bpms.length > 1 ? [['warn', 'Los charts cargados tienen BPM distintos (' + bpms.join(', ') + '). Revisa que sea intencional.']] : []);
    $('chartEmpty').classList.add('hide'); $('navChartsN').textContent = C.items.length;
    select(C.items.find(i => i.name === list[0].name));
  }

  function select(it) { C.cur = it; renderList(); renderBody(); }

  function renderList() {
    const ul = $('chartList'); ul.innerHTML = '';
    C.items.forEach(it => {
      const li = document.createElement('li'); li.className = it === C.cur ? 'sel' : '';
      const bad = it.info.issues.filter(x => x[0] === 'warn' || x[0] === 'err').length;
      li.textContent = it.name + (bad ? '  · ' + bad + ' avisos' : '  · ok'); li.onclick = () => select(it); ul.appendChild(li);
    });
  }

  function renderBody() {
    const it = C.cur; if (!it) return;
    $('chartBody').hidden = false; $('chartTitle').textContent = it.name;
    META.forEach(k => { const el = $('m_' + k); if (document.activeElement !== el) el.value = it.res.song[k] !== undefined ? it.res.song[k] : ''; });
    const ic = { ok: '✔', info: 'ℹ', warn: '⚠', err: '✖' };
    $('issues').innerHTML = '';
    it.info.issues.concat(it.cross || []).forEach(([l, m]) => {
      const li = document.createElement('li'); li.className = l; li.textContent = ic[l] + ' ' + m; $('issues').appendChild(li);
    });
    const s = it.res.stats;
    $('chartStats').textContent = 'Notas: ' + s.in + ' → ' + s.out + '\nDuplicadas quitadas: ' + s.dup + '\nReubicadas en otra sección: ' + s.moved +
      '\nSecciones: ' + it.res.song.notes.length;
  }

  function dl(name, blob) {
    const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
  }
  const text = it => JsonFmt.stringify(it.res.chart, !!C.opts.pretty);

  META.forEach(k => $('m_' + k).onchange = e => {
    const v = e.target.value.trim(), num = k === 'bpm' || k === 'speed';
    if (v === '') delete C.cur.meta[k]; else C.cur.meta[k] = num ? (+v || 0) : v;
    run(C.cur); renderBody();
  });
  document.querySelectorAll('[data-copt]').forEach(el => el.onchange = () => {
    C.opts[el.dataset.copt] = el.checked ? 1 : 0; C.items.forEach(run); renderBody();
  });
  $('btnChartJson').onclick = () => C.cur && dl(C.cur.name, new Blob([text(C.cur)], { type: 'application/json' }));
  $('btnChartZip').onclick = async () => {
    if (typeof JSZip === 'undefined') return alert('No cargó JSZip (¿sin internet?). Usa la descarga individual.');
    const z = new JSZip(); C.items.forEach(it => z.file('charts_psych/' + it.name, text(it)));
    dl('charts_psych.zip', await z.generateAsync({ type: 'blob' }));
  };
  $('inCharts').onchange = async e => {
    const files = [...e.target.files].map(f => ({ path: f.name, blob: f }));
    const found = await Loader.charts(files); if (found.length) add(found); else alert('Ningún archivo parece un chart (song.notes).');
  };

  window.ChartsUI = { add };
})();
