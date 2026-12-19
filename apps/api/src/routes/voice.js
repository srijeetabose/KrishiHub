/**
 * Voice / LLM Assistant Routes
 * Proxies to Python Gemini assistant endpoints
 * Mount: /api/v1/voice
 */
'use strict';
const express = require('express');
const axios   = require('axios');
const router  = express.Router();

const AI = process.env.AI_ENGINE_URL || 'http://localhost:8000';

// POST /api/v1/voice/chat — main conversational turn
router.post('/chat', async (req, res) => {
  try {
    const r = await axios.post(`${AI}/voice/chat`, req.body, { timeout: 20000 });
    res.json(r.data);
  } catch (e) {
    res.status(e.response?.status || 500).json({
      error: 'Voice service unavailable',
      detail: e.response?.data?.detail || e.message,
      // Return a safe fallback so the UI doesn't crash
      reply_text: 'Sorry, the AI assistant is not available right now. Please use the form.',
      reply_language: req.body.language || 'en-IN',
      actions: [],
    });
  }
});

// POST /api/v1/voice/greet — initial greeting using farmer's real name
router.post('/greet', async (req, res) => {
  try {
    const r = await axios.post(`${AI}/voice/greet`, req.body, { timeout: 10000 });
    res.json(r.data);
  } catch (e) {
    res.status(e.response?.status || 500).json({
      error: 'Voice service unavailable',
      reply_text: `Welcome to KrishiHub${req.body.farmer_name ? ', ' + req.body.farmer_name : ''}!`,
      reply_language: req.body.language || 'en-IN',
      actions: [],
    });
  }
});

// DELETE /api/v1/voice/session/:id — reset conversation
router.delete('/session/:id', async (req, res) => {
  try {
    const r = await axios.delete(`${AI}/voice/session/${req.params.id}`, { timeout: 5000 });
    res.json(r.data);
  } catch (e) {
    res.status(e.response?.status || 500).json({ error: e.message });
  }
});

// GET /api/v1/voice/session/:id — session state (debug)
router.get('/session/:id', async (req, res) => {
  try {
    const r = await axios.get(`${AI}/voice/session/${req.params.id}`, { timeout: 5000 });
    res.json(r.data);
  } catch (e) {
    res.status(e.response?.status || 404).json({ error: e.message });
  }
});

// GET /api/v1/voice/status — check if Gemini is configured
router.get('/status', async (req, res) => {
  try {
    const r = await axios.get(`${AI}/voice/status`, { timeout: 5000 });
    res.json(r.data);
  } catch (e) {
    res.json({ gemini_available: false, error: e.message });
  }
});

module.exports = router;
