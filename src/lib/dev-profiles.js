// ─── Perfiles externos de prueba ─────────────────────────────────────────────
// Uso: desarrollo local para probar el flujo externo sin depender del corpus.
// Estos perfiles simulan lo que una futura capa IA devolvería.
//
// Para usar: importar DEV_PROFILES y pasar profileToLabParams(profile) a onApply.
// Solo disponibles en entorno de desarrollo (se importan condicionalmente).

import { buildExternalProfile } from './corpus-translate.js'

export const DEV_PROFILES = [
  buildExternalProfile(
    {
      modo_lab_sugerido  : 'Espiral',
      paleta_sugerida    : 'Obsidiana',
      densidad_sugerida  : 7,
      variacion_sugerida : 60,
      center_bias        : 1.8,
      connection_style   : 'curved',
      module_family      : 'circle',
      composition_regime : 'radial',
    },
    {
      id            : 'dev_radial_orbital',
      label         : 'Orbital · expansivo',
      generatedFrom : 'dev-test',
      formalTraits  : {
        composicion      : 'expansión orbital desde núcleo central',
        simetria         : 'alta radial',
        pesoVisual       : 'central',
        densidadVisual   : 'media uniforme',
        logicaFormal     : 'radial',
        formasDominantes : ['anillo', 'círculo', 'arco'],
      },
    }
  ),

  buildExternalProfile(
    {
      modo_lab_sugerido  : 'Orgánico',
      paleta_sugerida    : 'Jade',
      densidad_sugerida  : 9,
      variacion_sugerida : 72,
      center_bias        : 0.6,
      connection_style   : 'none',
      module_family      : 'rect',
      composition_regime : 'clustered',
    },
    {
      id            : 'dev_clustered_disperso',
      label         : 'Núcleos · dispersos',
      generatedFrom : 'dev-test',
      formalTraits  : {
        composicion      : 'núcleos separados con vacíos entre grupos',
        simetria         : 'baja',
        pesoVisual       : 'distribuido en cuatro polos',
        densidadVisual   : 'alta en núcleos, baja en vacíos',
        logicaFormal     : 'organico',
        formasDominantes : ['módulo aislado', 'grupo', 'fragmento'],
      },
    }
  ),

  buildExternalProfile(
    {
      modo_lab_sugerido  : 'Retícula',
      paleta_sugerida    : 'Coral',
      densidad_sugerida  : 6,
      variacion_sugerida : 18,
      center_bias        : 2.2,
      connection_style   : 'linear',
      module_family      : 'rect',
      composition_regime : 'banded',
    },
    {
      id            : 'dev_banded_estratos',
      label         : 'Estratos · horizontal',
      generatedFrom : 'dev-test',
      formalTraits  : {
        composicion      : 'lectura horizontal por bandas superpuestas',
        simetria         : 'media',
        pesoVisual       : 'distribuido por franjas',
        densidadVisual   : 'uniforme por estrato',
        logicaFormal     : 'axial',
        formasDominantes : ['banda', 'franja', 'módulo rectangular'],
      },
    }
  ),
]
