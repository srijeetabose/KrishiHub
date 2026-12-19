/**
 * usePushNotifications
 * ====================
 * Handles FCM push notification registration for the web app.
 *
 * Usage:
 *   const { isSupported, permission, subscribe, unsubscribe } = usePushNotifications();
 *
 * - Checks if FCM is supported (requires HTTPS or localhost)
 * - Requests notification permission from the user (never auto-requests)
 * - Registers the service worker and gets an FCM token
 * - Sends the token to the backend via POST /api/v1/push/token
 * - Stores the token in sessionStorage to avoid re-registering on every render
 */
'use client';

import { useState, useCallback } from 'react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

interface PushState {
  isSupported: boolean;
  permission:  NotificationPermission | 'unknown';
  token:       string | null;
  error:       string | null;
  subscribed:  boolean;
}

export function usePushNotifications() {
  const [state, setState] = useState<PushState>({
    isSupported: typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator,
    permission:  typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unknown',
    token:       null,
    error:       null,
    subscribed:  false,
  });

  const subscribe = useCallback(async (authToken?: string) => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setState(s => ({ ...s, error: 'Push notifications not supported in this browser' }));
      return false;
    }

    try {
      // 1. Request permission — ONLY on explicit user action
      let permission = Notification.permission;
      if (permission === 'default') {
        permission = await Notification.requestPermission();
      }
      setState(s => ({ ...s, permission }));

      if (permission !== 'granted') {
        setState(s => ({ ...s, error: 'Notification permission denied' }));
        return false;
      }

      // 2. Register service worker
      const reg = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
      await navigator.serviceWorker.ready;

      // 3. Fetch Firebase config from backend (keeps config off client bundle)
      const configRes = await fetch(`${API}/api/v1/push/config`, {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });

      if (!configRes.ok) {
        // FCM not configured on backend — graceful degradation
        console.log('FCM not configured on backend — push notifications unavailable');
        setState(s => ({ ...s, error: 'Push service not configured. Notifications will be in-app only.' }));
        return false;
      }

      const { vapidKey, projectId, messagingSenderId, appId } = await configRes.json();

      // 4. Dynamically import Firebase to avoid bundle bloat when FCM is unused
      let initializeApp: any, getApps: any, getMessaging: any, getToken: any;
      try {
        const fbApp = await import('firebase/app' as any);
        const fbMsg = await import('firebase/messaging' as any);
        initializeApp = fbApp.initializeApp;
        getApps      = fbApp.getApps;
        getMessaging = fbMsg.getMessaging;
        getToken     = fbMsg.getToken;
      } catch {
        setState(s => ({ ...s, error: 'Firebase SDK not installed. Run: npm install firebase' }));
        return false;
      }

      const firebaseConfig = { projectId, messagingSenderId, appId };
      const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
      const messaging = getMessaging(app);

      // 5. Send config to service worker
      reg.active?.postMessage({ type: 'FIREBASE_CONFIG', config: firebaseConfig });

      // 6. Get FCM token
      const fcmToken = await getToken(messaging, { vapidKey, serviceWorkerRegistration: reg });
      if (!fcmToken) {
        setState(s => ({ ...s, error: 'Failed to get push token — ensure VAPID key is configured' }));
        return false;
      }

      // 7. Send token to backend
      const tokenRes = await fetch(`${API}/api/v1/push/token`, {
        method:  'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({ token: fcmToken, device_type: 'web' }),
      });

      if (!tokenRes.ok) {
        console.warn('FCM token registration failed — notifications work but token not saved');
      }

      // Cache in session to avoid re-registering
      sessionStorage.setItem('fcm_token', fcmToken);
      setState(s => ({ ...s, token: fcmToken, subscribed: true, error: null }));
      return true;

    } catch (err: any) {
      console.error('Push subscription error:', err.message);
      setState(s => ({ ...s, error: err.message }));
      return false;
    }
  }, []);

  const unsubscribe = useCallback(async (authToken?: string) => {
    const token = sessionStorage.getItem('fcm_token');
    if (token) {
      await fetch(`${API}/api/v1/push/token`, {
        method:  'DELETE',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({ token }),
      }).catch(() => {});
      sessionStorage.removeItem('fcm_token');
    }
    setState(s => ({ ...s, token: null, subscribed: false }));
  }, []);

  return { ...state, subscribe, unsubscribe };
}
