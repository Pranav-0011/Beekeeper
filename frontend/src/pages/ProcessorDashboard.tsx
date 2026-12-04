import React, { useState, useEffect } from 'react';
import { 
  Activity, 
  Award, 
  Box, 
  CheckCircle2, 
  Clock, 
  FileCheck, 
  Hexagon, 
  Plus, 
  Thermometer, 
  X,
  ShieldCheck
} from 'lucide-react';
import { processorApi, batchApi } from '../api/client';

interface ProcessorDashboardProps {
  onNavigate: (view: string, param?: string) => void;
}

export const ProcessorDashboard: React.FC<ProcessorDashboardProps> = ({ onNavigate }) => {
  const [batches, setBatches] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedBatch, setSelectedBatch] = useState<any>(null);
  
  // Modals
  const [processModalOpen, setProcessModalOpen] = useState(false);
  const [packagingModalOpen, setPackagingModalOpen] = useState(false);

  // Form states
  const [procForm, setProcForm] = useState({
    processor_name: 'PureFlow Artisan Honey Refinery & Bio-Lab',
    processing_date: new Date().toISOString().split('T')[0],
    filtration_method: 'Cold Micro-Filtration (150 microns, Unheated)',
    purification_details: 'Settling tank held under 32°C. No pasteurization to preserve live active enzymes.',
    temperature_c: 32.0,
    moisture_percent: 17.0,
    fructose_glucose_ratio: 1.35,
    acidity_meq_kg: 19.5,
    hmf_value_mg_kg: 4.2,
    diastase_activity_dn: 24.5,
    lab_name: 'Eurofins Agroscience Bio-Purity Laboratories',
    testing_date: new Date().toISOString().split('T')[0],
    certificate_number: 'CERT-ISO-17025-HN-99250',
    lab_report_url: '',
  });
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [packForm, setPackForm] = useState({
    packaging_date: new Date().toISOString().split('T')[0],
    bottle_count: 500,
    bottle_size_g: 500,
    packaging_type: 'Amber UV Glass Hexagonal Jar with Tamper-Evident Seal',
    best_before_date: '2029-05-20',
    barcode_gtin: '8901234567890'
  });

  const loadBatches = async () => {
    setIsLoading(true);
    try {
      const data = await processorApi.getBatches();
      setBatches(data);
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadBatches();
  }, []);

  const handleAcceptBatch = async (batchId: string) => {
    setFeedback(null);
    try {
      await processorApi.acceptBatch(batchId);
      setFeedback({ type: 'ok', text: `Batch ${batchId} accepted into Processing.` });
      loadBatches();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Failed to accept batch.' });
    }
  };

  const handleSaveProcessing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBatch) return;
    setFeedback(null);
    try {
      const res = await processorApi.saveProcessingAndQuality(selectedBatch.batch_id, procForm);
      setProcessModalOpen(false);
      setFeedback({
        type: 'ok',
        text: `Quality report submitted (${res?.quality_review_status || 'Submitted'}). Awaiting administrator review before independent certification.`,
      });
      loadBatches();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Failed to submit quality report.' });
    }
  };

  const handleSavePackaging = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBatch) return;
    setFeedback(null);
    try {
      await processorApi.savePackaging(selectedBatch.batch_id, packForm);
      setPackagingModalOpen(false);
      setFeedback({ type: 'ok', text: `Packaging recorded for ${selectedBatch.batch_id}.` });
      loadBatches();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Packaging save failed.' });
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#E5E3DC]">
        <div>
          <h1 className="font-serif text-3xl font-bold text-[#18241E]">
            Processor Portal
          </h1>
          <p className="text-xs text-[#5E6661] mt-0.5">
            Filtration, lab testing, and jar packaging records.
          </p>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-medium ${
            feedback.type === 'ok'
              ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#18241E]'
              : 'bg-[#FDF2F0] border-[#ECC3BD] text-[#7A2016]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Batch Processing Table */}
      <div className="bg-white rounded-3xl border border-sage-200 shadow-soft overflow-hidden p-6 space-y-4">
        <h2 className="font-serif text-lg font-bold text-forest-900">
          Batches Awaiting Processing & Quality Certification
        </h2>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-cream-100 text-sage-700 text-[10px] uppercase font-bold">
              <tr>
                <th className="px-4 py-3">Batch ID</th>
                <th className="px-4 py-3">Product Name</th>
                <th className="px-4 py-3">Variety</th>
                <th className="px-4 py-3">Quantity</th>
                <th className="px-4 py-3">Current Stage</th>
                <th className="px-4 py-3">Processing & Lab</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-cream-100">
              {batches.map((b) => (
                <tr key={b.id} className="hover:bg-cream-50 transition-colors">
                  <td className="px-4 py-3.5 font-mono font-bold text-forest-900">{b.batch_id}</td>
                  <td className="px-4 py-3.5 font-semibold text-charcoal-900">{b.product_name}</td>
                  <td className="px-4 py-3.5 text-sage-600">{b.honey_variety}</td>
                  <td className="px-4 py-3.5 font-mono">{b.harvest_quantity_kg} kg</td>
                  <td className="px-4 py-3.5">
                    <span className="px-2.5 py-0.5 rounded-full bg-cream-200 font-semibold text-[10px] text-forest-900">
                      {b.current_stage}
                    </span>
                  </td>
                  <td className="px-4 py-3.5">
                    {b.quality_review_status === 'Verified' ? (
                      <span className="text-[#23342B] font-bold flex items-center space-x-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Verified</span>
                      </span>
                    ) : b.quality_review_status === 'Rejected' ? (
                      <span className="text-[#9F2D20] font-bold">Rejected</span>
                    ) : b.quality_review_status === 'Submitted' || b.quality_review_status === 'Under Review' ? (
                      <span className="text-[#B67B17] font-semibold">{b.quality_review_status}</span>
                    ) : (
                      <span className="text-sage-600 font-medium">Pending Testing</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-right space-x-2 whitespace-nowrap">
                    {(b.current_stage === 'Harvested' || b.current_stage === 'Draft') && (
                      <button
                        onClick={() => handleAcceptBatch(b.batch_id)}
                        className="px-3.5 py-1.5 rounded-xl shadow-xs bg-honey-500 text-forest-900 text-[11px] font-bold hover:bg-honey-400"
                      >
                        Accept
                      </button>
                    )}
                    <button
                      onClick={() => {
                        setSelectedBatch(b);
                        setProcessModalOpen(true);
                      }}
                      className="px-3.5 py-1.5 rounded-xl shadow-xs bg-forest-900 text-cream-100 text-[11px] font-semibold hover:bg-forest-800"
                    >
                      {b.has_processing_record ? 'Update Lab Report' : 'Submit Lab Report'}
                    </button>
                    <button
                      onClick={() => {
                        setSelectedBatch(b);
                        setPackagingModalOpen(true);
                      }}
                      disabled={b.current_stage !== 'Approved' && b.current_stage !== 'Packaged'}
                      title={b.current_stage !== 'Approved' ? 'Requires Admin batch approval before packaging' : 'Record packaging'}
                      className="px-3.5 py-1.5 rounded-xl shadow-xs border border-sage-300 text-charcoal-700 text-[11px] font-semibold hover:bg-cream-100 disabled:opacity-40"
                    >
                      Packaging
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL: PROCESS & LAB QUALITY TESTING */}
      {processModalOpen && selectedBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-charcoal-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 space-y-4 shadow-2xl border border-sage-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-cream-200">
              <div>
                <h3 className="font-serif text-lg font-bold text-forest-900">Record Processing & Lab Certification</h3>
                <p className="text-[11px] text-sage-600 font-mono">Batch: {selectedBatch.batch_id}</p>
              </div>
              <button onClick={() => setProcessModalOpen(false)}><X className="w-5 h-5" /></button>
            </div>

            <form onSubmit={handleSaveProcessing} className="space-y-4 text-xs">
              <div className="bg-cream-50 p-3 rounded-2xl border border-sage-200 space-y-3">
                <span className="font-bold text-forest-900 block text-[11px] uppercase tracking-wider">
                  1. Processing & Settling Parameters
                </span>
                <div>
                  <label className="block font-semibold mb-1">Filtration Method</label>
                  <input
                    type="text"
                    required
                    value={procForm.filtration_method}
                    onChange={e => setProcForm({ ...procForm, filtration_method: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-sage-300"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Temperature (&deg;C)</label>
                    <input
                      type="number"
                      step="0.1"
                      required
                      value={procForm.temperature_c}
                      onChange={e => setProcForm({ ...procForm, temperature_c: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-xl border border-sage-300"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Processing Date</label>
                    <input
                      type="date"
                      required
                      value={procForm.processing_date}
                      onChange={e => setProcForm({ ...procForm, processing_date: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-sage-300"
                    />
                  </div>
                </div>
              </div>

              <div className="bg-honey-50/60 p-3 rounded-2xl border border-honey-200 space-y-3">
                <span className="font-bold text-forest-900 block text-[11px] uppercase tracking-wider">
                  2. ISO/IEC 17025 Laboratory Purity Profile
                </span>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Moisture (%)</label>
                    <input
                      type="number"
                      step="0.1"
                      required
                      value={procForm.moisture_percent}
                      onChange={e => setProcForm({ ...procForm, moisture_percent: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-xl border border-sage-300"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">HMF (mg/kg) - Freshness</label>
                    <input
                      type="number"
                      step="0.1"
                      required
                      value={procForm.hmf_value_mg_kg}
                      onChange={e => setProcForm({ ...procForm, hmf_value_mg_kg: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-xl border border-sage-300"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Diastase (DN) - Enzyme</label>
                    <input
                      type="number"
                      step="0.1"
                      required
                      value={procForm.diastase_activity_dn}
                      onChange={e => setProcForm({ ...procForm, diastase_activity_dn: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-xl border border-sage-300"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Fructose/Glucose Ratio</label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={procForm.fructose_glucose_ratio}
                      onChange={e => setProcForm({ ...procForm, fructose_glucose_ratio: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-xl border border-sage-300"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Laboratory Name</label>
                    <input
                      type="text"
                      required
                      value={procForm.lab_name}
                      onChange={e => setProcForm({ ...procForm, lab_name: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-sage-300"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Certificate #</label>
                    <input
                      type="text"
                      required
                      value={procForm.certificate_number}
                      onChange={e => setProcForm({ ...procForm, certificate_number: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-sage-300"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Upload Laboratory Report (PDF / Image)</label>
                  <input
                    type="file"
                    accept=".pdf,image/*"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = async () => {
                        try {
                          const base64 = String(reader.result || '').split(',')[1] || '';
                          const up = await batchApi.uploadBatchFile({
                            filename: file.name,
                            content_base64: base64,
                            category: 'certificate',
                          });
                          setProcForm((prev) => ({ ...prev, lab_report_url: up.url }));
                          setFeedback({ type: 'ok', text: `Uploaded lab report: ${up.filename}` });
                        } catch (err: any) {
                          setFeedback({ type: 'err', text: err?.message || 'File upload failed.' });
                        }
                      };
                      reader.readAsDataURL(file);
                    }}
                    className="w-full text-xs"
                  />
                  {procForm.lab_report_url && (
                    <span className="text-[10px] text-[#23342B] font-mono block mt-1">Attached: {procForm.lab_report_url}</span>
                  )}
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-forest-900 text-cream-100 font-bold hover:bg-forest-800"
              >
                Submit Quality Report (Pending Independent Review)
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: PACKAGING */}
      {packagingModalOpen && selectedBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-charcoal-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-sage-200">
            <div className="flex items-center justify-between pb-3 border-b border-cream-200">
              <h3 className="font-serif text-lg font-bold text-forest-900">Record Packaging & Bottling</h3>
              <button onClick={() => setPackagingModalOpen(false)}><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSavePackaging} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Bottle Count</label>
                  <input
                    type="number"
                    required
                    value={packForm.bottle_count}
                    onChange={e => setPackForm({ ...packForm, bottle_count: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-sage-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Bottle Size (g)</label>
                  <select
                    value={packForm.bottle_size_g}
                    onChange={e => setPackForm({ ...packForm, bottle_size_g: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-sage-300 bg-white"
                  >
                    <option value={250}>250g Jar</option>
                    <option value={500}>500g Jar</option>
                    <option value={1000}>1,000g Jar</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Packaging Description</label>
                <input
                  type="text"
                  required
                  value={packForm.packaging_type}
                  onChange={e => setPackForm({ ...packForm, packaging_type: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-sage-300"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Packaging Date</label>
                  <input
                    type="date"
                    required
                    value={packForm.packaging_date}
                    onChange={e => setPackForm({ ...packForm, packaging_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-sage-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Best Before Date</label>
                  <input
                    type="date"
                    required
                    value={packForm.best_before_date}
                    onChange={e => setPackForm({ ...packForm, best_before_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-sage-300"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-forest-900 text-cream-100 font-bold hover:bg-forest-800"
              >
                Mark as Packaged & QR Sealed
              </button>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
