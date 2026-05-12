import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

const GLB_URL = '/assets/models/jama-coaque/figura%20antropomorfa/jc_001_figura_antropomorfa_base_01.glb'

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

// ─────────────────────────────────────────────────────────────────────────────
// Controles conectados (via glbControls prop):
//   rugosidad           → mat.roughness             0.10 (pulido) → 1.0 (mate)
//   brillo superficial  → mat.envMapIntensity        1.2 → 6.7
//                         mat.metalness              0   → 0.12
//   variación cromática → mat.color  lerp parchment → terracota (0–1)
//   intensidad textura  → mat.bumpScale              0   → 0.08  (grano cerámico real)
// ─────────────────────────────────────────────────────────────────────────────
export default function JamaCoaqueFigureModel({ rotation, zoom, glbControls }) {
  const mountRef    = useRef(null)
  const stateRef    = useRef(null)
  const glbCtrlsRef = useRef(glbControls)
  useEffect(() => { glbCtrlsRef.current = glbControls }, [glbControls])

  // ── Three.js scene (runs once on mount) ─────────────────────────────────────
  useEffect(() => {
    const mount = mountRef.current
    if (!mount) return

    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
    renderer.domElement.style.cssText = 'width:100%;height:100%;display:block'
    renderer.setClearColor(0xf4ede4, 1)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 0.80
    mount.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const pmrem = new THREE.PMREMGenerator(renderer)
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.50).texture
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

    const bumpTexture = makeBumpTexture()
    stateRef.current = { renderer, scene, camera, group, render, resize, meshMaterials: [], bumpTexture }

    const loader = new GLTFLoader()
    loader.load(
      GLB_URL,
      gltf => {
        if (!stateRef.current) return
        const model = gltf.scene

        // Fit model: largest dimension → 1.40 units
        const box    = new THREE.Box3().setFromObject(model)
        const size   = box.getSize(new THREE.Vector3())
        const center = box.getCenter(new THREE.Vector3())
        const s      = 1.40 / Math.max(size.x, size.y, size.z)
        model.scale.setScalar(s)
        model.position.set(-center.x * s, -center.y * s, -center.z * s)

        const gc = glbCtrlsRef.current ?? {}
        const initColor      = derivedColor(gc.colorVar)
        const initRoughness  = gc.roughness      ?? 0.92
        const initMetalness  = (gc.sheen ?? 0)   * 0.12
        const initEnvMapInt  = 1.2 + (gc.sheen ?? 0) * 5.5
        const initBumpScale  = (gc.texIntensity ?? 0.5) * 0.08  // textura real: 0 liso → 0.08 grano cerámico

        // ── Material cloning: one MeshStandardMaterial per mesh ────────────────
        // Each mesh gets an independent cloned material so Surface sliders can
        // update every mesh in meshMaterials[] without sharing state.
        // Only the albedo map (map) is preserved from the original GLB material;
        // all other properties are controlled by glbControls sliders.
        const { bumpTexture } = stateRef.current
        const materials = []
        model.traverse(child => {
          if (!child.isMesh) return
          const mat = new THREE.MeshStandardMaterial({
            color:             initColor,
            map:               child.material?.map ?? null,  // preserve albedo texture
            roughness:         initRoughness,
            metalness:         initMetalness,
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
      },
      undefined,
      err => console.error('[JC GLB] load error:', err),
    )

    return () => {
      window.removeEventListener('resize', resize)
      bumpTexture.dispose()
      renderer.dispose()
      renderer.domElement.remove()
      stateRef.current = null
    }
  }, [])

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
    if (!s?.meshMaterials.length) return
    const gc = glbControls ?? {}

    const roughness  = gc.roughness    ?? 0.92
    const metalness  = (gc.sheen ?? 0) * 0.12
    const envMapInt  = 1.2 + (gc.sheen ?? 0) * 5.5
    const color      = derivedColor(gc.colorVar)
    const bumpScale  = (gc.texIntensity ?? 0.5) * 0.08  // 0 liso → 0.08 grano cerámico visible

    for (const mat of s.meshMaterials) {
      mat.roughness         = roughness
      mat.metalness         = metalness
      mat.envMapIntensity   = envMapInt
      mat.color.copy(color)
      mat.emissiveIntensity = 0.05   // calidez constante, no controlada por slider
      mat.bumpScale         = bumpScale
    }
    s.render()
  }, [glbControls])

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
