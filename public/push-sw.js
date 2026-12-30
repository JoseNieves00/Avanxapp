/* Lo importa el service worker de la PWA (ver vite.config.ts). El aviso llega sin contenido. */
self.addEventListener('push', (event) => {
  event.waitUntil(
    self.registration.showNotification('Avanxapp', {
      body: 'Hoy no ha llegado tu reporte. Si lo guardaste sin señal, abre la app para enviarlo.',
      icon: '/icons/icon-192.png',
      tag: 'recordatorio-reporte',
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((ventanas) => (ventanas[0] ? ventanas[0].focus() : self.clients.openWindow('/'))),
  )
})
