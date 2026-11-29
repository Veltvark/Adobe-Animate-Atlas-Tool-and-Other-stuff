// Formateador JSON legible: indenta objetos pero deja los arrays de numeros (como M3D) en una linea.
(function (g) {
  const isPrim = v => v === null || typeof v !== 'object';
  function fmt(v, ind) {
    if (isPrim(v)) return JSON.stringify(v);
    const pad = '  '.repeat(ind + 1), end = '  '.repeat(ind);
    if (Array.isArray(v)) {
      if (!v.length) return '[]';
      if (v.every(isPrim)) return '[' + v.map(x => JSON.stringify(x)).join(', ') + ']';
      return '[\n' + v.map(x => pad + fmt(x, ind + 1)).join(',\n') + '\n' + end + ']';
    }
    const k = Object.keys(v);
    if (!k.length) return '{}';
    return '{\n' + k.map(x => pad + JSON.stringify(x) + ': ' + fmt(v[x], ind + 1)).join(',\n') + '\n' + end + '}';
  }
  g.JsonFmt = { stringify: (v, pretty) => pretty ? fmt(v, 0) : JSON.stringify(v) };
})(window);
