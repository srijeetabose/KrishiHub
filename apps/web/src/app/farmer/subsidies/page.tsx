'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { 
  ArrowLeft, 
  IndianRupee, 
  CheckCircle2, 
  Download, 
  Share2, 
  Sparkles, 
  FileText, 
  ShieldCheck, 
  HelpCircle,
  Tractor,
  Award,
  ChevronRight,
  TrendingDown
} from 'lucide-react';

interface EquipmentOption {
  id: string;
  name: string;
  category: string;
  basePrice: number;
  subsidyCapSmall: number;
  subsidyCapGeneral: number;
  co2PerAcre: number;
}

const EQUIPMENT_CATALOG: EquipmentOption[] = [
  {
    id: 'super-seeder',
    name: 'Super Seeder (7-foot / 8-foot combo)',
    category: 'In-Situ Mulching & Sowing',
    basePrice: 260000,
    subsidyCapSmall: 208000, // 80%
    subsidyCapGeneral: 130000, // 50%
    co2PerAcre: 2.5,
  },
  {
    id: 'happy-seeder',
    name: 'Happy Seeder (9 & 11 Tyne Turbo)',
    category: 'Direct Zero-Till Drilling',
    basePrice: 185000,
    subsidyCapSmall: 148000,
    subsidyCapGeneral: 92500,
    co2PerAcre: 2.2,
  },
  {
    id: 'straw-baler',
    name: 'Straw Baler & Rake (Square/Round Bale)',
    category: 'Ex-Situ Biomass Collection',
    basePrice: 1250000,
    subsidyCapSmall: 800000, // Max cap
    subsidyCapGeneral: 625000,
    co2PerAcre: 3.0,
  },
  {
    id: 'crop-mulcher',
    name: 'Paddy Straw Mulcher / Chopper',
    category: 'Residue Incorporation',
    basePrice: 190000,
    subsidyCapSmall: 152000,
    subsidyCapGeneral: 95000,
    co2PerAcre: 2.1,
  },
  {
    id: 'rotavator',
    name: 'Rotary Tiller / Rotavator (6-foot heavy)',
    category: 'Soil Pulverization',
    basePrice: 120000,
    subsidyCapSmall: 96000,
    subsidyCapGeneral: 60000,
    co2PerAcre: 1.8,
  },
];

type FarmerCategory = 'small_marginal' | 'women' | 'sc_st' | 'general' | 'chc_group';

export default function SubsidiesCalculatorPage() {
  const router = useRouter();

  const [farmerCategory, setFarmerCategory] = useState<FarmerCategory>('small_marginal');
  const [selectedEquipId, setSelectedEquipId] = useState<string>('super-seeder');
  const [farmAcres, setFarmAcres] = useState<number>(4);
  const [voucherModal, setVoucherModal] = useState(false);
  const [farmerName, setFarmerName] = useState('Sayan Adhikari');
  const [district, setDistrict] = useState('North 24 Parganas');
  const [state, setState] = useState('West Bengal');

  const selectedEquip = EQUIPMENT_CATALOG.find(e => e.id === selectedEquipId) || EQUIPMENT_CATALOG[0];

  // Subsidy percentage determination under SMAM / CRM guidelines
  const isHighSubsidy = ['small_marginal', 'women', 'sc_st', 'chc_group'].includes(farmerCategory);
  const subsidyPercent = isHighSubsidy ? 80 : 50;

  const totalCost = selectedEquip.basePrice;
  const subsidyAmount = Math.min(
    totalCost * (subsidyPercent / 100),
    isHighSubsidy ? selectedEquip.subsidyCapSmall : selectedEquip.subsidyCapGeneral
  );

  const centralShare = Math.round(subsidyAmount * 0.6);
  const stateShare = Math.round(subsidyAmount * 0.4);
  const farmerPayable = totalCost - subsidyAmount;

  // Annual Carbon Credit Earnings
  const co2PreventedAnnual = +(farmAcres * selectedEquip.co2PerAcre).toFixed(1);
  const greenCreditsEarned = Math.round(co2PreventedAnnual * 25); // 25 credits per ton CO2e
  const cashBonusUpi = greenCreditsEarned * 2; // ₹2 per green credit point

  const voucherCode = `DBT-CRM-2026-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

  const downloadVoucherText = () => {
    const text = `
========================================================================
      GOVERNMENT OF INDIA | MINISTRY OF AGRICULTURE & FARMERS WELFARE
          CROP RESIDUE MANAGEMENT (CRM) SCHEME (SMAM-DBT)
               OFFICIAL PRE-SANCTION SUBSIDY VOUCHER
========================================================================

VOUCHER CODE     : ${voucherCode}
DATE OF ISSUANCE : ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
PORTAL REFERENCE : KRISHIHUB-PFMS-DIRECT

BENEFICIARY DETAILS:
  Name           : ${farmerName}
  Category       : ${farmerCategory.toUpperCase().replace('_', ' / ')}
  Farm Land Area : ${farmAcres} Acres
  District/State : ${district}, ${state}
  Aadhaar Linked : Bank Account Verified (Direct Benefit Transfer Active)

EQUIPMENT SANCTION DETAILS:
  Machine Name   : ${selectedEquip.name}
  Base Price     : Rs. ${totalCost.toLocaleString('en-IN')}
  Subsidy Tier   : ${subsidyPercent}% (${isHighSubsidy ? 'Priority DBT Category' : 'Standard Category'})

FINANCIAL ASSISTANCE BREAKDOWN:
  Total Subsidy  : Rs. ${subsidyAmount.toLocaleString('en-IN')}
    - Central Share (60%) : Rs. ${centralShare.toLocaleString('en-IN')}
    - State Share   (40%) : Rs. ${stateShare.toLocaleString('en-IN')}
  Net Farmer Out-of-Pocket : Rs. ${farmerPayable.toLocaleString('en-IN')}

GREEN CARBON REWARD:
  Annual CO2e Prevented : ${co2PreventedAnnual} Tonnes
  KrishiHub Green Credits: ${greenCreditsEarned} Points
  Instant UPI Bonus      : Rs. ${cashBonusUpi.toLocaleString('en-IN')}

========================================================================
Present this digital token to your nearest District Agriculture Office (DAO)
or Authorized CRM Implement Dealer for immediate invoice discount.
========================================================================
`;
    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `CRM_Subsidy_Voucher_${voucherCode}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-12">
      
      {/* Header */}
      <div className="bg-gradient-to-r from-emerald-800 via-teal-800 to-slate-900 text-white px-4 pt-6 pb-12 shadow-lg">
        <div className="max-w-3xl mx-auto">
          <div className="flex items-center justify-between mb-4">
            <button 
              onClick={() => router.push('/farmer')}
              className="p-2.5 bg-white/10 hover:bg-white/20 rounded-2xl transition-colors flex items-center gap-2 text-sm font-semibold"
            >
              <ArrowLeft size={18} /> Back to Dashboard
            </button>
            <span className="px-3 py-1 bg-amber-400/20 text-amber-300 border border-amber-400/40 rounded-full text-xs font-bold">
              🏛️ SMAM & CRM Direct DBT
            </span>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-white/20 flex items-center justify-center text-2xl">
              🇮🇳
            </div>
            <div>
              <span className="text-xs text-emerald-200 font-bold uppercase tracking-wider">
                Ministry of Agriculture & Farmers Welfare
              </span>
              <h1 className="text-2xl font-black">CRM Subsidy & DBT Eligibility Calculator</h1>
              <p className="text-xs text-emerald-100 mt-0.5">
                Calculate 50% to 80% Direct Benefit Transfer (DBT) subsidies on modern zero-burn farm machinery.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Main Container */}
      <div className="max-w-3xl mx-auto px-4 -mt-6 space-y-5">
        
        {/* Step 1: Farmer Category & Equipment Selector */}
        <div className="bg-white rounded-3xl p-6 shadow-md border border-slate-200/80 space-y-5">
          <div>
            <label className="block text-xs font-black text-slate-700 uppercase tracking-wider mb-2">
              1. Select Farmer Category (DBT Priority Tier)
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              {[
                { id: 'small_marginal', label: 'Small & Marginal (< 2 Ha)', pct: '80% DBT' },
                { id: 'women', label: 'Women Farmers', pct: '80% DBT' },
                { id: 'sc_st', label: 'SC / ST Category', pct: '80% DBT' },
                { id: 'general', label: 'General Category', pct: '50% DBT' },
                { id: 'chc_group', label: 'Custom Hiring Centre / FPO', pct: '80% DBT' },
              ].map(cat => (
                <button
                  key={cat.id}
                  onClick={() => setFarmerCategory(cat.id as FarmerCategory)}
                  className={`p-3 rounded-2xl border text-left transition-all ${
                    farmerCategory === cat.id
                      ? 'bg-emerald-50 border-emerald-500 text-emerald-900 shadow-sm'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <span className="font-bold block leading-tight">{cat.label}</span>
                  <span className="text-[10px] font-black text-emerald-700 mt-1 inline-block bg-white px-2 py-0.5 rounded-full border border-emerald-200">
                    {cat.pct}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-black text-slate-700 uppercase tracking-wider mb-2">
              2. Select CRM Machine Implement
            </label>
            <div className="space-y-2">
              {EQUIPMENT_CATALOG.map(item => {
                const isSelected = selectedEquipId === item.id;
                return (
                  <div
                    key={item.id}
                    onClick={() => setSelectedEquipId(item.id)}
                    className={`p-3.5 rounded-2xl border cursor-pointer transition-all flex items-center justify-between ${
                      isSelected
                        ? 'bg-gradient-to-r from-emerald-50 to-teal-50 border-emerald-500 shadow-sm'
                        : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-lg ${
                        isSelected ? 'bg-emerald-600 text-white' : 'bg-white border text-slate-500'
                      }`}>
                        🚜
                      </div>
                      <div>
                        <p className="font-black text-sm text-slate-800">{item.name}</p>
                        <p className="text-[11px] text-slate-500">{item.category}</p>
                      </div>
                    </div>

                    <div className="text-right">
                      <p className="text-xs text-slate-400 line-through">₹{item.basePrice.toLocaleString('en-IN')}</p>
                      <p className="text-sm font-black text-emerald-700">
                        ₹{(item.basePrice - Math.min(item.basePrice * (subsidyPercent / 100), isHighSubsidy ? item.subsidyCapSmall : item.subsidyCapGeneral)).toLocaleString('en-IN')}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Farm Size Input */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-black text-slate-700 uppercase tracking-wider">
                3. Your Farm Cultivation Size (Acres)
              </label>
              <span className="text-xs font-bold text-emerald-700">{farmAcres} Acres</span>
            </div>
            <input 
              type="range" 
              min={1} 
              max={25} 
              value={farmAcres} 
              onChange={e => setFarmAcres(Number(e.target.value))}
              className="w-full accent-emerald-600 cursor-pointer"
            />
          </div>
        </div>

        {/* Financial Assistance Breakdown Card */}
        <div className="bg-gradient-to-br from-slate-900 to-emerald-950 rounded-3xl p-6 text-white shadow-xl border border-emerald-500/30 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-white/10">
            <div>
              <span className="text-[10px] font-bold text-emerald-300 uppercase tracking-wider">
                Live Subsidy Ledger
              </span>
              <h3 className="text-xl font-black text-white mt-0.5">
                Financial Calculation Summary
              </h3>
            </div>
            <div className="text-right">
              <span className="text-[10px] text-emerald-300 font-semibold block">Subsidy Rate</span>
              <span className="text-2xl font-black text-amber-300">{subsidyPercent}% OFF</span>
            </div>
          </div>

          <div className="space-y-2.5 text-sm">
            <div className="flex justify-between text-slate-300">
              <span>Standard Market Price:</span>
              <span className="font-semibold line-through">₹{totalCost.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex justify-between text-emerald-300 font-bold">
              <span>Govt DBT Subsidy Support:</span>
              <span>- ₹{subsidyAmount.toLocaleString('en-IN')}</span>
            </div>
            <div className="pl-4 text-xs text-emerald-200/70 space-y-1">
              <div className="flex justify-between">
                <span>• Central Ministry Share (60%):</span>
                <span>₹{centralShare.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between">
                <span>• State Agriculture Dept Share (40%):</span>
                <span>₹{stateShare.toLocaleString('en-IN')}</span>
              </div>
            </div>
            <div className="pt-2 border-t border-white/15 flex justify-between items-baseline">
              <span className="text-base font-bold text-white">Your Net Investment:</span>
              <span className="text-2xl font-black text-emerald-400">₹{farmerPayable.toLocaleString('en-IN')}</span>
            </div>
          </div>

          {/* Green Carbon Bonus Banner */}
          <div className="bg-white/10 backdrop-blur-md rounded-2xl p-4 border border-white/15 flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold text-emerald-200 flex items-center gap-1.5">
                <Sparkles size={14} className="text-amber-300" />
                Additional Green Credits Yield
              </p>
              <p className="text-xs text-white mt-0.5">
                {co2PreventedAnnual}t CO₂e prevented = <strong>{greenCreditsEarned} pts</strong> (₹{cashBonusUpi.toLocaleString('en-IN')} instant UPI cash)
              </p>
            </div>
            <button
              onClick={() => router.push('/farmer/green-credits')}
              className="text-[10px] font-bold text-emerald-300 hover:text-white underline flex-shrink-0"
            >
              Redeem Details
            </button>
          </div>

          {/* Action Voucher Button */}
          <button
            onClick={() => setVoucherModal(true)}
            className="w-full py-4 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-500 hover:to-amber-600 text-slate-950 rounded-2xl font-black text-sm shadow-lg transition-transform hover:scale-[1.01] flex items-center justify-center gap-2"
          >
            <FileText size={18} /> Generate Pre-Sanction DBT Voucher
          </button>
        </div>

      </div>

      {/* Official DBT Voucher Modal */}
      {voucherModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-start justify-between border-b pb-3">
              <div>
                <span className="px-2.5 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold rounded-full">
                  OFFICIAL GOVERNMENT TOKEN
                </span>
                <h3 className="text-lg font-black text-slate-800 mt-1">
                  DBT Subsidy Voucher
                </h3>
              </div>
              <button 
                onClick={() => setVoucherModal(false)}
                className="p-1 rounded-full hover:bg-slate-100 text-slate-400"
              >
                ✕
              </button>
            </div>

            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Voucher Code:</span>
                <span className="font-mono font-bold text-emerald-800">{voucherCode}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Beneficiary:</span>
                <span className="font-bold text-slate-800">{farmerName} ({district})</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Sanctioned Equipment:</span>
                <span className="font-bold text-slate-800">{selectedEquip.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Approved DBT Subsidy:</span>
                <span className="font-bold text-emerald-700">₹{subsidyAmount.toLocaleString('en-IN')} ({subsidyPercent}%)</span>
              </div>
              <div className="flex justify-between border-t pt-1.5 font-bold">
                <span className="text-slate-700">Net Payable at Dealer:</span>
                <span className="text-slate-900">₹{farmerPayable.toLocaleString('en-IN')}</span>
              </div>
            </div>

            <p className="text-[11px] text-slate-500 leading-relaxed">
              Show this token at any empaneled agriculture machinery dealer in West Bengal or present to your District Agriculture Officer (DAO) to avail immediate DBT deduction.
            </p>

            <div className="flex items-center gap-2 pt-2">
              <button
                onClick={downloadVoucherText}
                className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-md flex items-center justify-center gap-2 transition-all"
              >
                <Download size={14} /> Download Official Voucher (.txt)
              </button>
              <button
                onClick={() => setVoucherModal(false)}
                className="px-4 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
