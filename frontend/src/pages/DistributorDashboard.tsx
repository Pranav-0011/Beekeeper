import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import { distributorApi, batchApi } from '../api/client';

interface DistributorDashboardProps {
  onNavigate: (view: string, param?: string) => void;
}

export const DistributorDashboard: React.FC<DistributorDashboardProps> = ({ onNavigate }) => {
  const [batches, setBatches] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedBatch, setSelectedBatch] = useState<any>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Modals
  const [receiveModalOpen, setReceiveModalOpen] = useState(false);
  const [dispatchModalOpen, setDispatchModalOpen] = useState(false);
  const [deliveryModalOpen, setDeliveryModalOpen] = useState(false);

  const [receiveForm, setReceiveForm] = useState({
    warehouse_name: 'Honey Chain Cold-Chain Hub',
    warehouse_location: 'Bengaluru Logistics Park, Karnataka',
    notes: 'Temperature verified at 18.2°C on intake.',
  });

  const [dispatchForm, setDispatchForm] = useState({
    carrier_name: 'Veritas Eco-Logistics & Cold-Chain',
    vehicle_id: 'VEH-TRUCK-88 (Temp-Controlled)',
    to_actor_name: 'Gourmet Organic Emporium',
    to_actor_role: 'Retail Store Manager',
    from_location: 'PureFlow Logistics Central Hub',
    to_location: 'Gourmet Organic Emporium, Flagship Store',
    warehouse_name: 'Central Distribution Warehouse',
    delivery_document_url: '',
    notes: 'Climate controlled at 18.0°C transit.',
  });

  const [deliveryLocation, setDeliveryLocation] = useState('Gourmet Organic Emporium Flagship');
  const [recipientName, setRecipientName] = useState('Retail Custodian');
  const [deliveryDocUrl, setDeliveryDocUrl] = useState('');

  const loadBatches = async () => {
    setIsLoading(true);
    try {
      const data = await distributorApi.getBatches();
      setBatches(data);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Failed to load distribution batches.' });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadBatches();
  }, []);

  const handleReceive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBatch) return;
    setFeedback(null);
    try {
      await distributorApi.receiveBatch(selectedBatch.batch_id, receiveForm);
      setReceiveModalOpen(false);
      setFeedback({ type: 'ok', text: `Warehouse receipt recorded for ${selectedBatch.batch_id}.` });
      loadBatches();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Failed to record warehouse receipt.' });
    }
  };

  const handleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBatch) return;
    setFeedback(null);
    try {
      await distributorApi.dispatchBatch(selectedBatch.batch_id, dispatchForm);
      setDispatchModalOpen(false);
      setFeedback({ type: 'ok', text: `Dispatch & custody transfer recorded for ${selectedBatch.batch_id}.` });
      loadBatches();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Failed to dispatch batch.' });
    }
  };

  const handleDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBatch) return;
    setFeedback(null);
    try {
      await distributorApi.markDelivered(selectedBatch.batch_id, deliveryLocation, recipientName, {
        warehouse_name: receiveForm.warehouse_name,
        delivery_document_url: deliveryDocUrl || undefined,
      });
      setDeliveryModalOpen(false);
      setDeliveryDocUrl('');
      setFeedback({ type: 'ok', text: `Final delivery confirmed for ${selectedBatch.batch_id}.` });
      loadBatches();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Failed to confirm delivery.' });
    }
  };

  const uploadDocFile = (file: File, onUploaded: (url: string) => void) => {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const base64 = String(reader.result || '').split(',')[1] || '';
        const up = await batchApi.uploadBatchFile({
          filename: file.name,
          content_base64: base64,
          category: 'certificate',
        });
        onUploaded(up.url);
        setFeedback({ type: 'ok', text: `Attached document: ${up.filename}` });
      } catch (err: any) {
        setFeedback({ type: 'err', text: err?.message || 'Document upload failed.' });
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#E5E3DC]">
        <div>
          <h1 className="font-serif text-3xl font-bold text-[#18241E]">
            Distribution Hub
          </h1>
          <p className="text-xs text-[#5E6661] mt-0.5">
            Warehouse intake, dispatch, and delivery tracking.
          </p>
        </div>
      </div>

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

      <div className="bg-white rounded-3xl border border-sage-200 shadow-soft overflow-hidden p-6 space-y-4">
        <h2 className="font-serif text-lg font-bold text-forest-900">
          Distribution Register &amp; Custody Status
        </h2>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-cream-100 text-sage-700 text-[10px] uppercase font-bold">
              <tr>
                <th className="px-4 py-3">Batch ID</th>
                <th className="px-4 py-3">Product Name</th>
                <th className="px-4 py-3">Bottles</th>
                <th className="px-4 py-3">Current Stage</th>
                <th className="px-4 py-3">Logistics History</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-cream-100">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-sage-600">
                    Loading distribution register...
                  </td>
                </tr>
              ) : batches.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-sage-600">
                    No approved or packaged batches ready for distribution yet.
                  </td>
                </tr>
              ) : (
                batches.map((b) => (
                  <tr key={b.id} className="hover:bg-cream-50 transition-colors">
                    <td className="px-4 py-3.5 font-mono font-bold text-forest-900">{b.batch_id}</td>
                    <td className="px-4 py-3.5 font-semibold text-charcoal-900">{b.product_name}</td>
                    <td className="px-4 py-3.5 font-mono">
                      {b.bottle_count ? `${b.bottle_count} jars (${b.bottle_size_g}g)` : 'Bulk'}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`px-2.5 py-0.5 rounded-full font-semibold text-[10px] ${
                          b.current_stage === 'Delivered'
                            ? 'bg-forest-100 text-forest-900 border border-forest-300'
                            : b.current_stage === 'Distributed'
                            ? 'bg-sage-100 text-forest-800 border border-sage-300'
                            : 'bg-honey-100 text-honey-900 border border-honey-200'
                        }`}
                      >
                        {b.current_stage}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-[11px] text-sage-700">
                      {b.distribution_history?.length
                        ? `${b.distribution_history[0].action_type} · ${b.distribution_history[0].warehouse_name || b.distribution_history[0].to_location || ''}`
                        : 'Awaiting Intake'}
                    </td>
                    <td className="px-4 py-3.5 text-right space-x-1.5 whitespace-nowrap">
                      {b.current_stage !== 'Delivered' && (
                        <>
                          <button
                            onClick={() => {
                              setSelectedBatch(b);
                              setReceiveModalOpen(true);
                            }}
                            className="px-3 py-1.5 rounded-xl shadow-xs border border-sage-300 text-[11px] font-semibold hover:bg-cream-100"
                          >
                            Receive
                          </button>
                          <button
                            onClick={() => {
                              setSelectedBatch(b);
                              setDispatchModalOpen(true);
                            }}
                            className="px-3 py-1.5 rounded-xl shadow-xs bg-forest-900 text-cream-100 text-[11px] font-semibold hover:bg-forest-800"
                          >
                            Dispatch
                          </button>
                          <button
                            onClick={() => {
                              setSelectedBatch(b);
                              setDeliveryModalOpen(true);
                            }}
                            className="px-3 py-1.5 rounded-xl shadow-xs bg-honey-500 text-forest-900 text-[11px] font-bold hover:bg-honey-400"
                          >
                            Deliver
                          </button>
                        </>
                      )}
                      <button
                        onClick={() => onNavigate('verify-public', b.batch_id)}
                        className="px-3 py-1.5 rounded-xl shadow-xs border border-sage-300 text-[11px] font-semibold hover:bg-cream-100"
                      >
                        Verify
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL: WAREHOUSE RECEIVE */}
      {receiveModalOpen && selectedBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-charcoal-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-sage-200">
            <div className="flex items-center justify-between pb-3 border-b border-cream-200">
              <h3 className="font-serif text-lg font-bold text-forest-900">Record Warehouse Intake</h3>
              <button onClick={() => setReceiveModalOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleReceive} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Warehouse Name</label>
                <input
                  type="text"
                  required
                  value={receiveForm.warehouse_name}
                  onChange={(e) => setReceiveForm({ ...receiveForm, warehouse_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-sage-300"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Warehouse Location</label>
                <input
                  type="text"
                  required
                  value={receiveForm.warehouse_location}
                  onChange={(e) => setReceiveForm({ ...receiveForm, warehouse_location: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-sage-300"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Intake Notes</label>
                <input
                  type="text"
                  value={receiveForm.notes}
                  onChange={(e) => setReceiveForm({ ...receiveForm, notes: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-sage-300"
                />
              </div>
              <button type="submit" className="w-full py-3 rounded-xl bg-forest-900 text-cream-100 font-bold hover:bg-forest-800">
                Save Warehouse Receipt
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: DISPATCH */}
      {dispatchModalOpen && selectedBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-charcoal-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-sage-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-cream-200">
              <h3 className="font-serif text-lg font-bold text-forest-900">Record Consignment Dispatch</h3>
              <button onClick={() => setDispatchModalOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleDispatch} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Logistics Carrier</label>
                <input
                  type="text"
                  required
                  value={dispatchForm.carrier_name}
                  onChange={(e) => setDispatchForm({ ...dispatchForm, carrier_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-sage-300"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Vehicle / Transport ID</label>
                  <input
                    type="text"
                    required
                    value={dispatchForm.vehicle_id}
                    onChange={(e) => setDispatchForm({ ...dispatchForm, vehicle_id: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-sage-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Dispatch Warehouse</label>
                  <input
                    type="text"
                    value={dispatchForm.warehouse_name}
                    onChange={(e) => setDispatchForm({ ...dispatchForm, warehouse_name: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-sage-300"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">From Location</label>
                  <input
                    type="text"
                    required
                    value={dispatchForm.from_location}
                    onChange={(e) => setDispatchForm({ ...dispatchForm, from_location: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-sage-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">To Destination</label>
                  <input
                    type="text"
                    required
                    value={dispatchForm.to_location}
                    onChange={(e) => setDispatchForm({ ...dispatchForm, to_location: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-sage-300"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Upload Manifest / Transit Document (Optional)</label>
                <input
                  type="file"
                  accept=".pdf,image/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      uploadDocFile(file, (url) => setDispatchForm((p) => ({ ...p, delivery_document_url: url })));
                    }
                  }}
                  className="w-full text-xs"
                />
              </div>
              <button type="submit" className="w-full py-3 rounded-xl bg-forest-900 text-cream-100 font-bold hover:bg-forest-800">
                Sign Dispatch &amp; Commit to Ledger
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: DELIVERY */}
      {deliveryModalOpen && selectedBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-charcoal-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-sage-200">
            <div className="flex items-center justify-between pb-3 border-b border-cream-200">
              <h3 className="font-serif text-lg font-bold text-forest-900">Confirm Final Delivery</h3>
              <button onClick={() => setDeliveryModalOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleDelivery} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Delivery Location</label>
                <input
                  type="text"
                  required
                  value={deliveryLocation}
                  onChange={(e) => setDeliveryLocation(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-sage-300"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Recipient / Custodian Name</label>
                <input
                  type="text"
                  required
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-sage-300"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Upload Delivery Receipt (Optional)</label>
                <input
                  type="file"
                  accept=".pdf,image/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      uploadDocFile(file, (url) => setDeliveryDocUrl(url));
                    }
                  }}
                  className="w-full text-xs"
                />
              </div>
              <button type="submit" className="w-full py-3 rounded-xl bg-forest-900 text-cream-100 font-bold hover:bg-forest-800">
                Confirm Delivery &amp; Activate Retail QR
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
