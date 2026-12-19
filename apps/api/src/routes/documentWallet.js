/**
 * Document Wallet API
 * Mount: /api/v1/wallet
 *   POST   /            -> upload a document (multipart: field "file" + form fields)
 *   GET    /farmer/:id  -> list all docs for a farmer
 *   GET    /:id         -> single doc record
 *   DELETE /:id         -> delete a doc
 */
const express = require('express');
const router  = express.Router();
const multer  = require('multer');
const dw      = require('../services/documentWallet');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 }, // 20 MB
});

router.post('/', upload.single('file'), (req, res) => {
  try {
    const { farmer_id, doc_type, title, notes } = req.body;
    const doc = dw.addDoc({
      farmer_id,
      doc_type,
      title,
      notes,
      file: req.file || null,
      mime: req.file?.mimetype,
    });
    res.status(201).json(doc);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.get('/farmer/:farmerId', (req, res) => {
  res.json(dw.listDocs(req.params.farmerId));
});

router.get('/:id', (req, res) => {
  const doc = dw.getDoc(req.params.id);
  if (!doc) return res.status(404).json({ error: 'Document not found' });
  res.json(doc);
});

router.delete('/:id', (req, res) => {
  const { farmer_id } = req.query;
  const ok = dw.deleteDoc(req.params.id, farmer_id);
  if (!ok) return res.status(404).json({ error: 'Document not found' });
  res.json({ deleted: true });
});

module.exports = router;
