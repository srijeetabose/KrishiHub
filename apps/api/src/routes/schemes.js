/**
 * Government Scheme RAG Routes
 * Retrieval-Augmented Generation for farmer scheme queries
 */
const express = require('express');
const axios = require('axios');
const router = express.Router();

const AI_ENGINE_URL = process.env.AI_ENGINE_URL || 'http://localhost:8000';

// POST /api/v1/schemes/query - Ask a question about government schemes
router.post('/query', async (req, res) => {
  try {
    const { question, text, state, top_k } = req.body;
    const q = question || text;
    if (!q) {
      return res.status(400).json({ error: 'question is required' });
    }

    const response = await axios.post(`${AI_ENGINE_URL}/schemes/query`, {
      question: q, state, top_k: top_k || 2,
    }, { timeout: 10000 });

    res.json(response.data);
  } catch (error) {
    console.error('Scheme query error:', error.response?.data || error.message);
    res.status(error.response?.status || 500).json({
      error: 'Scheme query failed',
      detail: error.response?.data?.detail || error.message,
    });
  }
});

// GET /api/v1/schemes - List all schemes (from DB or static)
router.get('/', async (req, res) => {
  try {
    const { createClient } = require('@supabase/supabase-js');
    const supabase = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY
    );

    const { data, error } = await supabase
      .from('scheme_documents')
      .select('id, scheme_name, state, eligibility, benefit_amount, application_url, valid_until')
      .order('state');

    if (error || !data?.length) {
      // Fallback: return static known schemes
      return res.json({
        schemes: [
          {
            scheme_name: 'CRM Machinery Subsidy — Punjab',
            state: 'Punjab',
            benefit: '50% subsidy on Happy Seeder / Straw Baler (up to ₹1,00,000)',
            apply_at: 'eServices Punjab portal',
          },
          {
            scheme_name: 'CRM Machinery Subsidy — Haryana',
            state: 'Haryana',
            benefit: '50-80% subsidy on residue management equipment',
            apply_at: 'Meri Fasal Mera Byora portal',
          },
          {
            scheme_name: 'PM-KUSUM Solar Pump',
            state: 'National',
            benefit: '90% subsidy on solar water pumps (2-10 HP)',
            apply_at: 'State Nodal Agency',
          },
          {
            scheme_name: 'Pradhan Mantri Fasal Bima Yojana',
            state: 'National',
            benefit: 'Crop insurance at 2% premium (Kharif) / 1.5% (Rabi)',
            apply_at: 'Bank or Common Service Centre',
          },
          {
            scheme_name: 'Kisan Credit Card',
            state: 'National',
            benefit: 'Revolving credit up to ₹3 lakh at 7% interest',
            apply_at: 'Public sector bank, cooperative bank, or RRB',
          },
        ],
        source: 'static_fallback',
      });
    }

    res.json({ schemes: data, source: 'database' });
  } catch (error) {
    console.error('Schemes list error:', error.message);
    res.status(500).json({ error: 'Failed to fetch schemes', detail: error.message });
  }
});

module.exports = router;
