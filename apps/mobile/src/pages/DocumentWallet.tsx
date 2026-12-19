/**
 * Document Wallet Page
 * Store and view Khasra, KCC, Aadhaar, Green Certificate, scheme notices.
 */
import { useState, useEffect } from 'react';
import { FileText, Upload, Trash2, Download, Share2, Folder } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import './DocumentWallet.css';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';

const DOC_TYPE_LABELS: Record<string, string> = {
  khasra:           '📄 Khasra / खसरा',
  kcc:              '💳 KCC Card',
  aadhaar:          '🪪 Aadhaar',
  green_certificate:'🌱 Green Certificate',
  pm_kisan:         '🏛️ PM-KISAN',
  subsidy_receipt:  '🧾 Subsidy Receipt',
  booking_receipt:  '🚜 Booking Receipt',
  other:            '📁 Other',
};

interface Doc {
  id: string;
  doc_type: string;
  title: string;
  file_url: string | null;
  notes: string | null;
  created_at: string;
}

export default function DocumentWallet() {
  const { user } = useAuth();
  const { language } = useLanguage();
  const [docs, setDocs]           = useState<Doc[]>([]);
  const [docType, setDocType]     = useState('khasra');
  const [title, setTitle]         = useState('');
  const [notes, setNotes]         = useState('');
  const [file, setFile]           = useState<File | null>(null);
  const [loading, setLoading]     = useState(false);
  const [msg, setMsg]             = useState('');

  const farmerId = user?.id || 'guest';

  const loadDocs = async () => {
    try {
      const res = await fetch(`${API_URL}/api/v1/wallet/farmer/${farmerId}`);
      if (res.ok) setDocs(await res.json());
    } catch { /* offline fallback below */ }
  };

  useEffect(() => { loadDocs(); }, [farmerId]);

  const upload = async () => {
    if (!file) { setMsg('Select a file first'); return; }
    setLoading(true); setMsg('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('farmer_id', farmerId);
      fd.append('doc_type', docType);
      fd.append('title', title || docType);
      fd.append('notes', notes);
      const res = await fetch(`${API_URL}/api/v1/wallet`, { method: 'POST', body: fd });
      if (!res.ok) throw new Error((await res.json()).error || `Error ${res.status}`);
      setMsg('✅ Uploaded!');
      setFile(null); setTitle(''); setNotes('');
      await loadDocs();
    } catch (e: any) {
      setMsg(`❌ ${e.message}`);
    } finally { setLoading(false); }
  };

  const remove = async (id: string) => {
    if (!confirm('Delete this document?')) return;
    try {
      await fetch(`${API_URL}/api/v1/wallet/${id}?farmer_id=${farmerId}`, { method: 'DELETE' });
      setDocs(d => d.filter(x => x.id !== id));
    } catch { setMsg('❌ Delete failed'); }
  };

  return (
    <div className="wallet-page">
      <header className="wallet-header">
        <Folder size={28} className="wallet-icon" />
        <div>
          <h2>{language === 'hi' ? 'दस्तावेज़ वॉलेट' : language === 'pa' ? 'ਦਸਤਾਵੇਜ਼ ਵਾਲੇਟ' : 'Document Wallet'}</h2>
          <p>{language === 'hi' ? 'सभी जरूरी कागज़ एक जगह' : 'All important documents in one place'}</p>
        </div>
      </header>

      {/* Upload form */}
      <section className="wallet-upload">
        <select value={docType} onChange={e => setDocType(e.target.value)} className="wallet-select">
          {Object.entries(DOC_TYPE_LABELS).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        <input
          type="text"
          value={title}
          onChange={e => setTitle(e.target.value)}
          placeholder={language === 'hi' ? 'दस्तावेज़ का नाम' : 'Document title (optional)'}
          className="wallet-input"
        />
        <input
          type="text"
          value={notes}
          onChange={e => setNotes(e.target.value)}
          placeholder={language === 'hi' ? 'नोट्स' : 'Notes (optional)'}
          className="wallet-input"
        />
        <div className="wallet-file-row">
          <label className="wallet-file-label">
            <Upload size={16} />
            {file ? file.name : (language === 'hi' ? 'फ़ाइल चुनें' : 'Choose file')}
            <input type="file" accept="image/*,.pdf" onChange={e => setFile(e.target.files?.[0] || null)} hidden />
          </label>
          <button onClick={upload} disabled={loading || !file} className="wallet-upload-btn">
            {loading ? '⏳' : (language === 'hi' ? 'अपलोड करें' : 'Upload')}
          </button>
        </div>
        {msg && <p className="wallet-msg">{msg}</p>}
      </section>

      {/* Document list */}
      <section className="wallet-list">
        {docs.length === 0 ? (
          <div className="wallet-empty">
            <FileText size={48} />
            <p>{language === 'hi' ? 'कोई दस्तावेज़ नहीं' : 'No documents yet'}</p>
            <p className="wallet-hint">{language === 'hi' ? 'ऊपर से अपलोड करें' : 'Upload from above'}</p>
          </div>
        ) : docs.map(doc => (
          <div key={doc.id} className="wallet-card">
            <div className="wallet-card-info">
              <span className="wallet-doc-type">{DOC_TYPE_LABELS[doc.doc_type] || doc.doc_type}</span>
              <strong>{doc.title}</strong>
              {doc.notes && <small>{doc.notes}</small>}
              <small>{new Date(doc.created_at).toLocaleDateString('en-IN')}</small>
            </div>
            <div className="wallet-card-actions">
              {doc.file_url && (
                <>
                  <a href={`${API_URL}${doc.file_url}`} target="_blank" rel="noreferrer" className="wallet-action-btn">
                    <Download size={16} />
                  </a>
                  <button onClick={() => { if (navigator.share) navigator.share({ url: `${API_URL}${doc.file_url}`, title: doc.title }); }} className="wallet-action-btn">
                    <Share2 size={16} />
                  </button>
                </>
              )}
              <button onClick={() => remove(doc.id)} className="wallet-action-btn danger">
                <Trash2 size={16} />
              </button>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
