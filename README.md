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
- **Exportar Sparrow por personaje:** cada carpeta de capas de la timeline principal (y las capas sin carpeta, como un personaje más; en un atlas con dusk, gf y bf salen tres) se renderiza frame a frame, se recorta, se quitan los frames idénticos y se empaqueta en `<personaje>.png` + `<personaje>.xml` (Sparrow, frames `nombre0000…`). Las animaciones se sugieren por etiquetas / tramos con contenido y se pueden editar (nombre, frame inicial y final). Si no caben en el tamaño máximo, la escala baja sola.
- **Compatibilidad con el formato largo de Adobe Animate / BTA** (`ANIMATION`, `SYMBOL_DICTIONARY`, `TIMELINE`, `LAYERS`, `Frames`, `elements`, `SYMBOL_Instance`, `ATLAS_SPRITE_instance`, `Matrix`, `metadata`…). Se convierte automáticamente al formato corto (`AN`, `SD`, `TL`, `L`, `FR`, `E`, `SI`, `ASI`, `MX`→`M3D`, `MD`…) que leen Psych Engine 0.7.3 / 1.0.4. Los valores también se abrevian (`graphic`→`G`, `loop`→`LP`, `playonce`→`PO`, `singleframe`→`SF`).
- **Spritemaps cuya imagen no mide lo mismo que su JSON:** si el `.png` se redujo (p. ej. 8000×2721 mientras `meta.size` del JSON dice 8189×2785), los rectángulos de los sprites quedan desplazados y salen recortados mal. La herramienta lo detecta y lo muestra en el registro. Opción **«Si el PNG no coincide con el JSON»**:
  - *Ajustar spritemap y matrices al PNG* (recomendado): reescribe `x/y/w/h` y `meta.size` del spritemap y compensa la matriz de cada sprite en `Animation.json` para que se vea igual de grande. Se descarga con **Descargar ZIP** o con el botón **Spritemap.json**.
  - *Estirar el PNG al tamaño del JSON*: deja los JSON intactos y reescala la imagen (más pesada y algo borrosa). Solo en el ZIP.
  - *No corregir*.
- **Máscaras (capas Clipper) para Psych Engine:** Psych Engine usa la librería FlxAnimate, que según su README no soporta máscaras de capa (flixel-animate, usada por Codename Engine y forks nuevos, sí). Opción **«Máscaras (Clipper)»**:
  - *Hornear; quitar capa y máscara si no se puede* (por defecto): cada capa recortada se renderiza frame a frame ya recortada por su máscara y se guarda como sprite nuevo (los frames idénticos se reutilizan). La capa y su máscara se sustituyen por una capa normal. Las que no se pueden hornear se eliminan (capa y máscara) para que no salgan rectángulos sueltos.
  - *Hornear; dejar tal cual las que no se puedan*: igual, pero las no horneables se dejan como estaban.
  - *No tocar*: para engines que sí soportan máscaras.
  - Los sprites horneados se **meten dentro del mismo `spritemap1.json` / `spritemap1.png`** (primero en los huecos libres del atlas; si no caben, la imagen crece hacia abajo). No se crea `spritemap2`. Se descarga con **Descargar ZIP** o con el botón **Spritemap**.
  - No se pueden hornear las capas que contienen modos de mezcla (`B` ≠ 0) o filtros, porque su resultado depende de lo que hay debajo. Los efectos de color (alfa, tinte, brillo, avanzado) sí se aplican al hornear.
- Avisa si el PNG del spritemap no tiene transparencia (fondo opaco).
- **Vista previa:** soporta capas máscara (*Clipper*, `LT: Clp` / `Clpb`) y «Centrar» encuadra el escenario completo.
- **Importar por separado:** `Animation.json`, `spritemap.json` y `spritemap.png` sueltos, con cualquier nombre (se detectan por contenido).
- **Animaciones:** se listan etiquetas de frame o, si no hay, los símbolos de la timeline principal; ambos se pueden renombrar.
- **Charts:** pestaña para limpiar charts `song.notes` (ordena, quita valores extra, redondea, completa campos, reubica notas por BPM, quita duplicados y campos de otros engines).

## Uso
Abre `index.html` (o publícalo con GitHub Pages: *Settings → Pages → main / root*).

## Estructura
```
index.html        página
css/styles.css    estilos
js/masks.js       hornear máscaras (Clipper) en sprites
js/converter.js   lógica de conversión (formato largo→corto, LIBRARY, MX→M3D)
js/jsonformat.js  JSON legible
js/loader.js      carpetas / zips → atlas
js/preview.js     reproductor y visor del atlas
js/sparrow.js     exportar personajes como atlas Sparrow
js/charts.js      lógica de limpieza de charts
js/charts-ui.js   interfaz de charts
js/app.js         interfaz
legacy/           script original de Python
```

## Notas
- Requiere internet solo para cargar JSZip desde cdnjs (para el ZIP). Sin él, usa el botón *Animation.json*.
- La vista previa ignora efectos de color y máscaras; es una referencia, no un render exacto.
