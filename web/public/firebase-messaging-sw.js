/* Shows Kairo push messages while the site is closed. The Firebase settings arrive in the address (public identifiers, not secrets). */
try {
  importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js', 'https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');
  const q = new URL(self.location.href).searchParams;
  firebase.initializeApp({ apiKey: q.get('k'), projectId: q.get('p'), messagingSenderId: q.get('s'), appId: q.get('a') });
  firebase.messaging(); // messages with a title and body are displayed by the browser automatically
} catch (e) { /* never break the page over push */ }
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => (list[0] ? list[0].focus() : self.clients.openWindow('/'))));
});
