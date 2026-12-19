/**
 * Proof-of-Work Service
 *
 * Stores geo-tagged before/after photos captured per completed residue-management
 * job. These are the verification evidence behind the `no_burning` green credit
 * (turning a provisional credit into a verified one) and the basis for
 * subsidy / ESG claims.
 *
 * Storage: files written to apps/api/uploads/proofs and served via /uploads; an
 * in-memory index mirrors each proof record. Production should swap the disk
 * write for object storage (Supabase Storage / S3) — the record shape already
 * carries image_url, so only saveProof() changes.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads', 'proofs');
try { fs.mkdirSync(UPLOAD_DIR, { recursive: true }); } catch (e) { /* ignore */ }

const proofs = []; // in-memory index of proof records
let seq = 0;

function extForMime(mime) {
  if (!mime) return 'jpg';
  if (mime.includes('png')) return 'png';
  if (mime.includes('webp')) return 'webp';
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg';
  if (mime.includes('gif')) return 'gif';
  return 'bin';
}

/**
 * Save a proof-of-work record.
 * @param {object} opts
 * @param {string} opts.booking_id
 * @param {string} opts.farmer_id
 * @param {'before'|'after'} opts.stage
 * @param {object} opts.file  multer file object ({ buffer, mimetype, size })
 * @param {number} [opts.lat]
 * @param {number} [opts.lng]
 * @param {string} [opts.captured_at]
 * @param {string} [opts.notes]
 */
function saveProof({ booking_id, farmer_id, stage, lat, lng, captured_at, file, notes }) {
  if (!booking_id) throw new Error('booking_id is required');
  if (!farmer_id) throw new Error('farmer_id is required');
  if (!['before', 'after'].includes(stage)) throw new Error("stage must be 'before' or 'after'");
  if (!file || !file.buffer) throw new Error('image file is required');

  seq += 1;
  const id = `pow-${Date.now()}-${seq}`;
  const ext = extForMime(file.mimetype);
  const filename = `${id}.${ext}`;
  const dest = path.join(UPLOAD_DIR, filename);
  fs.writeFileSync(dest, file.buffer);

  const record = {
    id,
    booking_id,
    farmer_id,
    stage,
    lat: lat != null && lat !== '' ? Number(lat) : null,
    lng: lng != null && lng !== '' ? Number(lng) : null,
    captured_at: captured_at || new Date().toISOString(),
    image_url: `/uploads/proofs/${filename}`,
    image_filename: filename,
    mime: file.mimetype || 'image/jpeg',
    size_bytes: file.size || file.buffer.length,
    notes: notes || null,
    created_at: new Date().toISOString(),
  };
  proofs.push(record);
  return record;
}

function listForBooking(bookingId) {
  return proofs.filter((p) => p.booking_id === bookingId);
}
function listForFarmer(farmerId) {
  return proofs.filter((p) => p.farmer_id === farmerId);
}
function getProof(id) {
  return proofs.find((p) => p.id === id);
}
function hasAfterProof(bookingId) {
  return proofs.some((p) => p.booking_id === bookingId && p.stage === 'after');
}

module.exports = {
  UPLOAD_DIR,
  saveProof,
  listForBooking,
  listForFarmer,
  getProof,
  hasAfterProof,
};
