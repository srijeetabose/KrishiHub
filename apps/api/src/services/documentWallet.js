/**
 * Document Wallet Service
 *
 * Stores farmer documents (land records / Khasra, KCC card, Aadhaar,
 * Green Certificate, scheme notifications) so they can be:
 *   - Retrieved from the mobile app without connectivity
 *   - Shared via WhatsApp as a text summary or file link
 *
 * Files are stored to apps/api/uploads/docs/<farmerId>/
 * In production, swap the disk write for Supabase Storage / S3.
 */
'use strict';

const fs   = require('fs');
const path = require('path');

const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads', 'docs');
try { fs.mkdirSync(UPLOAD_DIR, { recursive: true }); } catch (e) { /* ignore */ }

const wallets = new Map(); // farmerId -> Document[]
let seq = 0;

const DOC_TYPES = [
  'khasra',          // land record / khatauni
  'kcc',             // Kisan Credit Card
  'aadhaar',
  'green_certificate',
  'pm_kisan',
  'subsidy_receipt',
  'booking_receipt',
  'other',
];

function ensureFarmerDir(farmerId) {
  const dir = path.join(UPLOAD_DIR, String(farmerId).replace(/[^a-zA-Z0-9_-]/g, '_'));
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function addDoc({ farmer_id, doc_type, title, file, mime, notes }) {
  if (!farmer_id) throw new Error('farmer_id is required');
  if (!DOC_TYPES.includes(doc_type)) throw new Error(`Invalid doc_type. Valid: ${DOC_TYPES.join(', ')}`);

  seq++;
  const id    = `doc-${Date.now()}-${seq}`;
  let fileUrl = null;

  if (file && file.buffer) {
    const ext = mime?.includes('pdf') ? 'pdf' : mime?.includes('png') ? 'png' : mime?.includes('jpg') || mime?.includes('jpeg') ? 'jpg' : 'bin';
    const dir  = ensureFarmerDir(farmer_id);
    const fname = `${id}.${ext}`;
    fs.writeFileSync(path.join(dir, fname), file.buffer);
    const safeId = String(farmer_id).replace(/[^a-zA-Z0-9_-]/g, '_');
    fileUrl = `/uploads/docs/${safeId}/${fname}`;
  }

  const doc = {
    id,
    farmer_id,
    doc_type,
    title: title || doc_type,
    file_url: fileUrl,
    mime: mime || null,
    notes: notes || null,
    created_at: new Date().toISOString(),
  };

  if (!wallets.has(farmer_id)) wallets.set(farmer_id, []);
  wallets.get(farmer_id).push(doc);
  return doc;
}

function listDocs(farmerId) {
  return (wallets.get(farmerId) || []).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

function getDoc(id) {
  for (const docs of wallets.values()) {
    const d = docs.find(d => d.id === id);
    if (d) return d;
  }
  return null;
}

function deleteDoc(id, farmerId) {
  const docs = wallets.get(farmerId);
  if (!docs) return false;
  const i = docs.findIndex(d => d.id === id);
  if (i < 0) return false;
  const doc = docs[i];
  if (doc.file_url) {
    try { fs.unlinkSync(path.join(__dirname, '..', '..', doc.file_url)); } catch (e) { /* ignore */ }
  }
  docs.splice(i, 1);
  return true;
}

/** WhatsApp-friendly text summary of wallet */
function walletSummary(farmerId) {
  const docs = listDocs(farmerId);
  if (!docs.length) return `📂 Your document wallet is empty.\n\nUpload Khasra, KCC, Green Certificate or other documents from the KrishiHub app.`;
  let msg = `📂 *Your Document Wallet*\n\n`;
  docs.forEach((d, i) => {
    msg += `${i + 1}. *${d.title}* (${d.doc_type})\n`;
    msg += `   Added: ${new Date(d.created_at).toLocaleDateString('en-IN')}\n`;
    if (d.file_url) msg += `   📎 ${process.env.API_URL || 'http://localhost:3001'}${d.file_url}\n`;
    msg += '\n';
  });
  return msg;
}

module.exports = { addDoc, listDocs, getDoc, deleteDoc, walletSummary, DOC_TYPES };
