import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Edit3,
  Clock,
  MapPin,
  Hexagon,
  FileText,
  Image as ImageIcon,
  Calendar,
  User as UserIcon,
  Lock,
  ExternalLink,
  Download,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Loader2,
  Link2,
  PlusCircle,
} from 'lucide-react';
import { HoneyBatch } from '../types';
import { batchApi, getBackendResourceUrl, reportApi } from '../api/client';

interface BatchDetailsViewProps {
  batch: HoneyBatch;
  onBack: () => void;
  onEdit: (batch: HoneyBatch) => void;
  onOpenPublicVerify?: (batchId: string) => void;
  onBatchUpdated?: (updated: HoneyBatch) => void;
}

const SUPPORTED_EVENTS = [
  'Harvested',
  'Processed',
  'Quality Tested',
  'Packaged',
  'Dispatched',
] as const;

export const BatchDetailsView: React.FC<BatchDetailsViewProps> = ({
  batch,
  onBack,
  onEdit,
  onOpenPublicVerify,
  onBatchUpdated,
}) => {
  const isRegisteredOnBlockchain = Boolean(batch.is_blockchain_registered && batch.blockchain_tx_hash);
  const effectiveStatus = isRegisteredOnBlockchain
    ? 'Confirmed'
    : batch.blockchain_status || 'Not Registered';

  const [configStatus, setConfigStatus] = useState<{
    configured: boolean;
    network?: string;
    contract_address?: string;
    missing_config?: string[];
    message?: string;
  } | null>(null);
  const [walletInput, setWalletInput] = useState(batch.wallet_address || '');
  const [registering, setRegistering] = useState(false);
  const [txState, setTxState] = useState<'idle' | 'Pending' | 'Confirmed' | 'Failed'>('idle');
  const [txMessage, setTxMessage] = useState<string | null>(null);
  const [missingConfigItems, setMissingConfigItems] = useState<string[]>([]);

  const [eventType, setEventType] = useState<string>('Processed');
  const [eventLocation, setEventLocation] = useState(batch.harvest_location || batch.apiary_location || '');
  const [eventDesc, setEventDesc] = useState('');
  const [addingEvent, setAddingEvent] = useState(false);
  const [eventFeedback, setEventFeedback] = useState<{ type: 'ok' | 'err'; text: string; explorerUrl?: string } | null>(null);

  useEffect(() => {
    let mounted = true;
    batchApi
      .getBlockchainConfigStatus()
      .then((res) => {
        if (mounted) {
          setConfigStatus(res);
          if (res?.missing_config) {
            setMissingConfigItems(res.missing_config);
          }
        }
      })
      .catch(() => {
        /* ignore network status check error */
      });
    return () => {
      mounted = false;
    };
  }, [batch.batch_id]);

  const handleRegisterSepolia = async () => {
    const cleanedWallet = walletInput.trim();
    if (cleanedWallet && !/^0x[a-fA-F0-9]{40}$/.test(cleanedWallet)) {
      setTxState('Failed');
      setTxMessage('Invalid Beekeeper Wallet Address: expected a 42-character 0x Ethereum address.');
      return;
    }

    setRegistering(true);
    setTxState('Pending');
    setTxMessage('Submitting SHA-256 batch hash to Ethereum Sepolia and waiting for transaction confirmation...');
    try {
      const updated = await batchApi.registerOnBlockchain(
        batch.batch_id,
        cleanedWallet || undefined
      );
      setTxState('Confirmed');
      setTxMessage('Transaction confirmed on Ethereum Sepolia!');
      if (onBatchUpdated) {
        onBatchUpdated(updated);
      }
    } catch (err: any) {
      setTxState('Failed');
      const payload = err?.payload;
      const missing = payload?.detail?.missing_config || payload?.missing_config || [];
      const invalid = payload?.detail?.invalid_config || payload?.invalid_config || [];
      const combinedIssues = [...(Array.isArray(missing) ? missing : []), ...(Array.isArray(invalid) ? invalid : [])];
      if (combinedIssues.length > 0) {
        setMissingConfigItems(combinedIssues);
      }
      const codeLabel = payload?.error_code ? `[${payload.error_code}] ` : '';
      setTxMessage(
        `${codeLabel}${
          err?.message ||
          'Blockchain registration failed. Verify Sepolia RPC, Contract Address, and server wallet configuration.'
        }`
      );
      if (onBatchUpdated) {
        onBatchUpdated({
          ...batch,
          blockchain_status: 'Failed',
          blockchain_error: err?.message || 'Registration failed',
        });
      }
    } finally {
      setRegistering(false);
    }
  };

  const handleAddEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventDesc.trim() || !eventLocation.trim()) {
      setEventFeedback({ type: 'err', text: 'Event location and description are required.' });
      return;
    }
    setAddingEvent(true);
    setEventFeedback(null);
    try {
      const res = await batchApi.addBatchEvent(batch.batch_id, {
        event_type: eventType,
        location: eventLocation.trim(),
        description: eventDesc.trim(),
      });
      setEventDesc('');
      setEventFeedback({
        type: 'ok',
        text: `${eventType} recorded on Sepolia (Block #${res.blockchain_event?.block_number}).`,
        explorerUrl: res.blockchain_event?.explorer_url,
      });
      if (res.batch && onBatchUpdated) {
        onBatchUpdated(res.batch);
      }
    } catch (err: any) {
      setEventFeedback({
        type: 'err',
        text: err?.message || 'Failed to record on-chain event.',
      });
    } finally {
      setAddingEvent(false);
    }
  };

  const explorerTxUrl =
    batch.explorer_url ||
    (batch.blockchain_tx_hash ? `https://sepolia.etherscan.io/tx/${batch.blockchain_tx_hash}` : null);

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="bg-white rounded-3xl border border-sage-200 shadow-soft p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <button
            onClick={onBack}
            className="text-xs font-semibold text-sage-600 hover:text-forest-900 inline-flex items-center space-x-1 mb-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to My Honey Batches</span>
          </button>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="px-3 py-1 rounded-lg bg-cream-100 border border-sage-300 font-mono text-xs font-bold text-forest-900">
              {batch.batch_id}
            </span>
            <h1 className="font-serif text-2xl sm:text-3xl font-bold text-forest-900">
              {batch.product_name}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={async () => {
              try {
                const updated = await batchApi.updateVisibility(batch.batch_id, !batch.is_public);
                if (onBatchUpdated) onBatchUpdated(updated);
              } catch {
                /* ignore */
              }
            }}
            className={`px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center space-x-1.5 cursor-pointer ${
              batch.is_public
                ? 'bg-[#ECFDF5] border-[#6EE7B7] text-[#18241E] hover:bg-[#ECFDF5]'
                : 'bg-cream-50 border-sage-300 text-charcoal-700 hover:bg-cream-100'
            }`}
          >
            <span>{batch.is_public ? 'Catalog: Public' : 'Catalog: Private'}</span>
          </button>
          {!isRegisteredOnBlockchain ? (
            <button
              onClick={() => onEdit(batch)}
              className="px-5 py-2.5 rounded-xl bg-honey-500 text-forest-900 font-bold text-xs hover:bg-honey-400 shadow-sm inline-flex items-center space-x-1.5 cursor-pointer"
            >
              <Edit3 className="w-4 h-4" />
              <span>Edit Batch Details</span>
            </button>
          ) : (
            <>
              <a
                href={reportApi.getPdfUrl(batch.batch_id)}
                target="_blank"
                rel="noreferrer"
                className="px-4 py-2.5 rounded-xl border border-sage-300 text-forest-900 font-semibold text-xs hover:bg-cream-100 inline-flex items-center space-x-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>PDF Report</span>
              </a>
              {onOpenPublicVerify && (
                <button
                  onClick={() => onOpenPublicVerify(batch.batch_id)}
                  className="px-4 py-2.5 rounded-xl bg-forest-900 text-cream-100 font-semibold text-xs hover:bg-forest-800 inline-flex items-center space-x-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-honey-400" />
                  <span>Public Verify Page</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Honest Sepolia Blockchain Status Banner */}
      {!isRegisteredOnBlockchain ? (
        <div
          className={`p-5 rounded-3xl border text-xs space-y-4 ${
            txState === 'Failed' || effectiveStatus === 'Failed'
              ? 'bg-[#FDF2F0] border-[#ECC3BD] text-red-950'
              : txState === 'Pending' || effectiveStatus === 'Pending'
              ? 'bg-[#FDF9F0] border-[#EAD090] text-[#754D0D]'
              : 'bg-honey-50 border-honey-300 text-honey-950'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start space-x-3">
              {txState === 'Pending' || registering ? (
                <Loader2 className="w-5 h-5 text-[#B67B17] animate-spin flex-shrink-0 mt-0.5" />
              ) : txState === 'Failed' || effectiveStatus === 'Failed' ? (
                <AlertTriangle className="w-5 h-5 text-[#B53729] flex-shrink-0 mt-0.5" />
              ) : (
                <Clock className="w-5 h-5 text-honey-700 flex-shrink-0 mt-0.5" />
              )}
              <div>
                <div className="font-bold text-sm text-forest-900">
                  {registering || txState === 'Pending'
                    ? 'Pending Ethereum Sepolia Confirmation'
                    : effectiveStatus === 'Failed' || txState === 'Failed'
                    ? 'Blockchain Registration Failed — Batch Still Unverified'
                    : 'Saved in Database — Not Yet Registered on Ethereum Sepolia'}
                </div>
                <p className="text-xs opacity-90 mt-0.5">
                  {txMessage ||
                    batch.blockchain_error ||
                    'This batch record is stored in the database and can still be edited. It is NOT marked verified until an Ethereum Sepolia smart contract transaction confirms.'}
                </p>
              </div>
            </div>
            <span
              className={`px-3 py-1 rounded-full border text-[11px] font-bold whitespace-nowrap self-start sm:self-center ${
                effectiveStatus === 'Failed' || txState === 'Failed'
                  ? 'bg-white border-[#E2ACA4] text-[#9F2D20]'
                  : txState === 'Pending' || effectiveStatus === 'Pending'
                  ? 'bg-white border-[#EAD090] text-[#936110]'
                  : 'bg-white border-honey-300 text-honey-800'
              }`}
            >
              Blockchain Status: {registering ? 'Pending' : effectiveStatus}
            </span>
          </div>

          {/* Missing Sepolia Server Configuration Notice */}
          {(configStatus && !configStatus.configured) || missingConfigItems.length > 0 ? (
            <div className="p-3.5 rounded-2xl bg-white/90 border border-[#ECC3BD] text-charcoal-800 space-y-1.5">
              <div className="font-bold text-[#8F281C] flex items-center space-x-1.5">
                <ShieldAlert className="w-4 h-4 text-[#B53729]" />
                <span>Sepolia Blockchain Configuration Required on Server</span>
              </div>
              <p className="text-[11px] text-charcoal-700">
                Real Sepolia smart contract execution requires the following backend <code>.env</code> variables (private keys are never stored in frontend code):
              </p>
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {(missingConfigItems.length > 0
                  ? missingConfigItems
                  : ['SEPOLIA_RPC_URL', 'CONTRACT_ADDRESS', 'BLOCKCHAIN_PRIVATE_KEY']
                ).map((item) => (
                  <span
                    key={item}
                    className="px-2 py-0.5 rounded-md bg-[#FDF2F0] border border-[#ECC3BD] font-mono text-[10px] font-bold text-[#8F281C]"
                  >
                    {item}
                  </span>
                ))}
              </div>
            </div>
          ) : null}

          {/* Register on Sepolia Action Bar */}
          <div className="pt-2 border-t border-honey-200/80 flex flex-col md:flex-row md:items-end gap-3">
            <div className="flex-1">
              <label className="block text-[10px] uppercase font-bold text-sage-700 mb-1">
                Beekeeper Wallet Address (Optional Ethereum 0x Address)
              </label>
              <input
                type="text"
                value={walletInput}
                onChange={(e) => setWalletInput(e.target.value)}
                placeholder="0x... (leave blank to use authorized platform wallet)"
                className="w-full px-3 py-2 rounded-xl bg-white border border-sage-300 font-mono text-[11px] text-forest-900 focus:outline-none focus:ring-2 focus:ring-honey-500"
              />
            </div>
            <button
              type="button"
              onClick={handleRegisterSepolia}
              disabled={registering}
              className="px-5 py-2.5 rounded-xl bg-forest-900 text-cream-100 font-bold text-xs hover:bg-forest-800 disabled:opacity-60 inline-flex items-center justify-center space-x-2 shadow-sm cursor-pointer whitespace-nowrap"
            >
              {registering ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-honey-400" />
                  <span>Confirming on Sepolia...</span>
                </>
              ) : (
                <>
                  <Link2 className="w-4 h-4 text-honey-400" />
                  <span>Register Batch on Ethereum Sepolia</span>
                </>
              )}
            </button>
          </div>
        </div>
      ) : (
        <div className="p-6 rounded-3xl bg-[#FFFFFF] border border-[#E5E3DC] text-[#18241E] text-xs space-y-5 shadow-soft">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start space-x-3">
              <div className="w-10 h-10 rounded-2xl bg-white border border-[#E5E3DC] text-[#18241E] flex items-center justify-center flex-shrink-0">
                <ShieldCheck className="w-5 h-5 text-[#B67B17]" />
              </div>
              <div className="space-y-1">
                <div className="font-bold text-sm text-[#18241E] flex flex-wrap items-center gap-2">
                  <span>Confirmed on {batch.blockchain_network || 'Ethereum Sepolia Testnet'}</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[10px] text-[#18241E]">
                    Status: {effectiveStatus}
                  </span>
                </div>
                <div className="text-[11px] text-[#44403C] font-mono break-all">
                  Tx Hash: {batch.blockchain_tx_hash}
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#57534E] font-mono">
                  {batch.block_number ? <span>Block: #{batch.block_number}</span> : null}
                  {batch.smart_contract_address ? (
                    <span className="truncate max-w-xs">Contract: {batch.smart_contract_address}</span>
                  ) : null}
                  {batch.wallet_address ? (
                    <span className="truncate max-w-xs">Beekeeper Wallet: {batch.wallet_address}</span>
                  ) : null}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
              {explorerTxUrl && (
                <a
                  href={explorerTxUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="hc-btn-gold text-[11px]"
                >
                  <span>View on Sepolia Explorer</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <span className="px-3 py-1.5 rounded-full bg-white border border-[#E5E3DC] text-[11px] font-bold text-[#18241E] inline-flex items-center space-x-1">
                <Lock className="w-3 h-3 text-[#B67B17]" />
                <span>Immutable ({batch.current_stage})</span>
              </span>
            </div>
          </div>

          {/* Add Traceability Event Form (On-chain via addBatchEvent) */}
          <form
            onSubmit={handleAddEvent}
            className="p-4 rounded-2xl bg-white border border-[#E5E3DC] space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="font-bold text-[#18241E] flex items-center space-x-1.5 text-xs">
                <PlusCircle className="w-4 h-4 text-[#B67B17]" />
                <span>Record On-Chain Supply Chain Event (Sepolia Smart Contract)</span>
              </div>
              <span className="text-[10px] text-[#57534E] font-mono">addBatchEvent()</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <select
                value={eventType}
                onChange={(e) => setEventType(e.target.value)}
                className="px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC] text-[#18241E] text-xs focus:outline-none"
              >
                {SUPPORTED_EVENTS.map((ev) => (
                  <option key={ev} value={ev}>
                    {ev}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={eventLocation}
                onChange={(e) => setEventLocation(e.target.value)}
                placeholder="Event Location (e.g., Sirsi Processing Unit)"
                className="px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC] text-[#18241E] placeholder-[#78716C] text-xs focus:outline-none"
              />
              <input
                type="text"
                value={eventDesc}
                onChange={(e) => setEventDesc(e.target.value)}
                placeholder="Event details (e.g., Sealed 500g glass jars)"
                className="px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC] text-[#18241E] placeholder-[#78716C] text-xs focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              {eventFeedback ? (
                <div
                  className={`text-[11px] flex items-center space-x-2 font-medium ${
                    eventFeedback.type === 'ok' ? 'text-[#18241E]' : 'text-[#9F2D20]'
                  }`}
                >
                  <span>{eventFeedback.text}</span>
                  {eventFeedback.explorerUrl && (
                    <a
                      href={eventFeedback.explorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="underline text-[#B67B17] inline-flex items-center space-x-1"
                    >
                      <span>Explorer</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              ) : (
                <span className="text-[11px] text-[#57534E]">
                  Events emit immutable smart contract logs (<code>BatchEventAdded</code>).
                </span>
              )}
              <button
                type="submit"
                disabled={addingEvent}
                className="hc-btn-primary text-xs"
              >
                {addingEvent && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{addingEvent ? 'Submitting Tx...' : 'Record On-Chain Event'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 4 Structured Sections */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
        {/* SECTION 1: BASIC INFORMATION */}
        <div className="bg-white rounded-3xl border border-sage-200 shadow-soft p-6 space-y-4">
          <h2 className="font-serif text-lg font-bold text-forest-900 pb-2 border-b border-cream-200 flex items-center space-x-2">
            <Hexagon className="w-4 h-4 text-honey-600" />
            <span>1. Basic Information</span>
          </h2>
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-xl bg-cream-50">
              <span className="text-[10px] uppercase font-bold text-sage-600 block">Batch ID</span>
              <span className="font-mono font-bold text-forest-900">{batch.batch_id}</span>
            </div>
            <div className="p-3 rounded-xl bg-cream-50">
              <span className="text-[10px] uppercase font-bold text-sage-600 block">Honey Type</span>
              <span className="font-bold text-forest-900">{batch.honey_variety}</span>
            </div>
            <div className="p-3 rounded-xl bg-cream-50">
              <span className="text-[10px] uppercase font-bold text-sage-600 block">Beekeeper</span>
              <span className="font-semibold text-forest-900">
                {batch.beekeeper_name} (BK-{batch.beekeeper_id || batch.created_by_user_id})
              </span>
            </div>
            <div className="p-3 rounded-xl bg-cream-50">
              <span className="text-[10px] uppercase font-bold text-sage-600 block">Harvest Date</span>
              <span className="font-semibold text-forest-900">{batch.harvest_date}</span>
            </div>
          </div>
          <div className="p-3 rounded-xl bg-cream-50 space-y-1">
            <span className="text-[10px] uppercase font-bold text-sage-600 flex items-center space-x-1">
              <MapPin className="w-3 h-3 text-honey-600" />
              <span>Harvest Location &amp; GPS</span>
            </span>
            <div className="font-semibold text-forest-900">{batch.harvest_location || batch.apiary_location}</div>
            {batch.gps_coordinates && (
              <div className="font-mono text-[11px] text-sage-700">GPS: {batch.gps_coordinates}</div>
            )}
          </div>
        </div>

        {/* SECTION 2: HONEY INFORMATION */}
        <div className="bg-white rounded-3xl border border-sage-200 shadow-soft p-6 space-y-4">
          <h2 className="font-serif text-lg font-bold text-forest-900 pb-2 border-b border-cream-200">
            2. Honey Information
          </h2>
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-xl bg-cream-50">
              <span className="text-[10px] uppercase font-bold text-sage-600 block">Flower Source</span>
              <span className="font-semibold text-forest-900">{batch.flower_source || batch.honey_variety}</span>
            </div>
            <div className="p-3 rounded-xl bg-cream-50">
              <span className="text-[10px] uppercase font-bold text-sage-600 block">Quantity Harvested</span>
              <span className="font-mono font-bold text-forest-900">{batch.harvest_quantity_kg} kg</span>
            </div>
            <div className="p-3 rounded-xl bg-cream-50">
              <span className="text-[10px] uppercase font-bold text-sage-600 block">Honey Colour</span>
              <span className="font-semibold text-forest-900">{batch.honey_colour || 'Golden Amber'}</span>
            </div>
            <div className="p-3 rounded-xl bg-cream-50">
              <span className="text-[10px] uppercase font-bold text-sage-600 block">Processing Date</span>
              <span className="font-semibold text-forest-900">{batch.processing_date || 'Pending Processing'}</span>
            </div>
          </div>
          <div className="p-3 rounded-xl bg-cream-50">
            <span className="text-[10px] uppercase font-bold text-sage-600 block">Storage Information</span>
            <span className="font-semibold text-forest-900">{batch.storage_info || 'Standard Food-Grade Storage'}</span>
          </div>
          {batch.description && (
            <div className="p-3 rounded-xl bg-cream-50">
              <span className="text-[10px] uppercase font-bold text-sage-600 block mb-0.5">Description</span>
              <p className="text-charcoal-800 leading-relaxed">{batch.description}</p>
            </div>
          )}
        </div>

        {/* SECTION 3: IMAGES AND DOCUMENTS */}
        <div className="bg-white rounded-3xl border border-sage-200 shadow-soft p-6 space-y-4">
          <h2 className="font-serif text-lg font-bold text-forest-900 pb-2 border-b border-cream-200 flex items-center space-x-2">
            <ImageIcon className="w-4 h-4 text-honey-600" />
            <span>3. Images &amp; Laboratory Documents</span>
          </h2>

          <div className="space-y-4">
            <div>
              <span className="text-[10px] uppercase font-bold text-sage-600 block mb-1.5">Product Photograph</span>
              <img
                src={getBackendResourceUrl(
                  batch.product_image_url ||
                  'https://images.unsplash.com/photo-1587049352846-4a222e784d38?auto=format&fit=crop&w=800&q=80'
                )}
                alt={batch.product_name}
                className="w-48 h-36 object-cover rounded-2xl border border-sage-200 shadow-sm"
              />
            </div>

            <div>
              <span className="text-[10px] uppercase font-bold text-sage-600 block mb-1.5">
                Harvest Images ({batch.harvest_images?.length || 0})
              </span>
              {batch.harvest_images && batch.harvest_images.length > 0 ? (
                <div className="flex flex-wrap gap-2.5">
                  {batch.harvest_images.map((url, idx) => (
                    <a key={idx} href={getBackendResourceUrl(url)} target="_blank" rel="noreferrer">
                      <img
                        src={getBackendResourceUrl(url)}
                        alt={`Harvest ${idx + 1}`}
                        className="w-20 h-20 object-cover rounded-xl border border-sage-200 hover:scale-105 transition-transform"
                      />
                    </a>
                  ))}
                </div>
              ) : (
                <span className="text-sage-500 italic">No extra harvest photos uploaded.</span>
              )}
            </div>

            <div>
              <span className="text-[10px] uppercase font-bold text-sage-600 block mb-1">
                Laboratory Certificate
              </span>
              {batch.lab_certificate_url ? (
                <a
                  href={getBackendResourceUrl(batch.lab_certificate_url)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl bg-cream-100 border border-sage-300 text-forest-900 font-semibold hover:bg-cream-200"
                >
                  <FileText className="w-4 h-4 text-honey-600" />
                  <span>View Uploaded Laboratory Certificate</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              ) : (
                <span className="text-sage-500 italic flex items-center space-x-1">
                  <ShieldAlert className="w-3.5 h-3.5 text-sage-400" />
                  <span>No laboratory certificate attached yet.</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* SECTION 4: HARVEST DETAILS & AUDIT METADATA */}
        <div className="bg-white rounded-3xl border border-sage-200 shadow-soft p-6 space-y-4">
          <h2 className="font-serif text-lg font-bold text-forest-900 pb-2 border-b border-cream-200">
            4. Harvest Details &amp; Creation Audit
          </h2>

          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-xl bg-cream-50">
              <span className="text-[10px] uppercase font-bold text-sage-600 block">Hive Identification</span>
              <span className="font-mono font-bold text-forest-900">{batch.hive_id_code || 'Primary Hives'}</span>
            </div>
            <div className="p-3 rounded-xl bg-cream-50">
              <span className="text-[10px] uppercase font-bold text-sage-600 block">Collection Method</span>
              <span className="font-semibold text-forest-900">{batch.collection_method || 'Cold Extraction'}</span>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-cream-50">
            <span className="text-[10px] uppercase font-bold text-sage-600 block mb-0.5">Harvest Notes</span>
            <p className="text-charcoal-800 leading-relaxed">{batch.notes || '—'}</p>
          </div>

          {batch.beekeeper_observations && (
            <div className="p-3 rounded-xl bg-cream-50">
              <span className="text-[10px] uppercase font-bold text-sage-600 block mb-0.5">
                Beekeeper Observations
              </span>
              <p className="text-charcoal-800 leading-relaxed">{batch.beekeeper_observations}</p>
            </div>
          )}

          {/* Creation & Record Audit Trail */}
          <div className="p-4 rounded-2xl bg-forest-900/5 border border-sage-200 space-y-1.5 text-[11px]">
            <div className="font-bold text-forest-900 uppercase tracking-wider text-[10px]">
              Record Creation &amp; Integrity Metadata
            </div>
            <div className="flex items-center space-x-2 text-charcoal-700">
              <UserIcon className="w-3.5 h-3.5 text-honey-600" />
              <span>
                Created By: <b>{batch.created_by_name || batch.beekeeper_name}</b> (User ID #{batch.created_by_user_id || batch.beekeeper_id})
              </span>
            </div>
            <div className="flex items-center space-x-2 text-charcoal-700">
              <Calendar className="w-3.5 h-3.5 text-honey-600" />
              <span>
                Created At: <b>{batch.created_at ? new Date(batch.created_at).toLocaleString() : 'Just now'}</b>
              </span>
            </div>
            <div className="font-mono text-[10px] text-sage-700 pt-1 break-all">
              SHA-256 Digest: {batch.record_hash}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
