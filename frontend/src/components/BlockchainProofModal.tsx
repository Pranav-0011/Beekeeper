import React from 'react';
import { X, ShieldCheck, CheckCircle, AlertTriangle, Clock, FileCode, ExternalLink } from 'lucide-react';

interface BlockchainProofModalProps {
  batch: any;
  onClose: () => void;
}

export const BlockchainProofModal: React.FC<BlockchainProofModalProps> = ({ batch, onClose }) => {
  const proof = batch.cryptographic_proof || {};
  const isAuthentic = Boolean(proof.is_authentic);
  const statusLabel = batch.blockchain_status || (isAuthentic ? 'Confirmed' : 'Not Registered');
  const txHash = batch.blockchain?.transaction_hash || batch.blockchain_tx_hash;
  const blockNum = batch.blockchain?.block_number || batch.block_number;
  const contractAddress = batch.blockchain?.smart_contract_address || batch.smart_contract_address;
  const explorerUrl =
    batch.blockchain?.explorer_url ||
    batch.explorer_url ||
    (txHash ? `https://sepolia.etherscan.io/tx/${txHash}` : null);

  const manifestJson = JSON.stringify({
    batch_id: batch.batch_id,
    beekeeper_id: batch.beekeeper_id || "1",
    apiary_id: batch.apiary_id || "1",
    honey_variety: batch.honey_variety?.toLowerCase(),
    harvest_date: batch.harvest_date,
    harvest_quantity_kg: batch.harvest_quantity_kg,
  }, null, 2);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-charcoal-900/60 backdrop-blur-sm animate-fade-in">
      <div className="relative w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-sage-200 overflow-hidden max-h-[90vh] flex flex-col">
        
        {/* Header */}
        <div className="bg-[#18241E] px-6 py-5 text-white flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-[#D19428]/20 border border-[#D19428]/40 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5 text-[#E2AB46]" />
            </div>
            <div>
              <h3 className="font-serif text-lg font-bold text-white">Cryptographic SHA-256 Proof</h3>
              <p className="text-[11px] text-[#D6D3D1]">
                Mathematical integrity verification vs on-chain consensus
              </p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-1.5 rounded-full text-[#D6D3D1] hover:text-white hover:bg-[#23342B] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-5 text-xs text-charcoal-800">
          
          {/* Verification Status Banner */}
          <div className={`p-4 rounded-2xl border flex items-center space-x-3 ${
            isAuthentic 
              ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#18241E]' 
              : statusLabel === 'Failed' || proof.status === 'HASH_MISMATCH'
              ? 'bg-[#FDF2F0] border-[#ECC3BD] text-[#7A2016]'
              : 'bg-[#FDF9F0] border-[#F3E2BA] text-[#754D0D]'
          }`}>
            {isAuthentic ? (
              <CheckCircle className="w-6 h-6 text-[#315D45] flex-shrink-0" />
            ) : statusLabel === 'Failed' || proof.status === 'HASH_MISMATCH' ? (
              <AlertTriangle className="w-6 h-6 text-[#B53729] flex-shrink-0" />
            ) : (
              <Clock className="w-6 h-6 text-[#B67B17] flex-shrink-0" />
            )}
            <div>
              <div className="font-bold text-sm">
                {isAuthentic
                  ? 'Verified on Ethereum Sepolia Smart Contract'
                  : statusLabel === 'Failed' || proof.status === 'HASH_MISMATCH'
                  ? 'Verification Failed / Mismatch Detected'
                  : `Not Yet Verified (${statusLabel})`}
              </div>
              <p className="text-[11px] opacity-90">
                {proof.error ||
                  proof.reason ||
                  (isAuthentic
                    ? 'The computed SHA-256 digest of this honey batch matches the immutable hash verified via Sepolia HoneyTraceability.verifyBatch().'
                    : 'No confirmed Ethereum Sepolia registration matches this batch yet.')}
              </p>
            </div>
          </div>

          {/* Canonical Manifest Hashed */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="font-bold text-forest-900 flex items-center space-x-1.5">
                <FileCode className="w-4 h-4 text-honey-600" />
                <span>1. Canonical Batch Manifest (Deterministic Input)</span>
              </span>
              <span className="text-[10px] text-sage-600">Standardized RFC JSON</span>
            </div>
            <pre className="p-3 bg-charcoal-900 text-honey-300 rounded-xl font-mono text-[11px] overflow-x-auto leading-relaxed border border-charcoal-800">
              {manifestJson}
            </pre>
          </div>

          {/* Hash Comparison */}
          <div className="space-y-3">
            <div>
              <div className="font-bold text-forest-900 mb-1 flex items-center justify-between">
                <span>2. Dynamically Computed SHA-256 Hash:</span>
                <span className="text-[10px] font-mono text-sage-600">Runtime Calculation</span>
              </div>
              <div className="p-2.5 bg-cream-100 rounded-xl font-mono text-[11px] text-forest-900 border border-sage-200 break-all select-all">
                {proof.computed_hash || batch.record_hash}
              </div>
            </div>

            <div>
              <div>
                <span className="text-sage-600 block">3. Immutable On-Chain Hash Stored in Ledger:</span>
                <span className="text-[10px] font-mono text-honey-600 font-semibold">Sepolia Contract State</span>
              </div>
              <div className="p-2.5 bg-honey-50 rounded-xl font-mono text-[11px] text-honey-900 border border-honey-200 break-all select-all">
                {proof.on_chain_hash || 'Not recorded on Sepolia contract yet'}
              </div>
            </div>
          </div>

          {/* Ledger Proof Metadata */}
          <div className="bg-cream-50 p-4 rounded-2xl border border-sage-200 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-forest-900 text-xs uppercase tracking-wider">
                Ethereum Sepolia Transaction Receipt
              </h4>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white border border-sage-300 text-forest-900">
                Status: {statusLabel}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
              <div>
                <span className="text-sage-600 block">Transaction Hash:</span>
                <span className="font-mono text-charcoal-900 break-all">
                  {txHash || 'Pending / Not Submitted'}
                </span>
              </div>
              <div>
                <span className="text-sage-600 block">Block Height:</span>
                <span className="font-mono font-bold text-charcoal-900">
                  {blockNum ? `#${blockNum}` : '—'}
                </span>
              </div>
              <div>
                <span className="text-sage-600 block">Smart Contract Address:</span>
                <span className="font-mono text-charcoal-900 break-all">
                  {contractAddress || 'Not Configured (.env CONTRACT_ADDRESS required)'}
                </span>
              </div>
              <div>
                <span className="text-sage-600 block">Network:</span>
                <span className="font-medium text-forest-900">
                  {batch.blockchain_network || 'Ethereum Sepolia Testnet'}
                </span>
              </div>
            </div>
            {explorerUrl && (
              <div className="pt-1">
                <a
                  href={explorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center space-x-1.5 text-forest-900 font-bold underline hover:text-honey-700"
                >
                  <span>View Transaction on Sepolia Etherscan</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            )}
          </div>

        </div>

        {/* Footer */}
        <div className="p-4 bg-cream-100 border-t border-sage-200 flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-forest-900 text-cream-100 font-medium text-xs hover:bg-forest-800 transition-colors"
          >
            Close Proof
          </button>
        </div>

      </div>
    </div>
  );
};
