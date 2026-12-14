/* BatchFlow PWA Service Worker — handles background Web Push & deep-link clicks */

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'BatchFlow Update',
    body: 'You have a new message in BatchFlow.',
    url: '/',
    isImportant: false,
    tag: 'batchflow-message',
  };

  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    }
  } catch {
    if (event.data) {
      payload.body = event.data.text() || payload.body;
    }
  }

  const finalTitle = payload.isImportant
    ? `! IMPORTANT · ${payload.title}`
    : payload.title;

  const options = {
    body: payload.body,
    icon: '/icon.svg',
    badge: '/icon.svg',
    tag: payload.tag || 'batchflow-message',
    renotify: Boolean(payload.isImportant),
    requireInteraction: Boolean(payload.isImportant),
    vibrate: payload.isImportant ? [220, 100, 220] : [120],
    data: {
      url: payload.url || '/',
    },
  };

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(finalTitle, options),
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
        clients.forEach((client) => {
          try {
            client.postMessage({ type: 'BATCHFLOW_PUSH_RECEIVED', url: payload.url || '/' });
          } catch {
            // Ignore client postMessage error
          }
        });
      }),
    ])
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.navigate(targetUrl).catch(() => {});
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
