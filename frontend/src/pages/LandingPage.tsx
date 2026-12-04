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
  MapPin,
  Clock,
  AlertTriangle,
  Heart,
  Hexagon,
} from 'lucide-react';
import { batchApi, reportApi } from '../api/client';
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
  return url;
}

export const LandingPage: React.FC<LandingPageProps> = ({ onNavigate, scannerTrigger = 0 }) => {
  const { user } = useAuth();

  // Live Honey Collection state (real database records)
  const [batches, setBatches] = useState<HoneyBatch[]>([]);
  const [publicStats, setPublicStats] = useState<any>(null);
  const [loadingCollection, setLoadingCollection] = useState<boolean>(true);
  const [collectionError, setCollectionError] = useState<string | null>(null);

  // View Mode + Filter Bar state
  const [viewMode, setViewMode] = useState<'product' | 'type'>('product');
  const [varietyFilter, setVarietyFilter] = useState<string>('');
  const [originFilter, setOriginFilter] = useState<string>('');
  const [harvestDateFilter, setHarvestDateFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [sortBy, setSortBy] = useState<'date_desc' | 'date_asc' | 'name_asc'>('date_desc');

  // Favorites state (persisted for logged-in users)
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [favPrompt, setFavPrompt] = useState<string | null>(null);

  // Quick Batch Verification state
  const [batchInput, setBatchInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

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
    setLoadingCollection(true);
    batchApi
      .getBatches({ public_only: true, sort_by: 'harvest_date_desc' })
      .then((data) => {
        if (active) {
          setBatches(Array.isArray(data) ? data : []);
          setCollectionError(null);
        }
      })
      .catch(() => {
        if (active) {
          setCollectionError('Unable to retrieve public honey batches right now.');
          setBatches([]);
        }
      })
      .finally(() => {
        if (active) setLoadingCollection(false);
      });
    reportApi.getPublicStats().then((s) => {
      if (active) setPublicStats(s);
    }).catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setFavoriteIds([]);
      return;
    }
    batchApi
      .getFavorites()
      .then((res) => setFavoriteIds(res.batch_ids || []))
      .catch(() => setFavoriteIds([]));
  }, [user]);

  const handleToggleFavorite = async (batchId: string) => {
    if (!user) {
      setFavPrompt('Sign in to bookmark batches in your Favourites list.');
      setTimeout(() => setFavPrompt(null), 4000);
      return;
    }
    try {
      const res = await batchApi.toggleFavorite(batchId);
      setFavoriteIds(res.batch_ids || []);
    } catch {
      // ignore
    }
  };

  // Derive filter dropdown options from actual DB records
  const varietyOptions = useMemo(() => {
    const s = new Set<string>();
    batches.forEach((b) => {
      if (b.honey_variety) s.add(b.honey_variety);
    });
    return Array.from(s).sort();
  }, [batches]);

  const originOptions = useMemo(() => {
    const s = new Set<string>();
    batches.forEach((b) => {
      const loc = b.harvest_location || b.apiary_location;
      if (loc) s.add(loc);
    });
    return Array.from(s).sort();
  }, [batches]);

  const harvestMonthOptions = useMemo(() => {
    const s = new Set<string>();
    batches.forEach((b) => {
      if (b.harvest_date) s.add(b.harvest_date.slice(0, 7));
    });
    return Array.from(s).sort().reverse();
  }, [batches]);

  const isBatchConfirmed = (b: HoneyBatch) =>
    Boolean(b.is_blockchain_registered && b.blockchain_status === 'Confirmed');

  // Filtered + sorted collection
  const filteredBatches = useMemo(() => {
    const list = batches.filter((b) => {
      if (varietyFilter && b.honey_variety !== varietyFilter) return false;
      const loc = b.harvest_location || b.apiary_location || '';
      if (originFilter && loc !== originFilter) return false;
      if (harvestDateFilter && !(b.harvest_date || '').startsWith(harvestDateFilter)) return false;
      if (statusFilter === 'confirmed' && !isBatchConfirmed(b)) return false;
      if (statusFilter === 'pending' && (isBatchConfirmed(b) || b.blockchain_status === 'Failed')) return false;
      if (statusFilter === 'failed' && b.blockchain_status !== 'Failed') return false;
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'date_asc') {
        return (a.harvest_date || '').localeCompare(b.harvest_date || '');
      }
      if (sortBy === 'name_asc') {
        return (a.product_name || '').localeCompare(b.product_name || '');
      }
      return (b.harvest_date || '').localeCompare(a.harvest_date || '');
    });
  }, [batches, varietyFilter, originFilter, harvestDateFilter, statusFilter, sortBy]);

  // Grouped Honey Types for "Honey Type View"
  const groupedTypes = useMemo(() => {
    const map = new Map<string, { variety: string; count: number; sample: HoneyBatch }>();
    filteredBatches.forEach((b) => {
      const key = b.honey_variety || 'Artisan Honey';
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(key, { variety: key, count: 1, sample: b });
      }
    });
    return Array.from(map.values());
  }, [filteredBatches]);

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
        const BarcodeDetectorCtor = (window as any).BarcodeDetector;
        if (!BarcodeDetectorCtor) {
          setScannerStatus('Camera active. Type the Batch ID printed on the jar if automatic QR detection is unsupported.');
          return;
        }
        const detector = new BarcodeDetectorCtor({ formats: ['qr_code'] });
        setScannerStatus('Point camera at a Honey Chain QR code...');
        const scanFrame = async () => {
          if (cancelled || !videoRef.current) return;
          try {
            const barcodes = await detector.detect(videoRef.current);
            if (barcodes?.length > 0) {
              const raw = String(barcodes[0].rawValue || '').trim();
              const extractedId = raw.includes('/verify/')
                ? raw.split('/verify/').pop()?.split(/[?#]/)[0] || raw
                : raw;
              if (extractedId) {
                stopCamera();
                setScannerOpen(false);
                onNavigate('verify-public', extractedId.trim().toUpperCase());
                return;
              }
            }
          } catch {
            // keep scanning
          }
          timerId = window.setTimeout(scanFrame, 400);
        };
        timerId = window.setTimeout(scanFrame, 500);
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
      setVerifyError(err?.message || `Batch ID "${cleaned}" was not found in the registry.`);
    } finally {
      setVerifying(false);
    }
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

  const resetFilters = () => {
    setVarietyFilter('');
    setOriginFilter('');
    setHarvestDateFilter('');
    setStatusFilter('');
    setSortBy('date_desc');
  };

  return (
    <div className="bg-[#FAF9F6] text-[#18241E]">
      {/* 1. CLEAN MINIMAL HERO */}
      <section className="bg-white border-b border-[#E5E3DC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-18">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-5 text-center lg:text-left">
              <h1 className="font-serif text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-[#18241E] leading-[1.08]">
                Every Drop Has a <span className="text-[#B67B17]">Story.</span>
              </h1>

              <p className="text-base sm:text-lg text-[#5E6661] leading-relaxed max-w-lg mx-auto lg:mx-0">
                Pure single-origin honey, verified from hive to jar.
              </p>

              <div className="flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => document.getElementById('collection')?.scrollIntoView({ behavior: 'smooth' })}
                  className="hc-btn-primary w-full sm:w-auto px-7 py-3 rounded-full text-xs sm:text-sm"
                >
                  <span>Explore Honey</span>
                  <ArrowRight className="w-4 h-4 text-[#E2AB46]" />
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('verify-public', batches[0]?.batch_id || 'HNY-2026-0001')}
                  className="hc-btn-secondary w-full sm:w-auto px-7 py-3 rounded-full text-xs sm:text-sm"
                >
                  <ShieldCheck className="w-4 h-4 text-[#B67B17]" />
                  <span>Verify Batch</span>
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="rounded-3xl overflow-hidden border border-[#E5E3DC] bg-[#FAF9F6] shadow-soft aspect-[4/3]">
                <img
                  src={heroHoneyImg}
                  alt="Pure raw golden honey jar with organic honeycomb"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. QUICK VERIFY BAR */}
      <section id="verify-section" className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-12">
        <div className="bg-white rounded-2xl p-5 sm:p-6 border border-[#E5E3DC] shadow-soft space-y-3">
          <form onSubmit={handleVerifySubmit} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#707872] absolute left-4 top-3.5" />
              <input
                type="text"
                value={batchInput}
                onChange={(e) => {
                  setBatchInput(e.target.value);
                  if (verifyError) setVerifyError(null);
                }}
                placeholder="Enter Batch ID to verify (e.g. HNY-2026-0001)"
                aria-label="Batch ID"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#D5D2C8] bg-[#FAF9F6] text-xs sm:text-sm font-mono uppercase tracking-wider text-[#18241E] focus:outline-none focus:ring-2 focus:ring-[#D19428]"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={verifying}
                className="hc-btn-primary rounded-xl px-6 py-2.5 text-xs sm:text-sm flex-1 sm:flex-none whitespace-nowrap"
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
                className="hc-btn-secondary rounded-xl px-4 py-2.5 text-xs sm:text-sm whitespace-nowrap"
                title="Scan QR Code"
              >
                <QrCode className="w-4 h-4 text-[#B67B17]" />
                <span>Scan QR</span>
              </button>
            </div>
          </form>

          {verifyError && (
            <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{verifyError}</span>
            </div>
          )}
        </div>
      </section>

      {/* 3. OUR HONEY COLLECTION */}
      <section id="collection" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <h2 className="font-serif text-2xl sm:text-3xl font-bold text-[#18241E]">
            Our Honey
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('customer')}
            className="inline-flex items-center space-x-1.5 text-xs font-semibold text-[#B67B17] hover:text-[#18241E] transition-colors self-start sm:self-auto cursor-pointer"
          >
            <span>Browse Full Catalog</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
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

        {/* Guest Favourite Prompt */}
        {favPrompt && (
          <div className="p-3 rounded-xl bg-white border border-[#E5E3DC] text-xs text-[#18241E] flex items-center justify-between gap-3">
            <span>{favPrompt}</span>
            <button
              onClick={() => onNavigate('auth', 'login')}
              className="hc-btn-primary px-3.5 py-1.5"
            >
              Sign In
            </button>
          </div>
        )}

        {/* Collection Grid */}
        {loadingCollection ? (
          <div className="py-16 flex flex-col items-center justify-center space-y-2.5 text-xs text-[#707872]">
            <Loader2 className="w-6 h-6 text-[#D19428] animate-spin" />
            <span>Loading honey...</span>
          </div>
        ) : collectionError ? (
          <div className="bg-white rounded-2xl border border-[#E5E3DC] p-8 text-center text-xs text-[#5E6661]">
            {collectionError}
          </div>
        ) : filteredBatches.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#E5E3DC] p-12 text-center space-y-3">
            <Hexagon className="w-8 h-8 text-[#9EA49F] mx-auto" />
            <h3 className="font-serif text-lg font-bold text-[#18241E]">No Honey Found</h3>
            {varietyFilter && (
              <button
                onClick={resetFilters}
                className="hc-btn-secondary rounded-full px-5 py-2"
              >
                Show All
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredBatches.map((batch) => {
              const isFav = favoriteIds.includes(batch.batch_id);
              return (
                <div
                  key={batch.id}
                  onClick={() => onNavigate('verify-public', batch.batch_id)}
                  className="group bg-white rounded-2xl overflow-hidden border border-[#E5E3DC] hover:border-[#D19428] hover:shadow-soft transition-all duration-300 flex flex-col justify-between cursor-pointer"
                >
                  <div>
                    <div className="relative aspect-4/3 bg-[#F3F1EC] overflow-hidden">
                      <img
                        src={getHoneyCardImage(batch.product_image_url, batch.honey_variety)}
                        alt={batch.product_name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleFavorite(batch.batch_id);
                        }}
                        aria-label={`Bookmark ${batch.product_name}`}
                        className="absolute top-3 right-3 p-2 rounded-full bg-white/95 text-[#18241E] hover:text-[#B67B17] shadow-xs transition-colors cursor-pointer"
                      >
                        <Heart className={`w-4 h-4 ${isFav ? 'text-[#D19428] fill-[#D19428]' : ''}`} />
                      </button>
                    </div>

                    <div className="p-5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#B67B17]">
                          {batch.honey_variety}
                        </span>
                        {renderStatusPill(batch)}
                      </div>

                      <h3 className="font-serif text-lg font-bold text-[#18241E] line-clamp-1">
                        {batch.product_name}
                      </h3>

                      <div className="text-xs text-[#5E6661] flex items-center justify-between gap-2 pt-1">
                        <span className="inline-flex items-center space-x-1 truncate">
                          <MapPin className="w-3.5 h-3.5 text-[#707872] flex-shrink-0" />
                          <span className="truncate">{batch.harvest_location || batch.apiary_location || 'Registered Apiary'}</span>
                        </span>
                        <span className="font-mono text-[11px] text-[#707872] flex-shrink-0">
                          {batch.batch_id}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. HOW IT WORKS (3 SIMPLE STEPS) */}
      <section id="traceability" className="bg-white border-y border-[#E5E3DC] py-14 sm:py-16">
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
                desc: 'Scan the jar QR code to view its full journey.',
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
                <h3 className="font-serif text-lg font-bold text-[#18241E]">
                  {step.title}
                </h3>
                <p className="text-xs sm:text-sm text-[#5E6661]">
                  {step.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 5. ABOUT + LIVE NUMBERS */}
      <section id="about" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16 space-y-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-4">
            <h2 className="font-serif text-2xl sm:text-3xl font-bold text-[#18241E] leading-tight">
              Bringing Transparency to Honey.
            </h2>
            <p className="text-sm sm:text-base text-[#5E6661] leading-relaxed">
              Honey Chain connects ethical beekeepers and consumers with clear, verifiable harvest records.
            </p>
            <div className="pt-1">
              <button
                type="button"
                onClick={() => {
                  if (!user) {
                    onNavigate('auth', 'register');
                  } else if (['beekeeper', 'processor', 'distributor', 'admin'].includes(user.role)) {
                    onNavigate(user.role);
                  } else {
                    onNavigate('profile');
                  }
                }}
                className="hc-btn-secondary rounded-full px-6 py-2.5 text-xs"
              >
                {!user
                  ? 'Join as Beekeeper'
                  : ['beekeeper', 'processor', 'distributor', 'admin'].includes(user.role)
                  ? 'Open Dashboard'
                  : 'View My Profile'}
              </button>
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

        {publicStats && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4">
            {[
              { label: 'Batches', val: String(publicStats.total_batches) },
              { label: 'On-Chain', val: String(publicStats.confirmed_blockchain_records) },
              { label: 'Apiaries', val: String(publicStats.total_apiaries) },
              { label: 'Harvested', val: `${publicStats.total_production_kg} kg` },
            ].map((item) => (
              <div key={item.label} className="bg-white p-4 rounded-2xl border border-[#E5E3DC] text-center">
                <div className="font-serif text-xl font-bold text-[#18241E]">{item.val}</div>
                <div className="text-xs text-[#5E6661] mt-0.5">{item.label}</div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* QR SCANNER MODAL */}
      {scannerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-sage-200">
            <div className="flex items-center justify-between pb-3 border-b border-cream-200">
              <div className="flex items-center space-x-2 text-[#18241E]">
                <Camera className="w-5 h-5 text-[#B67B17]" />
                <h3 className="font-serif text-lg font-bold">Scan Honey Batch QR Code</h3>
              </div>
              <button
                type="button"
                onClick={() => setScannerOpen(false)}
                className="p-1 text-sage-500 hover:text-[#18241E] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-2xl overflow-hidden bg-charcoal-900 aspect-video flex items-center justify-center relative">
              <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
            </div>

            {scannerStatus && <p className="text-xs text-charcoal-700 text-center">{scannerStatus}</p>}

            {scannerError && (
              <div className="p-3 rounded-xl bg-[#FDF9F0] border border-[#F3E2BA] text-[#754D0D] text-xs flex items-start space-x-2">
                <AlertCircle className="w-4 h-4 text-[#B67B17] flex-shrink-0 mt-0.5" />
                <span>{scannerError}</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => setScannerOpen(false)}
              className="w-full py-2.5 rounded-xl bg-[#18241E] text-white font-semibold text-xs hover:bg-[#23342B] cursor-pointer"
            >
              Close Scanner
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
