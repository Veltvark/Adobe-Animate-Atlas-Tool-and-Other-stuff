# AdobeAnimate-AtlasToolFixer

Herramienta web (100 % en el navegador, sin servidor) para convertir atlas de Codename Engine / BTA
(`Animation.json` + `LIBRARY/` + `spritemap`) a atlas compatibles con **Psych Engine**.

## Qué hace
- Junta los símbolos de `LIBRARY/*.json` dentro de `Animation.json` (`SD.S`).
- Convierte matrices `MX` → `M3D`.
- Guarda el JSON **legible** (indentado), no en una sola línea.
- Vista previa del atlas (imagen + cajas de sprites) y de la animación.
- Renombra las animaciones (etiquetas de frame) antes de exportar.
- Acepta carpeta, `.zip` o arrastrar y soltar; detecta varios atlas a la vez.
- Descarga un ZIP `<carpeta>_psych/` con la misma estructura. Los originales no se tocan.

## Novedades
- **Compatibilidad con el formato largo de Adobe Animate / BTA** (`ANIMATION`, `SYMBOL_DICTIONARY`, `TIMELINE`, `LAYERS`, `Frames`, `elements`, `SYMBOL_Instance`, `ATLAS_SPRITE_instance`, `Matrix`, `metadata`…). Se convierte automáticamente al formato corto (`AN`, `SD`, `TL`, `L`, `FR`, `E`, `SI`, `ASI`, `MX`→`M3D`, `MD`…) que leen Psych Engine 0.7.3 / 1.0.4. Los valores también se abrevian (`graphic`→`G`, `loop`→`LP`, `playonce`→`PO`, `singleframe`→`SF`).
- **Importar por separado:** `Animation.json`, `spritemap.json` y `spritemap.png` sueltos, con cualquier nombre (se detectan por contenido).
- **Animaciones:** se listan etiquetas de frame o, si no hay, los símbolos de la timeline principal; ambos se pueden renombrar.
- **Charts:** pestaña para limpiar charts `song.notes` (ordena, quita valores extra, redondea, completa campos, reubica notas por BPM, quita duplicados y campos de otros engines).

## Uso
Abre `index.html` (o publícalo con GitHub Pages: *Settings → Pages → main / root*).

## Estructura
```
index.html        página
css/styles.css    estilos
js/converter.js   lógica de conversión (formato largo→corto, LIBRARY, MX→M3D)
js/jsonformat.js  JSON legible
js/loader.js      carpetas / zips → atlas
js/preview.js     reproductor y visor del atlas
js/charts.js      lógica de limpieza de charts
js/charts-ui.js   interfaz de charts
js/app.js         interfaz
legacy/           script original de Python
```

## Notas
- Requiere internet solo para cargar JSZip desde cdnjs (para el ZIP). Sin él, usa el botón *Animation.json*.
- La vista previa ignora efectos de color y máscaras; es una referencia, no un render exacto.
