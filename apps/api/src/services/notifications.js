/**
 * KrishiHub Notification Service
 * ================================
 * Provider-agnostic notification service. Zero Twilio dependency.
 *
 * Channels (in priority order for farmer-facing notifications):
 *
 *  1. FCM Push (Firebase Cloud Messaging)
 *     — Free, unlimited, works for Android/PWA
 *     — Requires FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY
 *
 *  2. WhatsApp (Green API — already configured)
 *     — Farmers already use WhatsApp; no extra app needed
 *     — Requires GREEN_API_INSTANCE_ID + GREEN_API_TOKEN (already in mobile/.env)
 *
 *  3. Fast2SMS (Indian SMS — best free-tier option for Indian carriers)
 *     — Free trial credits; ₹0.10/SMS after that
 *     — DLT registered (required for commercial SMS in India)
 *     — Requires FAST2SMS_API_KEY
 *     — API docs: https://www.fast2sms.com/docs/quicktransactional
 *
 * No hardcoded phone numbers, messages or fake-success fallbacks.
 * If a channel is not configured, it logs clearly and returns
 * { success: false, reason: '<channel>_not_configured' }.
 */
'use strict';

const axios = require('axios');

class NotificationService {
  constructor() {
    this.firebaseAdmin    = null;
    this.fast2smsKey      = null;
    this.greenApiInstance = null;
    this.greenApiToken    = null;
    this.isInitialized    = false;

    // Rate-limit: same alert type per machine — max once per 5 minutes
    this._sentAlerts  = new Map();
    this._cooldownMs  = 5 * 60 * 1000;

    this._init();
  }

  _init() {
    // ── FCM (Firebase) ──────────────────────────────────────────────────────
    if (
      process.env.FIREBASE_PROJECT_ID &&
      process.env.FIREBASE_PRIVATE_KEY &&
      process.env.FIREBASE_CLIENT_EMAIL
    ) {
      try {
        const admin = require('firebase-admin');
        if (!admin.apps.length) {
          admin.initializeApp({
            credential: admin.credential.cert({
              projectId:   process.env.FIREBASE_PROJECT_ID,
              clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
              privateKey:  process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
            }),
          });
        }
        this.firebaseAdmin = admin;
        console.log('✅ FCM push notifications initialised');
      } catch (e) {
        console.error('❌ FCM init failed:', e.message);
      }
    } else {
      console.log('⚠️  FCM not configured — push notifications disabled');
      console.log('   Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY');
    }

    // ── Fast2SMS ────────────────────────────────────────────────────────────
    if (process.env.FAST2SMS_API_KEY) {
      this.fast2smsKey = process.env.FAST2SMS_API_KEY;
      console.log('✅ Fast2SMS SMS service ready');
    } else {
      console.log('⚠️  FAST2SMS_API_KEY not set — SMS notifications disabled');
      console.log('   Get a free key at https://www.fast2sms.com (free trial credits included)');
    }

    // ── Green API (WhatsApp) ────────────────────────────────────────────────
    if (process.env.GREEN_API_INSTANCE_ID && process.env.GREEN_API_TOKEN) {
      this.greenApiInstance = process.env.GREEN_API_INSTANCE_ID;
      this.greenApiToken    = process.env.GREEN_API_TOKEN;
      console.log('✅ Green API WhatsApp ready');
    } else {
      console.log('⚠️  GREEN_API not configured — WhatsApp notifications disabled');
    }

    this.isInitialized = true;
  }

  // ─── Rate limiting ─────────────────────────────────────────────────────────
  _shouldSendAlert(machineId, alertType) {
    const key = `${machineId}:${alertType}`;
    const last = this._sentAlerts.get(key);
    if (last && Date.now() - last < this._cooldownMs) return false;
    this._sentAlerts.set(key, Date.now());
    return true;
  }

  // ─── FCM Push ──────────────────────────────────────────────────────────────

  /**
   * Send a push notification to a single device token.
   * @param {string} token — FCM device token
   * @param {string} title
   * @param {string} body
   * @param {object} data  — optional key-value payload
   */
  async sendPushNotification(token, title, body, data = {}) {
    if (!this.firebaseAdmin) {
      return { success: false, reason: 'fcm_not_configured' };
    }
    if (!token) {
      return { success: false, reason: 'no_device_token' };
    }
    try {
      const message = {
        notification: { title, body },
        data: Object.fromEntries(
          Object.entries({ ...data, click_action: 'FLUTTER_NOTIFICATION_CLICK' })
            .map(([k, v]) => [k, String(v)])   // FCM requires string values
        ),
        token,
      };
      const result = await this.firebaseAdmin.messaging().send(message);
      console.log(`🔔 Push sent to ${token.slice(0,16)}…: ${result}`);
      return { success: true, messageId: result, channel: 'fcm' };
    } catch (err) {
      console.error('❌ Push error:', err.message);
      return { success: false, error: err.message, channel: 'fcm' };
    }
  }

  /**
   * Send push to a topic (e.g. 'admins', 'district_ludhiana').
   */
  async sendPushToTopic(topic, title, body, data = {}) {
    if (!this.firebaseAdmin) {
      return { success: false, reason: 'fcm_not_configured' };
    }
    try {
      const message = {
        notification: { title, body },
        data: Object.fromEntries(Object.entries(data).map(([k,v]) => [k, String(v)])),
        topic,
      };
      const result = await this.firebaseAdmin.messaging().send(message);
      console.log(`🔔 Topic push → ${topic}: ${result}`);
      return { success: true, messageId: result, channel: 'fcm_topic' };
    } catch (err) {
      console.error('❌ Topic push error:', err.message);
      return { success: false, error: err.message };
    }
  }

  /**
   * Send push to multiple tokens (batch, max 500 per call).
   */
  async sendPushMulticast(tokens, title, body, data = {}) {
    if (!this.firebaseAdmin || !tokens?.length) {
      return { success: false, reason: !this.firebaseAdmin ? 'fcm_not_configured' : 'no_tokens' };
    }
    try {
      const message = {
        notification: { title, body },
        data: Object.fromEntries(Object.entries(data).map(([k,v]) => [k, String(v)])),
        tokens: tokens.slice(0, 500),
      };
      const result = await this.firebaseAdmin.messaging().sendEachForMulticast(message);
      console.log(`🔔 Multicast: ${result.successCount}/${tokens.length} sent`);
      return { success: true, successCount: result.successCount, failureCount: result.failureCount, channel: 'fcm_multicast' };
    } catch (err) {
      console.error('❌ Multicast push error:', err.message);
      return { success: false, error: err.message };
    }
  }

  // ─── Fast2SMS ───────────────────────────────────────────────────────────────

  /**
   * Send SMS via Fast2SMS (Indian carrier, DLT-compliant).
   *
   * Fast2SMS Quick Transactional API — requires DLT registered sender ID
   * and template for commercial use. For testing use their Quick SMS.
   *
   * @param {string} to      — 10-digit Indian mobile number (without +91)
   * @param {string} message — SMS text (max 160 chars per segment)
   */
  async sendSMS(to, message, options = {}) {
    if (!this.fast2smsKey) {
      console.log('📵 SMS skipped (FAST2SMS_API_KEY not set):', message.slice(0, 50));
      return { success: false, reason: 'fast2sms_not_configured',
               detail: 'Set FAST2SMS_API_KEY. Get free trial at https://www.fast2sms.com' };
    }

    // Normalise phone: strip +91, spaces, dashes; must be 10 digits
    const phone = String(to).replace(/^\+91|^91/, '').replace(/\D/g, '');
    if (phone.length !== 10) {
      return { success: false, reason: 'invalid_phone', detail: `Expected 10-digit Indian number, got: ${phone}` };
    }

    try {
      const response = await axios.post(
        'https://www.fast2sms.com/dev/bulkV2',
        {
          route:    options.route || 'q',          // 'q' = Quick, 'dlt' = DLT-registered
          numbers:  phone,
          message:  message,
          flash:    0,
          sender_id: process.env.FAST2SMS_SENDER_ID || 'FSTSMS',
          language: 'english',
        },
        {
          headers: {
            authorization: this.fast2smsKey,
            'Content-Type': 'application/json',
          },
          timeout: 10000,
        }
      );

      if (response.data?.return === true) {
        console.log(`📱 Fast2SMS sent to ${phone}: req_id=${response.data.request_id}`);
        return { success: true, request_id: response.data.request_id, channel: 'fast2sms' };
      } else {
        console.error('❌ Fast2SMS error:', response.data);
        return { success: false, error: response.data?.message || 'Unknown error', channel: 'fast2sms' };
      }
    } catch (err) {
      const errMsg = err.response?.data?.message || err.message;
      console.error('❌ Fast2SMS request failed:', errMsg);
      return { success: false, error: errMsg, channel: 'fast2sms' };
    }
  }

  // Alias for backwards compatibility with Twilio-era callers
  async sendSms(to, message, options = {}) {
    return this.sendSMS(to, message, options);
  }

  // ─── Green API WhatsApp ──────────────────────────────────────────────────────

  /**
   * Send WhatsApp message via Green API.
   * @param {string} phone   — 10-digit Indian number or full international (+919...)
   * @param {string} message — text message
   */
  async sendWhatsApp(phone, message) {
    if (!this.greenApiInstance || !this.greenApiToken) {
      return { success: false, reason: 'whatsapp_not_configured' };
    }

    // Green API expects chatId format: 919876543210@c.us
    const digits = String(phone).replace(/\D/g, '');
    const chatId = digits.startsWith('91') ? `${digits}@c.us` : `91${digits}@c.us`;

    try {
      const url = `https://api.green-api.com/waInstance${this.greenApiInstance}/sendMessage/${this.greenApiToken}`;
      const response = await axios.post(url, { chatId, message }, { timeout: 10000 });
      if (response.data?.idMessage) {
        console.log(`💬 WhatsApp sent to ${chatId}: ${response.data.idMessage}`);
        return { success: true, messageId: response.data.idMessage, channel: 'whatsapp_green_api' };
      }
      return { success: false, error: 'No message ID returned', channel: 'whatsapp_green_api' };
    } catch (err) {
      console.error('❌ WhatsApp send error:', err.response?.data || err.message);
      return { success: false, error: err.message, channel: 'whatsapp_green_api' };
    }
  }

  // ─── High-level farmer notification helpers ──────────────────────────────────

  /**
   * Notify a farmer through the best available channel.
   * Order: FCM push (if token available) → WhatsApp → SMS.
   *
   * @param {object} farmer  — { phone, fcm_token? }
   * @param {string} title
   * @param {string} body
   * @param {object} data    — optional push data payload
   */
  async notifyFarmer(farmer, title, body, data = {}) {
    const results = { push: null, whatsapp: null, sms: null };

    // 1. FCM Push (best UX, free, instant)
    if (farmer.fcm_token) {
      results.push = await this.sendPushNotification(farmer.fcm_token, title, body, data);
      if (results.push.success) return results;
    }

    // 2. WhatsApp (most used channel in rural India)
    if (farmer.phone) {
      results.whatsapp = await this.sendWhatsApp(farmer.phone, `*${title}*\n\n${body}`);
      if (results.whatsapp.success) return results;
    }

    // 3. SMS fallback (for feature phones or when WhatsApp fails)
    if (farmer.phone) {
      const smsText = `KrishiHub: ${title} - ${body}`;
      results.sms = await this.sendSMS(farmer.phone, smsText);
    }

    return results;
  }

  /**
   * Booking status notification — called on every booking status change.
   */
  async notifyBookingStatus(farmer, booking, newStatus) {
    const messages = {
      confirmed:        `Your booking #${booking.id?.slice(-6)} for ${booking.machine?.name || 'machine'} on ${booking.scheduled_date} is CONFIRMED.`,
      approved:         `Your booking has been approved. We're assigning a driver.`,
      driver_assigned:  `Driver assigned to your booking. They will contact you before dispatch.`,
      dispatched:       `Your machine is on the way! Booking #${booking.id?.slice(-6)}.`,
      arrived:          `The machine has arrived at your field. Work will begin shortly.`,
      completed:        `Work completed! ${booking.acres_covered || ''} acres done. Please rate your experience in the app.`,
      rejected:         `Your booking request could not be confirmed. Please contact support.`,
      cancelled:        `Booking #${booking.id?.slice(-6)} has been cancelled.`,
    };

    const title = `KrishiHub — Booking ${newStatus.replace(/_/g,' ')}`;
    const body  = messages[newStatus] || `Your booking status is now: ${newStatus}`;

    return this.notifyFarmer(farmer, title, body, {
      type:       'booking_status',
      booking_id: booking.id,
      status:     newStatus,
    });
  }

  /**
   * Complaint update notification.
   */
  async notifyComplaintUpdate(farmer, complaint, newStatus) {
    const title = `KrishiHub — Complaint ${newStatus.replace(/_/g,' ')}`;
    const body  = `Your complaint ${complaint.reference_code} is now: ${newStatus}.${complaint.admin_response ? ' Admin: ' + complaint.admin_response : ''}`;
    return this.notifyFarmer(farmer, title, body, {
      type:         'complaint_update',
      complaint_id: complaint.id,
      reference:    complaint.reference_code,
    });
  }

  /**
   * Green Credit earned notification.
   */
  async notifyGreenCreditEarned(farmer, points, reason) {
    const title = `🌱 ${points} Green Credits Earned!`;
    const body  = reason || `You earned ${points} KrishiHub reward points.`;
    return this.notifyFarmer(farmer, title, body, { type: 'green_credit', points: String(points) });
  }

  /**
   * Urgent machine notification — dispatched when crop harvest is imminent
   * or high stubble burn risk is detected in the farmer's area.
   */
  async notifyUrgentMachineNeed(farmer, details = {}) {
    const {
      district = 'Your District',
      machineType = 'Happy Seeder / Baler',
      acres = '',
      daysUntilHarvest = 2,
      bookingUrl = 'https://krishihub.in/farmer/book'
    } = details;

    const urgencyTag = daysUntilHarvest <= 1 ? 'CRITICAL (Next 24h)' : `High Urgency (${daysUntilHarvest} days)`;
    const title = `🚨 Urgent CRM Machine Alert: ${urgencyTag}`;
    const acresStr = acres ? ` for your ${acres} acres` : '';
    
    // Clean, direct, DLT-friendly text
    const body = 
      `Kisan ${farmer.name || 'Bhai'}, ${district} stubble harvest window is active. ` +
      `Avoid burning! ${machineType} is available${acresStr}. ` +
      `Book now: ${bookingUrl} or Call: 1800-180-1551. Earn Green Credits.`;

    return this.notifyFarmer(farmer, title, body, {
      type: 'urgent_machine_need',
      district,
      machine_type: machineType,
      days_until_harvest: String(daysUntilHarvest),
      priority: 'high'
    });
  }

  /**
   * Machine alert — push to admin topic + optional SMS to owner.
   */
  async sendAlert(alert) {
    const { machineId, machineName, type, severity, message, ownerPushToken } = alert;

    if (!this._shouldSendAlert(machineId, type)) {
      return { sent: false, reason: 'rate_limited' };
    }

    const title = `🚨 KrishiHub Alert: ${type.replace(/_/g,' ').toUpperCase()}`;
    const body  = `${machineName || machineId}: ${message}`;

    const results = { push: null };

    // Admin topic push
    results.adminTopic = await this.sendPushToTopic('admins', title, body, {
      machineId, alertType: type, severity,
    });

    // Owner device push
    if (ownerPushToken) {
      results.push = await this.sendPushNotification(ownerPushToken, title, body, {
        machineId, alertType: type, severity,
      });
    }

    console.log(`🚨 Alert sent — machine: ${machineId}, type: ${type}, severity: ${severity}`);
    return { sent: true, ...results };
  }

  // ─── Supabase token storage ──────────────────────────────────────────────────

  /**
   * Store an FCM token for a user (called from frontend when token is refreshed).
   * Uses the existing push_tokens table.
   */
  async storeFCMToken(supabase, userId, token, deviceType = 'web') {
    if (!supabase || !userId || !token) return { success: false };
    try {
      const { error } = await supabase
        .from('push_tokens')
        .upsert({ user_id: userId, token, device_type: deviceType, updated_at: new Date().toISOString() },
          { onConflict: 'user_id,device_type' });
      return { success: !error };
    } catch { return { success: false }; }
  }

  /**
   * Retrieve FCM tokens for a user.
   */
  async getFCMTokens(supabase, userId) {
    if (!supabase || !userId) return [];
    try {
      const { data } = await supabase
        .from('push_tokens').select('token, device_type').eq('user_id', userId);
      return (data || []).map(r => r.token);
    } catch { return []; }
  }

  /**
   * @deprecated — Twilio has been removed. Use sendSMS() (Fast2SMS) instead.
   */
  get twilioClient() { return null; }
}

module.exports = new NotificationService();
