// Controlador de la interfaz.
(function () {
  const $ = id => document.getElementById(id);
  const S = { atlases: [], cur: null, opts: { merge: true, m3d: true, pretty: true, fit: 'json', mask: 'bakedrop' } };

  const player = new Preview.Player($('cvAnim'), (f, playing) => {
    $('frameInfo').textContent = 'frame ' + f; $('btnPlay').textContent = playing ? '⏸' : '▶';
  });

  function reconvert(a) { const r = Conv.convert(a, S.opts); a.out = r; }

  async function load(entries) {
    try {
      const charts = await Loader.charts(entries);
      if (charts.length) ChartsUI.add(charts);
      let found = await Loader.group(entries);
      if (!found.length) { const a = await Loader.looseAtlas(entries); if (a) found = [a]; }
      if (!found.length) { if (charts.length) return showPage('charts'); return alert('No encontré ningún atlas (Animation.json, formato corto o largo) ni charts.'); }
      found.forEach(a => { Conv.prepare(a); a.baseLabels = Conv.labels(a.anim); reconvert(a); });
      S.atlases = found; $('empty').classList.add('hide');
      ['btnZip', 'btnJson'].forEach(i => $(i).disabled = false);
      showPage('atlas'); select(found[0]);
    } catch (e) { alert('Error al cargar: ' + e.message); }
  }

  function showPage(p) {
    $('pageAtlas').hidden = p !== 'atlas'; $('pageCharts').hidden = p !== 'charts'; $('atlasActions').hidden = p !== 'atlas';
    $('navAtlas').classList.toggle('active', p === 'atlas'); $('navCharts').classList.toggle('active', p === 'charts');
    if (p === 'atlas' && S.cur) drawMap();
  }

  function select(a) {
    S.cur = a; player.setAtlas(a); player.center();
    renderList(); renderLabels(); renderMaps();
    $('log').textContent = a.out.log.join('\n');
    playLabel(a.baseLabels[0]); updateMapBtn(); renderChars();
  }

  function renderList() {
    const ul = $('atlasList'); ul.innerHTML = '';
    S.atlases.forEach(a => {
      const li = document.createElement('li');
      li.textContent = a.rel || a.name; li.className = a === S.cur ? 'sel' : '';
      li.onclick = () => select(a); ul.appendChild(li);
    });
  }

  function dispName(a, l) { return a.renames[l.key] !== undefined ? a.renames[l.key] : l.name; }

  function renderLabels() {
    const a = S.cur, box = $('labels'), sel = $('animSel'); box.innerHTML = ''; sel.innerHTML = '';
    const all = new Option('Timeline completa', -1); sel.add(all);
    if (!a.baseLabels.length) box.innerHTML = '<span class="muted">Este atlas no tiene etiquetas de animación.</span>';
    a.baseLabels.forEach((l, i) => {
      sel.add(new Option(dispName(a, l), i));
      const row = document.createElement('div'); row.className = 'row';
      const inp = document.createElement('input'); inp.type = 'text'; inp.value = dispName(a, l);
      inp.onchange = () => {
        const v = inp.value.trim();
        if (!v || v === l.name) delete a.renames[l.key]; else a.renames[l.key] = v;
        if (!v) inp.value = l.name;
        reconvert(a); $('log').textContent = a.out.log.join('\n');
        sel.options[i + 1].text = dispName(a, l);
      };
      const b = document.createElement('button'); b.className = 'btn play'; b.textContent = '▶'; b.onclick = () => playLabel(l);
      const info = document.createElement('span'); info.className = 'muted'; info.textContent = (l.kind === 'L' ? 'etiq ' : 'símb ') + l.start + '+' + l.du;
      row.append(inp, info, b); box.appendChild(row);
    });
  }

  function playLabel(l) {
    const a = S.cur; if (!l) { player.setRange(0, 0); $('animSel').value = -1; return; }
    $('animSel').value = a.baseLabels.indexOf(l); player.setRange(l.start, l.du);
  }

  function renderMaps() {
    const sel = $('mapSel'); sel.innerHTML = '';
    S.cur.maps.forEach((m, i) => sel.add(new Option(m.name.replace(/\.json$/i, ''), i)));
    drawMap();
  }
  function drawMap() {
    const m = S.cur && S.cur.maps[$('mapSel').value || 0];
    Preview.drawAtlas($('cvAtlas'), m, $('optBoxes').checked);
    $('mapInfo').textContent = m && m.img ? m.img.width + '×' + m.img.height + ' · ' + m.sprites.length + ' sprites' +
      (m.mismatch ? ' · el JSON dice ' + m.metaSize.w + '×' + m.metaSize.h : '') : 'sin imagen';
    updateMapBtn();
  }

  // El botón «Spritemaps» solo hace falta cuando hay spritemaps corregidos u horneados.
  function updateMapBtn() {
    const a = S.cur, fix = a && a.maps.some(m => m.mismatch) && S.opts.fit === 'json', bk = a && a.out && a.out.baked > 0;
    $('btnMap').hidden = !(fix || bk);
  }

  function download(name, blob) {
    const u = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 2000);
  }

  const toBlob = c => new Promise(r => c.toBlob(r, 'image/png'));

  // Archivos de spritemap de un atlas: tal cual, corregidos (ajuste de tamaño) o con los sprites de las máscaras
  // horneados DENTRO del primer spritemap. `changed` marca los que difieren del original.
  async function atlasFiles(a) {
    const out = [], m0 = a.maps[0];
    const merged = a.out.baked ? Masks.merge(a, a.out.anim, S.opts.fit) : null;
    for (const f of a.assets) {
      if (merged && f.name === m0.name) { out.push({ name: f.name, data: merged.json, changed: true }); continue; }
      if (merged && f.name === m0.imgName) { out.push({ name: f.name, data: await toBlob(merged.canvas), changed: true }); continue; }
      const mj = a.maps.find(m => m.name === f.name && m.mismatch), mi = a.maps.find(m => m.imgName === f.name && m.mismatch);
      if (mj && S.opts.fit === 'json') out.push({ name: f.name, data: Conv.spritemapJson(mj), changed: true });
      else if (mi && S.opts.fit === 'img') out.push({ name: f.name, data: await Conv.upscaleImage(mi), changed: true });
      else out.push({ name: f.name, data: f.blob, changed: false });
    }
    if (a.out.baked && !merged) {   // sin spritemap previo con imagen: páginas nuevas
      const taken = new Set(a.assets.map(f => f.name.replace(/\.[^.]+$/, '').toLowerCase()));
      for (const p of Masks.pages(a, a.out.anim, taken)) {
        out.push({ name: p.base + '.json', data: p.json, changed: true });
        out.push({ name: p.base + '.png', data: await toBlob(p.canvas), changed: true });
      }
    }
    return out;
  }

  async function downloadZip() {
    if (typeof JSZip === 'undefined') return alert('No cargó JSZip (¿sin internet?). Usa "Animation.json".');
    const zip = new JSZip(), root = S.atlases[0].root + '_psych';
    for (const a of S.atlases) {
      const base = a.rel ? root + '/' + a.rel : root;
      zip.file(base + '/Animation.json', JsonFmt.stringify(a.out.anim, S.opts.pretty));
      for (const f of await atlasFiles(a)) zip.file(base + '/' + f.name, f.data);
    }
    download(root + '.zip', await zip.generateAsync({ type: 'blob' }));
  }


  // --- exportar Sparrow por personaje ---
  function renderChars() {
    const a = S.cur, box = $('chars'); box.innerHTML = ''; $('spLog').textContent = '';
    if (!a.spx) a.spx = Sparrow.chars(a.out.anim).map(c => ({ key: c.key, name: c.name, on: true, anims: Sparrow.detect(c.name, c.layers) }));
    $('btnSparrow').disabled = !a.spx.length;
    if (!a.spx.length) box.innerHTML = '<span class="muted">No encontré personajes con contenido en la timeline principal.</span>';
    a.spx.forEach(c => {
      const d = document.createElement('div'); d.className = 'chr';
      const h = document.createElement('div'); h.className = 'head';
      const ck = document.createElement('input'); ck.type = 'checkbox'; ck.checked = c.on; ck.onchange = () => c.on = ck.checked;
      const nm = document.createElement('input'); nm.type = 'text'; nm.value = c.name; nm.onchange = () => { c.name = Sparrow.clean(nm.value); nm.value = c.name; };
      const add = document.createElement('button'); add.className = 'btn'; add.textContent = '+ anim'; add.title = 'Agregar una animación (rango de frames)';
      add.onclick = () => { c.anims.push({ name: c.name, start: 0, end: 0 }); renderChars(); };
      h.append(ck, nm, add); d.appendChild(h);
      c.anims.forEach((an, i) => {
        const r = document.createElement('div'); r.className = 'an';
        const n = document.createElement('input'); n.type = 'text'; n.value = an.name; n.title = 'Nombre de la animación (sale como nombre0000, nombre0001…)'; n.onchange = () => an.name = Sparrow.clean(n.value);
        const f1 = document.createElement('input'); f1.type = 'number'; f1.min = 0; f1.value = an.start; f1.title = 'Frame inicial'; f1.onchange = () => an.start = Math.max(0, +f1.value | 0);
        const f2 = document.createElement('input'); f2.type = 'number'; f2.min = 0; f2.value = an.end; f2.title = 'Frame final'; f2.onchange = () => an.end = Math.max(0, +f2.value | 0);
        const x = document.createElement('button'); x.className = 'btn'; x.textContent = '✕'; x.onclick = () => { c.anims.splice(i, 1); renderChars(); };
        r.append(n, f1, f2, x); d.appendChild(r);
      });
      box.appendChild(d);
    });
  }

  $('btnSparrow').onclick = async () => {
    const a = S.cur, sel = a.spx.filter(c => c.on && c.anims.length);
    if (!sel.length) return alert('Marca al menos un personaje con animaciones.');
    if (typeof JSZip === 'undefined') return alert('No cargó JSZip (¿sin internet?).');
    const fresh = Sparrow.chars(a.out.anim), zip = new JSZip(), log = [], used = new Set(), btn = $('btnSparrow');
    const o = { scale: +$('spScale').value, max: +$('spMax').value }; btn.disabled = true;
    try {
      for (const c of sel) {
        const ch = fresh.find(x => x.key === c.key); if (!ch) continue;
        let name = c.name || 'personaje', n = 2; while (used.has(name)) name = c.name + '_' + n++; used.add(name);
        const anims = c.anims.filter(x => x.end >= x.start).map(x => ({ name: x.name || name, start: x.start, end: x.end }));
        try {
          const r = await Sparrow.build(player, a, { name, layers: ch.layers, anims }, o, m => $('spLog').textContent = log.concat(m).join('\n'));
          zip.file(name + '.png', r.png); zip.file(name + '.xml', r.xml); log.push(r.info);
        } catch (e) { log.push('! ' + name + ': ' + e.message); }
        $('spLog').textContent = log.join('\n');
      }
      if (Object.keys(zip.files).length) download((a.root || a.name) + '_sparrow.zip', await zip.generateAsync({ type: 'blob' }));
    } finally { btn.disabled = false; }
  };

  // --- eventos ---
  $('inDir').onchange = async e => e.target.files.length && load(await Loader.fromInput(e.target.files));
  $('inFiles').onchange = async e => e.target.files.length && load(await Loader.fromInput(e.target.files));
  $('btnZip').onclick = downloadZip;
  $('btnJson').onclick = () => download('Animation.json', new Blob([JsonFmt.stringify(S.cur.out.anim, S.opts.pretty)], { type: 'application/json' }));

  $('btnMap').onclick = async () => {
    const files = (await atlasFiles(S.cur)).filter(f => f.changed);
    files.forEach((f, i) => setTimeout(() => download(f.name.split('/').pop(), f.data instanceof Blob ? f.data : new Blob([f.data], { type: 'application/json' })), i * 300));
  };
  $('optMask').onchange = e => {
    S.opts.mask = e.target.value;
    if (S.atlases.length) { S.atlases.forEach(reconvert); player.setAtlas(S.cur); $('log').textContent = S.cur.out.log.join('\n'); updateMapBtn(); }
  };
  $('optFit').onchange = e => {
    S.opts.fit = e.target.value;
    if (S.atlases.length) { S.atlases.forEach(reconvert); player.setAtlas(S.cur); $('log').textContent = S.cur.out.log.join('\n'); updateMapBtn(); }
  };

  [['optMerge', 'merge'], ['optM3d', 'm3d'], ['optPretty', 'pretty']].forEach(([id, k]) => $(id).onchange = e => {
    S.opts[k] = e.target.checked;
    if (S.atlases.length) { S.atlases.forEach(reconvert); player.setAtlas(S.cur); $('log').textContent = S.cur.out.log.join('\n'); }
  });

  $('animSel').onchange = e => { const i = +e.target.value; playLabel(i < 0 ? null : S.cur.baseLabels[i]); };
  $('btnPlay').onclick = () => player.playing = !player.playing;
  $('optLoop').onchange = e => player.loop = e.target.checked;
  $('fps').onchange = e => player.fps = Math.max(1, +e.target.value || 24);
  $('btnCenter').onclick = () => player.center();
  $('mapSel').onchange = drawMap; $('optBoxes').onchange = drawMap;
  window.addEventListener('resize', () => S.cur && drawMap());

  document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
    document.querySelectorAll('.tabs button,.view').forEach(x => x.classList.remove('active'));
    b.classList.add('active'); $(b.dataset.view).classList.add('active'); if (S.cur) drawMap();
  });

  // arrastrar y soltar
  ['dragenter', 'dragover'].forEach(t => window.addEventListener(t, e => { e.preventDefault(); document.body.classList.add('drag'); }));
  window.addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drag'); });
  window.addEventListener('drop', async e => {
    e.preventDefault(); document.body.classList.remove('drag');
    load(await Loader.fromDrop(e.dataTransfer));
  });
  $('navAtlas').onclick = () => showPage('atlas'); $('navCharts').onclick = () => showPage('charts');
  $('btnLoose').onclick = () => $('dlgLoose').showModal();
  $('lCancel').onclick = () => $('dlgLoose').close();
  $('lGo').onclick = async () => {
    const fs = ['lAnim', 'lMap', 'lImg'].map(id => $(id).files[0]).filter(Boolean);
    if (!$('lAnim').files[0]) return alert('Falta el Animation.json.');
    $('dlgLoose').close(); load(fs.map(f => ({ path: 'atlas/' + f.name, blob: f })));
  };
})();
