/**
 * Una publicación nueva borra los archivos de la anterior. Si el teléfono pide uno
 * (o alcanzó a guardar una página en su lugar), la pantalla no abre. Aquí se
 * arregla la copia local y se recarga.
 */
const CLAVE = 'avanx_recarga'

/** Quita o repone los archivos de código que quedaron guardados como página HTML. */
export async function repararCopiaLocal(): Promise<void> {
  if (!('caches' in window)) return
  for (const nombre of await caches.keys()) {
    const cache = await caches.open(nombre)
    for (const peticion of await cache.keys()) {
      if (!/\/assets\/.+\.(js|css)$/.test(new URL(peticion.url).pathname)) continue
      if (!(await cache.match(peticion))?.headers.get('content-type')?.includes('text/html')) continue
      const nueva = await fetch(peticion.url, { cache: 'reload' }).catch(() => null)
      if (nueva?.ok && !nueva.headers.get('content-type')?.includes('text/html')) await cache.put(peticion, nueva)
      else await cache.delete(peticion)
    }
  }
}

export function recuperarDeVersionVieja(): void {
  window.addEventListener('vite:preloadError', (evento) => {
    // Sin señal recargar no trae nada; y una sola vez por minuto para no quedar en bucle.
    if (!navigator.onLine || Date.now() - Number(sessionStorage.getItem(CLAVE)) < 60_000) return
    evento.preventDefault()
    sessionStorage.setItem(CLAVE, String(Date.now()))
    void repararCopiaLocal()
      .catch(() => {})
      .finally(() => window.location.reload())
  })
}
