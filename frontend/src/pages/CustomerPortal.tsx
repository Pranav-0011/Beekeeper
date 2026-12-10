import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  ShieldCheck,
  Heart,
  ExternalLink,
  AlertTriangle,
  X,
  CheckCircle2,
  MapPin,
  Calendar,
  User as UserIcon,
  Clock,
  ArrowUpDown,
  Hexagon,
} from 'lucide-react';
import { batchApi, getBackendResourceUrl, notifApi } from '../api/client';
import { HoneyBatch } from '../types';

interface CustomerPortalProps {
  onNavigate: (view: string, param?: string) => void;
  initialVariety?: string;
}

export const CustomerPortal: React.FC<CustomerPortalProps> = ({ onNavigate, initialVariety = '' }) => {
  const [batches, setBatches] = useState<HoneyBatch[]>([]);
  const [allCatalogBatches, setAllCatalogBatches] = useState<HoneyBatch[]>([]);
  const [search, setSearch] = useState('');
  const [varietyFilter, setVarietyFilter] = useState(initialVariety);
  const [locationFilter, setLocationFilter] = useState('');
  const [sortBy, setSortBy] = useState<'harvest_date_desc' | 'harvest_date_asc'>('harvest_date_desc');
  const [isLoading, setIsLoading] = useState(true);
  const [favorites, setFavorites] = useState<string[]>([]);

  // Suspicious report modal
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportedBatchId, setReportedBatchId] = useState('');
  const [reportForm, setReportForm] = useState({
    reporter_name: '',
    reporter_email: '',
    reason: 'Suspicious packaging or missing QR seal',
    details: '',
  });
  const [reportSuccess, setReportSuccess] = useState(false);

  const loadBatches = async () => {
    setIsLoading(true);
    try {
      const data = await batchApi.getBatches({
        public_only: true,
        search: search || undefined,
        variety: varietyFilter || undefined,
        location: locationFilter || undefined,
        sort_by: sortBy,
      });
      setBatches(data);
      if (!search && !varietyFilter && !locationFilter) {
        setAllCatalogBatches(data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    setVarietyFilter(initialVariety || '');
  }, [initialVariety]);

  useEffect(() => {
    loadBatches();
  }, [search, varietyFilter, locationFilter, sortBy]);

  const varietyOptions = useMemo(() => {
    const vals = new Set<string>([
      'Forest',
      'Acacia',
      'Wildflower',
      'Eucalyptus',
      'Multifloral',
      'Wild Mountain Acacia',
      'Black Forest Blossom',
      'Alpine Heather',
      'Mountain Clover & Thyme',
    ]);
    allCatalogBatches.forEach((b) => {
      if (b.honey_variety) vals.add(b.honey_variety);
    });
    return Array.from(vals);
  }, [allCatalogBatches]);

  const locationOptions = useMemo(() => {
    const locs = new Set<string>();
    allCatalogBatches.forEach((b) => {
      const loc = b.harvest_location || b.apiary_location;
      if (loc) locs.add(loc);
    });
    return Array.from(locs);
  }, [allCatalogBatches]);

  const toggleFavorite = (batchId: string) => {
    if (favorites.includes(batchId)) {
      setFavorites(favorites.filter((id) => id !== batchId));
    } else {
      setFavorites([...favorites, batchId]);
    }
  };

  const handleReport = async (e: React.FormEvent) => {
    e.preventDefault();
    await notifApi.reportSuspicious({
      batch_id: reportedBatchId,
      ...reportForm,
    });
    setReportSuccess(true);
    setTimeout(() => {
      setReportSuccess(false);
      setReportModalOpen(false);
    }, 2500);
  };

  const renderVerificationBadge = (b: HoneyBatch) => {
    const confirmed = Boolean(b.is_blockchain_registered && b.blockchain_status === 'Confirmed');
    if (confirmed) {
      return (
        <span className="font-semibold text-[#065F46] bg-[#ECFDF5] border border-[#A7F3D0] px-2.5 py-0.5 rounded-full text-[11px] inline-flex items-center space-x-1">
          <ShieldCheck className="w-3.5 h-3.5 text-[#059669]" />
          <span>Verified</span>
        </span>
      );
    }
    if (b.blockchain_status === 'Failed') {
      return (
        <span className="font-semibold text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] px-2.5 py-0.5 rounded-full text-[11px] inline-flex items-center space-x-1">
          <AlertTriangle className="w-3.5 h-3.5" />
          <span>Failed</span>
        </span>
      );
    }
    return (
      <span className="font-semibold text-[#936110] bg-[#FDF9F0] border border-[#F3E2BA] px-2.5 py-0.5 rounded-full text-[11px] inline-flex items-center space-x-1">
        <Clock className="w-3.5 h-3.5" />
        <span>Pending</span>
      </span>
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#E5E3DC]">
        <div>
          <h1 className="font-serif text-3xl font-bold text-[#18241E]">
            Honey Catalog
          </h1>
        </div>
        <div className="text-xs font-medium text-[#5E6661]">
          {batches.length} {batches.length === 1 ? 'Batch' : 'Batches'}
        </div>
      </div>

      {/* SEARCH, FILTER & SORT CONTROLS */}
      <div className="bg-white p-4 rounded-3xl border border-sage-200 shadow-soft grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-4 relative">
          <Search className="w-4 h-4 text-sage-500 absolute left-3.5 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Batch ID (e.g. HNY-2026-0001)..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-sage-300 text-xs focus:ring-2 focus:ring-honey-500 focus:outline-none"
          />
        </div>

        <div className="md:col-span-3">
          <select
            value={varietyFilter}
            onChange={(e) => setVarietyFilter(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-sage-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-honey-500"
          >
            <option value="">All Honey Types</option>
            {varietyOptions.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-3">
          <select
            value={locationFilter}
            onChange={(e) => setLocationFilter(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-sage-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-honey-500"
          >
            <option value="">All Harvest Locations</option>
            {locationOptions.map((loc) => (
              <option key={loc} value={loc}>
                {loc}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2 relative flex items-center">
          <ArrowUpDown className="w-3.5 h-3.5 text-sage-500 absolute left-3 pointer-events-none" />
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'harvest_date_desc' | 'harvest_date_asc')}
            className="w-full pl-8 pr-3 py-2.5 rounded-xl border border-sage-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-honey-500"
          >
            <option value="harvest_date_desc">Harvest: Newest</option>
            <option value="harvest_date_asc">Harvest: Oldest</option>
          </select>
        </div>
      </div>

      {/* BATCHES CATALOG GRID */}
      {isLoading ? (
        <div className="py-16 flex flex-col items-center justify-center space-y-3 text-xs text-sage-600">
          <Hexagon className="w-8 h-8 text-honey-500 animate-spin" />
          <span>Loading public honey catalog...</span>
        </div>
      ) : batches.length === 0 ? (
        <div className="bg-white rounded-3xl border border-sage-200 p-12 text-center space-y-3">
          <Hexagon className="w-10 h-10 text-sage-400 mx-auto" />
          <h3 className="font-serif text-lg font-bold text-forest-900">No Matching Public Batches</h3>
          <p className="text-xs text-sage-600 max-w-md mx-auto">
            No publicly listed batches matched your filters. Adjust search terms or reset filters to browse available harvests.
          </p>
          {(search || varietyFilter || locationFilter) && (
            <button
              onClick={() => {
                setSearch('');
                setVarietyFilter('');
                setLocationFilter('');
              }}
              className="px-4 py-2 rounded-xl bg-forest-900 text-cream-100 text-xs font-semibold hover:bg-forest-800"
            >
              Reset All Filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {batches.map((b) => (
            <div
              key={b.id}
              className="bg-white rounded-2xl overflow-hidden border border-[#E5E3DC] hover:border-[#D19428] hover:shadow-soft transition-all duration-300 flex flex-col justify-between"
            >
              <div>
                <div className="relative aspect-4/3 bg-[#F3F1EC]">
                  <img
                    src={getBackendResourceUrl(
                      b.product_image_url ||
                      'https://images.unsplash.com/photo-1587049352846-4a222e784d38?auto=format&fit=crop&w=800&q=80'
                    )}
                    alt={b.product_name}
                    className="w-full h-full object-cover"
                  />
                  <button
                    onClick={() => toggleFavorite(b.batch_id)}
                    className="absolute top-3 right-3 p-2 rounded-full bg-white/95 text-[#18241E] hover:text-[#B67B17] transition-colors shadow-xs"
                    title="Bookmark favorite"
                  >
                    <Heart
                      className={`w-4 h-4 ${
                        favorites.includes(b.batch_id) ? 'text-[#D19428] fill-[#D19428]' : ''
                      }`}
                    />
                  </button>
                </div>

                <div className="p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#B67B17]">
                      {b.honey_variety}
                    </span>
                    {renderVerificationBadge(b)}
                  </div>

                  <h3 className="font-serif font-bold text-lg text-[#18241E] line-clamp-1">
                    {b.product_name}
                  </h3>

                  <div className="space-y-1.5 text-xs text-[#5E6661]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center space-x-1 truncate">
                        <UserIcon className="w-3.5 h-3.5 flex-shrink-0" />
                        <span className="truncate">{b.beekeeper_name || 'Verified Beekeeper'}</span>
                      </span>
                      <span className="font-mono text-[11px] text-[#707872]">{b.batch_id}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center space-x-1 truncate">
                        <MapPin className="w-3.5 h-3.5 flex-shrink-0" />
                        <span className="truncate">
                          {b.harvest_location || b.apiary_location || 'Registered Apiary'}
                        </span>
                      </span>
                      <span className="font-mono text-[11px]">{b.harvest_date}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="px-5 pb-5 pt-0 space-y-2">
                <button
                  onClick={() => onNavigate('verify-public', b.batch_id)}
                  className="hc-btn-primary w-full py-2.5"
                >
                  <span>View Details</span>
                  <ExternalLink className="w-3.5 h-3.5 text-[#E2AB46]" />
                </button>

                <button
                  onClick={() => {
                    setReportedBatchId(b.batch_id);
                    setReportModalOpen(true);
                  }}
                  className="w-full py-1 rounded-lg text-center text-[11px] font-medium text-[#707872] hover:text-[#991B1B] transition-colors"
                >
                  Report issue
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* MODAL: REPORT SUSPICIOUS BATCH */}
      {reportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-charcoal-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-sage-200">
            <div className="flex items-center justify-between pb-3 border-b border-cream-200">
              <div className="flex items-center space-x-2 text-[#9F2D20] font-bold">
                <AlertTriangle className="w-5 h-5" />
                <h3 className="font-serif text-lg font-bold">Report Counterfeit Product</h3>
              </div>
              <button onClick={() => setReportModalOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>

            {reportSuccess ? (
              <div className="p-4 bg-[#ECFDF5] rounded-2xl text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-[#315D45] mx-auto" />
                <h4 className="font-bold text-[#18241E] text-sm">Report Submitted</h4>
                <p className="text-xs text-[#18241E]">
                  Thank you for protecting biological integrity. Our compliance inspectors have received your claim.
                </p>
              </div>
            ) : (
              <form onSubmit={handleReport} className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold mb-1">Batch ID</label>
                  <input
                    type="text"
                    disabled
                    value={reportedBatchId}
                    className="w-full px-3 py-2 rounded-xl border border-sage-300 bg-cream-100 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Your Full Name</label>
                  <input
                    type="text"
                    required
                    value={reportForm.reporter_name}
                    onChange={(e) => setReportForm({ ...reportForm, reporter_name: e.target.value })}
                    placeholder="e.g. Sophia Reynolds"
                    className="w-full px-3 py-2 rounded-xl border border-sage-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Your Email</label>
                  <input
                    type="email"
                    required
                    value={reportForm.reporter_email}
                    onChange={(e) => setReportForm({ ...reportForm, reporter_email: e.target.value })}
                    placeholder="sophia@example.com"
                    className="w-full px-3 py-2 rounded-xl border border-sage-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Reason for Suspicion</label>
                  <select
                    value={reportForm.reason}
                    onChange={(e) => setReportForm({ ...reportForm, reason: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-sage-300 bg-white"
                  >
                    <option value="Broken tamper-evident seal">Broken tamper-evident seal</option>
                    <option value="QR code does not scan">QR code does not scan</option>
                    <option value="Unusual taste or synthetic crystallization">Unusual taste or synthetic crystallization</option>
                    <option value="Label mismatch vs physical jar">Label mismatch vs physical jar</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Detailed Observations</label>
                  <textarea
                    rows={3}
                    required
                    value={reportForm.details}
                    onChange={(e) => setReportForm({ ...reportForm, details: e.target.value })}
                    placeholder="Describe where the product was purchased and any discrepancies..."
                    className="w-full px-3 py-2 rounded-xl border border-sage-300"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-red-700 text-white font-bold hover:bg-red-800 transition-colors"
                >
                  Submit Investigation Request
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
