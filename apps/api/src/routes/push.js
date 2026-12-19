/**
 * Push Notification Routes
 * Mount: /api/v1/push
 *
 *   POST /token           — register/refresh FCM token for a user
 *   DELETE /token         — remove FCM token (logout)
 *   POST /send            — send push to a user (admin)
 *   POST /test            — send test push to self
 *   GET  /status          — notification service status
 */
'use strict';
const express = require('express');
const router  = express.Router();
const notif   = require('../services/notifications');
const db      = require('../services/database');
const { requireAuth, requireRole } = require('../middleware/auth');

// POST /api/v1/push/token — register FCM device token
router.post('/token', requireAuth, async (req, res) => {
  try {
    const { token, device_type = 'web' } = req.body;
    if (!token) return res.status(400).json({ error: 'token required' });

    const userId = req.user.id;
    if (db.isConfigured()) {
      await notif.storeFCMToken(db.getClient(), userId, token, device_type);
    }
    res.json({ success: true, message: 'FCM token registered' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/v1/push/token — remove FCM token on logout
router.delete('/token', requireAuth, async (req, res) => {
  try {
    const { token } = req.body;
    if (token && db.isConfigured()) {
      await db.getClient()
        .from('push_tokens')
        .delete()
        .eq('user_id', req.user.id)
        .eq('token', token);
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/v1/push/test — send a test push to the authenticated user
router.post('/test', requireAuth, async (req, res) => {
  try {
    const tokens = db.isConfigured()
      ? await notif.getFCMTokens(db.getClient(), req.user.id)
      : [];

    if (!tokens.length) {
      return res.json({
        success: false,
        reason: 'No FCM token registered for this account',
        hint: 'Call POST /api/v1/push/token with your FCM device token first',
      });
    }

    const result = await notif.sendPushMulticast(
      tokens,
      '🔔 KrishiHub Test Notification',
      'Push notifications are working correctly.',
      { type: 'test' }
    );
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/v1/push/send — admin: send push to a specific user
router.post('/send', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  try {
    const { user_id, title, body, data } = req.body;
    if (!user_id || !title || !body) {
      return res.status(400).json({ error: 'user_id, title, body required' });
    }
    const tokens = db.isConfigured()
      ? await notif.getFCMTokens(db.getClient(), user_id)
      : [];

    if (!tokens.length) {
      return res.json({ success: false, reason: 'No FCM token for this user' });
    }
    const result = await notif.sendPushMulticast(tokens, title, body, data || {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/v1/push/config — return Firebase web config for client SDK
// Sending config via API (not env vars) keeps it out of the JS bundle
router.get('/config', (req, res) => {
  if (!process.env.FIREBASE_PROJECT_ID) {
    return res.status(503).json({
      error: 'FCM not configured',
      detail: 'Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY in .env',
    });
  }
  // These are PUBLIC Firebase config values — safe to send to browser
  // They identify your Firebase project but don't grant API access
  res.json({
    projectId:         process.env.FIREBASE_PROJECT_ID,
    messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || '',
    appId:             process.env.FIREBASE_APP_ID || '',
    vapidKey:          process.env.FIREBASE_VAPID_KEY || '',
  });
});

// GET /api/v1/push/status — check which notification channels are configured
router.get('/status', (req, res) => {
  res.json({
    fcm_push:     !!notif.firebaseAdmin,
    whatsapp:     !!(notif.greenApiInstance && notif.greenApiToken),
    sms_fast2sms: !!notif.fast2smsKey,
    twilio:       false,  // removed — use Fast2SMS for Indian SMS
    channels: {
      push:      notif.firebaseAdmin     ? 'active' : 'not_configured',
      whatsapp:  (notif.greenApiInstance && notif.greenApiToken) ? 'active' : 'not_configured',
      sms:       notif.fast2smsKey       ? 'active' : 'not_configured',
    },
    setup_links: {
      fast2sms:  'https://www.fast2sms.com (free trial SMS for India)',
      firebase:  'https://console.firebase.google.com (free FCM push)',
      green_api: 'https://green-api.com (WhatsApp messaging)',
    },
  });
});

module.exports = router;
