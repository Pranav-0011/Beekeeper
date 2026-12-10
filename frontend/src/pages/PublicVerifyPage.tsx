import React, { useState, useEffect } from 'react';
import confetti from 'canvas-confetti';
import { 
  ShieldCheck, 
  Hexagon, 
  CheckCircle2, 
  MapPin, 
  Calendar, 
  Award, 
  FileText, 
  Cpu, 
  QrCode, 
  ArrowLeft, 
  ExternalLink, 
  Download, 
  Sparkles,
  Layers,
  Clock,
  User,
  AlertTriangle,
  FileCheck
} from 'lucide-react';
import { batchApi, getBackendResourceUrl, reportApi } from '../api/client';
import { BlockchainProofModal } from '../components/BlockchainProofModal';
import { QRModal } from '../components/QRModal';

interface PublicVerifyPageProps {
  batchId: string;
  onNavigate: (view: string, param?: string) => void;
}

export const PublicVerifyPage: React.FC<PublicVerifyPageProps> = ({ batchId, onNavigate }) => {
  const [batch, setBatch] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [proofModalOpen, setProofModalOpen] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'provenance' | 'quality' | 'origin' | 'blockchain'>('provenance');

  useEffect(() => {
    let isMounted = true;
    const fetchBatchData = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const data = await batchApi.verifyBatch(batchId || 'HNY-2026-0001');
        if (isMounted) {
          setBatch(data);
          // If authentic, fire luxury celebratory confetti
          if (data?.cryptographic_proof?.is_authentic) {
            confetti({
              particleCount: 50,
              spread: 60,
              origin: { y: 0.6 },
              colors: ['#B67B17', '#18241E', '#A8B99A']
            });
          }
        }
      } catch (err: any) {
        if (isMounted) {
          setError(err.message || 'Failed to retrieve batch verification record');
        }
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    fetchBatchData();
    return () => { isMounted = false; };
  }, [batchId]);

  if (isLoading) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-8 text-center space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-forest-900 flex items-center justify-center animate-spin">
          <Hexagon className="w-8 h-8 text-honey-500" />
        </div>
        <div className="space-y-1">
          <h3 className="font-serif text-lg font-bold text-forest-900">Querying Decentralized Ledger...</h3>
          <p className="text-xs text-sage-600 font-mono">Verifying SHA-256 batch manifest for {batchId}</p>
        </div>
      </div>
    );
  }

  if (error || !batch) {
    return (
      <div className="min-h-[70vh] max-w-2xl mx-auto p-8 text-center space-y-6">
        <div className="w-16 h-16 rounded-full bg-[#FAE7E4] text-[#B53729] flex items-center justify-center mx-auto">
          <AlertTriangle className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <h2 className="font-serif text-2xl font-bold text-forest-900">Batch Not Found</h2>
          <p className="text-xs text-charcoal-700 leading-relaxed">
            The batch identifier <span className="font-mono font-bold text-[#9F2D20]">{batchId}</span> was not found in the verified blockchain registry. This may indicate an invalid QR code or uncertified counterfeit product.
          </p>
        </div>
        <div className="pt-4 flex justify-center space-x-3">
          <button
            onClick={() => onNavigate('landing')}
            className="px-6 py-2.5 rounded-xl border border-sage-300 text-xs font-semibold text-forest-900 hover:bg-cream-100"
          >
            Back to Home
          </button>
          <button
            onClick={() => onNavigate('verify-public', 'HNY-2026-0001')}
            className="px-6 py-2.5 rounded-xl bg-forest-900 text-cream-100 text-xs font-semibold hover:bg-forest-800"
          >
            Try Flagship Batch HNY-2026-0001
          </button>
        </div>
      </div>
    );
  }

  const proof = batch.cryptographic_proof || {};
  const isAuthentic = Boolean(proof.is_authentic);
  const blockchainStatus = batch.blockchain_status || (isAuthentic ? 'Confirmed' : 'Not Registered');
  const txHash = batch.blockchain?.transaction_hash || batch.blockchain_tx_hash;
  const blockNumber = batch.blockchain?.block_number || batch.block_number;
  const contractAddress = batch.blockchain?.smart_contract_address || batch.smart_contract_address;
  const explorerUrl =
    batch.blockchain?.explorer_url ||
    batch.explorer_url ||
    (txHash ? `https://sepolia.etherscan.io/tx/${txHash}` : null);
  const missingConfig: string[] = Array.isArray(proof.missing_config) ? proof.missing_config : [];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10">
      
      {/* Top Navigation & Status Badge */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-sage-200">
        <button
          onClick={() => onNavigate('landing')}
          className="inline-flex items-center space-x-1.5 text-xs font-semibold text-sage-600 hover:text-forest-900 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to HiveTrace</span>
        </button>

        <div className="flex items-center space-x-3">
          <button
            onClick={() => setProofModalOpen(true)}
            className="px-3.5 py-1.5 rounded-xl bg-white border border-sage-300 text-xs font-semibold text-forest-900 hover:bg-cream-100 shadow-sm flex items-center space-x-1.5"
          >
            <ShieldCheck className="w-4 h-4 text-honey-600" />
            <span>Inspect SHA-256 Proof</span>
          </button>
          
          <button
            onClick={() => setQrModalOpen(true)}
            className="px-3.5 py-1.5 rounded-xl bg-white border border-sage-300 text-xs font-semibold text-forest-900 hover:bg-cream-100 shadow-sm flex items-center space-x-1.5"
          >
            <QrCode className="w-4 h-4 text-honey-600" />
            <span>QR Certificate</span>
          </button>

          <a
            href={reportApi.getPdfUrl(batch.batch_id)}
            target="_blank"
            rel="noreferrer"
            className="px-4 py-1.5 rounded-xl bg-forest-900 text-cream-100 text-xs font-semibold hover:bg-forest-800 shadow-sm flex items-center space-x-1.5 transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-honey-400" />
            <span>PDF Certificate</span>
          </a>
        </div>
      </div>

      {/* CLEAN CERTIFICATE CARD */}
      <div className="relative rounded-3xl bg-white border border-[#E5E3DC] shadow-soft overflow-hidden p-5 sm:p-10">
        {/* Certificate Header */}
        <div className="text-center space-y-2 mb-8">
          <div className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-[#FDF9F0] border border-[#F3E2BA] text-[#936110] text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5 text-[#B67B17]" />
            <span>Provenance Certificate</span>
          </div>
          <h1 className="font-serif text-3xl sm:text-4xl font-bold text-[#18241E] tracking-tight">
            {batch.product_name}
          </h1>
          <div className="font-mono text-xs text-[#707872]">
            {batch.batch_id}
          </div>
        </div>

        {/* Clean Verification Status Banner */}
        <div className={`p-4 rounded-2xl border mb-8 flex flex-col sm:flex-row items-center justify-between gap-4 ${
          isAuthentic
            ? 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]'
            : proof.status === 'HASH_MISMATCH' || blockchainStatus === 'Failed'
            ? 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
            : 'bg-[#FDF9F0] text-[#936110] border-[#F3E2BA]'
        }`}>
          <div className="flex items-center space-x-3 text-center sm:text-left">
            <div className="w-10 h-10 rounded-xl bg-white border border-black/5 flex items-center justify-center flex-shrink-0">
              {isAuthentic ? (
                <ShieldCheck className="w-6 h-6 text-[#059669]" />
              ) : proof.status === 'HASH_MISMATCH' || blockchainStatus === 'Failed' ? (
                <AlertTriangle className="w-6 h-6 text-[#DC2626]" />
              ) : (
                <Clock className="w-6 h-6 text-[#B67B17]" />
              )}
            </div>
            <div>
              <div className="font-serif text-base font-bold text-[#18241E]">
                {isAuthentic
                  ? 'Verified Authentic'
                  : blockchainStatus === 'Failed'
                  ? 'Blockchain Registration Failed'
                  : proof.status === 'HASH_MISMATCH'
                  ? 'Hash Mismatch Detected'
                  : 'Pending Blockchain Verification'}
              </div>
              <p className="text-xs text-[#5E6661]">
                {proof.error ||
                  proof.reason ||
                  (isAuthentic
                    ? 'Record hash matches the Ethereum Sepolia smart contract.'
                    : 'Record is saved in the database and awaiting on-chain confirmation.')}
              </p>
            </div>
          </div>

          <div className="text-right font-mono text-[11px] text-[#5E6661]">
            <div>{batch.blockchain_network || 'Ethereum Sepolia'}</div>
            <div className="font-bold text-[#18241E]">
              {blockNumber ? `Block #${blockNumber}` : blockchainStatus}
            </div>
          </div>
        </div>

        {/* Main Certificate Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start mb-10">
          
          {/* Product Image & Key Specs */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl overflow-hidden aspect-square bg-cream-50 border border-sage-200 relative group shadow-soft">
              <img
                src={getBackendResourceUrl(batch.product_image_url || "https://images.unsplash.com/photo-1587049352846-4a222e784d38?auto=format&fit=crop&w=800&q=80")}
                alt={batch.product_name}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute bottom-3 left-3 bg-white/90 backdrop-blur-md px-3 py-1 rounded-full text-xs font-semibold text-forest-900 shadow">
                {batch.honey_variety}
              </div>
            </div>

            {/* Quick Stats Grid */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-cream-100 border border-sage-200">
                <span className="text-sage-600 block text-[10px] uppercase font-bold">Harvest Date</span>
                <span className="font-semibold text-forest-900">{batch.harvest_date}</span>
              </div>
              <div className="p-3 rounded-xl bg-cream-100 border border-sage-200">
                <span className="text-sage-600 block text-[10px] uppercase font-bold">Harvest Quantity</span>
                <span className="font-semibold text-forest-900">{batch.harvest_quantity_kg} kg</span>
              </div>
              <div className="p-3 rounded-xl bg-cream-100 border border-sage-200">
                <span className="text-sage-600 block text-[10px] uppercase font-bold">Current Stage</span>
                <span className="font-semibold text-forest-900">{batch.current_stage}</span>
              </div>
              <div className="p-3 rounded-xl bg-cream-100 border border-sage-200">
                <span className="text-sage-600 block text-[10px] uppercase font-bold">Quality &amp; Approval</span>
                {batch.processing_record?.is_independently_verified ? (
                  <span className="font-semibold text-[#23342B]">Independently Verified</span>
                ) : batch.processing_record ? (
                  <span className="font-semibold text-[#B67B17]">
                    Quality Report {batch.processing_record.review_status || 'Submitted'} (Not Verified)
                  </span>
                ) : (
                  <span className="font-semibold text-sage-700">
                    {batch.is_approved_by_admin ? 'Admin Approved' : 'Pending Lab / Review'}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Interactive Tabbed Proof & Details */}
          <div className="lg:col-span-7 space-y-6">
            
            {/* Tabs Bar */}
            <div className="flex space-x-2 border-b border-cream-200 pb-2 overflow-x-auto no-scrollbar">
              {[
                { id: 'provenance', label: 'Timeline & Custody', icon: Layers },
                { id: 'quality', label: 'Laboratory Purity', icon: Award },
                { id: 'origin', label: 'Apiary Origin Map', icon: MapPin },
                { id: 'blockchain', label: 'Blockchain Proof', icon: ShieldCheck }
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as any)}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center space-x-1.5 transition-colors ${
                    activeTab === tab.id
                      ? 'bg-forest-900 text-cream-100 shadow-sm'
                      : 'text-charcoal-700 hover:bg-cream-100'
                  }`}
                >
                  <tab.icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              ))}
            </div>

            {/* TAB 1: Provenance Timeline */}
            {activeTab === 'provenance' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs text-sage-600">
                  <span>Cryptographic Custody Handover Trail</span>
                  <span>{batch.events?.length || 0} Ledger Events</span>
                </div>

                <div className="space-y-4 relative before:absolute before:inset-0 before:left-3.5 before:w-0.5 before:bg-sage-200">
                  {batch.events?.map((ev: any, idx: number) => (
                    <div key={idx} className="relative flex items-start space-x-4 pl-1">
                      <div className="w-6 h-6 rounded-full bg-forest-900 text-honey-400 flex items-center justify-center flex-shrink-0 z-10 ring-4 ring-white shadow">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      </div>
                      <div className="flex-1 bg-cream-50 p-4 rounded-2xl border border-sage-200">
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-bold text-xs text-forest-900">{ev.event_title}</span>
                          <span className="text-[10px] text-sage-500 font-mono">
                            {ev.timestamp ? new Date(ev.timestamp).toLocaleDateString() : 'Confirmed'}
                          </span>
                        </div>
                        <p className="text-xs text-charcoal-700 leading-relaxed font-light mb-2">
                          {ev.description}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 text-[10px] text-sage-600">
                          <span className="bg-white px-2 py-0.5 rounded border border-sage-200">
                            Custodian: <b>{ev.actor_name}</b> ({ev.actor_role})
                          </span>
                          <span className="bg-white px-2 py-0.5 rounded border border-sage-200">
                            Location: {ev.location}
                          </span>
                          {ev.blockchain_tx_hash && (
                            <span className="font-mono text-honey-700 truncate max-w-[200px]">
                              Tx: {ev.blockchain_tx_hash}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 2: Laboratory Purity Profile */}
            {activeTab === 'quality' && (
              <div className="space-y-4">
                {!batch.processing_record ? (
                  <div className="p-6 rounded-2xl bg-cream-50 border border-sage-200 text-center space-y-2 text-xs text-sage-700">
                    <Award className="w-6 h-6 text-sage-500 mx-auto" />
                    <div className="font-bold text-forest-900">No Laboratory Quality Report Submitted Yet</div>
                    <p>Quality metrics will appear here once a honey processor submits analytical laboratory results.</p>
                  </div>
                ) : (
                  <>
                    <div
                      className={`p-4 rounded-2xl border text-xs space-y-1 ${
                        batch.processing_record.is_independently_verified
                          ? 'bg-honey-50 border-honey-200'
                          : 'bg-[#FDF9F0] border-[#F3E2BA]'
                      }`}
                    >
                      <div className="font-bold text-honey-900 flex items-center justify-between gap-2">
                        <span className="flex items-center space-x-2">
                          <Award className="w-4 h-4 text-honey-600" />
                          <span>
                            {batch.processing_record.is_independently_verified
                              ? 'Independently Verified Laboratory Certificate'
                              : `Quality Report Not Independently Verified (${batch.processing_record.review_status || 'Submitted'})`}
                          </span>
                        </span>
                      </div>
                      <p className="text-honey-800 text-[11px]">
                        Laboratory: <b>{batch.processing_record.lab_name}</b>
                      </p>
                      <p className="text-honey-800 text-[11px]">
                        Certificate Number:{' '}
                        <span className="font-mono font-bold">{batch.processing_record.certificate_number}</span>
                      </p>
                      {batch.processing_record.review_notes && (
                        <p className="text-[11px] text-[#754D0D]">Review Notes: {batch.processing_record.review_notes}</p>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      {[
                        {
                          name: 'Moisture Content',
                          val: `${batch.processing_record.moisture_percent}%`,
                          std: 'Standard Max 20%',
                          status: batch.processing_record.moisture_percent <= 20 ? 'WITHIN LIMIT' : 'ABOVE LIMIT',
                        },
                        {
                          name: 'HMF Freshness Index',
                          val: `${batch.processing_record.hmf_value_mg_kg} mg/kg`,
                          std: 'Standard Max 40 mg/kg',
                          status: batch.processing_record.hmf_value_mg_kg <= 40 ? 'WITHIN LIMIT' : 'ABOVE LIMIT',
                        },
                        {
                          name: 'Diastase Enzyme Activity',
                          val: `${batch.processing_record.diastase_activity_dn} DN`,
                          std: 'Standard Min 8.0 DN',
                          status: batch.processing_record.diastase_activity_dn >= 8 ? 'WITHIN LIMIT' : 'LOW',
                        },
                        {
                          name: 'Fructose/Glucose Ratio',
                          val: `${batch.processing_record.fructose_glucose_ratio}`,
                          std: 'Natural Sugar Balance',
                          status: 'RECORDED',
                        },
                        {
                          name: 'Free Acidity',
                          val: `${batch.processing_record.acidity_meq_kg} meq/kg`,
                          std: 'Standard Max 50 meq/kg',
                          status: batch.processing_record.acidity_meq_kg <= 50 ? 'WITHIN LIMIT' : 'ABOVE LIMIT',
                        },
                        {
                          name: 'Filtration Temperature',
                          val: `${batch.processing_record.temperature_c} °C`,
                          std: 'Cold Extraction (<35°C)',
                          status: batch.processing_record.temperature_c <= 35 ? 'RAW UNHEATED' : 'HEATED',
                        },
                      ].map((test, i) => (
                        <div key={i} className="p-3 rounded-xl bg-cream-50 border border-sage-200 text-xs">
                          <div className="text-[10px] text-sage-600 font-semibold">{test.name}</div>
                          <div className="font-serif text-base font-bold text-forest-900 my-0.5">{test.val}</div>
                          <div className="flex items-center justify-between text-[10px]">
                            <span className="text-sage-500">{test.std}</span>
                            <span
                              className={`font-bold ${
                                batch.processing_record?.is_independently_verified ? 'text-[#23342B]' : 'text-[#B67B17]'
                              }`}
                            >
                              {test.status}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* TAB 3: Origin & GPS Map */}
            {activeTab === 'origin' && (
              <div className="space-y-4">
                <div className="p-4 bg-cream-100 rounded-2xl border border-sage-200 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-forest-900 text-sm">
                      {batch.apiary?.name || "Wild Acacia Valley Reserve"}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-forest-900 text-cream-100 text-[10px] font-mono">
                      GPS: {batch.apiary?.latitude || 48.0125}&deg;N, {batch.apiary?.longitude || 7.8452}&deg;E
                    </span>
                  </div>
                  <p className="text-charcoal-700 leading-relaxed font-light">
                    Location: <b>{batch.apiary?.location_name || "Black Forest Biosphere, Germany"}</b>. Altitude: <b>{batch.apiary?.altitude_m || 520} meters</b>.
                  </p>
                  <p className="text-charcoal-700 leading-relaxed font-light">
                    Bee Species: <b>{batch.apiary?.bee_species || "Apis mellifera carnica (Carniolan Honey Bee)"}</b>.
                  </p>
                  <p className="text-charcoal-700 leading-relaxed font-light">
                    Flora: <b>{batch.apiary?.flora_type || "Wild Mountain Acacia, Blackberry, Mountain Linden"}</b>.
                  </p>
                </div>

                {/* Visual Map Representation */}
                <div className="relative rounded-2xl overflow-hidden aspect-video bg-forest-950 border border-sage-200">
                  <img
                    src="https://images.unsplash.com/photo-1473081556163-2a17de81fc97?auto=format&fit=crop&w=1200&q=80"
                    alt="Apiary Satellite Reserve View"
                    className="w-full h-full object-cover opacity-80"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-forest-950/80 to-transparent flex items-end p-4 text-cream-100">
                    <div>
                      <div className="flex items-center space-x-1.5 text-honey-400 text-xs font-bold mb-0.5">
                        <MapPin className="w-4 h-4" />
                        <span>Registered Apiary Biosphere Buffer</span>
                      </div>
                      <p className="text-[11px] text-sage-200">
                        Latitude: {batch.apiary?.latitude || 48.0125} | Longitude: {batch.apiary?.longitude || 7.8452}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: Blockchain Cryptographic Proof */}
            {activeTab === 'blockchain' && (
              <div className="space-y-4">
                <div className="p-5 bg-[#FFFFFF] text-[#18241E] rounded-2xl border border-[#E5E3DC] space-y-3 text-xs font-mono">
                  <div className="flex items-center justify-between text-[#18241E] font-bold font-sans">
                    <span>Ethereum Sepolia Smart Contract Record</span>
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] border ${
                      isAuthentic ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#18241E]' : 'bg-[#FDF9F0] border-[#F3E2BA] text-[#936110]'
                    }`}>
                      {blockchainStatus}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#57534E] block text-[10px]">Deterministic SHA-256 Hash:</span>
                    <span className="text-[#18241E] break-all select-all font-bold">
                      {batch.record_hash}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#57534E] block text-[10px]">Sepolia Transaction Hash:</span>
                    <span className="text-[#18241E] break-all select-all">
                      {txHash || 'Not submitted to Ethereum Sepolia yet'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-[#E5E3DC] text-[11px]">
                    <div>
                      <span className="text-[#57534E] block text-[10px]">Block Number:</span>
                      <span>{blockNumber ? `#${blockNumber}` : 'Pending Confirmation'}</span>
                    </div>
                    <div>
                      <span className="text-[#57534E] block text-[10px]">Contract Address:</span>
                      <span className="truncate block">{contractAddress || 'Not Configured'}</span>
                    </div>
                  </div>
                  {explorerUrl && (
                    <div className="pt-2 border-t border-[#E5E3DC]">
                      <a
                        href={explorerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center space-x-1.5 text-[#18241E] hover:text-[#B67B17] underline font-sans font-semibold"
                      >
                        <span>Inspect Transaction on Sepolia Block Explorer</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  )}
                </div>

                {missingConfig.length > 0 && (
                  <div className="p-3.5 rounded-2xl bg-[#FDF9F0] border border-[#F3E2BA] text-xs text-[#754D0D] space-y-1">
                    <div className="font-bold">Sepolia Node / Contract Configuration Required</div>
                    <p className="text-[11px]">
                      Live on-chain verification requires backend environment variables:{' '}
                      <span className="font-mono font-semibold">{missingConfig.join(', ')}</span>.
                    </p>
                  </div>
                )}

                <button
                  onClick={() => setProofModalOpen(true)}
                  className="w-full py-3 rounded-xl bg-honey-500 text-forest-900 font-bold text-xs hover:bg-honey-400 transition-colors shadow-sm flex items-center justify-center space-x-2"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>View Canonical SHA-256 Mathematical Breakdown</span>
                </button>
              </div>
            )}

          </div>

        </div>

        {/* Certificate Signature Footer */}
        <div className="pt-8 border-t border-cream-200 flex flex-col sm:flex-row items-center justify-between text-xs text-sage-600 gap-4">
          <div className="flex items-center space-x-3 text-left">
            <div className="w-10 h-10 rounded-full bg-cream-100 border border-sage-300 flex items-center justify-center text-forest-900 font-serif font-bold text-sm">
              HC
            </div>
            <div>
              <div className="font-bold text-forest-900">Dr. Eleanor Vance</div>
              <div className="text-[10px]">Chief Inspector &bull; HiveTrace Apiculture Board</div>
            </div>
          </div>

          <div className="font-mono text-[11px] text-right">
            <div>Cryptographic Proof Sealed &bull; SHA-256 Digest</div>
            <div className="text-sage-500">Timestamp: {new Date().toLocaleDateString()}</div>
          </div>
        </div>

      </div>

      {/* MODALS */}
      {proofModalOpen && (
        <BlockchainProofModal batch={batch} onClose={() => setProofModalOpen(false)} />
      )}

      {qrModalOpen && (
        <QRModal 
          batchId={batch.batch_id} 
          qrUrl={batch.qr_code_url}
          onClose={() => setQrModalOpen(false)}
          onNavigateToVerify={(id) => onNavigate('verify-public', id)}
        />
      )}

    </div>
  );
};
