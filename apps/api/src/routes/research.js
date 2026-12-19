/**
 * Research / Dataset Integration Routes
 * Proxies to Python AI engine research endpoints
 */
const express = require('express');
const axios   = require('axios');
const router  = express.Router();

const AI_ENGINE_URL = process.env.AI_ENGINE_URL || 'http://localhost:8000';

const proxyGet  = (path) => async (req, res) => {
  try {
    const r = await axios.get(`${AI_ENGINE_URL}${path}`, { timeout: 30000 });
    res.json(r.data);
  } catch (e) {
    res.status(e.response?.status || 500).json({ error: e.message, detail: e.response?.data?.detail });
  }
};

const proxyPost = (path, timeout = 120000) => async (req, res) => {
  try {
    const r = await axios.post(`${AI_ENGINE_URL}${path}`, req.body, { timeout });
    res.json(r.data);
  } catch (e) {
    res.status(e.response?.status || 500).json({ error: e.message, detail: e.response?.data?.detail });
  }
};

router.get('/status',              proxyGet('/dataset/status'));
router.post('/dataset/fetch',      proxyPost('/dataset/fetch', 300000));  // 5 min — large files
router.post('/train/activity',     proxyPost('/train/activity', 300000)); // 5 min — training
router.get('/train/activity/results', proxyGet('/train/activity/results'));
router.get('/dataset/inventory',   proxyGet('/dataset/inventory'));
router.post('/burn/dataset/load',  proxyPost('/burn/dataset/load'));
router.get('/burn/nbr/evaluate',   proxyGet('/burn/nbr/evaluate'));
router.post('/simulate/generate',  proxyPost('/simulate/generate'));
router.get('/simulate/scenarios',  proxyGet('/simulate/scenarios'));

module.exports = router;
