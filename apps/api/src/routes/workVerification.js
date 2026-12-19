/**
 * Work Verification Routes
 * Proxies to Python AI Engine multimodal verification endpoints
 */
const express = require('express');
const axios = require('axios');
const router = express.Router();

const AI_ENGINE_URL = process.env.AI_ENGINE_URL || 'http://localhost:8000';

// POST /api/v1/work-verification/verify - Verify a booking with GPS+IMU+engine data
router.post('/verify', async (req, res) => {
  try {
    const response = await axios.post(`${AI_ENGINE_URL}/verify/booking`, req.body, {
      timeout: 30000,
    });
    res.json(response.data);
  } catch (error) {
    console.error('Work verification error:', error.response?.data || error.message);
    res.status(error.response?.status || 500).json({
      error: 'Work verification failed',
      detail: error.response?.data?.detail || error.message,
    });
  }
});

// POST /api/v1/work-verification/train - Train and compare baseline models
router.post('/train', async (req, res) => {
  try {
    const response = await axios.post(`${AI_ENGINE_URL}/verify/train`, req.body, {
      timeout: 60000, // Training can take longer
    });
    res.json(response.data);
  } catch (error) {
    console.error('Model training error:', error.response?.data || error.message);
    res.status(error.response?.status || 500).json({
      error: 'Model training failed',
      detail: error.response?.data?.detail || error.message,
    });
  }
});

// GET /api/v1/work-verification/model/status
router.get('/model/status', async (req, res) => {
  try {
    const response = await axios.get(`${AI_ENGINE_URL}/verify/model/status`, {
      timeout: 5000,
    });
    res.json(response.data);
  } catch (error) {
    console.error('Model status error:', error.response?.data || error.message);
    res.status(error.response?.status || 500).json({
      error: 'Failed to fetch model status',
      detail: error.response?.data?.detail || error.message,
    });
  }
});

// POST /api/v1/work-verification/segment - Activity classification for sensor readings
router.post('/segment', async (req, res) => {
  try {
    const response = await axios.post(`${AI_ENGINE_URL}/verify/segment`, req.body, {
      timeout: 15000,
    });
    res.json(response.data);
  } catch (error) {
    console.error('Segmentation error:', error.response?.data || error.message);
    res.status(error.response?.status || 500).json({
      error: 'Activity segmentation failed',
      detail: error.response?.data?.detail || error.message,
    });
  }
});

module.exports = router;
