import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  ArrowRight,
  ShieldCheck,
  QrCode,
  Search,
  Layers,
  Lock,
  AlertCircle,
  Loader2,
  Camera,
  X,
  CheckCircle2,
  MapPin,
  Clock,
  AlertTriangle,
  Hexagon,
} from 'lucide-react';
import { batchApi, getBackendResourceUrl, reportApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { HoneyBatch } from '../types';
import heroHoneyImg from '../assets/hero-honey.jpg';
import forestHoneyImg from '../assets/forest-honey.jpg';
import aboutBeekeepingImg from '../assets/about-beekeeping.jpg';

interface LandingPageProps {
  onNavigate: (view: string, param?: string) => void;
  scannerTrigger?: number;
}

const LEGACY_NON_HONEY_URLS = [
  'photo-1587049352846-4a222e784d38',
  'photo-1471943311424-646960669fbc',
];

function getHoneyCardImage(url?: string, variety?: string): string {
  if (!url || LEGACY_NON_HONEY_URLS.some((snippet) => url.includes(snippet))) {
    if (variety && variety.toLowerCase().includes('forest')) {
      return forestHoneyImg;
    }
    return heroHoneyImg;
  }
  return getBackendResourceUrl(url) ?? url;
}

function getDisplayProductName(batch: HoneyBatch): string {
  const name = batch.product_name?.trim();
  if (!name || name === 'ho' || name.toLowerCase() === 'wildflower') {
    return `${batch.honey_variety || 'Wildflower'} Raw Honey`;
  }
  return name;
}

type BarcodeDetectorResult = { rawValue?: string };
type BarcodeDetectorInstance = {
  detect: (source: HTMLVideoElement) => Promise<BarcodeDetectorResult[]>;
};
type BarcodeDetectorConstructor = new (options: { formats: string[] }) => BarcodeDetectorInstance;

function getBatchIdFromQrValue(value: string): string | null {
  const rawValue = value.trim();
  if (!rawValue) return null;

  try {
    const url = new URL(rawValue, window.location.origin);
    const pathMatch = url.pathname.match(/\/verify\/([^/]+)\/?$/i);
    const batchId = pathMatch?.[1] || url.searchParams.get('batch_id') || url.searchParams.get('batchId');
    if (batchId) {
      const decodedBatchId = decodeURIComponent(batchId).trim();
      return /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(decodedBatchId) ? decodedBatchId : null;
    }
  } catch {
    return null;
  }

  return /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(rawValue) ? rawValue : null;
}

export const LandingPage: React.FC<LandingPageProps> = ({ onNavigate, scannerTrigger = 0 }) => {
  const { user } = useAuth();

  const [batches, setBatches] = useState<HoneyBatch[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState<boolean>(true);
  const [varietyFilter, setVarietyFilter] = useState<string>('');
  const [publicBatchCount, setPublicBatchCount] = useState<number>(6);

  // Quick Batch Verification state
  const [batchInput, setBatchInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const verifyInputRef = useRef<HTMLInputElement | null>(null);

  // Interactive QR Scanner modal state
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerStatus, setScannerStatus] = useState<string | null>(null);
  const [scannerError, setScannerError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (scannerTrigger > 0) {
      setScannerOpen(true);
    }
  }, [scannerTrigger]);

  useEffect(() => {
    let active = true;
    setLoadingCatalog(true);
    batchApi
      .getBatches({ public_only: true, sort_by: 'harvest_date_desc' })
      .then((data) => {
        if (active && Array.isArray(data)) {
          setBatches(data);
          if (data.length > 0) setPublicBatchCount(data.length);
        }
      })
      .catch(() => {
        if (active) setBatches([]);
      })
      .finally(() => {
        if (active) setLoadingCatalog(false);
      });

    reportApi
      .getPublicStats()
      .then((s) => {
        if (active && typeof s?.total_batches === 'number' && s.total_batches > 0) {
          setPublicBatchCount(s.total_batches);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const varietyOptions = useMemo(() => {
    const s = new Set<string>();
    batches.forEach((b) => {
      if (b.honey_variety) s.add(b.honey_variety);
    });
    return Array.from(s).sort();
  }, [batches]);

  const filteredBatches = useMemo(() => {
    if (!varietyFilter) return batches;
    return batches.filter((b) => b.honey_variety === varietyFilter);
  }, [batches, varietyFilter]);

  const isBatchConfirmed = (b: HoneyBatch) =>
    Boolean(b.is_blockchain_registered && b.blockchain_status === 'Confirmed');

  // Camera QR Scanner effect
  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    if (!scannerOpen) {
      stopCamera();
      return;
    }
    let cancelled = false;
    let timerId: number | undefined;

    const startScanner = async () => {
      setScannerError(null);
      setScannerStatus('Starting camera...');
      if (!navigator.mediaDevices?.getUserMedia) {
        setScannerStatus(null);
        setScannerError('Camera access is unavailable in this browser. Enter a Batch ID directly.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        const BarcodeDetectorCtor = (window as Window & {
          BarcodeDetector?: BarcodeDetectorConstructor;
        }).BarcodeDetector;
        let detector: BarcodeDetectorInstance | null = null;
        if (BarcodeDetectorCtor) {
          try {
            detector = new BarcodeDetectorCtor({ formats: ['qr_code'] });
          } catch {
            detector = null;
          }
        }

        const canvas = document.createElement('canvas');
        const canvasContext = canvas.getContext('2d', { willReadFrequently: true });
        if (!detector && !canvasContext) {
          setScannerStatus(null);
          setScannerError('QR scanning is not supported in this browser. Enter the Batch ID directly.');
          return;
        }

        let jsQrDecoder: typeof import('jsqr').default | null = null;
        let emptyDetectorFrames = 0;
        setScannerStatus('Point the camera at a batch QR code...');
        const scanFrame = async () => {
          if (cancelled || !videoRef.current) return;
          const video = videoRef.current;
          try {
            let rawValue = '';
            if (detector) {
              try {
                const barcodes = await detector.detect(video);
                rawValue = barcodes.find((barcode) => barcode.rawValue?.trim())?.rawValue?.trim() || '';
                emptyDetectorFrames = rawValue ? 0 : emptyDetectorFrames + 1;
              } catch {
                detector = null;
              }
            }

            const shouldUseFallback = !detector || (emptyDetectorFrames > 0 && emptyDetectorFrames % 4 === 0);
            if (!rawValue && shouldUseFallback && canvasContext && video.videoWidth > 0 && video.videoHeight > 0) {
              const scale = Math.min(1, 640 / video.videoWidth);
              canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
              canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
              canvasContext.drawImage(video, 0, 0, canvas.width, canvas.height);
              const frame = canvasContext.getImageData(0, 0, canvas.width, canvas.height);
              if (!jsQrDecoder) {
                jsQrDecoder = (await import('jsqr')).default;
              }
              rawValue = jsQrDecoder(frame.data, frame.width, frame.height, {
                inversionAttempts: 'attemptBoth',
              })?.data || '';
            }

            if (rawValue) {
              const batchId = getBatchIdFromQrValue(rawValue);
              if (!batchId) {
                setScannerError('This QR code does not contain a valid batch ID. Try a HiveTrace batch code.');
              } else {
                setScannerError(null);
                stopCamera();
                setScannerOpen(false);
                onNavigate('verify-public', batchId.toUpperCase());
                return;
              }
            }
          } catch {
            setScannerError('Unable to read this QR code. Keep it in view and try again.');
          }
          if (!cancelled) timerId = window.setTimeout(scanFrame, 450);
        };
        timerId = window.setTimeout(scanFrame, 450);
      } catch {
        if (!cancelled) {
          setScannerStatus(null);
          setScannerError('Camera permission denied or no camera detected. Enter the Batch ID manually.');
        }
      }
    };
    startScanner();
    return () => {
      cancelled = true;
      if (timerId) window.clearTimeout(timerId);
      stopCamera();
    };
  }, [scannerOpen, onNavigate]);

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyError(null);
    const cleaned = batchInput.trim().toUpperCase();
    if (!cleaned) {
      setVerifyError('Please enter a Batch ID (e.g. HNY-2026-0001).');
      return;
    }
    setVerifying(true);
    try {
      await batchApi.verifyBatch(cleaned);
      onNavigate('verify-public', cleaned);
    } catch (err: any) {
      setVerifyError(err?.message || `Batch ID "${cleaned}" was not found.`);
    } finally {
      setVerifying(false);
    }
  };

  const handleExploreHoney = () => {
    document.getElementById('collection')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleJumpToVerify = () => {
    document.getElementById('verify-section')?.scrollIntoView({ behavior: 'smooth' });
    setTimeout(() => verifyInputRef.current?.focus(), 350);
  };

  const renderStatusPill = (batch: HoneyBatch) => {
    if (isBatchConfirmed(batch)) {
      return (
        <span className="inline-flex items-center space-x-1 text-[11px] font-semibold text-[#065F46] bg-[#ECFDF5] border border-[#A7F3D0] px-2.5 py-0.5 rounded-full">
          <ShieldCheck className="w-3.5 h-3.5 text-[#059669]" />
          <span>Verified</span>
        </span>
      );
    }
    if (batch.blockchain_status === 'Failed') {
      return (
        <span className="inline-flex items-center space-x-1 text-[11px] font-semibold text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] px-2.5 py-0.5 rounded-full">
          <AlertTriangle className="w-3.5 h-3.5" />
          <span>Failed</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center space-x-1 text-[11px] font-semibold text-[#936110] bg-[#FDF9F0] border border-[#F3E2BA] px-2.5 py-0.5 rounded-full">
        <Clock className="w-3.5 h-3.5" />
        <span>Pending</span>
      </span>
    );
  };

  return (
    <div className="bg-[#FAF9F6] text-[#18241E]">
      {/* 1. CLEAN SHOWCASE HERO */}
      <section className="bg-gradient-to-br from-[#FDF9F0] via-white to-[#F3F7F2] border-b border-[#E5E3DC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-6 space-y-6 text-center lg:text-left">
              <span className="hc-eyebrow">
                <ShieldCheck className="w-3.5 h-3.5" />
                Traceable honey, from hive to jar
              </span>

              <h1 className="font-serif text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-[#18241E] leading-[1.08]">
                Every jar has a story. <span className="gold-gradient-text">Follow it.</span>
              </h1>

              <p className="text-base sm:text-lg text-[#5E6661] leading-relaxed max-w-lg mx-auto lg:mx-0">
                Discover where your honey comes from, how it moves through the supply chain, and the people behind every harvest.
              </p>

              {/* Hero CTAs */}
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-3">
                  <button
                    type="button"
                    onClick={handleExploreHoney}
                    className="hc-btn-primary w-full sm:w-auto px-7 py-3 rounded-full text-xs sm:text-sm"
                  >
                    <span>Explore honey</span>
                    <ArrowRight className="w-4 h-4 text-[#E2AB46]" />
                  </button>

                  <button
                    type="button"
                    onClick={handleJumpToVerify}
                    className="hc-btn-secondary w-full sm:w-auto px-7 py-3 rounded-full text-xs sm:text-sm"
                  >
                    <ShieldCheck className="w-4 h-4 text-[#B67B17]" />
                    <span>Verify a batch</span>
                  </button>
                </div>

                {!user && (
                  <p className="text-xs text-[#5E6661]">
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => onNavigate('auth', 'login')}
                      className="font-semibold text-[#B67B17] hover:underline cursor-pointer"
                    >
                      Sign in
                    </button>
                  </p>
                )}
              </div>

              {/* 3 Clean Highlight Stats */}
              <div className="grid grid-cols-3 gap-3 pt-2 max-w-md mx-auto lg:mx-0">
                <div className="p-3.5 rounded-2xl bg-[#FAF9F6] border border-[#E5E3DC] text-center lg:text-left">
                  <div className="font-serif text-xl font-bold text-[#18241E]">{publicBatchCount}</div>
                  <div className="text-[11px] text-[#5E6661]">Public batches</div>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#FAF9F6] border border-[#E5E3DC] text-center lg:text-left">
                  <div className="font-serif text-xl font-bold text-[#B67B17]">Live</div>
                  <div className="text-[11px] text-[#5E6661]">Batch status</div>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#FAF9F6] border border-[#E5E3DC] text-center lg:text-left">
                  <div className="font-serif text-xl font-bold text-[#18241E]">QR</div>
                  <div className="text-[11px] text-[#5E6661]">Easy scan</div>
                </div>
              </div>
            </div>

            {/* Hero Photo + 3 Clean Trust Highlights */}
            <div className="lg:col-span-6 space-y-3">
              <div className="rounded-3xl overflow-hidden border border-[#E5E3DC] bg-[#FAF9F6] shadow-soft aspect-[4/3]">
                <img
                  src={heroHoneyImg}
                  alt="Fresh honey jar beside natural honeycomb"
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                {[
                  'Verified origin',
                  'Tracked from harvest to jar',
                  'Instant provenance check',
                ].map((label) => (
                  <div
                    key={label}
                    className="px-3.5 py-2.5 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC] flex items-center space-x-2 text-[#18241E] font-medium"
                  >
                    <CheckCircle2 className="w-4 h-4 text-[#059669] flex-shrink-0" />
                    <span>{label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. PLATFORM FEATURES */}
      <section id="features" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
        <div className="max-w-2xl mx-auto text-center mb-9 space-y-3">
          <span className="hc-eyebrow">Made for the honey journey</span>
          <h2 className="font-serif text-2xl sm:text-3xl font-bold text-[#18241E]">
            A clearer view at every step.
          </h2>
          <p className="text-sm sm:text-base text-[#5E6661] leading-relaxed">
            HoneyChain brings origin records, supply-chain updates, and customer verification together in one place.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
          {[
            {
              title: 'Record the origin',
              description: 'Capture apiary, harvest, and batch details where the honey journey begins.',
              icon: Layers,
            },
            {
              title: 'Track each handoff',
              description: 'Keep processing and distribution milestones connected to the same batch.',
              icon: Lock,
            },
            {
              title: 'Share verifiable proof',
              description: 'Let customers scan a jar QR code or enter a batch ID to check its provenance.',
              icon: QrCode,
            },
          ].map((feature) => (
            <article
              key={feature.title}
              className="hc-surface p-6 sm:p-7 space-y-4 transition-transform duration-200 hover:-translate-y-1"
            >
              <div className="w-11 h-11 rounded-2xl bg-[#FDF9F0] border border-[#F3E2BA] text-[#B67B17] flex items-center justify-center">
                <feature.icon className="w-5 h-5" />
              </div>
              <div className="space-y-2">
                <h3 className="font-serif text-lg font-bold text-[#18241E]">{feature.title}</h3>
                <p className="text-sm text-[#5E6661] leading-relaxed">{feature.description}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* 3. HONEY CATALOG SHOWCASE */}
      <section id="collection" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-6 space-y-7">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <h2 className="font-serif text-2xl sm:text-3xl font-bold text-[#18241E]">
            Honey Catalog
          </h2>
          {user ? (
            <button
              type="button"
              onClick={() => onNavigate('customer')}
              className="inline-flex items-center space-x-1.5 text-xs font-semibold text-[#B67B17] hover:text-[#18241E] transition-colors self-start sm:self-auto cursor-pointer"
            >
              <span>Open Full Catalog</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('auth', 'login')}
              className="inline-flex items-center space-x-1.5 text-xs font-semibold text-[#B67B17] hover:text-[#18241E] transition-colors self-start sm:self-auto cursor-pointer"
            >
              <span>Sign in for full features</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Clean Variety Pill Filters */}
        {varietyOptions.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            <button
              type="button"
              onClick={() => setVarietyFilter('')}
              className={`px-4 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer border ${
                varietyFilter === ''
                  ? 'bg-[#18241E] text-white border-[#18241E]'
                  : 'bg-white text-[#5E6661] border-[#E5E3DC] hover:border-[#D19428] hover:text-[#18241E]'
              }`}
            >
              All
            </button>
            {varietyOptions.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setVarietyFilter(v)}
                className={`px-4 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer border ${
                  varietyFilter === v
                    ? 'bg-[#18241E] text-white border-[#18241E]'
                    : 'bg-white text-[#5E6661] border-[#E5E3DC] hover:border-[#D19428] hover:text-[#18241E]'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
        )}

        {loadingCatalog ? (
          <div className="py-12 flex flex-col items-center justify-center space-y-2.5 text-xs text-[#707872]">
            <Loader2 className="w-6 h-6 text-[#D19428] animate-spin" />
            <span>Loading honey catalog...</span>
          </div>
        ) : filteredBatches.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#E5E3DC] p-10 text-center space-y-3">
            <Hexagon className="w-8 h-8 text-[#9EA49F] mx-auto" />
            <h3 className="font-serif text-lg font-bold text-[#18241E]">No Honey Batches Found</h3>
            {varietyFilter && (
              <button
                type="button"
                onClick={() => setVarietyFilter('')}
                className="hc-btn-secondary rounded-full px-5 py-2"
              >
                Show All
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredBatches.map((batch) => (
              <div
                key={batch.id}
                onClick={() => onNavigate('verify-public', batch.batch_id)}
                className="group bg-white rounded-2xl overflow-hidden border border-[#E5E3DC] hover:border-[#D19428] hover:shadow-soft transition-all duration-300 flex flex-col justify-between cursor-pointer"
              >
                <div>
                  <div className="aspect-4/3 bg-[#F3F1EC] overflow-hidden">
                    <img
                      src={getHoneyCardImage(batch.product_image_url, batch.honey_variety)}
                      alt={getDisplayProductName(batch)}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                  </div>

                  <div className="p-5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#B67B17]">
                        {batch.honey_variety}
                      </span>
                      {renderStatusPill(batch)}
                    </div>

                    <h3 className="font-serif text-lg font-bold text-[#18241E] line-clamp-1">
                      {getDisplayProductName(batch)}
                    </h3>

                    <div className="text-xs text-[#5E6661] flex items-center justify-between gap-2 pt-1">
                      <span className="inline-flex items-center space-x-1 truncate">
                        <MapPin className="w-3.5 h-3.5 text-[#707872] flex-shrink-0" />
                        <span className="truncate">
                          {batch.harvest_location || batch.apiary_location || 'Registered Apiary'}
                        </span>
                      </span>
                      <span className="font-mono text-[11px] text-[#707872] flex-shrink-0">
                        {batch.batch_id}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 4. VERIFY A HONEY BATCH */}
      <section id="verify-section" className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-[#E5E3DC] shadow-soft space-y-4">
          <div className="text-center sm:text-left">
            <h2 className="font-serif text-2xl font-bold text-[#18241E]">
              Verify a Honey Batch
            </h2>
          </div>

          <form onSubmit={handleVerifySubmit} className="space-y-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#707872] absolute left-4 top-3.5" />
                <input
                  ref={verifyInputRef}
                  type="text"
                  value={batchInput}
                  onChange={(e) => {
                    setBatchInput(e.target.value);
                    if (verifyError) setVerifyError(null);
                  }}
                  placeholder="Enter Batch ID to verify (e.g. HNY-2026-0001)"
                  aria-label="Batch ID"
                  className="w-full pl-10 pr-4 py-3 rounded-xl border border-[#D5D2C8] bg-[#FAF9F6] text-xs sm:text-sm font-mono uppercase tracking-wider text-[#18241E] focus:outline-none focus:ring-2 focus:ring-[#D19428]"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={verifying}
                  className="hc-btn-primary rounded-xl px-6 py-3 text-xs sm:text-sm flex-1 sm:flex-none whitespace-nowrap"
                >
                  {verifying ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-[#E2AB46]" />
                      <span>Checking</span>
                    </>
                  ) : (
                    <span>Verify</span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="hc-btn-secondary rounded-xl px-5 py-3 text-xs sm:text-sm whitespace-nowrap"
                  title="Scan QR Code"
                >
                  <QrCode className="w-4 h-4 text-[#B67B17]" />
                  <span>Scan QR</span>
                </button>
              </div>
            </div>

            {verifyError && (
              <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{verifyError}</span>
              </div>
            )}
          </form>
        </div>
      </section>

      {/* 5. HOW IT WORKS (BRIEF SHOWCASE) */}
      <section id="traceability" className="bg-white border-y border-[#E5E3DC] py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="font-serif text-2xl sm:text-3xl font-bold text-[#18241E] text-center mb-10">
            How It Works
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                num: '01',
                title: 'Harvest',
                desc: 'Beekeepers record harvest origin and hive details.',
                icon: Layers,
              },
              {
                num: '02',
                title: 'Record',
                desc: 'Batch hashes are secured on blockchain.',
                icon: Lock,
              },
              {
                num: '03',
                title: 'Verify',
                desc: 'Scan the jar QR code to inspect full provenance.',
                icon: QrCode,
              },
            ].map((step) => (
              <div
                key={step.title}
                className="bg-[#FAF9F6] rounded-2xl p-6 border border-[#E5E3DC] text-center space-y-2.5"
              >
                <div className="w-10 h-10 rounded-xl bg-[#FDF9F0] border border-[#F3E2BA] text-[#B67B17] flex items-center justify-center mx-auto">
                  <step.icon className="w-5 h-5" />
                </div>
                <div className="text-[11px] font-mono font-bold text-[#B67B17]">{step.num}</div>
                <h3 className="font-serif text-lg font-bold text-[#18241E]">{step.title}</h3>
                <p className="text-xs sm:text-sm text-[#5E6661]">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6. ABOUT SHOWCASE */}
      <section id="about" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-4">
            <h2 className="font-serif text-2xl sm:text-3xl font-bold text-[#18241E] leading-tight">
              Bringing Transparency to Honey.
            </h2>
            <p className="text-sm sm:text-base text-[#5E6661] leading-relaxed">
              Sign in to explore full harvest records, manage apiaries, monitor smart hives, and download lab reports.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  if (!user) {
                    onNavigate('auth', 'register');
                  } else if (['beekeeper', 'processor', 'distributor', 'admin'].includes(user.role)) {
                    onNavigate(user.role);
                  } else {
                    onNavigate('customer');
                  }
                }}
                className="hc-btn-primary rounded-full px-6 py-2.5 text-xs"
              >
                {!user
                  ? 'Create Free Account'
                  : ['beekeeper', 'processor', 'distributor', 'admin'].includes(user.role)
                  ? 'Open Dashboard'
                  : 'Open Full Catalog'}
              </button>
              {!user && (
                <button
                  type="button"
                  onClick={() => onNavigate('auth', 'login')}
                  className="hc-btn-secondary rounded-full px-6 py-2.5 text-xs"
                >
                  Sign In
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="rounded-2xl overflow-hidden border border-[#E5E3DC] aspect-4/3 bg-white">
              <img
                src={aboutBeekeepingImg}
                alt="Beekeeper inspecting a wooden beehive frame with honeycomb"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* QR SCANNER MODAL */}
      {scannerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-[#E5E3DC]">
            <div className="flex items-center justify-between pb-3 border-b border-[#F3F1EC]">
              <div className="flex items-center space-x-2 text-[#18241E]">
                <Camera className="w-5 h-5 text-[#B67B17]" />
                <h3 className="font-serif text-lg font-bold">Scan Honey Batch QR Code</h3>
              </div>
              <button
                type="button"
                onClick={() => setScannerOpen(false)}
                className="p-1 text-[#707872] hover:text-[#18241E] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-2xl overflow-hidden bg-[#18241E] aspect-video flex items-center justify-center relative">
              <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
            </div>

            {scannerStatus && <p className="text-xs text-[#5E6661] text-center">{scannerStatus}</p>}

            {scannerError && (
              <div className="p-3 rounded-xl bg-[#FDF9F0] border border-[#F3E2BA] text-[#754D0D] text-xs flex items-start space-x-2">
                <AlertCircle className="w-4 h-4 text-[#B67B17] flex-shrink-0 mt-0.5" />
                <span>{scannerError}</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => setScannerOpen(false)}
              className="hc-btn-primary w-full py-2.5"
            >
              Close Scanner
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
