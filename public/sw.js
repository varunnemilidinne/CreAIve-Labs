function notifyEvent(d, type) {
  if (!d) return Promise.resolve()
  return fetch('/api/notify/event', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ d: d, type: type }) }).catch(function() {})
}

self.addEventListener('push', function(event) {
  const data = event.data ? event.data.json() : {}
  event.waitUntil(
    self.registration.showNotification(data.title || 'New Job Assigned', {
      // promotions carry a "Stop offers" action (recorded as a complaint and an opt-out)
      actions: data.k === 'promotion' ? [{ action: 'stop', title: 'Stop offers' }] : [],
      body: data.body || 'You have a new job assigned.',
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: data.tag || 'job-notification',
      requireInteraction: false,
      // url: page to open on tap; d: delivery id for admin notifications (tap tracking)
      data: { url: data.url || null, d: data.d || null },
    }).then(function() { return notifyEvent(data.d, 'delivered') })
  )
})

self.addEventListener('notificationclick', function(event) {
  event.notification.close()
  const info = event.notification.data || {}
  if (event.action === 'stop') { event.waitUntil(notifyEvent(info.d, 'complaint')); return }
  const target = info.url && info.url.charAt(0) === '/' ? info.url : '/crew'
  const opened = info.d
    ? fetch('/api/notify/opened', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ d: info.d }) }).catch(function() {})
    : Promise.resolve()
  event.waitUntil(Promise.all([opened,
    clients.matchAll({ type: 'window' }).then(function(clientList) {
      for (const client of clientList) {
        if (client.url.includes(target) && 'focus' in client) return client.focus()
      }
      if (clients.openWindow) return clients.openWindow(target).then(function() { return notifyEvent(info.d, 'clicked') })
    })
  ]))
})
