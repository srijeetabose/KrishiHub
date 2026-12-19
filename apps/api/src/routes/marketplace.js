/**
 * Parts & Mechanic Marketplace API
 * Mount: /api/v1/marketplace
 *
 *   GET  /parts                 → catalogue (optional ?category=&search=)
 *   POST /orders                → place parts order
 *   GET  /orders/:farmerId      → farmer's orders
 *   PATCH /orders/:id/status    → update order status
 *   GET  /mechanics             → list mechanics (?district=&specialty=)
 *   POST /mechanics/book        → book a mechanic visit
 *   GET  /mechanics/bookings/:farmerId → farmer's mechanic bookings
 */
const express = require('express');
const router  = express.Router();
const mp      = require('../services/marketplace');

router.get('/parts',                  (req, res) => res.json(mp.listParts(req.query)));
router.post('/orders',                (req, res) => { try { res.status(201).json(mp.placeOrder(req.body)); } catch (e) { res.status(400).json({ error: e.message }); } });
router.get('/orders/:farmerId',       (req, res) => res.json(mp.listOrders(req.params.farmerId)));
router.patch('/orders/:id/status',    (req, res) => { try { res.json(mp.updateOrderStatus(req.params.id, req.body.status)); } catch (e) { res.status(400).json({ error: e.message }); } });
router.get('/mechanics',              (req, res) => res.json(mp.listMechanics(req.query)));
router.post('/mechanics/book',        (req, res) => { try { res.status(201).json(mp.bookMechanic(req.body)); } catch (e) { res.status(400).json({ error: e.message }); } });
router.get('/mechanics/bookings/:farmerId', (req, res) => res.json(mp.listMechanicBookings(req.params.farmerId)));

// ─── P2P Implement Sharing ───────────────────────────────────────────────────
router.get('/p2p/implements', (req, res) => res.json(mp.listP2PImplements(req.query)));
router.post('/p2p/implements', (req, res) => {
  try { res.status(201).json(mp.addP2PImplement(req.body)); }
  catch (e) { res.status(400).json({ error: e.message }); }
});
router.post('/p2p/book', (req, res) => {
  try { res.status(201).json(mp.bookP2PImplement(req.body)); }
  catch (e) { res.status(400).json({ error: e.message }); }
});
router.get('/p2p/bookings/:farmerId', (req, res) => res.json(mp.listP2PBookings(req.params.farmerId)));

module.exports = router;
