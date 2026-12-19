'use client';

/**
 * Rate Your Experience — Farmer Review Page
 * ===========================================
 * Allows a farmer to rate:
 *   1. Machine — overall, reliability, work quality, condition, comments
 *   2. Driver (optional — shown only when driver_id is set)
 *      — overall, punctuality, behaviour, professionalism, comments
 *
 * Rules enforced:
 *   • Only completed bookings can be reviewed (422 from API otherwise)
 *   • Machine overall rating is required; everything else is optional
 *   • Each field set shown as interactive star pickers with hover preview
 *   • On success shows a thank-you screen with links back to receipt + bookings
 *
 * API endpoints used:
 *   GET  /api/v1/bookings/:id          — load booking details
 *   POST /api/v1/reviews/machine       — submit machine review
 *   POST /api/v1/reviews/driver        — submit driver review (conditional)
 */

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  Star, Loader2, CheckCircle2, ChevronLeft,
  Tractor, User, MessageSquare, AlertCircle, ArrowRight
} from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

// ── Star Picker ────────────────────────────────────────────────────────────
const STAR_LABELS = ['', 'Poor', 'Fair', 'Good', 'Very Good', 'Excellent'];

function StarPicker({
  label, sublabel, value, onChange, required,
}: {
  label:    string;
  sublabel?: string;
  value:    number;
  onChange: (n: number) => void;
  required?: boolean;
}) {
  const [hover, setHover] = useState(0);
  const display = hover || value;

  return (
    <div className="flex items-center justify-between py-2.5 border-b last:border-0">
      <div>
        <span className="text-sm text-gray-700">
          {label}
          {required && <span className="text-red-500 ml-0.5">*</span>}
        </span>
        {sublabel && <p className="text-[11px] text-gray-400">{sublabel}</p>}
        {display > 0 && (
          <p className="text-[11px] font-semibold text-amber-600 mt-0.5">{STAR_LABELS[display]}</p>
        )}
      </div>
      <div className="flex gap-0.5" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map(n => (
          <button
            key={n}
            type="button"
            onMouseEnter={() => setHover(n)}
            onClick={() => onChange(n)}
            className="w-8 h-8 flex items-center justify-center transition-transform hover:scale-125 focus:outline-none"
            aria-label={`${n} star${n > 1 ? 's' : ''}`}
          >
            <Star
              size={22}
              className={`transition-colors ${n <= display ? 'text-amber-400 fill-amber-400' : 'text-gray-200'}`}
            />
          </button>
        ))}
      </div>
    </div>
  );
}

// ── Main page ──────────────────────────────────────────────────────────────
export default function ReviewPage() {
  const { bookingId } = useParams<{ bookingId: string }>();
  const router        = useRouter();

  const [booking,    setBooking]    = useState<any>(null);
  const [farmerId,   setFarmerId]   = useState('');
  const [loading,    setLoading]    = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [done,       setDone]       = useState(false);
  const [error,      setError]      = useState<string | null>(null);

  // Machine ratings
  const [mRating,       setMRating]       = useState(0);
  const [mReliability,  setMReliability]  = useState(0);
  const [mQuality,      setMQuality]      = useState(0);
  const [mCondition,    setMCondition]    = useState(0);
  const [mComments,     setMComments]     = useState('');

  // Driver ratings
  const [dRating,          setDRating]          = useState(0);
  const [dPunctuality,     setDPunctuality]     = useState(0);
  const [dBehaviour,       setDBehaviour]       = useState(0);
  const [dProfessionalism, setDProfessionalism] = useState(0);
  const [dComments,        setDComments]        = useState('');

  useEffect(() => {
    // Load farmer ID from session
    try {
      const u = JSON.parse(localStorage.getItem('krishihub_user') || '{}');
      setFarmerId(u.farmer_id || u.id || '');
    } catch {}

    // Load booking
    if (!bookingId) { setLoading(false); return; }
    fetch(`${API}/api/v1/bookings/${bookingId}`)
      .then(r => r.json())
      .then(d => { setBooking(d); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [bookingId]);

  const handleSubmit = async () => {
    if (mRating === 0) { setError('Please rate the machine (at minimum an overall rating).'); return; }
    setSubmitting(true);
    setError(null);

    try {
      const tasks: Promise<Response>[] = [];

      // Machine review
      tasks.push(
        fetch(`${API}/api/v1/reviews/machine`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            booking_id:    bookingId,
            farmer_id:     farmerId,
            machine_id:    booking?.machine_id || booking?.machine?.id,
            overall_rating:mRating,
            reliability:   mReliability  || null,
            work_quality:  mQuality      || null,
            condition:     mCondition    || null,
            comments:      mComments.trim() || null,
          }),
        })
      );

      // Driver review — only if driver assigned AND farmer gave a rating
      if (booking?.driver_id && dRating > 0) {
        tasks.push(
          fetch(`${API}/api/v1/reviews/driver`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              booking_id:     bookingId,
              farmer_id:      farmerId,
              driver_id:      booking.driver_id,
              overall_rating: dRating,
              punctuality:    dPunctuality    || null,
              behaviour:      dBehaviour      || null,
              professionalism:dProfessionalism|| null,
              comments:       dComments.trim() || null,
            }),
          })
        );
      }

      const results = await Promise.all(tasks);

      // Collect any errors from API
      const failed = await Promise.all(
        results.map(async (r) => {
          if (!r.ok) { const b = await r.json().catch(() => ({})); return b.error || `HTTP ${r.status}`; }
          return null;
        })
      );
      const errMsg = failed.find(Boolean);
      if (errMsg) throw new Error(errMsg);

      setDone(true);
    } catch (e: any) {
      setError(e.message || 'Submission failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  // ── Loading ────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-amber-500" />
      </div>
    );
  }

  // ── Booking not completed — can't review yet ───────────────────────────
  if (booking && booking.status !== 'completed') {
    return (
      <div className="min-h-screen bg-gray-50">
        <div className="bg-white border-b shadow-sm">
          <div className="max-w-lg mx-auto px-4 py-3 flex items-center gap-3">
            <button onClick={() => router.back()} className="p-2 rounded-lg hover:bg-gray-100">
              <ChevronLeft className="w-5 h-5" />
            </button>
            <h1 className="font-bold text-gray-900 flex items-center gap-2">
              <Star className="w-5 h-5 text-amber-400" /> Rate Your Experience
            </h1>
          </div>
        </div>
        <div className="max-w-lg mx-auto px-4 py-10 text-center">
          <AlertCircle className="w-14 h-14 text-amber-400 mx-auto mb-4" />
          <h2 className="font-black text-gray-800 text-lg mb-2">Work Not Completed Yet</h2>
          <p className="text-gray-500 text-sm mb-6">
            Reviews can only be submitted after the booking is marked as{' '}
            <span className="font-semibold text-emerald-600">completed</span>.
            Current status:{' '}
            <span className="font-semibold text-gray-700 capitalize">{booking.status.replace(/_/g, ' ')}</span>.
          </p>
          <button onClick={() => router.push(`/farmer/tracking/${bookingId}`)}
            className="px-6 py-3 bg-blue-600 text-white rounded-2xl font-semibold text-sm hover:bg-blue-700 transition-colors inline-flex items-center gap-2">
            Track Booking <ArrowRight size={16} />
          </button>
        </div>
      </div>
    );
  }

  // ── Success screen ─────────────────────────────────────────────────────
  if (done) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-emerald-50 to-white flex items-center justify-center p-6">
        <div className="text-center max-w-xs">
          <div className="w-20 h-20 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 className="w-10 h-10 text-emerald-600" />
          </div>
          <h2 className="text-xl font-black text-gray-800 mb-2">Thank you!</h2>
          <div className="flex justify-center gap-1 mb-3">
            {[1,2,3,4,5].map(n => (
              <Star key={n} size={20}
                className={n <= mRating ? 'text-amber-400 fill-amber-400' : 'text-gray-200'} />
            ))}
          </div>
          <p className="text-gray-500 text-sm mb-6">
            Your review helps other farmers choose the right machine and holds operators accountable.
          </p>
          <div className="space-y-2">
            <button onClick={() => router.push(`/farmer/receipt/${bookingId}`)}
              className="w-full px-6 py-3 bg-emerald-600 text-white rounded-2xl font-semibold text-sm hover:bg-emerald-700 transition-colors">
              View Receipt
            </button>
            <button onClick={() => router.push('/farmer/bookings')}
              className="w-full px-6 py-3 bg-gray-100 text-gray-700 rounded-2xl font-semibold text-sm hover:bg-gray-200 transition-colors">
              All Bookings
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Main form ──────────────────────────────────────────────────────────
  const machineName = booking?.machine?.name || booking?.machine_id || 'Machine';
  const hasDriver   = !!booking?.driver_id;

  return (
    <div className="min-h-screen bg-gray-50 pb-10">

      {/* Header */}
      <div className="bg-white border-b shadow-sm sticky top-0 z-30">
        <div className="max-w-lg mx-auto px-4 py-3 flex items-center gap-3">
          <button onClick={() => router.back()} className="p-2 rounded-xl hover:bg-gray-100">
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="font-bold text-gray-900 flex items-center gap-2">
              <Star className="w-5 h-5 text-amber-400 fill-amber-200" />
              Rate Your Experience
            </h1>
            <p className="text-[11px] text-gray-400">Booking #{bookingId?.slice(-8)}</p>
          </div>
        </div>
      </div>

      <div className="max-w-lg mx-auto px-4 py-5 space-y-4">

        {/* Booking summary chip */}
        {booking && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-3 flex items-center gap-3">
            <div className="w-10 h-10 bg-emerald-100 rounded-xl flex items-center justify-center text-xl flex-shrink-0">
              🌾
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-emerald-800 text-sm truncate">{machineName}</p>
              <p className="text-[11px] text-emerald-600">
                {booking.scheduled_date
                  ? new Date(booking.scheduled_date).toLocaleDateString('en-IN', { day:'numeric', month:'long' })
                  : ''}
                {booking.acres_covered ? ` · ${booking.acres_covered} acres` : ''}
                {booking.crop_type ? ` · ${booking.crop_type}` : ''}
              </p>
            </div>
            <span className="ml-auto text-[10px] font-bold bg-emerald-200 text-emerald-800 px-2 py-0.5 rounded-full flex-shrink-0">
              Completed
            </span>
          </div>
        )}

        {/* Machine review card */}
        <div className="bg-white border rounded-2xl p-4">
          <div className="flex items-center gap-2 mb-3 pb-2 border-b">
            <Tractor size={16} className="text-emerald-600" />
            <div>
              <p className="font-bold text-gray-800 text-sm">Machine Review</p>
              <p className="text-[11px] text-gray-400">{machineName}</p>
            </div>
          </div>

          <StarPicker
            label="Overall Rating"
            sublabel="How satisfied are you overall?"
            value={mRating}
            onChange={setMRating}
            required
          />
          <StarPicker
            label="Reliability"
            sublabel="Did it arrive on time and work without breakdowns?"
            value={mReliability}
            onChange={setMReliability}
          />
          <StarPicker
            label="Work Quality"
            sublabel="How well was the field tilled / residue managed?"
            value={mQuality}
            onChange={setMQuality}
          />
          <StarPicker
            label="Machine Condition"
            sublabel="Was the machine well maintained?"
            value={mCondition}
            onChange={setMCondition}
          />

          <div className="mt-3">
            <label className="text-xs font-semibold text-gray-600 mb-1 flex items-center gap-1">
              <MessageSquare size={12} /> Comments (optional)
            </label>
            <textarea
              value={mComments}
              onChange={e => setMComments(e.target.value)}
              rows={3}
              placeholder="Tell other farmers what you experienced…"
              maxLength={500}
              className="w-full border rounded-xl px-3 py-2.5 text-sm outline-none focus:border-amber-400 resize-none text-gray-700 placeholder:text-gray-300"
            />
            <p className="text-[10px] text-gray-400 text-right mt-0.5">{mComments.length}/500</p>
          </div>
        </div>

        {/* Driver review card (conditional) */}
        {hasDriver && (
          <div className="bg-white border rounded-2xl p-4">
            <div className="flex items-center gap-2 mb-3 pb-2 border-b">
              <User size={16} className="text-blue-600" />
              <div>
                <p className="font-bold text-gray-800 text-sm">Driver Review</p>
                <p className="text-[11px] text-gray-400">Optional — skip if you prefer</p>
              </div>
            </div>

            <StarPicker
              label="Overall Rating"
              value={dRating}
              onChange={setDRating}
            />
            <StarPicker
              label="Punctuality"
              sublabel="Did the driver arrive on time?"
              value={dPunctuality}
              onChange={setDPunctuality}
            />
            <StarPicker
              label="Behaviour"
              sublabel="Was the driver polite and professional?"
              value={dBehaviour}
              onChange={setDBehaviour}
            />
            <StarPicker
              label="Professionalism"
              sublabel="Did they handle the machine properly?"
              value={dProfessionalism}
              onChange={setDProfessionalism}
            />

            <div className="mt-3">
              <label className="text-xs font-semibold text-gray-600 mb-1 flex items-center gap-1">
                <MessageSquare size={12} /> Comments (optional)
              </label>
              <textarea
                value={dComments}
                onChange={e => setDComments(e.target.value)}
                rows={2}
                placeholder="Comments about the driver…"
                maxLength={300}
                className="w-full border rounded-xl px-3 py-2.5 text-sm outline-none focus:border-amber-400 resize-none text-gray-700 placeholder:text-gray-300"
              />
            </div>
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-3 flex items-start gap-2 text-sm text-red-700">
            <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
            {error}
          </div>
        )}

        {/* Submit */}
        <button
          type="button"
          onClick={handleSubmit}
          disabled={submitting || mRating === 0}
          className="w-full py-4 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-2xl font-black text-base flex items-center justify-center gap-2 transition-colors shadow-lg shadow-amber-200"
        >
          {submitting
            ? <Loader2 className="w-5 h-5 animate-spin" />
            : <Star className="w-5 h-5 fill-white" />}
          {submitting ? 'Submitting…' : 'Submit Review'}
        </button>

        {mRating === 0 && (
          <p className="text-[11px] text-gray-400 text-center -mt-2">
            Rate the machine to enable submission
          </p>
        )}

      </div>
    </div>
  );
}
