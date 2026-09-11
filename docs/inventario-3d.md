# Inventario 3D — cierre del bloque, 2026-09-09

Rama: `codex/estabilizar-corpus`. 36 fichas preservadas, sin cambios en `corpus/entries.json`. Main no modificada. Integración local; sin push ni merge.

## Integrados: 5

| Ficha | Archivo GLB | Evidencia de correspondencia |
| --- | --- | --- |
| JC-001 | jama-coaque/figura antropomorfa/jc_001_figura_antropomorfa_base_01.glb | Enlace previamente validado, conservado. |
| JC-003 | jama-coaque/figura antropomorfa/jc_003_figura_antropomorfa_base_03.glb | Entrega del PR #1, conservada. |
| JC-019 | tolita-tumaco/jc_019/jc_019.glb | PIEZA_03 de Carolina Cordova: misma imagen fuente de figura ahusada, entrega numerada y vista frontal. |
| JC-041 | jama-coaque/jc_041/jc_041.glb | PIEZA_04: misma imagen fuente y referencia de colección 314198. |
| JC-045 | tolita-tumaco/jc_045/jc_045.glb | PIEZA_05: misma imagen fuente y referencia de colección 316449. |

Todos los archivos de la tabla están bajo `public/assets/models/`.
Los tres nuevos modelos se presentan en la interfaz como reinterpretaciones digitales de Carolina Cordova, no como escaneos ni originales. Las fuentes documentales son las aportadas en la entrega, no se han revalidado externamente.
JC-019 conserva su metadata: atribución Jama-Coaque en el corpus frente a Tolita-Tumaco en la entrega (objeto 1980.34.23). La diferencia se informa junto al modelo; conciliación documental pendiente, sin inventar una corrección silenciosa.

## Disponibles pero sin nueva asociación: 3 archivos

- `jc_002_figura_antropomorfa_base_02.glb`: NO corresponde a JC-002. Su geometría en cuatro vistas representa una figura de pie con brazos levantados y base, mientras JC-002 muestra una vasija de doble cuerpo. La silueta se aproxima a la imagen JC-003; no sustituye su modelo ya integrado.
- Carolina Cordova, PIEZA_01: figura femenina, referencia 314183; sin correspondencia inequívoca entre las 36 imágenes actuales.
- Carolina Cordova, PIEZA_02: vasija con guerrero, inventario 1991/11/16; sin correspondencia inequívoca entre las 36 imágenes actuales. No confundir con la vasija JC-002 por compartir tipología.

Las PIEZA_01 y PIEZA_02 permanecen en la carpeta de entrega, sin crear nuevas fichas ni incorporarlas al repositorio.

## Sin GLB correspondiente disponible: 31 fichas

JC_002, JC_004, JC_005, JC_006, JC_007, JC_008, JC_009, JC_010, JC_011, JC_012, JC_013, JC_014, JC_015, JC_016, JC_017, JC_018, JC_020, JC_021, JC_025, JC_026, JC_032, JC_040, JC_046, JC_050, JC_067, JC_068, JC_069, JC_038, JC_044, JC_055, JC_056.

Este recuento expresa ausencia en las fuentes accesibles consultadas; no permite afirmar que no existan entregas en otras ubicaciones.

## Fuentes consultadas

- Ramas remotas actualizadas de ancestral-flux-inv y referencias locales: main, lote-demostracion-julio y referencia histórica claude/epic-cartwright-c0aff5. Sin otros GLB adicionales.
- Pull requests: #1 «Integra modelo JC-003», ya incorporado localmente; no se localizaron otros PR de entrega.
- Copias locales `/Users/juliocandell/ancestral-flux/public` y `/Users/juliocandell/ANCESTRAL FLUX PRUEBA 2/ancestral-flux-inv/public`.
- Búsqueda de GLB en Descargas: cinco archivos en `/Users/juliocandell/Downloads/ANCESTRAL_FLUX_ESCULTURAS_ORGANICAS_CAROLINA_CORDOVA`. Asociación fundada en imagen_original.jpg, variantes/variante_frontal.png, LEER_PRIMERO.txt y FICHAS_DEFINITIVAS.md.

## Comprobaciones realizadas

- Build de producción correcto.
- Cinco rutas GLB: HTTP 200 y bytes idénticos a los originales, tanto en Vite desarrollo como en preview de producción (10 comprobaciones).
- Los cinco archivos cargados con GLTFLoader de Three.js: geometrías no vacías y dimensiones finitas. Mallas: 1, 1, 10, 4 y 14 respectivamente.
- Texturas embebidas decodificadas: 3, 3, 3, 3 y 9 respectivamente. Prueba Node con adaptador de decodificación Sharp para ImageBitmap; no equivale a renderizado WebGL en navegador.
- Modelos copiados sin cambios ni sobrescrituras:
- JC_019: PIEZA_03; SHA-256 `33b3af27e0f417b010f164e2a5de43f4c6c7e81b4da071dd2493ddab48a885c8`.
- JC_041: PIEZA_04; SHA-256 `31dc65163e822ce97ac896564b86b9347bdf1c66569d275328a1dea4f88e8e2e`.
- JC_045: PIEZA_05; SHA-256 `7068be02f5ba523b43c9562c384675e756ea3c740782dd307a08eaab1272e02a`.
- La prueba visual de la interfaz está impedida por la política del navegador: no pudo verificarse la política administrativa para acceder a localhost. No se eludió ese control.

## Pendientes externos

- Restablecer acceso autorizado del navegador para confirmar renderizado e interacción en la interfaz.
- Entregas correspondientes a las 31 fichas restantes o ubicación adicional proporcionada por sus autores.
- Identificación de PIEZA_01 y PIEZA_02 respecto del corpus, si se pretende incorporarlas sin ampliar las 36 fichas.
