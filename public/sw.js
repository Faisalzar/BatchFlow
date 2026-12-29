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

  const rawUrl = (payload && typeof payload.url === 'string' && payload.url) || '/';
  let safeUrl = '/';
  try {
    if (rawUrl.startsWith('/') && !rawUrl.startsWith('//') && !rawUrl.includes('\\')) {
      const parsed = new URL(rawUrl, self.location.origin);
      if (parsed.origin === self.location.origin) {
        safeUrl = `${parsed.pathname}${parsed.search}${parsed.hash}`;
      }
    }
  } catch {
    safeUrl = '/';
  }

  const options = {
    body: payload.body,
    icon: '/icon.svg',
    badge: '/icon.svg',
    tag: payload.tag || 'batchflow-message',
    renotify: Boolean(payload.isImportant),
    requireInteraction: Boolean(payload.isImportant),
    vibrate: payload.isImportant ? [220, 100, 220] : [120],
    data: {
      url: safeUrl,
    },
  };

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(finalTitle, options),
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
        clients.forEach((client) => {
          try {
            client.postMessage({ type: 'BATCHFLOW_PUSH_RECEIVED', url: safeUrl });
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
  const rawTarget = (event.notification.data && event.notification.data.url) || '/';
  let targetUrl = '/';
  try {
    if (
      typeof rawTarget === 'string' &&
      rawTarget.startsWith('/') &&
      !rawTarget.startsWith('//') &&
      !rawTarget.includes('\\')
    ) {
      const resolved = new URL(rawTarget, self.location.origin);
      if (resolved.origin === self.location.origin) {
        targetUrl = resolved.href;
      }
    }
  } catch {
    targetUrl = '/';
  }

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
