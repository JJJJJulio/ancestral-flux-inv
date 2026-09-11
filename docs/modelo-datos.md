# Corpus unificado v2

`corpus/entries.json` es la única fuente de verdad de las piezas. Cada registro conserva los campos patrimoniales, descriptivos y de exploración existentes y contiene la imagen, fuente, modelo y estados. `corpus/schema.json` define el contrato; `corpus/template.json` permite incorporar un registro vacío sin heredar atribuciones.

## Migración ejecutada

- `titulo` → `nombre`. Los registros sin título conservan nombre nulo; la tipología original permanece disponible para la interfaz.
- `image_path`, `thumbnail_path`, `derechos` → `imagen_fuente.ruta`, `.miniatura`, `.derechos`.
- `referencia` → `fuente_verificable.referencia`.
- `verificacion` → `estado_verificacion`; los conflictos documentales conocidos quedan como `en_conflicto`.
- El registro independiente de GLB se incorporó a `modelo_3d` dentro de cada pieza. `src/lib/corpus-3d-models.js` solo deriva una proyección compatible para el visor, sin mantener metadata propia.
- Los datos restantes se conservaron, incluidos textos, valores vacíos, etiquetas y parámetros de exploración. Todas las piezas tienen las mismas claves principales.
- `modelos_descartados` conserva archivos cuya correspondencia fue rechazada, sin enlazarlos. `contradicciones` mantiene las afirmaciones alternativas, su procedencia y el ámbito afectado; no reemplaza los valores existentes.
- `datos_tecnicos` registra disponibilidad, tamaño, huella y evidencias de carga. Las condiciones y créditos no establecidos permanecen nulos.

## Estados separados

`src/lib/corpus-status.js` calcula ambos estados y sus motivos. Los resultados se materializan en cada registro para permitir su consumo directo; `npm run check:corpus` detecta cualquier desajuste tras editar datos.

- **Documental:** COMPLETA cuando identificación, atributos básicos, imagen disponible y clasificada, crédito, referencia, fecha de consulta y verificación están documentados. Los desconocidos explícitamente documentados son válidos; nulos o vacíos indican falta de información. No exige GLB. Los conflictos documentales pendientes producen BLOQUEADA; las demás carencias producen INCOMPLETA.
- **Integración:** COMPLETA exige modelo disponible, enlazado, correspondencia verificada, condición identificada, carga técnica y funcionamiento en interfaz verificados. Sin estas evidencias queda PENDIENTE; un conflicto de integración pendiente produce BLOQUEADA.
- Un enlace existente no equivale a integración completa. Se mantienen los cinco enlaces técnicos del bloque anterior, pero no se declara funcionamiento visual confirmado mientras la política del navegador impida comprobarlo.
- Los registros con conflictos siguen conservados y accesibles. No se cambió el diseño de la interfaz ni se reasignaron archivos GLB.

## Evidencia de cierre

36/36 registros migrados; cada valor original contrastado con la copia previa fuera del repositorio. Búsquedas de control conservan resultados y puntuaciones. Seis pruebas automatizadas pasan: esquema/estados, enlaces, contradicciones, independencia documental/3D, idempotencia/plantilla y búsqueda.

Build correcto. En desarrollo y producción: aplicación servida, 36 imágenes y cinco GLB responden HTTP 200 con contenido idéntico al original. Los módulos de React y del corpus se transforman correctamente en desarrollo. Estas pruebas no equivalen a comprobar interacción o renderizado WebGL.

La migración histórica se ejecutó con `scripts/migrate-corpus-v2.mjs`, usando una captura temporal del registro GLB anterior. Reejecutarla sobre datos v2 no los altera. El script no es una nueva fuente de metadata operativa ni debe usarse para certificar futuras entregas.

`docs/inventario-3d.md` corresponde al bloque 3D anterior y conserva su evidencia histórica; para datos y estados actuales se utiliza únicamente `corpus/entries.json`.
