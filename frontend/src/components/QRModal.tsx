import React, { useState } from 'react';
import { X, QrCode, Copy, Check, ExternalLink, Printer, Smartphone } from 'lucide-react';
import { batchApi } from '../api/client';

interface QRModalProps {
  batchId: string;
  qrUrl?: string;
  onClose: () => void;
  onNavigateToVerify: (batchId: string) => void;
}

export const QRModal: React.FC<QRModalProps> = ({ batchId, onClose, onNavigateToVerify }) => {
  const [copied, setCopied] = useState(false);
  const [targetOrigin, setTargetOrigin] = useState<string>(window.location.origin);

  const cleanOrigin = (targetOrigin || window.location.origin).trim().replace(/\/+$/, '');
  const verifyUrl = `${cleanOrigin}/verify/${batchId}`;
  const dynamicQrImageSrc = batchApi.getQrCodeUrl(batchId, cleanOrigin);
  const isLocalhost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

  const handleCopy = () => {
    navigator.clipboard.writeText(verifyUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-charcoal-900/60 backdrop-blur-sm animate-fade-in">
      <div className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl border border-sage-200 overflow-hidden max-h-[92vh] overflow-y-auto">
        {/* Modal Header */}
        <div className="bg-[#18241E] px-6 py-5 text-white flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#D19428]/20 border border-[#D19428]/40 flex items-center justify-center">
              <QrCode className="w-4 h-4 text-[#E2AB46]" />
            </div>
            <div>
              <h3 className="font-serif text-lg font-bold text-white">Tamper-Proof QR Code</h3>
              <p className="text-[11px] text-[#D6D3D1]">Public Verification Certificate Seal</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full text-[#D6D3D1] hover:text-white hover:bg-[#23342B] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 flex flex-col items-center text-center">
          <div className="text-xs font-semibold uppercase tracking-wider text-sage-600 mb-1">
            Certified Batch Identifier
          </div>
          <div className="font-mono text-xl font-bold text-forest-900 mb-4 bg-cream-100 px-4 py-1.5 rounded-xl border border-sage-200">
            {batchId}
          </div>

          {/* Live Dynamic QR Image Frame */}
          <div className="p-4 bg-white rounded-2xl border-2 border-dashed border-honey-400 shadow-soft mb-4">
            <img
              src={dynamicQrImageSrc}
              alt={`QR code for ${batchId}`}
              className="w-48 h-48 object-contain rounded-lg"
            />
          </div>

          <p className="text-xs text-charcoal-700 leading-relaxed max-w-xs mb-4">
            Scanning this QR code on another smartphone or device opens the public provenance verification page directly without login.
          </p>

          {/* Cross-Device LAN / Domain Target Override */}
          <div className="w-full text-left bg-cream-50 p-3 rounded-xl border border-sage-200 mb-3 space-y-1.5">
            <label className="text-[10px] font-bold uppercase text-forest-900 flex items-center space-x-1">
              <Smartphone className="w-3.5 h-3.5 text-honey-600" />
              <span>Scannable Host URL (For Phone Scanning)</span>
            </label>
            <input
              type="url"
              value={targetOrigin}
              onChange={(e) => setTargetOrigin(e.target.value)}
              placeholder="http://192.168.1.100:5173"
              className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-sage-300 font-mono text-[11px] text-forest-900 focus:outline-none focus:ring-2 focus:ring-honey-500"
            />
            {isLocalhost && cleanOrigin.includes('localhost') && (
              <p className="text-[10px] text-[#936110] leading-snug">
                To scan from a phone on the same Wi-Fi, replace <code>localhost</code> above with your computer&apos;s LAN IP (e.g., <code>http://192.168.x.x:5173</code>).
              </p>
            )}
          </div>

          {/* URL Box */}
          <div className="w-full bg-cream-100 p-2.5 rounded-xl border border-sage-200 flex items-center justify-between text-xs font-mono text-forest-900 mb-5 overflow-hidden">
            <span className="truncate pr-2">{verifyUrl}</span>
            <button
              onClick={handleCopy}
              className="p-1.5 rounded-lg bg-white border border-sage-300 hover:bg-cream-200 text-charcoal-700 transition-all flex items-center space-x-1"
              title="Copy URL"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#315D45]" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>

          {/* Actions */}
          <div className="w-full grid grid-cols-2 gap-3">
            <button
              onClick={handlePrint}
              className="px-4 py-2.5 rounded-xl border border-forest-800/40 text-forest-900 font-medium text-xs hover:bg-cream-100 flex items-center justify-center space-x-1.5 transition-colors"
            >
              <Printer className="w-4 h-4" />
              <span>Print QR Label</span>
            </button>
            <button
              onClick={() => {
                onClose();
                onNavigateToVerify(batchId);
              }}
              className="px-4 py-2.5 rounded-xl bg-forest-900 text-cream-100 font-medium text-xs hover:bg-forest-800 flex items-center justify-center space-x-1.5 transition-colors shadow-sm"
            >
              <ExternalLink className="w-4 h-4 text-honey-400" />
              <span>Open Portal</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
