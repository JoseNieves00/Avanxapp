import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { Box, Eye, Image as ImageIcon, Maximize2, RotateCcw } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { ModeloVisualTipo } from '@/lib/db'

interface VisualViewerProps {
  tipo: ModeloVisualTipo
  url: string
  titulo?: string
}

export function VisualViewer({
  tipo,
  url,
  titulo = 'Diseño del Proyecto',
}: VisualViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [modoPantallaCompleta, setModoPantallaCompleta] = useState(false)

  // --------------------------------------------------------------------------
  // RENDERIZADO 3D (GLB / GLTF) o PANORÁMICA 360° con Three.js
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (tipo !== '3d_glb' && tipo !== 'render_360') {
      setCargando(false)
      return
    }

    const container = containerRef.current
    if (!container) return

    setCargando(true)
    setError(null)

    // 1. Escena, Cámara y Renderizador
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0xf3f4f6) // Fondo neutro profesional

    const camera = new THREE.PerspectiveCamera(
      45,
      container.clientWidth / container.clientHeight,
      0.1,
      1000,
    )

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setSize(container.clientWidth, container.clientHeight)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.0

    // Limpiar canvas anterior si existe
    container.innerHTML = ''
    container.appendChild(renderer.domElement)

    // 2. Controles de Órbita
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.05
    controls.maxPolarAngle = Math.PI // Permitir rotación completa

    let animationFrameId: number

    // 3. Caso A: Panorámica Render 360°
    if (tipo === 'render_360') {
      camera.position.set(0, 0, 0.1)
      controls.enableZoom = true
      controls.zoomSpeed = 1.2
      controls.rotateSpeed = -0.5 // Invertir para sensación inmersiva interior

      // Esfera invertida para proyectar el render 360°
      const geometry = new THREE.SphereGeometry(500, 60, 40)
      geometry.scale(-1, 1, 1)

      const textureLoader = new THREE.TextureLoader()
      textureLoader.load(
        url,
        (texture) => {
          texture.colorSpace = THREE.SRGBColorSpace
          const material = new THREE.MeshBasicMaterial({ map: texture })
          const mesh = new THREE.Mesh(geometry, material)
          scene.add(mesh)
          setCargando(false)
        },
        undefined,
        () => {
          setError('No se pudo cargar la imagen panorámica 360°.')
          setCargando(false)
        },
      )
    }

    // 4. Caso B: Modelo 3D Interactivo (.GLB / .GLTF)
    if (tipo === '3d_glb') {
      camera.position.set(5, 5, 5)

      // Iluminación ambiental y direccional de estudio
      const hemiLight = new THREE.HemisphereLight(0xffffff, 0x444444, 1.2)
      hemiLight.position.set(0, 20, 0)
      scene.add(hemiLight)

      const dirLight = new THREE.DirectionalLight(0xffffff, 1.5)
      dirLight.position.set(5, 10, 7)
      scene.add(dirLight)

      const loader = new GLTFLoader()
      loader.load(
        url,
        (gltf) => {
          const model = gltf.scene
          // Centrar el modelo automáticamente
          const box = new THREE.Box3().setFromObject(model)
          const center = box.getCenter(new THREE.Vector3())
          const size = box.getSize(new THREE.Vector3())
          model.position.sub(center)

          scene.add(model)

          // Ajustar cámara a la escala del modelo
          const maxDim = Math.max(size.x, size.y, size.z)
          camera.position.set(maxDim * 1.5, maxDim * 1.2, maxDim * 1.5)
          controls.target.set(0, 0, 0)
          controls.update()

          setCargando(false)
        },
        undefined,
        () => {
          setError('No se pudo cargar el modelo 3D.')
          setCargando(false)
        },
      )
    }

    // Bucle de animación
    const animate = () => {
      animationFrameId = requestAnimationFrame(animate)
      controls.update()
      renderer.render(scene, camera)
    }
    animate()

    // Redimensionamiento
    const handleResize = () => {
      if (!container) return
      camera.aspect = container.clientWidth / container.clientHeight
      camera.updateProjectionMatrix()
      renderer.setSize(container.clientWidth, container.clientHeight)
    }
    window.addEventListener('resize', handleResize)

    return () => {
      window.removeEventListener('resize', handleResize)
      cancelAnimationFrame(animationFrameId)
      renderer.dispose()
      if (container) container.innerHTML = ''
    }
  }, [tipo, url])

  return (
    <div
      className={`relative overflow-hidden rounded-md border border-gray-200 bg-gray-900 shadow-sm transition-all ${
        modoPantallaCompleta ? 'fixed inset-0 z-50 rounded-none' : 'h-80 w-full md:h-96'
      }`}
    >
      {/* Barra superior del visor */}
      <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between bg-gradient-to-b from-black/70 to-transparent p-3 text-white">
        <div className="flex items-center gap-2">
          {tipo === '3d_glb' && (
            <Badge variant="blue" className="bg-orange text-white">
              <Box className="mr-1 size-3" /> Modelo 3D
            </Badge>
          )}
          {tipo === 'render_360' && (
            <Badge variant="blue" className="bg-navy text-white">
              <Eye className="mr-1 size-3" /> Render 360°
            </Badge>
          )}
          {tipo === 'renders_planos' && (
            <Badge variant="blue" className="bg-gray-700 text-white">
              <ImageIcon className="mr-1 size-3" /> Render HD
            </Badge>
          )}
          <span className="truncate text-xs font-bold text-gray-200">{titulo}</span>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            variant="ghost"
            className="size-8 p-0 text-white hover:bg-white/20"
            onClick={() => setModoPantallaCompleta(!modoPantallaCompleta)}
            title="Pantalla completa"
          >
            <Maximize2 className="size-4" />
          </Button>
        </div>
      </div>

      {/* Contenedor Three.js para 3D / 360 */}
      {error ? (
        <p className="grid size-full place-items-center px-4 text-center text-sm text-gray-300">{error}</p>
      ) : tipo === '3d_glb' || tipo === 'render_360' ? (
        <>
          <div ref={containerRef} className="size-full cursor-grab active:cursor-grabbing" />
          {cargando && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-gray-900/60 text-white backdrop-blur-xs">
              <RotateCcw className="size-8 animate-spin text-orange" />
              <p className="mt-2 text-xs font-semibold">Cargando visualización...</p>
            </div>
          )}
          <div className="absolute inset-x-0 bottom-2 text-center pointer-events-none">
            <span className="rounded-full bg-black/60 px-3 py-1 text-xs text-gray-300 backdrop-blur-xs">
              {tipo === '3d_glb'
                ? 'Arrastra para rotar · Pellizca o rueda para zoom'
                : 'Arrastra con el dedo para mirar 360°'}
            </span>
          </div>
        </>
      ) : (
        <div className="flex size-full items-center justify-center bg-gray-950">
          <img src={url} alt={titulo} className="max-h-full max-w-full object-contain" />
        </div>
      )}
    </div>
  )
}
