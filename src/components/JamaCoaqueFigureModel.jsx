import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

const GLB_URL = '/assets/models/jama-coaque/figura%20antropomorfa/jc_001_figura_antropomorfa_base_01.glb'

// Color endpoints for variación cromática
const BASE_COLOR = new THREE.Color(0x8b5230)
const HOT_COLOR  = new THREE.Color(0xc87840)

function derivedColor(colorVar) {
  return BASE_COLOR.clone().lerp(HOT_COLOR, (colorVar ?? 0.78) * 0.35)
}

// ─────────────────────────────────────────────────────────────────────────────
// Controls connected (via glbControls prop):
//   escala general   → group.scale × uniform
//   ancho X          → group.scale.x multiplier
//   altura Y         → group.scale.y multiplier
//   profundidad Z    → group.scale.z multiplier
//   rotación Y       → group.rotation.y offset (additive to orbit)
//   inclinación X    → group.rotation.x offset (additive to orbit)
//   rugosidad        → MeshStandardMaterial.roughness (0.1 pulido → 0.92 seco)
//   brillo superficial → envMapIntensity (0.6–2.6) + metalness (0–0.05)
//   variación cromática → color lerp BASE → HOT (aplica sobre albedo map como tinte)
//   intensidad textura  → emissiveIntensity (0–0.22 warm inner glow)
//
// Controls that require per-part mesh separation or morph targets (future):
//   corona, cuerpo, cuello, base, planitud, módulos, incisiones, pátina
// ─────────────────────────────────────────────────────────────────────────────
export default function JamaCoaqueFigureModel({ rotation, zoom, glbControls }) {
  const mountRef      = useRef(null)
  const stateRef      = useRef(null)
  // Keeps the async GLB load callback reading the current glbControls
  const glbCtrlsRef   = useRef(glbControls)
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

    const scene  = new THREE.Scene()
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

    stateRef.current = { renderer, scene, camera, group, render, resize, meshMaterials: [] }

    const loader = new GLTFLoader()
    loader.load(
      GLB_URL,
      gltf => {
        const model = gltf.scene

        // Fit model: largest dimension → 1.40 units (leaves margin at default zoom)
        const box    = new THREE.Box3().setFromObject(model)
        const size   = box.getSize(new THREE.Vector3())
        const center = box.getCenter(new THREE.Vector3())
        const s      = 1.40 / Math.max(size.x, size.y, size.z)
        model.scale.setScalar(s)
        model.position.set(-center.x * s, -center.y * s, -center.z * s)

        // Create one MeshStandardMaterial per mesh (independent updates)
        const gc       = glbCtrlsRef.current ?? {}
        const initColor        = derivedColor(gc.colorVar)
        const initRoughness    = gc.roughness      ?? 0.92
        const initMetalness    = (gc.sheen ?? 0)   * 0.05
        const initEnvMapInt    = 0.6 + (gc.sheen ?? 0) * 2.0
        const initEmissive     = (gc.texIntensity ?? 0.5) * 0.22
        const emissiveColor    = new THREE.Color(0x3d1a05)

        const materials = []
        model.traverse(child => {
          if (!child.isMesh) return
          const mat = new THREE.MeshStandardMaterial({
            color:             initColor,
            map:               child.material?.map ?? null,
            roughness:         initRoughness,
            metalness:         initMetalness,
            envMapIntensity:   initEnvMapInt,
            emissive:          emissiveColor,
            emissiveIntensity: initEmissive,
          })
          child.material = mat
          materials.push(mat)
        })

        group.add(model)
        if (stateRef.current) stateRef.current.meshMaterials = materials
        render()
      },
      undefined,
      err => console.error('[JC GLB] load error:', err),
    )

    return () => {
      window.removeEventListener('resize', resize)
      renderer.dispose()
      renderer.domElement.remove()
      stateRef.current = null
    }
  }, [])

  // ── Group transform: orbit drag + glbControls offsets and scale ──────────────
  // Combined effect: rotation (orbit) and glbControls both feed group.rotation,
  // so one effect avoids race conditions between two writers.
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

  // ── Material: roughness · envMapIntensity · metalness · color · emissive ───────
  useEffect(() => {
    const s = stateRef.current
    if (!s?.meshMaterials.length) return
    const gc = glbControls ?? {}

    const roughness    = gc.roughness      ?? 0.92
    const metalness    = (gc.sheen ?? 0)   * 0.05
    const envMapInt    = 0.6 + (gc.sheen ?? 0) * 2.0
    const color        = derivedColor(gc.colorVar)
    const emissiveInt  = (gc.texIntensity ?? 0.5) * 0.22

    for (const mat of s.meshMaterials) {
      mat.roughness         = roughness
      mat.metalness         = metalness
      mat.envMapIntensity   = envMapInt
      mat.color.copy(color)
      mat.emissiveIntensity = emissiveInt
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
