/* SOS Admin app: shows phone notifications and opens the right screen when one is tapped (Dec 22, 2026).
   It does not cache anything: the app always loads the latest version of the site. */
const QA = /(^|\.)qa\.|sos-realty-qa\./i.test(self.location.hostname);
const ICON = QA ? '/assets/app/icon-192-qa.png' : '/assets/app/icon-192.png';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'SOS Admin', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'SOS Admin', {
    body: d.body || '', tag: d.tag || undefined, icon: ICON, badge: ICON,
    data: { url: d.url || '/?app=admin#studio/admin' }
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || '/?app=admin#studio/admin', self.location.origin).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of wins) {
      if (new URL(c.url).origin === self.location.origin) { await c.focus(); c.postMessage({ type: 'sos-go', url }); return; }
    }
    await self.clients.openWindow(url);
  })());
});
