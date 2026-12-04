import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  LayoutDashboard,
  PlusCircle,
  Package,
  History,
  QrCode,
  User as UserIcon,
  LogOut,
  Hexagon,
  MapPin,
  Plus,
  Calendar,
  CheckCircle2,
  ShieldCheck,
  Edit3,
  Eye,
  Lock,
  Search,
  AlertCircle,
  RefreshCw,
  X,
  Menu,
  Sparkles,
  Clock,
} from 'lucide-react';
import { beekeepingApi, batchApi } from '../api/client';
import { Apiary, Beehive, HoneyBatch } from '../types';
import { QRModal } from '../components/QRModal';
import { HoneyBatchForm } from '../components/HoneyBatchForm';
import { BatchDetailsView } from '../components/BatchDetailsView';
import { ProfilePage } from './ProfilePage';

interface BeekeeperDashboardProps {
  onNavigate: (view: string, param?: string) => void;
}

type SidebarTab =
  | 'dashboard'
  | 'add-batch'
  | 'edit-batch'
  | 'batch-details'
  | 'my-batches'
  | 'harvest-history'
  | 'qr-codes'
  | 'profile';

export const BeekeeperDashboard: React.FC<BeekeeperDashboardProps> = ({ onNavigate }) => {
  const { user, logout } = useAuth();

  const [activeTab, setActiveTab] = useState<SidebarTab>('dashboard');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // Database state scoped strictly to logged-in beekeeper
  const [apiaries, setApiaries] = useState<Apiary[]>([]);
  const [hives, setHives] = useState<Beehive[]>([]);
  const [batches, setBatches] = useState<HoneyBatch[]>([]);
  const [calendar, setCalendar] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Active batch for Details / Edit page
  const [selectedBatch, setSelectedBatch] = useState<HoneyBatch | null>(null);

  // UI feedback
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  // Filters on My Batches
  const [batchSearch, setBatchSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('ALL');

  // Modals
  const [qrBatch, setQrBatch] = useState<HoneyBatch | null>(null);
  const [apiaryModalOpen, setApiaryModalOpen] = useState(false);
  const [hiveModalOpen, setHiveModalOpen] = useState(false);
  const [inspectionModalOpen, setInspectionModalOpen] = useState(false);
  const [inspectionsListModal, setInspectionsListModal] = useState<{ hive: Beehive; items: any[] } | null>(null);
  const [partners, setPartners] = useState<{ processors: any[]; distributors: any[] }>({ processors: [], distributors: [] });
  const [assignModalBatch, setAssignModalBatch] = useState<HoneyBatch | null>(null);
  const [assignForm, setAssignForm] = useState<{ processor_id: string; distributor_id: string }>({ processor_id: '', distributor_id: '' });

  // Apiary / Hive / Inspection Forms
  const [newApiary, setNewApiary] = useState({
    name: '',
    location_name: '',
    latitude: 14.6195,
    longitude: 74.8354,
    flora_type: 'Wild Acacia & Forest Blossom',
    bee_species: 'Apis cerana indica',
    photo_url: '',
  });

  const [newHive, setNewHive] = useState({
    hive_code: '',
    apiary_id: 0,
    hive_type: 'Langstroth 10-Frame',
    queen_status: 'Marked - Vigorous',
    colony_strength: 'Strong',
    health_status: 'Healthy',
  });

  const [newInspection, setNewInspection] = useState({
    beehive_id: 0,
    inspection_date: new Date().toISOString().split('T')[0],
    inspector_name: user?.full_name || '',
    queen_seen: true,
    brood_pattern: 'Solid & Compact',
    honey_stores_kg: 12.0,
    pollen_stores_level: 'Abundant',
    pests_diseases: 'None observed',
    temper: 'Calm',
    notes: '',
  });

  useEffect(() => {
    if (user) {
      setNewInspection((prev) => ({ ...prev, inspector_name: user.full_name || '' }));
    }
  }, [user]);

  const showNotice = (msg: string) => {
    setBannerError(null);
    setBannerSuccess(msg);
    setTimeout(() => setBannerSuccess(null), 6000);
  };

  const showError = (msg: string) => {
    setBannerSuccess(null);
    setBannerError(msg);
  };

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [ap, h, b, cal, partnerList] = await Promise.all([
        beekeepingApi.getApiaries(),
        beekeepingApi.getHives(),
        batchApi.getMyBatches(),
        beekeepingApi.getSeasonalCalendar(),
        batchApi.getPartners().catch(() => ({ processors: [], distributors: [] })),
      ]);
      setApiaries(ap);
      setHives(h);
      setBatches(b);
      setCalendar(cal);
      setPartners(partnerList);
      if (ap.length > 0) {
        setNewHive((prev) => ({ ...prev, apiary_id: prev.apiary_id || ap[0].id }));
      }
      if (h.length > 0) {
        setNewInspection((prev) => ({ ...prev, beehive_id: prev.beehive_id || h[0].id }));
      }
    } catch (err: any) {
      showError(err.message || 'Failed to load beekeeper data.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Live DB-derived statistics (Zero hardcoded numbers)
  const totalBatches = batches.length;
  const totalQuantityKg = Number(
    batches.reduce((sum, b) => sum + (Number(b.harvest_quantity_kg) || 0), 0).toFixed(1)
  );
  const verifiedBatchesCount = batches.filter((b) => b.is_approved_by_admin).length;
  const blockchainRegisteredCount = batches.filter((b) => b.is_blockchain_registered).length;
  const pendingBlockchainCount = batches.filter((b) => !b.is_blockchain_registered).length;

  const filteredBatches = batches.filter((b) => {
    const matchesSearch =
      !batchSearch.trim() ||
      b.batch_id.toLowerCase().includes(batchSearch.toLowerCase()) ||
      b.product_name.toLowerCase().includes(batchSearch.toLowerCase()) ||
      b.honey_variety.toLowerCase().includes(batchSearch.toLowerCase());
    const matchesStage = stageFilter === 'ALL' || b.current_stage === stageFilter;
    return matchesSearch && matchesStage;
  });

  // Callback after Add or Edit Honey Batch succeeds -> show Batch Details Page!
  const handleBatchSaved = async (savedPayload: any, isEdit: boolean) => {
    const savedObj = savedPayload.batch || savedPayload;
    await loadData();
    setSelectedBatch(savedObj);
    setActiveTab('batch-details');
    showNotice(
      isEdit
        ? `Batch ${savedObj.batch_id} updated in database (Pending Blockchain Registration).`
        : `Batch ${savedObj.batch_id} saved successfully! Ready for review or editing before blockchain registration.`
    );
  };

  const handleOpenDetails = (batch: HoneyBatch) => {
    setSelectedBatch(batch);
    setActiveTab('batch-details');
  };

  const handleOpenEdit = (batch: HoneyBatch) => {
    if (batch.is_blockchain_registered) {
      showError('Immutable batch: cannot edit after blockchain registration.');
      return;
    }
    setSelectedBatch(batch);
    setActiveTab('edit-batch');
  };

  const handleCreateApiary = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionLoading(true);
    try {
      await beekeepingApi.createApiary(newApiary);
      setApiaryModalOpen(false);
      setNewApiary({
        name: '',
        location_name: '',
        latitude: 14.6195,
        longitude: 74.8354,
        flora_type: 'Wild Acacia & Forest Blossom',
        bee_species: 'Apis cerana indica',
        photo_url: '',
      });
      await loadData();
      showNotice('New apiary registered successfully.');
    } catch (err: any) {
      showError(err.message || 'Failed to register apiary.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCreateHive = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionLoading(true);
    try {
      await beekeepingApi.createHive(newHive);
      setHiveModalOpen(false);
      await loadData();
      showNotice('Beehive added to inventory.');
    } catch (err: any) {
      showError(err.message || 'Failed to add hive.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCreateInspection = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionLoading(true);
    try {
      await beekeepingApi.recordInspection(newInspection);
      setInspectionModalOpen(false);
      await loadData();
      showNotice('Hive inspection recorded.');
    } catch (err: any) {
      showError(err.message || 'Failed to log inspection.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleViewHiveInspections = async (hive: Beehive) => {
    try {
      const items = await beekeepingApi.getInspections(hive.id);
      setInspectionsListModal({ hive, items });
    } catch (err: any) {
      showError(err.message || 'Failed to load hive inspections.');
    }
  };

  const handleSidebarLogout = () => {
    logout();
    onNavigate('landing');
  };

  const sidebarItems: { id: SidebarTab; label: string; icon: any; badge?: number }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'add-batch', label: 'Add Honey Batch', icon: PlusCircle },
    { id: 'my-batches', label: 'My Batches', icon: Package, badge: totalBatches },
    { id: 'harvest-history', label: 'Harvest History', icon: History },
    { id: 'qr-codes', label: 'QR Codes', icon: QrCode, badge: blockchainRegisteredCount },
    { id: 'profile', label: 'Profile', icon: UserIcon },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col lg:flex-row gap-8">
        {/* =====================================================================
            SIDEBAR NAVIGATION
           ===================================================================== */}
        <aside className="lg:w-64 flex-shrink-0">
          {/* Mobile Toggle Bar */}
          <div className="lg:hidden flex items-center justify-between bg-white text-[#18241E] border border-[#E5E3DC] px-4 py-3 rounded-2xl mb-4 shadow-xs">
            <div className="flex items-center space-x-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#FDF9F0] border border-[#F3E2BA] text-[#B67B17] flex items-center justify-center">
                <Hexagon className="w-4 h-4" />
              </div>
              <span className="font-serif font-bold text-sm">Beekeeper Menu</span>
            </div>
            <button
              onClick={() => setMobileSidebarOpen(!mobileSidebarOpen)}
              className="p-2 rounded-xl bg-[#FAF9F6] text-[#18241E]"
            >
              {mobileSidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>

          <div
            className={`${mobileSidebarOpen ? 'block' : 'hidden'
              } lg:block bg-white text-[#18241E] rounded-2xl p-5 shadow-soft border border-[#E5E3DC] space-y-5 lg:sticky lg:top-24`}
          >
            {/* Beekeeper Identity */}
            <div className="pb-4 border-b border-[#F3F1EC] space-y-2.5">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl overflow-hidden bg-[#FDF9F0] border border-[#F3E2BA] text-[#B67B17] flex items-center justify-center font-serif font-bold text-base flex-shrink-0">
                  {user?.avatar_url ? (
                    <img src={user.avatar_url} alt={user.full_name} className="w-full h-full object-cover" />
                  ) : (
                    user?.full_name?.charAt(0)?.toUpperCase() || 'B'
                  )}
                </div>
                <div className="min-w-0">
                  <div className="font-serif font-bold text-sm text-[#18241E] truncate">{user?.full_name || 'Beekeeper'}</div>
                  <div className="text-[11px] text-[#5E6661] truncate">
                    {user?.beekeeper_profile?.farm_name || 'Registered Apiary'}
                  </div>
                </div>
              </div>
              <div className="text-[10px] font-mono text-[#5E6661] bg-[#FAF9F6] border border-[#E5E3DC] px-2.5 py-1.5 rounded-lg flex items-center justify-between">
                <span>ID</span>
                <span className="text-[#18241E] font-bold">BK-{user?.id || 0}</span>
              </div>
            </div>

            {/* Menu Items */}
            <nav className="space-y-1">
              {sidebarItems.map((item) => {
                const isActive =
                  activeTab === item.id ||
                  ((activeTab === 'batch-details' || activeTab === 'edit-batch') && item.id === 'my-batches');
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileSidebarOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${isActive
                        ? 'bg-[#18241E] text-white font-semibold'
                        : 'text-[#5E6661] hover:bg-[#FAF9F6] hover:text-[#18241E]'
                      }`}
                  >
                    <span className="flex items-center space-x-2.5">
                      <item.icon className={`w-4 h-4 ${isActive ? 'text-[#E2AB46]' : 'text-[#707872]'}`} />
                      <span>{item.label}</span>
                    </span>
                    {typeof item.badge === 'number' && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${isActive ? 'bg-white/15 text-white' : 'bg-[#F3F1EC] text-[#5E6661]'
                          }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}

              <div className="pt-3 mt-3 border-t border-[#F3F1EC]">
                <button
                  onClick={handleSidebarLogout}
                  className="w-full flex items-center space-x-2.5 px-3 py-2.5 rounded-xl text-xs font-medium text-[#991B1B] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Logout</span>
                </button>
              </div>
            </nav>
          </div>
        </aside>

        {/* =====================================================================
            MAIN CONTENT AREA
           ===================================================================== */}
        <div className="flex-1 min-w-0 space-y-6">
          {/* Global Feedback Banners */}
          {bannerSuccess && (
            <div className="p-4 rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#18241E] text-xs flex items-center justify-between shadow-soft">
              <div className="flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 text-[#23342B] flex-shrink-0" />
                <span className="font-medium">{bannerSuccess}</span>
              </div>
              <button onClick={() => setBannerSuccess(null)} className="text-[#23342B] hover:text-[#18241E]">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {bannerError && (
            <div className="p-4 rounded-2xl bg-[#FDF2F0] border border-[#ECC3BD] text-[#7A2016] text-xs flex items-center justify-between shadow-soft">
              <div className="flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 text-[#9F2D20] flex-shrink-0" />
                <span className="font-medium">{bannerError}</span>
              </div>
              <button onClick={() => setBannerError(null)} className="text-[#9F2D20] hover:text-[#7A2016]">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* -------------------------------------------------------------------
              TAB 1: DASHBOARD OVERVIEW
             ------------------------------------------------------------------- */}
          {activeTab === 'dashboard' && (
            <div className="space-y-8">
              {/* Welcome Header + Add New Honey Batch CTA */}
              <div className="bg-white rounded-3xl p-6 sm:p-8 border border-sage-200 shadow-soft flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="inline-flex items-center space-x-1.5 text-[11px] font-bold uppercase tracking-wider text-honey-600">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Beekeeper Command Center</span>
                  </div>
                  <h1 className="font-serif text-2xl sm:text-3xl font-bold text-forest-900">
                    Welcome back, {user?.full_name || 'Beekeeper'}
                  </h1>
                  <p className="text-xs text-sage-600">
                    {user?.beekeeper_profile?.farm_name || 'Your Apiary'}
                    {user?.village_city || user?.state
                      ? ` • ${[user?.village_city, user?.state].filter(Boolean).join(', ')}`
                      : ''}
                  </p>
                </div>

                <button
                  onClick={() => setActiveTab('add-batch')}
                  className="px-5 py-3 rounded-2xl bg-forest-900 text-cream-100 font-bold text-xs hover:bg-forest-800 transition-all shadow-md flex items-center justify-center space-x-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-honey-400" />
                  <span>Add New Honey Batch</span>
                </button>
              </div>

              {/* Dynamic Database Metric Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                <div className="bg-white rounded-3xl p-6 border border-sage-200 shadow-soft space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-sage-600">
                      Total Registered Batches
                    </span>
                    <div className="w-9 h-9 rounded-xl bg-forest-900/10 text-forest-900 flex items-center justify-center">
                      <Package className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="font-serif text-3xl font-bold text-forest-900">
                    {isLoading ? '—' : totalBatches}
                  </div>
                  <div className="text-[11px] text-sage-600">
                    {pendingBlockchainCount} pending blockchain &bull; {blockchainRegisteredCount} anchored
                  </div>
                </div>

                <div className="bg-white rounded-3xl p-6 border border-sage-200 shadow-soft space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-sage-600">
                      Total Honey Harvested
                    </span>
                    <div className="w-9 h-9 rounded-xl bg-honey-100 text-honey-700 flex items-center justify-center">
                      <Hexagon className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="font-serif text-3xl font-bold text-forest-900">
                    {isLoading ? '—' : `${totalQuantityKg} kg`}
                  </div>
                  <div className="text-[11px] text-sage-600">
                    Across {apiaries.length} {apiaries.length === 1 ? 'apiary' : 'apiaries'} &amp; {hives.length} {hives.length === 1 ? 'hive' : 'hives'}
                  </div>
                </div>

                <div className="bg-white rounded-3xl p-6 border border-sage-200 shadow-soft space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-sage-600">
                      Verified Batches
                    </span>
                    <div className="w-9 h-9 rounded-xl bg-[#ECFDF5] text-[#23342B] flex items-center justify-center">
                      <ShieldCheck className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="font-serif text-3xl font-bold text-forest-900">
                    {isLoading ? '—' : verifiedBatchesCount}
                  </div>
                  <div className="text-[11px] text-sage-600">
                    Admin-verified &amp; quality approved
                  </div>
                </div>
              </div>

              {/* Recent Registered Batches */}
              <div className="bg-white rounded-3xl border border-sage-200 shadow-soft overflow-hidden">
                <div className="px-6 py-5 border-b border-cream-200 flex items-center justify-between">
                  <div>
                    <h2 className="font-serif text-lg font-bold text-forest-900">Recent Honey Batches</h2>
                    <p className="text-xs text-sage-600">Your latest saved and registered harvest batches</p>
                  </div>
                  {batches.length > 0 && (
                    <button
                      onClick={() => setActiveTab('my-batches')}
                      className="text-xs font-bold text-honey-700 hover:underline cursor-pointer"
                    >
                      View All ({batches.length}) &rarr;
                    </button>
                  )}
                </div>

                {isLoading ? (
                  <div className="p-10 text-center text-xs text-sage-600 flex items-center justify-center space-x-2">
                    <RefreshCw className="w-4 h-4 animate-spin text-honey-600" />
                    <span>Loading your batches from database...</span>
                  </div>
                ) : batches.length === 0 ? (
                  <div className="p-12 text-center space-y-3">
                    <div className="w-14 h-14 rounded-2xl bg-cream-100 border border-sage-200 text-honey-600 flex items-center justify-center mx-auto">
                      <Hexagon className="w-7 h-7" />
                    </div>
                    <h3 className="font-serif text-lg font-bold text-forest-900">No Honey Batches Registered Yet</h3>
                    <p className="text-xs text-sage-600 max-w-md mx-auto leading-relaxed">
                      Start recording your honey harvests with full botanical details, images, and hive records.
                    </p>
                    <button
                      onClick={() => setActiveTab('add-batch')}
                      className="mt-2 px-5 py-2.5 rounded-xl bg-honey-500 text-forest-900 font-bold text-xs hover:bg-honey-400 transition-colors shadow-sm inline-flex items-center space-x-1.5"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Add Your First Honey Batch</span>
                    </button>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-cream-100 text-sage-700 text-[10px] uppercase font-bold">
                        <tr>
                          <th className="px-5 py-3">Batch ID</th>
                          <th className="px-5 py-3">Honey Name &amp; Type</th>
                          <th className="px-5 py-3">Harvest Date</th>
                          <th className="px-5 py-3">Quantity</th>
                          <th className="px-5 py-3">Status</th>
                          <th className="px-5 py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-cream-100">
                        {batches.slice(0, 5).map((b) => (
                          <tr key={b.id} className="hover:bg-cream-50 transition-colors">
                            <td className="px-5 py-3.5 font-mono font-bold text-forest-900">{b.batch_id}</td>
                            <td className="px-5 py-3.5">
                              <div className="font-semibold text-charcoal-900">{b.product_name}</div>
                              <div className="text-[11px] text-sage-600">{b.honey_variety}</div>
                            </td>
                            <td className="px-5 py-3.5 text-sage-700">{b.harvest_date}</td>
                            <td className="px-5 py-3.5 font-mono font-semibold">{b.harvest_quantity_kg} kg</td>
                            <td className="px-5 py-3.5">
                              {b.is_blockchain_registered ? (
                                <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-[#ECFDF5] text-[#18241E] text-[10px] font-bold">
                                  <Lock className="w-3 h-3" />
                                  <span>{b.is_approved_by_admin ? 'Verified' : `Confirmed (${b.current_stage})`}</span>
                                </span>
                              ) : b.blockchain_status === 'Failed' ? (
                                <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-[#FAE7E4] text-[#8F281C] text-[10px] font-bold">
                                  <Clock className="w-3 h-3" />
                                  <span>Failed (Unverified)</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-honey-100 text-honey-800 text-[10px] font-bold">
                                  <Clock className="w-3 h-3" />
                                  <span>{b.blockchain_status === 'Pending' ? 'Pending Confirm' : 'Not Registered'}</span>
                                </span>
                              )}
                            </td>
                            <td className="px-5 py-3.5 text-right space-x-1.5 whitespace-nowrap">
                              <button
                                onClick={() => handleOpenDetails(b)}
                                className="px-2.5 py-1 rounded-lg border border-sage-300 text-forest-900 text-[11px] font-semibold hover:bg-cream-100 inline-flex items-center space-x-1"
                              >
                                <Eye className="w-3 h-3" />
                                <span>Details</span>
                              </button>
                              {!b.is_blockchain_registered ? (
                                <button
                                  onClick={() => handleOpenEdit(b)}
                                  className="px-2.5 py-1 rounded-lg bg-honey-100 text-honey-900 text-[11px] font-bold hover:bg-honey-200 inline-flex items-center space-x-1"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  <span>Edit</span>
                                </button>
                              ) : (
                                <button
                                  onClick={() => setQrBatch(b)}
                                  className="px-2.5 py-1 rounded-lg bg-forest-900 text-cream-100 text-[11px] font-semibold hover:bg-forest-800 inline-flex items-center space-x-1"
                                >
                                  <QrCode className="w-3 h-3 text-honey-400" />
                                  <span>QR</span>
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* -------------------------------------------------------------------
              TAB 2: ADD NEW HONEY BATCH (4-SECTION FORM + PREVIEW)
             ------------------------------------------------------------------- */}
          {activeTab === 'add-batch' && (
            <HoneyBatchForm
              mode="create"
              user={user}
              apiaries={apiaries}
              hives={hives}
              onSaved={(saved) => handleBatchSaved(saved, false)}
              onCancel={() => setActiveTab('my-batches')}
              onRegisterApiaryClick={() => setApiaryModalOpen(true)}
            />
          )}

          {/* -------------------------------------------------------------------
              EDIT DRAFT BATCH VIEW (PRE-BLOCKCHAIN REGISTRATION)
             ------------------------------------------------------------------- */}
          {activeTab === 'edit-batch' && selectedBatch && (
            <HoneyBatchForm
              mode="edit"
              user={user}
              apiaries={apiaries}
              hives={hives}
              initialValues={{
                batch_id: selectedBatch.batch_id,
                product_name: selectedBatch.product_name,
                honey_variety: selectedBatch.honey_variety,
                apiary_id: selectedBatch.apiary_id || 0,
                harvest_date: selectedBatch.harvest_date,
                harvest_location: selectedBatch.harvest_location || selectedBatch.apiary_location || '',
                gps_coordinates: selectedBatch.gps_coordinates || '',
                flower_source: selectedBatch.flower_source || selectedBatch.honey_variety,
                harvest_quantity_kg: selectedBatch.harvest_quantity_kg,
                honey_colour: selectedBatch.honey_colour || 'Golden Amber',
                processing_date: selectedBatch.processing_date || '',
                storage_info: selectedBatch.storage_info || '',
                description: selectedBatch.description || selectedBatch.notes || '',
                product_image_url: selectedBatch.product_image_url || '',
                harvest_images: selectedBatch.harvest_images || [],
                lab_certificate_url: selectedBatch.lab_certificate_url || '',
                hive_id_code: selectedBatch.hive_id_code || '',
                notes: selectedBatch.notes || '',
                collection_method: selectedBatch.collection_method || 'Cold Centrifugal Extraction',
                beekeeper_observations: selectedBatch.beekeeper_observations || '',
              }}
              onSaved={(saved) => handleBatchSaved(saved, true)}
              onCancel={() => setActiveTab('batch-details')}
            />
          )}

          {/* -------------------------------------------------------------------
              BATCH DETAILS PAGE (SHOWN AFTER SAVING OR CLICKING VIEW)
             ------------------------------------------------------------------- */}
          {activeTab === 'batch-details' && selectedBatch && (
            <BatchDetailsView
              batch={selectedBatch}
              onBack={() => setActiveTab('my-batches')}
              onEdit={handleOpenEdit}
              onOpenPublicVerify={(id) => onNavigate('verify-public', id)}
              onBatchUpdated={(updated) => {
                setSelectedBatch(updated);
                loadData();
              }}
            />
          )}

          {/* -------------------------------------------------------------------
              TAB 3: MY HONEY BATCHES PAGE
             ------------------------------------------------------------------- */}
          {activeTab === 'my-batches' && (
            <div className="space-y-5">
              <div className="bg-white rounded-3xl border border-sage-200 shadow-soft p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h2 className="font-serif text-2xl font-bold text-forest-900">My Honey Batches</h2>
                    <p className="text-xs text-sage-600">
                      Showing only batches created by {user?.full_name}. Saved batches can be edited before blockchain registration.
                    </p>
                  </div>
                  <button
                    onClick={() => setActiveTab('add-batch')}
                    className="px-4 py-2.5 rounded-xl bg-honey-500 text-forest-900 font-bold text-xs hover:bg-honey-400 inline-flex items-center space-x-1.5 shadow-sm"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add New Batch</span>
                  </button>
                </div>

                {/* Search & Stage Filters */}
                <div className="flex flex-col sm:flex-row gap-3 pt-2">
                  <div className="flex-1 relative">
                    <Search className="w-4 h-4 text-sage-500 absolute left-3.5 top-3" />
                    <input
                      type="text"
                      value={batchSearch}
                      onChange={(e) => setBatchSearch(e.target.value)}
                      placeholder="Search by Batch ID, honey name, or honey type..."
                      className="w-full pl-10 pr-4 py-2 rounded-xl border border-sage-300 text-xs focus:outline-none focus:ring-2 focus:ring-honey-500"
                    />
                  </div>
                  <select
                    value={stageFilter}
                    onChange={(e) => setStageFilter(e.target.value)}
                    className="px-4 py-2 rounded-xl border border-sage-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-honey-500"
                  >
                    <option value="ALL">All Stages</option>
                    <option value="Draft">Draft (Pending Blockchain)</option>
                    <option value="Harvested">Harvested</option>
                    <option value="Processing">Processing</option>
                    <option value="Quality Testing">Quality Testing</option>
                    <option value="Approved">Approved</option>
                    <option value="Packaged">Packaged</option>
                    <option value="Distributed">Distributed</option>
                    <option value="Delivered">Delivered</option>
                  </select>
                </div>
              </div>

              {filteredBatches.length === 0 ? (
                <div className="bg-white rounded-3xl border border-sage-200 shadow-soft p-12 text-center space-y-3">
                  <Package className="w-10 h-10 text-sage-400 mx-auto" />
                  <h3 className="font-serif text-lg font-bold text-forest-900">
                    {batches.length === 0 ? 'No Batches Found in Your Account' : 'No Batches Match Your Filters'}
                  </h3>
                  <p className="text-xs text-sage-600 max-w-md mx-auto">
                    {batches.length === 0
                      ? 'Add your first honey batch to store harvest, flower source, and lab records in the database.'
                      : 'Try clearing your search filter or choosing All Stages.'}
                  </p>
                  {batches.length === 0 && (
                    <button
                      onClick={() => setActiveTab('add-batch')}
                      className="px-5 py-2.5 rounded-xl bg-forest-900 text-cream-100 text-xs font-bold hover:bg-forest-800"
                    >
                      + Add Honey Batch
                    </button>
                  )}
                </div>
              ) : (
                <div className="bg-white rounded-3xl border border-sage-200 shadow-soft overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-cream-100 text-sage-700 text-[10px] uppercase font-bold">
                        <tr>
                          <th className="px-5 py-3.5">Batch ID</th>
                          <th className="px-5 py-3.5">Honey Name</th>
                          <th className="px-5 py-3.5">Type &amp; Location</th>
                          <th className="px-5 py-3.5">Quantity</th>
                          <th className="px-5 py-3.5">Record Status</th>
                          <th className="px-5 py-3.5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-cream-100">
                        {filteredBatches.map((b) => (
                          <tr key={b.id} className="hover:bg-cream-50 transition-colors">
                            <td className="px-5 py-3.5 font-mono font-bold text-forest-900">{b.batch_id}</td>
                            <td className="px-5 py-3.5 font-semibold text-charcoal-900">{b.product_name}</td>
                            <td className="px-5 py-3.5 text-sage-700">
                              <div>{b.honey_variety}</div>
                              <div className="text-[10px] text-sage-500">{b.harvest_location || b.apiary_location}</div>
                            </td>
                            <td className="px-5 py-3.5 font-mono">{b.harvest_quantity_kg} kg</td>
                            <td className="px-5 py-3.5">
                              {b.is_blockchain_registered ? (
                                <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-[#ECFDF5] text-[#18241E] font-bold text-[10px]">
                                  <Lock className="w-3 h-3" />
                                  <span>Confirmed · {b.current_stage}</span>
                                </span>
                              ) : b.blockchain_status === 'Failed' ? (
                                <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-[#FAE7E4] text-[#8F281C] font-bold text-[10px]">
                                  <Clock className="w-3 h-3" />
                                  <span>Tx Failed</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-honey-100 text-honey-900 font-bold text-[10px]">
                                  <Clock className="w-3 h-3" />
                                  <span>{b.blockchain_status === 'Pending' ? 'Pending Confirm' : 'Not Registered'}</span>
                                </span>
                              )}
                            </td>
                            <td className="px-5 py-3.5 text-right space-x-1.5 whitespace-nowrap">
                              <button
                                onClick={() => handleOpenDetails(b)}
                                className="px-2.5 py-1 rounded-lg border border-sage-300 text-forest-900 text-[11px] font-semibold hover:bg-cream-100 inline-flex items-center space-x-1"
                              >
                                <Eye className="w-3 h-3" />
                                <span>View Details</span>
                              </button>
                              <button
                                onClick={() => {
                                  setAssignModalBatch(b);
                                  setAssignForm({
                                    processor_id: b.assigned_processor_id ? String(b.assigned_processor_id) : '',
                                    distributor_id: b.assigned_distributor_id ? String(b.assigned_distributor_id) : '',
                                  });
                                }}
                                className="px-2.5 py-1 rounded-lg border border-sage-300 text-forest-900 text-[11px] font-semibold hover:bg-cream-100 inline-flex items-center space-x-1"
                              >
                                <span>Assign</span>
                              </button>
                              {!b.is_blockchain_registered && (
                                <button
                                  onClick={() => handleOpenEdit(b)}
                                  className="px-2.5 py-1 rounded-lg bg-honey-100 text-honey-900 text-[11px] font-bold hover:bg-honey-200 inline-flex items-center space-x-1"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  <span>Edit</span>
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* -------------------------------------------------------------------
              TAB 4: HARVEST HISTORY, APIARIES & HIVES
             ------------------------------------------------------------------- */}
          {activeTab === 'harvest-history' && (
            <div className="space-y-8">
              <div className="bg-white rounded-3xl border border-sage-200 shadow-soft p-6 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-cream-200">
                  <div>
                    <h2 className="font-serif text-xl font-bold text-forest-900">Harvest History Log</h2>
                    <p className="text-xs text-sage-600">Chronological record of your apiary harvests</p>
                  </div>
                  <button
                    onClick={() => setActiveTab('add-batch')}
                    className="px-3.5 py-2 rounded-xl bg-honey-500 text-forest-900 font-bold text-xs hover:bg-honey-400"
                  >
                    + Add Honey Batch
                  </button>
                </div>

                {batches.length === 0 ? (
                  <p className="py-6 text-center text-xs text-sage-600">No harvest records recorded yet.</p>
                ) : (
                  <div className="space-y-3">
                    {batches.map((b) => (
                      <div
                        key={b.id}
                        className="p-4 rounded-2xl bg-cream-50 border border-sage-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center space-x-2">
                            <span className="font-mono font-bold text-xs text-forest-900">{b.batch_id}</span>
                            <span className="text-xs font-bold text-charcoal-900">{b.product_name}</span>
                          </div>
                          <div className="text-[11px] text-sage-600">
                            Harvested on <b>{b.harvest_date}</b> &bull; {b.harvest_location || b.apiary_name} &bull;{' '}
                            <b>{b.harvest_quantity_kg} kg</b> ({b.honey_variety})
                          </div>
                        </div>
                        <button
                          onClick={() => handleOpenDetails(b)}
                          className="px-3 py-1.5 rounded-xl bg-white border border-sage-300 text-forest-900 text-xs font-semibold hover:bg-cream-100 self-start sm:self-center"
                        >
                          View Details
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Apiaries Management */}
              <div className="bg-white rounded-3xl border border-sage-200 shadow-soft p-6 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-cream-200">
                  <div>
                    <h2 className="font-serif text-xl font-bold text-forest-900 flex items-center space-x-2">
                      <MapPin className="w-5 h-5 text-honey-600" />
                      <span>My Apiaries ({apiaries.length})</span>
                    </h2>
                  </div>
                  <button
                    onClick={() => setApiaryModalOpen(true)}
                    className="px-3.5 py-2 rounded-xl bg-forest-900 text-cream-100 text-xs font-semibold hover:bg-forest-800"
                  >
                    + New Apiary
                  </button>
                </div>

                {apiaries.length === 0 ? (
                  <div className="py-8 text-center text-xs text-sage-600 space-y-2">
                    <p>No apiaries registered yet.</p>
                    <button
                      onClick={() => setApiaryModalOpen(true)}
                      className="px-4 py-2 rounded-xl bg-forest-900 text-cream-100 font-semibold"
                    >
                      Register First Apiary
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {apiaries.map((ap) => (
                      <div key={ap.id} className="p-5 rounded-2xl bg-cream-50 border border-sage-200 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[11px] font-bold text-honey-700">{ap.apiary_code}</span>
                          <span className="px-2 py-0.5 rounded-full bg-white border border-sage-200 text-[10px] font-bold text-forest-900">
                            {ap.hive_count} Hives
                          </span>
                        </div>
                        <h3 className="font-serif font-bold text-base text-forest-900">{ap.name}</h3>
                        <p className="text-xs text-charcoal-700">{ap.location_name}</p>
                        <div className="text-[11px] font-mono text-sage-600">
                          GPS: {ap.latitude}, {ap.longitude} &bull; {ap.bee_species}
                        </div>
                        <button
                          onClick={() => {
                            setNewHive((prev) => ({ ...prev, apiary_id: ap.id }));
                            setHiveModalOpen(true);
                          }}
                          className="mt-2 w-full py-2 rounded-xl bg-white hover:bg-cream-200 text-forest-900 font-semibold text-xs border border-sage-200"
                        >
                          + Add Hive to {ap.name}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Hives & Inspections */}
              <div className="bg-white rounded-3xl border border-sage-200 shadow-soft p-6 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-cream-200">
                  <div>
                    <h2 className="font-serif text-xl font-bold text-forest-900">Beehive Inventory &amp; Inspections</h2>
                  </div>
                  <div className="flex space-x-2">
                    <button
                      onClick={() => setHiveModalOpen(true)}
                      disabled={apiaries.length === 0}
                      className="px-3.5 py-2 rounded-xl border border-sage-300 text-forest-900 text-xs font-semibold hover:bg-cream-100 disabled:opacity-40"
                    >
                      + New Hive
                    </button>
                    <button
                      onClick={() => setInspectionModalOpen(true)}
                      disabled={hives.length === 0}
                      className="px-3.5 py-2 rounded-xl bg-forest-900 text-cream-100 text-xs font-semibold hover:bg-forest-800 disabled:opacity-40"
                    >
                      + Log Inspection
                    </button>
                  </div>
                </div>

                {hives.length === 0 ? (
                  <p className="py-6 text-center text-xs text-sage-600">No beehives registered yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-cream-100 text-sage-700 text-[10px] uppercase font-bold">
                        <tr>
                          <th className="px-4 py-3">Hive Code</th>
                          <th className="px-4 py-3">Apiary</th>
                          <th className="px-4 py-3">Queen Status</th>
                          <th className="px-4 py-3">Health</th>
                          <th className="px-4 py-3">Last Inspection</th>
                          <th className="px-4 py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-cream-100">
                        {hives.map((h) => (
                          <tr key={h.id} className="hover:bg-cream-50">
                            <td className="px-4 py-3 font-mono font-bold text-forest-900">{h.hive_code}</td>
                            <td className="px-4 py-3 text-sage-700">{h.apiary_name}</td>
                            <td className="px-4 py-3">{h.queen_status}</td>
                            <td className="px-4 py-3">
                              <span className="px-2 py-0.5 rounded-full bg-[#ECFDF5] text-[#18241E] text-[10px] font-bold">
                                {h.health_status}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-sage-600">{h.last_inspection_date || 'N/A'}</td>
                            <td className="px-4 py-3 text-right space-x-2">
                              <button
                                onClick={() => handleViewHiveInspections(h)}
                                className="text-forest-900 font-semibold hover:underline"
                              >
                                History ({h.inspections_count || 0})
                              </button>
                              <button
                                onClick={() => {
                                  setNewInspection((prev) => ({ ...prev, beehive_id: h.id }));
                                  setInspectionModalOpen(true);
                                }}
                                className="text-honey-700 font-bold hover:underline"
                              >
                                + Check
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Seasonal Calendar */}
              <div className="bg-white rounded-3xl border border-sage-200 shadow-soft p-6 space-y-4">
                <h2 className="font-serif text-lg font-bold text-forest-900 flex items-center space-x-2">
                  <Calendar className="w-5 h-5 text-honey-600" />
                  <span>Seasonal Apicultural Calendar</span>
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  {calendar.map((c, i) => (
                    <div key={i} className="p-4 bg-cream-50 rounded-2xl border border-sage-200 space-y-2 text-xs">
                      <span className="font-serif font-bold text-forest-900 block text-sm">{c.season}</span>
                      <div className="text-[10px] font-bold text-honey-700 uppercase">{c.focus}</div>
                      <p className="text-[11px] text-charcoal-700">
                        Flora: <b>{c.nectar_sources}</b>
                      </p>
                      <div className="pt-2 border-t border-cream-200 text-[10px] text-sage-600">
                        Harvest: <b>{c.harvest_window}</b>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* -------------------------------------------------------------------
              TAB 5: QR CODES GALLERY
             ------------------------------------------------------------------- */}
          {activeTab === 'qr-codes' && (
            <div className="space-y-6">
              <div className="bg-white rounded-3xl border border-sage-200 shadow-soft p-6">
                <h2 className="font-serif text-2xl font-bold text-forest-900">Batch QR Verification Codes</h2>
                <p className="text-xs text-sage-600 mt-0.5">
                  QR codes are issued once batches are registered on the blockchain ledger in the next stage.
                </p>
              </div>

              {batches.length === 0 ? (
                <div className="bg-white rounded-3xl border border-sage-200 shadow-soft p-12 text-center space-y-3">
                  <QrCode className="w-10 h-10 text-sage-400 mx-auto" />
                  <h3 className="font-serif text-lg font-bold text-forest-900">No Batches Recorded Yet</h3>
                  <p className="text-xs text-sage-600 max-w-md mx-auto">
                    Add a honey batch first; QR verification codes become active once blockchain registration is completed.
                  </p>
                  <button
                    onClick={() => setActiveTab('add-batch')}
                    className="px-5 py-2.5 rounded-xl bg-forest-900 text-cream-100 text-xs font-bold hover:bg-forest-800"
                  >
                    + Add Honey Batch
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {batches.map((b) => (
                    <div
                      key={b.id}
                      className="bg-white rounded-3xl border border-sage-200 shadow-soft p-5 flex flex-col justify-between space-y-4"
                    >
                      <div className="space-y-3 text-center">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono font-bold text-forest-900">{b.batch_id}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${b.is_blockchain_registered
                                ? 'bg-[#ECFDF5] text-[#18241E]'
                                : 'bg-honey-100 text-honey-800'
                              }`}
                          >
                            {b.is_blockchain_registered ? 'QR Active' : 'Pending Blockchain'}
                          </span>
                        </div>

                        <div className="p-4 rounded-2xl bg-cream-50 border border-dashed border-honey-400 flex items-center justify-center">
                          {b.is_blockchain_registered && b.qr_code_url ? (
                            <img src={b.qr_code_url} alt={b.batch_id} className="w-36 h-36 object-contain" />
                          ) : (
                            <div className="w-36 h-36 flex flex-col items-center justify-center text-sage-500 text-[11px] space-y-1">
                              <Clock className="w-8 h-8 text-honey-600" />
                              <span>QR generated after blockchain registration</span>
                            </div>
                          )}
                        </div>

                        <div>
                          <div className="font-serif font-bold text-sm text-forest-900 line-clamp-1">{b.product_name}</div>
                          <div className="text-[11px] text-sage-600">
                            {b.honey_variety} &bull; {b.harvest_quantity_kg} kg
                          </div>
                        </div>
                      </div>

                      {b.is_blockchain_registered ? (
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            onClick={() => setQrBatch(b)}
                            className="py-2 rounded-xl border border-sage-300 text-forest-900 font-semibold text-xs hover:bg-cream-100"
                          >
                            Print / Share
                          </button>
                          <button
                            onClick={() => onNavigate('verify-public', b.batch_id)}
                            className="py-2 rounded-xl bg-forest-900 text-cream-100 font-semibold text-xs hover:bg-forest-800"
                          >
                            Verify Page
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => handleOpenDetails(b)}
                          className="w-full py-2.5 rounded-xl border border-sage-300 text-forest-900 font-bold text-xs hover:bg-cream-100"
                        >
                          View / Edit Batch Details
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* -------------------------------------------------------------------
              TAB 6: PROFILE MANAGEMENT
             ------------------------------------------------------------------- */}
          {activeTab === 'profile' && (
            <div className="-my-10 -mx-4 sm:-mx-6 lg:-mx-8">
              <ProfilePage onNavigate={onNavigate} />
            </div>
          )}
        </div>
      </div>

      {/* MODAL: NEW APIARY */}
      {apiaryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-charcoal-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-sage-200">
            <div className="flex items-center justify-between pb-3 border-b border-cream-200">
              <h3 className="font-serif text-lg font-bold text-forest-900">Register New Apiary</h3>
              <button onClick={() => setApiaryModalOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateApiary} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Apiary Name</label>
                <input
                  type="text"
                  required
                  value={newApiary.name}
                  onChange={(e) => setNewApiary({ ...newApiary, name: e.target.value })}
                  placeholder="e.g. Sahyadri Forest Reserve"
                  className="w-full px-3 py-2 rounded-xl border border-sage-300"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Location Description</label>
                <input
                  type="text"
                  required
                  value={newApiary.location_name}
                  onChange={(e) => setNewApiary({ ...newApiary, location_name: e.target.value })}
                  placeholder="e.g. Sirsi, Karnataka"
                  className="w-full px-3 py-2 rounded-xl border border-sage-300"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Latitude</label>
                  <input
                    type="number"
                    step="0.0001"
                    required
                    value={newApiary.latitude}
                    onChange={(e) => setNewApiary({ ...newApiary, latitude: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-sage-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Longitude</label>
                  <input
                    type="number"
                    step="0.0001"
                    required
                    value={newApiary.longitude}
                    onChange={(e) => setNewApiary({ ...newApiary, longitude: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-sage-300"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Upload Farm / Apiary Photograph</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = async () => {
                      try {
                        const base64 = String(reader.result || '').split(',')[1] || '';
                        const up = await batchApi.uploadBatchFile({
                          filename: file.name,
                          content_base64: base64,
                          category: 'harvest',
                        });
                        setNewApiary((prev) => ({ ...prev, photo_url: up.url }));
                        showNotice(`Uploaded apiary photo: ${up.filename}`);
                      } catch (err: any) {
                        showError(err?.message || 'Photo upload failed.');
                      }
                    };
                    reader.readAsDataURL(file);
                  }}
                  className="w-full text-xs"
                />
                {newApiary.photo_url && (
                  <span className="text-[10px] text-[#23342B] font-mono block mt-1">Photo attached</span>
                )}
              </div>
              <button type="submit" className="w-full py-3 rounded-xl bg-forest-900 text-cream-100 font-bold hover:bg-forest-800">
                Register Apiary
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ASSIGN PROCESSOR & DISTRIBUTOR */}
      {assignModalBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-charcoal-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-sage-200">
            <div className="flex items-center justify-between pb-3 border-b border-cream-200">
              <div>
                <h3 className="font-serif text-lg font-bold text-forest-900">Assign Supply-Chain Partners</h3>
                <p className="text-[11px] font-mono text-sage-600">{assignModalBatch.batch_id}</p>
              </div>
              <button onClick={() => setAssignModalBatch(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await batchApi.assignBatch(assignModalBatch.batch_id, {
                    processor_id: assignForm.processor_id ? Number(assignForm.processor_id) : null,
                    distributor_id: assignForm.distributor_id ? Number(assignForm.distributor_id) : null,
                  });
                  setAssignModalBatch(null);
                  await loadData();
                  showNotice(`Updated partner assignment for ${assignModalBatch.batch_id}.`);
                } catch (err: any) {
                  showError(err?.message || 'Assignment failed.');
                }
              }}
              className="space-y-3 text-xs"
            >
              <div>
                <label className="block font-semibold mb-1">Assigned Processor</label>
                <select
                  value={assignForm.processor_id}
                  onChange={(e) => setAssignForm((p) => ({ ...p, processor_id: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-sage-300 bg-white"
                >
                  <option value="">-- Open / Any Approved Processor --</option>
                  {partners.processors.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name} ({p.organization})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Assigned Distributor</label>
                <select
                  value={assignForm.distributor_id}
                  onChange={(e) => setAssignForm((p) => ({ ...p, distributor_id: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-sage-300 bg-white"
                >
                  <option value="">-- Open / Any Approved Distributor --</option>
                  {partners.distributors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.full_name} ({d.organization})
                    </option>
                  ))}
                </select>
              </div>
              <button type="submit" className="w-full py-2.5 rounded-xl bg-forest-900 text-cream-100 font-bold hover:bg-forest-800">
                Save Partner Assignment
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: NEW HIVE */}
      {hiveModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-charcoal-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-sage-200">
            <div className="flex items-center justify-between pb-3 border-b border-cream-200">
              <h3 className="font-serif text-lg font-bold text-forest-900">Add Beehive</h3>
              <button onClick={() => setHiveModalOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateHive} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Hive Identifier / Code</label>
                <input
                  type="text"
                  required
                  value={newHive.hive_code}
                  onChange={(e) => setNewHive({ ...newHive, hive_code: e.target.value })}
                  placeholder="e.g. HIVE-C1"
                  className="w-full px-3 py-2 rounded-xl border border-sage-300"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Apiary</label>
                <select
                  value={newHive.apiary_id}
                  onChange={(e) => setNewHive({ ...newHive, apiary_id: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-sage-300 bg-white"
                >
                  {apiaries.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Hive Type</label>
                <select
                  value={newHive.hive_type}
                  onChange={(e) => setNewHive({ ...newHive, hive_type: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-sage-300 bg-white"
                >
                  <option value="Langstroth 10-Frame">Langstroth 10-Frame</option>
                  <option value="Top-Bar Kenyan">Top-Bar Kenyan</option>
                  <option value="Warré Eco-Hive">Warré Eco-Hive</option>
                  <option value="Flow Hive Hybrid">Flow Hive Hybrid</option>
                </select>
              </div>
              <button type="submit" className="w-full py-3 rounded-xl bg-forest-900 text-cream-100 font-bold hover:bg-forest-800">
                Add Hive
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: LOG INSPECTION */}
      {inspectionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-charcoal-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-sage-200">
            <div className="flex items-center justify-between pb-3 border-b border-cream-200">
              <h3 className="font-serif text-lg font-bold text-forest-900">Record Hive Inspection</h3>
              <button onClick={() => setInspectionModalOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateInspection} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Beehive</label>
                <select
                  value={newInspection.beehive_id}
                  onChange={(e) => setNewInspection({ ...newInspection, beehive_id: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-sage-300 bg-white"
                >
                  {hives.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.hive_code} ({h.apiary_name})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={newInspection.inspection_date}
                    onChange={(e) => setNewInspection({ ...newInspection, inspection_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-sage-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Honey Stores (kg)</label>
                  <input
                    type="number"
                    step="0.5"
                    required
                    value={newInspection.honey_stores_kg}
                    onChange={(e) => setNewInspection({ ...newInspection, honey_stores_kg: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-sage-300"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={newInspection.notes}
                  onChange={(e) => setNewInspection({ ...newInspection, notes: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-sage-300"
                />
              </div>
              <button type="submit" className="w-full py-3 rounded-xl bg-forest-900 text-cream-100 font-bold hover:bg-forest-800">
                Save Inspection Record
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: HIVE INSPECTION HISTORY */}
      {inspectionsListModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-charcoal-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-sage-200 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-cream-200">
              <h3 className="font-serif text-lg font-bold text-forest-900">
                Inspection History: {inspectionsListModal.hive.hive_code}
              </h3>
              <button onClick={() => setInspectionsListModal(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            {inspectionsListModal.items.length === 0 ? (
              <p className="py-6 text-center text-xs text-sage-600">No inspection logs recorded for this hive yet.</p>
            ) : (
              <div className="space-y-3 text-xs">
                {inspectionsListModal.items.map((ins, i) => (
                  <div key={i} className="p-3.5 rounded-2xl bg-cream-50 border border-sage-200 space-y-1">
                    <div className="flex justify-between font-bold text-forest-900">
                      <span>{ins.inspection_date}</span>
                      <span>{ins.honey_stores_kg} kg stores</span>
                    </div>
                    <div className="text-[11px] text-sage-700">
                      Brood: {ins.brood_pattern} &bull; Pests: {ins.pests_diseases} &bull; Temper: {ins.temper}
                    </div>
                    {ins.notes && <p className="text-[11px] text-charcoal-700 pt-1">{ins.notes}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: QR CODE */}
      {qrBatch && (
        <QRModal
          batchId={qrBatch.batch_id}
          qrUrl={qrBatch.qr_code_url}
          onClose={() => setQrBatch(null)}
          onNavigateToVerify={(id) => onNavigate('verify-public', id)}
        />
      )}
    </div>
  );
};
