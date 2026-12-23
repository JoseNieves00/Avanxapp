const LADO_MAXIMO = 1600

/** Reduce la foto para que suba con poca señal. Si el navegador no puede leerla, va tal cual. */
export async function comprimirFoto(archivo: File): Promise<Blob> {
  try {
    const imagen = await createImageBitmap(archivo)
    const escala = Math.min(1, LADO_MAXIMO / Math.max(imagen.width, imagen.height))
    const lienzo = document.createElement('canvas')
    lienzo.width = Math.round(imagen.width * escala)
    lienzo.height = Math.round(imagen.height * escala)
    lienzo.getContext('2d')?.drawImage(imagen, 0, 0, lienzo.width, lienzo.height)
    imagen.close()
    const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, 'image/jpeg', 0.8))
    return blob ?? archivo
  } catch {
    return archivo
  }
}
