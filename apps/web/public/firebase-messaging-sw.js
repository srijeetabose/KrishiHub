/**
 * Firebase Cloud Messaging Service Worker
 * This file MUST stay in /public (served from root URL).
 * It handles background push notifications when the app is not in focus.
 *
 * Config values are injected at runtime from the API /push/config endpoint
 * to avoid exposing Firebase config in the service worker source.
 */

importScripts('https://www.gstatic.com/firebasejs/10.7.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.7.0/firebase-messaging-compat.js');

// Firebase config is fetched from the backend to keep it off the client bundle.
// The service worker caches it after the first successful fetch.
let messaging = null;

self.addEventListener('message', (event) => {
  if (event.data?.type === 'FIREBASE_CONFIG') {
    const config = event.data.config;
    if (config && !messaging) {
      firebase.initializeApp(config);
      messaging = firebase.messaging();

      messaging.onBackgroundMessage((payload) => {
        const { title, body } = payload.notification || {};
        const data = payload.data || {};

        self.registration.showNotification(title || 'KrishiHub', {
          body:    body || '',
          icon:    '/assets/icon-192.png',
          badge:   '/assets/badge-72.png',
          tag:     data.type || 'krishihub',
          data:    data,
          actions: [
            { action: 'open', title: 'Open App' },
            { action: 'dismiss', title: 'Dismiss' },
          ],
        });
      });
    }
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  if (event.action === 'dismiss') return;

  // Navigate to relevant page based on notification type
  const data   = event.notification.data || {};
  let targetUrl = '/farmer';

  if (data.type === 'booking_status' && data.booking_id) {
    targetUrl = `/farmer/tracking/${data.booking_id}`;
  } else if (data.type === 'complaint_update' && data.complaint_id) {
    targetUrl = '/farmer/complaints';
  } else if (data.type === 'green_credit') {
    targetUrl = '/green-credits';
  }

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          client.focus();
          client.navigate(targetUrl);
          return;
        }
      }
      return clients.openWindow(targetUrl);
    })
  );
});
