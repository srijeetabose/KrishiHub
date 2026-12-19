'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  IndianRupee, Leaf, CheckCircle2, ArrowLeft, Loader2,
  Info, CreditCard, AlertTriangle, ChevronRight, Minus, Plus
} from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

interface CostBreakdown {
  machine_id: string;
  acres: number;
  base_amount: number;
  transport_charge: number;
  additional_charge: number;
  total_before_discount: number;
  gc_points_available: number;
  gc_points_to_redeem: number;
  gc_discount_value: number;
  gc_rate_per_point: number;
  final_payable: number;
  is_subsidised: boolean;
  subsidy_note: string | null;
  pricing_note: string | null;
  rate_per_acre: number | null;
  tractor_included: boolean;
  operator_included: boolean;
  fuel_included: boolean;
  disclaimer: string;
}

export default function CheckoutPage() {
  const { bookingId } = useParams<{ bookingId: string }>();
  const router = useRouter();

  const [booking, setBooking] = useState<any>(null);
  const [cost, setCost] = useState<CostBreakdown | null>(null);
  const [pointsToRedeem, setPointsToRedeem] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'upi' | 'subsidised'>('cash');
  const [loading, setLoading] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [farmerId, setFarmerId] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    try {
      const u = JSON.parse(localStorage.getItem('krishihub_user') || '{}');
      setFarmerId(u.farmer_id || u.id || '');
    } catch {}
  }, []);

  const loadCost = useCallback(async () => {
    if (!booking || !farmerId) return;
    try {
      const r = await fetch(`${API}/api/v1/gc/payments/calculate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          machine_id: booking.machine_id,
          acres: booking.acres || 0,
          farmer_id: farmerId,
          gc_points_to_redeem: pointsToRedeem,
        }),
      });
      if (r.ok) setCost(await r.json());
    } catch {}
  }, [booking, farmerId, pointsToRedeem]);

  useEffect(() => {
    const fetchBooking = async () => {
      setLoading(true);
      try {
        const r = await fetch(`${API}/api/v1/bookings/${bookingId}`);
        if (r.ok) setBooking(await r.json());
      } catch {}
      setLoading(false);
    };
    if (bookingId) fetchBooking();
  }, [bookingId]);

  useEffect(() => { loadCost(); }, [loadCost]);

  const handleConfirm = async () => {
    if (!booking || !farmerId) return;
    setConfirming(true);
    setError(null);
    try {
      const r = await fetch(`${API}/api/v1/gc/payments/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          booking_id: bookingId,
          farmer_id: farmerId,
          machine_id: booking.machine_id,
          acres: booking.acres,
          gc_points_to_redeem: cost?.gc_points_to_redeem || 0,
          payment_method: paymentMethod,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Checkout failed');
      setDone(true);
    } catch (e: any) {
      setError(e.message);
    }
    setConfirming(false);
  };

  const adjustPoints = (delta: number) => {
    const max = cost?.gc_points_available || 0;
    const gcRate = cost?.gc_rate_per_point || 1;
    const maxByAmount = cost ? Math.floor(cost.total_before_discount / gcRate) : 0;
    const newVal = Math.max(0, Math.min(pointsToRedeem + delta, Math.min(max, maxByAmount)));
    setPointsToRedeem(newVal);
  };

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center">
      <Loader2 className="w-8 h-8 animate-spin text-emerald-500" />
    </div>
  );

  if (done) return (
    <div className="min-h-screen flex items-center justify-center bg-emerald-50">
      <div className="text-center p-8 max-w-sm">
        <CheckCircle2 className="w-16 h-16 text-emerald-500 mx-auto mb-4" />
        <h2 className="text-xl font-black text-gray-800 mb-2">Booking Confirmed!</h2>
        <p className="text-gray-500 text-sm mb-2">
          {cost && cost.final_payable > 0
            ? `Please pay ₹${cost.final_payable} to the provider by ${paymentMethod}.`
            : 'No payment required.'}
        </p>
        {cost && cost.gc_points_to_redeem > 0 && (
          <p className="text-emerald-600 text-sm font-medium">
            {cost.gc_points_to_redeem} points reserved · ₹{cost.gc_discount_value} discount applied
          </p>
        )}
        <p className="text-xs text-gray-400 mt-2 italic">{cost?.disclaimer}</p>
        <button onClick={() => router.push('/farmer/bookings')}
          className="mt-5 px-6 py-2.5 bg-emerald-600 text-white rounded-xl font-semibold text-sm hover:bg-emerald-700 transition-colors">
          View My Bookings
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b shadow-sm sticky top-0 z-30">
        <div className="max-w-lg mx-auto px-4 py-3 flex items-center gap-3">
          <button onClick={() => router.back()} className="p-2 rounded-lg hover:bg-gray-100">
            <ArrowLeft className="w-5 h-5 text-gray-600" />
          </button>
          <div>
            <h1 className="text-base font-bold text-gray-900">Booking Checkout</h1>
            <p className="text-xs text-gray-500">Review cost & apply Green Credits</p>
          </div>
        </div>
      </div>

      <div className="max-w-lg mx-auto px-4 py-5 space-y-4">
        {/* Booking summary */}
        {booking && (
          <div className="bg-white rounded-2xl border p-4">
            <div className="font-semibold text-gray-700 text-sm mb-3">Booking Summary</div>
            <div className="space-y-1.5 text-sm text-gray-600">
              <div className="flex justify-between">
                <span>Machine</span>
                <span className="font-medium">{booking.machine_name || booking.machine_id}</span>
              </div>
              <div className="flex justify-between">
                <span>Area</span>
                <span className="font-medium">{booking.acres} acres</span>
              </div>
              <div className="flex justify-between">
                <span>Date</span>
                <span className="font-medium">{new Date(booking.scheduled_date).toLocaleDateString()}</span>
              </div>
            </div>
          </div>
        )}

        {/* Cost breakdown */}
        {cost ? (
          <div className="bg-white rounded-2xl border p-4 space-y-3">
            <div className="font-semibold text-gray-700 text-sm">Cost Breakdown</div>
            <div className="space-y-2 text-sm">
              {[
                { label: 'Service charge', value: cost.base_amount, note: cost.rate_per_acre ? `₹${cost.rate_per_acre}/acre` : null },
                { label: 'Transport', value: cost.transport_charge },
                { label: 'Additional charges', value: cost.additional_charge },
              ].filter(r => r.value > 0).map(({ label, value, note }) => (
                <div key={label} className="flex justify-between text-gray-600">
                  <span>{label} {note && <span className="text-xs text-gray-400">({note})</span>}</span>
                  <span>₹{value.toFixed(2)}</span>
                </div>
              ))}
              <div className="flex justify-between font-semibold border-t pt-2">
                <span>Subtotal</span>
                <span>₹{cost.total_before_discount.toFixed(2)}</span>
              </div>
            </div>

            {/* Green Credits discount */}
            {cost.gc_points_available > 0 && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                <div className="flex items-center gap-2 mb-3">
                  <Leaf className="w-4 h-4 text-emerald-600" />
                  <span className="font-semibold text-sm text-emerald-700">Green Credits Discount</span>
                  <span className="text-xs text-emerald-600 ml-auto">{cost.gc_points_available} pts available</span>
                </div>
                <div className="flex items-center gap-3 mb-2">
                  <button onClick={() => adjustPoints(-50)}
                    className="w-8 h-8 rounded-full bg-white border border-emerald-300 flex items-center justify-center text-emerald-700 hover:bg-emerald-100 transition-colors">
                    <Minus className="w-3 h-3" />
                  </button>
                  <div className="flex-1 text-center">
                    <div className="text-xl font-black text-emerald-700">{cost.gc_points_to_redeem}</div>
                    <div className="text-xs text-emerald-600">points to redeem</div>
                  </div>
                  <button onClick={() => adjustPoints(50)}
                    className="w-8 h-8 rounded-full bg-white border border-emerald-300 flex items-center justify-center text-emerald-700 hover:bg-emerald-100 transition-colors">
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
                {cost.gc_points_to_redeem > 0 && (
                  <div className="flex justify-between text-sm text-emerald-700 font-medium">
                    <span>GC Discount ({cost.gc_points_to_redeem} pts)</span>
                    <span>−₹{cost.gc_discount_value.toFixed(2)}</span>
                  </div>
                )}
              </div>
            )}

            {/* Final */}
            <div className="bg-gray-50 rounded-xl p-3">
              <div className="flex justify-between text-lg font-black text-gray-800">
                <span>Final Payable</span>
                <span className="text-emerald-700">
                  {cost.final_payable > 0 ? `₹${cost.final_payable.toFixed(2)}` : '₹0 (Free)'}
                </span>
              </div>
            </div>

            {cost.is_subsidised && cost.subsidy_note && (
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-2 text-xs text-blue-700 flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 flex-shrink-0" /> {cost.subsidy_note}
              </div>
            )}

            {cost.pricing_note && (
              <div className="text-xs text-gray-400 flex items-start gap-1">
                <Info className="w-3 h-3 mt-0.5 flex-shrink-0" /> {cost.pricing_note}
              </div>
            )}
          </div>
        ) : (
          <div className="bg-white rounded-2xl border p-5 text-center text-sm text-gray-500">
            No pricing configured — payment collected directly by provider.
          </div>
        )}

        {/* Payment method */}
        {cost && cost.final_payable > 0 && (
          <div className="bg-white rounded-2xl border p-4">
            <div className="font-semibold text-gray-700 text-sm mb-3">Payment Method</div>
            <div className="grid grid-cols-3 gap-2">
              {([
                { val: 'cash', label: 'Cash to Provider', icon: '💵' },
                { val: 'upi',  label: 'UPI to Provider',  icon: '📱' },
                { val: 'subsidised', label: 'Subsidised',  icon: '🏛️' },
              ] as const).map(({ val, label, icon }) => (
                <button key={val} onClick={() => setPaymentMethod(val)}
                  className={`py-2 text-xs font-medium rounded-xl border-2 transition-colors ${
                    paymentMethod === val ? 'border-emerald-500 bg-emerald-50 text-emerald-700' : 'border-gray-200 text-gray-600'
                  }`}>
                  <div className="text-lg mb-0.5">{icon}</div>
                  {label}
                </button>
              ))}
            </div>
            <div className="mt-3 bg-amber-50 border border-amber-200 rounded-xl p-2 text-xs text-amber-700 flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
              Payment is collected directly by the machine provider. KrishiHub does not process or verify this payment.
            </div>
          </div>
        )}

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-sm text-red-700 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 flex-shrink-0" /> {error}
          </div>
        )}

        {/* Confirm button */}
        <button onClick={handleConfirm} disabled={confirming}
          className="w-full py-4 bg-emerald-600 text-white rounded-2xl font-bold text-base hover:bg-emerald-700 disabled:opacity-50 transition-colors flex items-center justify-center gap-2">
          {confirming ? <Loader2 className="w-5 h-5 animate-spin" /> : <CheckCircle2 className="w-5 h-5" />}
          {confirming ? 'Confirming…' : 'Confirm Booking'}
        </button>

        <p className="text-xs text-gray-400 text-center px-4">{cost?.disclaimer}</p>
      </div>
    </div>
  );
}
