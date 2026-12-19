/**
 * Proof-of-Work API
 * Mount: /api/v1/proof-of-work
 *
 * Captures before/after geo-tagged field photos per completed job.
 *   POST /                -> upload a proof (multipart: field "image" + form fields)
 *   GET  /booking/:id     -> all proofs for a booking
 *   GET  /farmer/:id      -> all proofs for a farmer
 *   GET  /:id             -> single proof record
 *
 * Uploading an 'after' proof verifies the provisional `no_burning` green
 * credit for that booking (pending -> verified, method 'photo').
 */
const express = require('express');
const router = express.Router();
const multer = require('multer');
const pow = require('../services/proofOfWork');
const gc = require('../services/greenCredits');

// Keep file in memory; the service writes it to disk with a controlled name.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
});

// POST /api/v1/proof-of-work  (multipart/form-data)
router.post('/', upload.single('image'), (req, res) => {
  try {
    const { booking_id, farmer_id, stage, lat, lng, captured_at, notes } = req.body;
    if (!req.file) {
      return res.status(400).json({ error: 'image file (form field "image") is required' });
    }
    const proof = pow.saveProof({
      booking_id,
      farmer_id,
      stage,
      lat,
      lng,
      captured_at,
      file: req.file,
      notes,
    });

    // Verify the provisional no_burning credit when an 'after' photo lands.
    let verification = null;
    if (stage === 'after') {
      try {
        verification = gc.verifyBookingCredits(booking_id, 'photo');
      } catch (e) {
        console.error('Credit verification failed:', e.message);
      }
    }

    res.status(201).json({ proof, verification });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.get('/booking/:bookingId', (req, res) => {
  res.json(pow.listForBooking(req.params.bookingId));
});

router.get('/farmer/:farmerId', (req, res) => {
  res.json(pow.listForFarmer(req.params.farmerId));
});

router.get('/:id', (req, res) => {
  const proof = pow.getProof(req.params.id);
  if (!proof) return res.status(404).json({ error: 'Proof not found' });
  res.json(proof);
});

module.exports = router;
