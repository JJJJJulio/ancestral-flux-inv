// Shared completeness rules. Missing evidence never counts as verification.
export function computeCorpusStatus(piece) {
  const documental = []
  for (const field of ['nombre', 'cultura', 'procedencia', 'periodo', 'material']) {
    if (!piece[field]?.trim()) documental.push(`Falta ${field}`)
  }
  if (!piece.imagen_fuente?.ruta || !piece.datos_tecnicos?.imagen?.disponible) documental.push('Falta imagen fuente disponible')
  if (!piece.imagen_fuente?.condicion) documental.push('Condición de imagen pendiente')
  if (!piece.imagen_fuente?.credito) documental.push('Crédito de imagen pendiente')
  if (!piece.fuente_verificable?.referencia) documental.push('Fuente verificable pendiente')
  if (!piece.fuente_verificable?.fecha_consulta) documental.push('Fecha de consulta pendiente')
  if (piece.estado_verificacion !== 'verificada') documental.push('Verificación documental pendiente')
  const documentConflict = piece.contradicciones.some(c => c.ambito === 'documental' && c.estado === 'pendiente')
  const integrationConflict = piece.contradicciones.some(c => c.ambito === 'integracion' && c.estado === 'pendiente')
  const model = piece.modelo_3d
  const technical = piece.datos_tecnicos?.modelo_3d
  const integration = []
  if (!model) integration.push('Sin GLB correspondiente')
  else {
    if (!model.vinculado) integration.push('GLB sin enlazar')
    if (model.correspondencia !== 'verificada') integration.push('Correspondencia del GLB pendiente')
    if (!model.condicion) integration.push('Condición del modelo pendiente')
    if (!technical?.disponible) integration.push('Archivo GLB no disponible')
    if (technical?.carga_tecnica !== 'verificada') integration.push('Carga técnica pendiente')
    if (technical?.visualizacion_interfaz !== 'verificada') integration.push('Funcionamiento en interfaz pendiente')
  }
  return {
    estado_documental: documentConflict ? 'BLOQUEADA' : documental.length ? 'INCOMPLETA' : 'COMPLETA',
    estado_integracion: integrationConflict ? 'BLOQUEADA' : integration.length ? 'PENDIENTE' : 'COMPLETA',
    motivos_completitud: {
      documental: [...piece.contradicciones.filter(c => c.ambito === 'documental' && c.estado === 'pendiente').map(c => c.descripcion), ...documental],
      integracion: [...piece.contradicciones.filter(c => c.ambito === 'integracion' && c.estado === 'pendiente').map(c => c.descripcion), ...integration],
    },
  }
}
