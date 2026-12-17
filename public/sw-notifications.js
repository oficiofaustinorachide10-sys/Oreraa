/* ORERA Service Worker Notification, Deep-Link & Icon Badge Controller */

self.addEventListener('message', (event) => {
  const payload = event.data;
  if (!payload || typeof payload !== 'object') return;

  if (payload.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (payload.type === 'SET_BADGE') {
    const count = Math.max(0, Number(payload.count || 0));
    if (self.navigator && typeof self.navigator.setAppBadge === 'function') {
      if (count > 0) {
        self.navigator.setAppBadge(count).catch(() => {});
      } else if (typeof self.navigator.clearAppBadge === 'function') {
        self.navigator.clearAppBadge().catch(() => {});
      }
    }
    return;
  }

  if (payload.type === 'CLEAR_BADGE') {
    if (self.navigator && typeof self.navigator.clearAppBadge === 'function') {
      self.navigator.clearAppBadge().catch(() => {});
    }
    return;
  }

  if (payload.type === 'SHOW_NOTIFICATION') {
    const title = String(payload.title || 'ORERA — Nova actualização');
    const body = String(
      payload.body ||
        'A associação publicou uma nova actualização. Entre na aplicação para consultar.',
    );
    const targetType = payload.targetType ? String(payload.targetType) : '';
    const targetId = payload.targetId ? String(payload.targetId) : '';
    const badgeCount = Math.max(0, Number(payload.badgeCount || 0));

    if (self.navigator && typeof self.navigator.setAppBadge === 'function' && badgeCount > 0) {
      self.navigator.setAppBadge(badgeCount).catch(() => {});
    }

    event.waitUntil(
      self.registration.showNotification(title, {
        body,
        icon: './pwa-192x192.png',
        badge: './pwa-192x192.png',
        tag: targetType && targetId ? `orera-${targetType}-${targetId}` : `orera-${Date.now()}`,
        renotify: true,
        data: {
          targetType,
          targetId,
          notificationId: payload.notificationId || null,
        },
      }),
    );
  }
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }

  const title = data.title || 'ORERA — Nova publicação!';
  const body =
    data.body ||
    'A associação publicou uma nova actualização. Entre na aplicação para consultar.';
  const targetType = data.targetType || '';
  const targetId = data.targetId || '';

  if (typeof data.unreadCount === 'number' && self.navigator && self.navigator.setAppBadge) {
    if (data.unreadCount > 0) {
      self.navigator.setAppBadge(data.unreadCount).catch(() => {});
    } else if (self.navigator.clearAppBadge) {
      self.navigator.clearAppBadge().catch(() => {});
    }
  }

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: './pwa-192x192.png',
      badge: './pwa-192x192.png',
      tag: targetType && targetId ? `orera-${targetType}-${targetId}` : `orera-push-${Date.now()}`,
      data: {
        targetType,
        targetId,
        notificationId: data.notificationId || null,
      },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = (event.notification && event.notification.data) || {};
  const targetType = data.targetType ? String(data.targetType) : '';
  const targetId = data.targetId ? String(data.targetId) : '';
  const notifId = data.notificationId ? String(data.notificationId) : '';

  const baseUrl = new URL(self.registration.scope);
  if (targetType) baseUrl.searchParams.set('notifType', targetType);
  if (targetId) baseUrl.searchParams.set('notifId', targetId);
  if (notifId) baseUrl.searchParams.set('readNotif', notifId);
  const destinationUrl = baseUrl.toString();

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.postMessage({
            type: 'ORERA_NOTIFICATION_CLICK',
            targetType,
            targetId,
            notificationId: notifId,
          });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(destinationUrl);
      }
      return undefined;
    }),
  );
});
