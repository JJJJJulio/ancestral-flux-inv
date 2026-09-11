import { useEffect, useRef, useState } from 'react'
import JamaCoaqueFigureModel from './JamaCoaqueFigureModel.jsx'

export default function ArchiveModel({ modelUrl, name, onRetry }) {
  const [status, setStatus] = useState('loading')
  const [rotation, setRotation] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(50)
  const [progress, setProgress] = useState(null)
  const drag = useRef(null)
  useEffect(() => { const timeout = setTimeout(() => setStatus(current => current === 'loading' ? 'timeout' : current), 60000); return () => clearTimeout(timeout) }, [])
  const ready = status === 'ready'
  return <>
    <div className="af-viewer" role="region" aria-label={`Visor 3D de ${name}`} aria-busy={status === 'loading'}
      onPointerDown={e => { if (!ready || e.target.closest('button')) return; drag.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId) }}
      onPointerMove={e => { if (!drag.current) return; const dx=e.clientX-drag.current.x,dy=e.clientY-drag.current.y;drag.current={x:e.clientX,y:e.clientY};setRotation(r=>({x:Math.max(-1.4,Math.min(1.4,r.x+dy*.008)),y:r.y+dx*.008})) }}
      onPointerUp={() => { drag.current=null }} onPointerCancel={() => { drag.current=null }}>
      {['loading','ready'].includes(status) && <JamaCoaqueFigureModel modelUrl={modelUrl} rotation={rotation} zoom={zoom} preserveMaterials onLoad={() => setStatus('ready')} onError={() => setStatus('error')} onProgress={value => setProgress(value)} />}
      {status === 'loading' && <div role="status"><p>Cargando modelo 3D{progress === null ? '…' : `… ${progress}%`}</p></div>}
      {['error','timeout'].includes(status) && <div role="alert"><p>{status === 'timeout' ? 'La carga está tardando demasiado.' : 'No se pudo mostrar el modelo 3D.'}</p><p>Puede haber un problema con la conexión o con el soporte 3D del navegador.</p><button onClick={onRetry}>Reintentar modelo</button></div>}
    </div>
    {ready && <><p className="af-viewer-hint">Arrastra para girar la pieza o utiliza los controles.</p><div className="af-model-controls" aria-label="Controles del modelo"><button onClick={() => setRotation(r=>({...r,y:r.y-.3}))}>Girar izquierda</button><button onClick={() => setRotation(r=>({...r,y:r.y+.3}))}>Girar derecha</button><button disabled={zoom>=100} onClick={()=>setZoom(z=>Math.min(100,z+10))}>Acercar</button><button disabled={zoom<=0} onClick={()=>setZoom(z=>Math.max(0,z-10))}>Alejar</button><button onClick={()=>{setRotation({x:0,y:0});setZoom(50)}}>Restablecer vista</button></div></>}
  </>
}
