import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

// ── Variación cromática: parchment neutro → terracota ámbar ──────────────────
const BASE_COLOR = new THREE.Color(0.97, 0.90, 0.79)  // parchment cálido
const HOT_COLOR  = new THREE.Color(0.88, 0.48, 0.16)  // terracota ámbar profundo

function derivedColor(colorVar) {
  return BASE_COLOR.clone().lerp(HOT_COLOR, colorVar ?? 0.5)
}

// ── Intensidad textura: mapa bump procedural multioctava ─────────────────────
// CanvasTexture (RGBA vía canvas 2D) — máxima compatibilidad WebGL1/2.
// Cuatro octavas trigonométricas apróximan grano cerámico / poro / huella de tool.
function makeBumpTexture(size = 256) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  const img = ctx.createImageData(size, size)
  const d   = img.data
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = x / size, ny = y / size
      const v = 0.50 * Math.sin(nx * 12.1 + ny *  7.3) * Math.cos(ny * 11.2 - nx *  5.7)
              + 0.25 * Math.sin(nx * 23.4 - ny * 19.1) * Math.cos(ny * 22.8 + nx * 17.3)
              + 0.12 * Math.sin(nx * 41.7 + ny * 37.2) * Math.cos(ny * 43.1 - nx * 39.4)
              + 0.06 * Math.sin(nx * 79.2 - ny * 71.5) * Math.cos(ny * 83.4 + nx * 67.8)
      const val = Math.round((v * 0.5 + 0.5) * 255)
      const i = (y * size + x) * 4
      d[i] = d[i + 1] = d[i + 2] = val; d[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(6, 6)
  return tex
}

// ── Diagnóstico de perceptibilidad de sliders ────────────────────────────────
// Cambia a true para verificar que cada slider produce cambio visual obvio.
// Usa rangos exagerados — desactivar antes de producción.
const SURFACE_DEBUG_VISIBILITY = false

const DBG_BASE = new THREE.Color(1.00, 1.00, 1.00)   // blanco puro: slider al mínimo
const DBG_HOT  = new THREE.Color(0.70, 0.08, 0.02)   // rojo terracota saturado: slider al máximo

// ─────────────────────────────────────────────────────────────────────────────
// Controles conectados (via glbControls prop):
//   rugosidad           → mat.roughness             0.10 (pulido cerámico) → 1.0 (arcilla mate)
//   brillo superficial  → mat.envMapIntensity        1.0 → 2.6  (rango cerámico seguro, no plástico)
//                         mat.metalness = 0 siempre  (cerámica no es metálica)
//   variación cromática → mat.color  lerp parchment → terracota (0–1)
//   intensidad textura  → mat.bumpScale              0   → 0.10  (grano cerámico / poro visible)
// ─────────────────────────────────────────────────────────────────────────────
export default function JamaCoaqueFigureModel({ modelUrl, rotation, zoom, glbControls, preserveMaterials = false, onLoad, onError, onProgress }) {
  const callbacks = useRef({ onLoad, onError, onProgress })
  callbacks.current = { onLoad, onError, onProgress }
  const mountRef    = useRef(null)
  const stateRef    = useRef(null)
  const glbCtrlsRef = useRef(glbControls)
  useEffect(() => { glbCtrlsRef.current = glbControls }, [glbControls])

  // ── Three.js scene (runs once on mount) ─────────────────────────────────────
  useEffect(() => {
    const mount = mountRef.current
    if (!mount) return

    let renderer
    try { renderer = new THREE.WebGLRenderer({ antialias: true }) }
    catch (error) { callbacks.current.onError?.(error); return }
    const contextLost = event => { event.preventDefault(); callbacks.current.onError?.(new Error('WebGL context lost')) }
    renderer.domElement.addEventListener('webglcontextlost', contextLost)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
    renderer.domElement.style.cssText = 'width:100%;height:100%;display:block'
    renderer.setClearColor(0xf4ede4, 1)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 0.80
    mount.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const pmrem = new THREE.PMREMGenerator(renderer)
    const room = new RoomEnvironment()
    const environment = pmrem.fromScene(room, 0.50)
    scene.environment = environment.texture
    room.dispose()
    pmrem.dispose()

    const { width: rw, height: rh } = mount.getBoundingClientRect()
    const camera = new THREE.PerspectiveCamera(36, (rw || 1) / (rh || 1), 0.01, 100)
    camera.position.set(0, 0, 4.0)
    camera.lookAt(0, 0, 0)

    // Lighting — approximates SDF key / fill / rim arrangement
    const key = new THREE.DirectionalLight(0xfff5e0, 1.6)
    key.position.set(-1.2, 2.0, 1.8)
    scene.add(key)
    const fill = new THREE.DirectionalLight(0xe8eeff, 0.38)
    fill.position.set(1.6, 0.4, 0.6)
    scene.add(fill)
    const ambient = new THREE.AmbientLight(0xf0e4d0, 0.40)
    scene.add(ambient)
    const rim = new THREE.DirectionalLight(0xffe8b0, 0.72)
    rim.position.set(0.7, -0.6, -2.0)
    scene.add(rim)

    const group = new THREE.Group()
    scene.add(group)

    const render = () => renderer.render(scene, camera)

    const resize = () => {
      const { width: w, height: h } = mount.getBoundingClientRect()
      if (w < 1 || h < 1) return
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      render()
    }

    resize()
    window.addEventListener('resize', resize)

    const bumpTexture = preserveMaterials ? null : makeBumpTexture()
    const state = { renderer, scene, camera, group, render, resize, meshMaterials: [], bumpTexture }
    stateRef.current = state

    const observer = new ResizeObserver(resize)
    observer.observe(mount)
    const disposeModel = model => {
      const textures = new Set()
      model.traverse(child => {
        if (!child.isMesh) return
        child.geometry?.dispose()
        for (const material of (Array.isArray(child.material) ? child.material : [child.material])) {
          if (!material) continue
          for (const value of Object.values(material)) if (value?.isTexture) textures.add(value)
          material.dispose()
        }
      })
      for (const texture of textures) { texture.source?.data?.close?.(); texture.dispose() }
    }
    const loader = new GLTFLoader()
    loader.load(
      modelUrl,
      gltf => {
        if (stateRef.current !== state) { disposeModel(gltf.scene); return }
        const model = gltf.scene

        // Fit model: largest dimension → 1.40 units
        const box    = new THREE.Box3().setFromObject(model)
        const size   = box.getSize(new THREE.Vector3())
        const center = box.getCenter(new THREE.Vector3())
        const extent = Math.max(size.x, size.y, size.z)
        if (!Number.isFinite(extent) || extent <= 0) { disposeModel(model); callbacks.current.onError?.(new Error('Empty model')); return }
        const s      = 1.40 / extent
        model.scale.setScalar(s)
        model.position.set(-center.x * s, -center.y * s, -center.z * s)

        const gc = glbCtrlsRef.current ?? {}
        const initColor      = derivedColor(gc.colorVar)
        const initRoughness  = gc.roughness      ?? 0.92
        const initEnvMapInt  = 1.0 + (gc.sheen ?? 0) * 1.6   // 1.0 mate → 2.6 pulido cerámico (no plástico)
        const initBumpScale  = (gc.texIntensity ?? 0.5) * 0.10  // 0 liso → 0.10 grano/poro visible

        // ── Material cloning: one MeshStandardMaterial per mesh ────────────────
        // Each mesh gets an independent cloned material so Surface sliders can
        // update every mesh in meshMaterials[] without sharing state.
        // Only the albedo map (map) is preserved from the original GLB material;
        // all other properties are controlled by glbControls sliders.
        const { bumpTexture } = stateRef.current
        const materials = []
        model.traverse(child => {
          if (!child.isMesh || preserveMaterials) return
          const mat = new THREE.MeshStandardMaterial({
            color:             initColor,
            map:               child.material?.map ?? null,  // preserve albedo texture
            normalMap:         child.material?.normalMap ?? null,
            normalScale:       child.material?.normalScale?.clone() ?? new THREE.Vector2(1, 1),
            roughness:         initRoughness,
            metalness:         0,             // cerámica: sin metalness
            envMapIntensity:   initEnvMapInt,
            emissive:          new THREE.Color(0xb06428),
            emissiveIntensity: 0.05,   // sutil calidez constante, no controlada por slider
            bumpMap:           bumpTexture,  // grano cerámico procedural
            bumpScale:         initBumpScale,
          })
          child.material = mat
          materials.push(mat)
        })

        // ── CRITICAL: adds model to the scene graph ──────────────────────────
        // Without this line the scene renders empty (only clearColor visible).
        // Must come before render() and after traverse so geometry is in scene.
        group.add(model)

        // ── CRITICAL: registers materials for slider updates ─────────────────
        // The material useEffect reads stateRef.current.meshMaterials to apply
        // glbControls changes. If this is missing, sliders have no effect.
        stateRef.current.meshMaterials = materials

        if (import.meta.env.DEV) {
          console.log(
            '[JC GLB] meshes:', materials.length,
            '| albedo maps:', materials.filter(m => m.map).length,
            '| bump:', !!bumpTexture,
            '| roughness', initRoughness.toFixed(2),
            '| bumpScale', initBumpScale.toFixed(3)
          )
        }

        render()
        callbacks.current.onLoad?.()
      },
      event => { if (stateRef.current === state) callbacks.current.onProgress?.(event.total ? Math.round(event.loaded / event.total * 100) : null) },
      err => { if (stateRef.current === state) callbacks.current.onError?.(err); console.error(`[JC GLB] load error (${modelUrl}):`, err) },
    )

    return () => {
      window.removeEventListener('resize', resize)
      observer.disconnect()
      disposeModel(group)
      bumpTexture?.dispose()
      environment.dispose()
      renderer.domElement.removeEventListener('webglcontextlost', contextLost)
      renderer.dispose()
      renderer.domElement.remove()
      if (stateRef.current === state) stateRef.current = null
    }
  }, [modelUrl, preserveMaterials])

  // ── Group transform: orbit drag + glbControls offsets and scale ──────────────
  useEffect(() => {
    const s = stateRef.current
    if (!s) return
    const gc = glbControls ?? {}
    s.group.scale.set(
      Math.max(0.10, (gc.scale ?? 1) * (gc.scaleX ?? 1)),
      Math.max(0.10, (gc.scale ?? 1) * (gc.scaleY ?? 1)),
      Math.max(0.10, (gc.scale ?? 1) * (gc.scaleZ ?? 1)),
    )
    s.group.rotation.x = +rotation.x + (gc.tiltX ?? 0)
    s.group.rotation.y = +rotation.y + (gc.rotY  ?? 0)
    s.render()
  }, [rotation, glbControls])

  // ── Material: todos los sliders de Superficie ────────────────────────────────
  useEffect(() => {
    const s = stateRef.current
    if (preserveMaterials || !s?.meshMaterials.length) return
    const gc = glbControls ?? {}

    let roughness, envMapInt, color, bumpScale

    if (SURFACE_DEBUG_VISIBILITY) {
      // ── Rangos exagerados para verificar perceptibilidad ──────────────────
      roughness  = gc.roughness ?? 0.68
      envMapInt  = 0.2 + (gc.sheen ?? 0) * 11.8   // 0.2 plano → 12.0 muy brillante
      color      = DBG_BASE.clone().lerp(DBG_HOT, gc.colorVar ?? 0.5)   // blanco → rojo saturado
      bumpScale  = (gc.texIntensity ?? 0.5) * 0.40  // bump si hay UVs
    } else {
      // ── Rangos calibrados para cerámica ───────────────────────────────────
      roughness  = gc.roughness ?? 0.68
      envMapInt  = 1.0 + (gc.sheen ?? 0) * 1.6
      color      = derivedColor(gc.colorVar)
      bumpScale  = (gc.texIntensity ?? 0.5) * 0.10
    }

    // texIntensity: emissive funciona sin UVs — garantiza que el slider llega al material.
    // Si emissive cambia pero bump no → la malla no tiene UVs en canal uv0.
    const texI = gc.texIntensity ?? 0.5
    const emissiveInt = SURFACE_DEBUG_VISIBILITY ? texI * 1.2 : 0.05

    for (const mat of s.meshMaterials) {
      mat.roughness         = roughness
      mat.metalness         = 0
      mat.envMapIntensity   = envMapInt
      mat.color.copy(color)
      mat.emissive.set(SURFACE_DEBUG_VISIBILITY ? 0xff6600 : 0xb06428)
      mat.emissiveIntensity = emissiveInt
      mat.bumpScale         = bumpScale
    }

    if (import.meta.env.DEV) {
      console.log('[JC surface]',
        'roughness', roughness.toFixed(3),
        '| envMapInt', envMapInt.toFixed(3),
        '| colorVar', (gc.colorVar ?? 0.5).toFixed(3),
        '| bumpScale', bumpScale.toFixed(4),
        '| debug', SURFACE_DEBUG_VISIBILITY
      )
    }

    s.render()
  }, [glbControls, preserveMaterials])

  // ── Camera distance: zoom slider ─────────────────────────────────────────────
  useEffect(() => {
    const s = stateRef.current
    if (!s) return
    s.camera.position.z = 5.5 - (zoom / 100) * 3.0
    s.camera.updateProjectionMatrix()
    s.render()
  }, [zoom])

  return <div ref={mountRef} style={{ position: 'absolute', inset: 0 }} />
}
