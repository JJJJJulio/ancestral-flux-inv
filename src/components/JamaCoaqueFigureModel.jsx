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

// ─────────────────────────────────────────────────────────────────────────────
// Controles conectados (via glbControls prop):
//   rugosidad           → mat.roughness             0.10 (pulido) → 1.0 (mate)
//   brillo superficial  → mat.envMapIntensity        1.2 → 6.7
//                         mat.metalness              0   → 0.12
//   variación cromática → mat.color  lerp parchment → terracota (0–1)
//   intensidad textura  → mat.emissiveIntensity      0   → 0.55  (glow ámbar cálido)
//                         + mat.roughness nudge      seca la superficie en alto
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

    stateRef.current = { renderer, scene, camera, group, render, resize, meshMaterials: [] }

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
        const initEmissive   = (gc.texIntensity ?? 0.5) * 0.55

        // ── Material cloning: one MeshStandardMaterial per mesh ────────────────
        // Each mesh gets an independent cloned material so Surface sliders can
        // update every mesh in meshMaterials[] without sharing state.
        // Only the albedo map (map) is preserved from the original GLB material;
        // all other properties are controlled by glbControls sliders.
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
            emissiveIntensity: initEmissive,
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
            '[JC GLB] baseline — meshes registered:', materials.length,
            '| albedo maps:', materials.filter(m => m.map).length,
            '| slider defaults: roughness', initRoughness.toFixed(2),
            'sheen', (initMetalness / 0.12).toFixed(3),
            'colorVar', (gc.colorVar ?? 0.78).toFixed(2),
            'texIntensity', (gc.texIntensity ?? 0.5).toFixed(2)
          )
        }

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

    const roughness   = gc.roughness    ?? 0.92
    const metalness   = (gc.sheen ?? 0) * 0.12
    const envMapInt   = 1.2 + (gc.sheen ?? 0) * 5.5
    const color       = derivedColor(gc.colorVar)
    const emissiveInt = (gc.texIntensity ?? 0.5) * 0.55

    for (const mat of s.meshMaterials) {
      mat.roughness         = roughness
      mat.metalness         = metalness
      mat.envMapIntensity   = envMapInt
      mat.color.copy(color)
      mat.emissive.set(0xb06428)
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
