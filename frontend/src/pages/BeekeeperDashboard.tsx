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
  Clock,
  CheckSquare,
  BarChart3,
  HeartPulse,
  Wallet,
  ClipboardCheck,
  Syringe,
  Circle,
} from 'lucide-react';
import { beekeepingApi, batchApi, getBackendResourceUrl } from '../api/client';
import { Apiary, Beehive, HoneyBatch } from '../types';
import { QRModal } from '../components/QRModal';
import { HoneyBatchForm } from '../components/HoneyBatchForm';
import { BatchDetailsView } from '../components/BatchDetailsView';
import { ApiaryManagementView } from '../components/beekeeping/ApiaryManagementView';
import { BeehiveManagementView } from '../components/beekeeping/BeehiveManagementView';
import {
  OfflineFieldSyncBar,
  TreatmentsAndFeedingsPanel,
  TasksAndCalendarPanel,
  FinancesAndAnalyticsPanel,
  readOfflineQueue,
  enqueueOfflineItem,
} from '../components/ApiManagerSuite';
import { ProfilePage } from './ProfilePage';

interface BeekeeperDashboardProps {
  onNavigate: (view: string, param?: string) => void;
}

type SidebarTab =
  | 'dashboard'
  | 'apiaries'
  | 'beehives'
  | 'treatments'
  | 'add-batch'
  | 'edit-batch'
  | 'batch-details'
  | 'my-batches'
  | 'tasks'
  | 'analytics'
  | 'qr-codes'
  | 'profile';

export const BeekeeperDashboard: React.FC<BeekeeperDashboardProps> = ({ onNavigate }) => {
  const { user, logout } = useAuth();

  const [activeTab, setActiveTab] = useState<SidebarTab>('dashboard');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);
  const [offlineQueueCount, setOfflineQueueCount] = useState(() => readOfflineQueue().length);

  // Database state scoped strictly to logged-in beekeeper
  const [apiaries, setApiaries] = useState<Apiary[]>([]);
  const [hives, setHives] = useState<Beehive[]>([]);
  const [batches, setBatches] = useState<HoneyBatch[]>([]);
  const [calendar, setCalendar] = useState<any[]>([]);
  const [analyticsData, setAnalyticsData] = useState<any>(null);
  const [nowClock, setNowClock] = useState<Date>(() => new Date());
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
      const [ap, h, b, cal, partnerList, ana] = await Promise.all([
        beekeepingApi.getApiaries(),
        beekeepingApi.getHives(),
        batchApi.getMyBatches(),
        beekeepingApi.getSeasonalCalendar(),
        batchApi.getPartners().catch(() => ({ processors: [], distributors: [] })),
        beekeepingApi.getAnalytics().catch(() => null),
      ]);
      setApiaries(ap);
      setHives(h);
      setBatches(b);
      setCalendar(cal);
      setPartners(partnerList);
      setAnalyticsData(ana);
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
    const timer = setInterval(() => setNowClock(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  // Live DB-derived statistics (Zero hardcoded numbers)
  const totalBatches = batches.length;
  const blockchainRegisteredCount = batches.filter((b) => b.is_blockchain_registered).length;
  const greetingText =
    nowClock.getHours() < 12 ? 'Good morning' : nowClock.getHours() < 17 ? 'Good afternoon' : 'Good evening';
  const formattedDateLabel = nowClock.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: '2-digit',
  });
  const formattedTimeLabel = nowClock.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });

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
    if (!navigator.onLine || offlineMode) {
      enqueueOfflineItem({
        kind: 'inspection',
        label: `Inspection: Hive #${newInspection.beehive_id}`,
        payload: newInspection,
      });
      setOfflineQueueCount(readOfflineQueue().length);
      setInspectionModalOpen(false);
      showNotice('Inspection queued offline — will sync automatically when back online.');
      return;
    }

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
    { id: 'apiaries', label: 'Apiaries', icon: MapPin, badge: apiaries.length },
    { id: 'beehives', label: 'Beehives', icon: Hexagon, badge: hives.length },
    { id: 'treatments', label: 'Treatments & Feed', icon: Syringe },
    { id: 'tasks', label: 'Tasks', icon: CheckSquare, badge: analyticsData?.kpis?.open_tasks ?? 0 },
    { id: 'add-batch', label: 'Add Honey Batch', icon: PlusCircle },
    { id: 'my-batches', label: 'Honey Batches', icon: Package, badge: totalBatches },
    { id: 'analytics', label: 'Finances & Analytics', icon: BarChart3 },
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
                    <img src={getBackendResourceUrl(user.avatar_url)} alt={user.full_name} className="w-full h-full object-cover" />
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
          <OfflineFieldSyncBar
            offlineMode={offlineMode}
            onToggleOfflineMode={setOfflineMode}
            queueCount={offlineQueueCount}
            onSyncComplete={() => {
              setOfflineQueueCount(readOfflineQueue().length);
              loadData();
            }}
            onNotify={showNotice}
          />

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
              TAB 1: DASHBOARD OVERVIEW (ApiManager-inspired 6-card + Last 5 Tasks)
             ------------------------------------------------------------------- */}
          {activeTab === 'dashboard' && (
            <div className="space-y-6">
              {/* Greeting Banner + Live Date/Time */}
              <div className="bg-white rounded-2xl p-6 border border-[#E5E3DC] shadow-soft flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#18241E]">
                      {greetingText},
                    </h1>
                    <span className="px-3 py-0.5 rounded-lg border border-[#D19428] bg-[#FDF9F0] font-serif text-xl sm:text-2xl font-bold text-[#B67B17]">
                      {user?.full_name?.split(' ')[0] || 'Beekeeper'}
                    </span>
                  </div>
                  <p className="text-xs text-[#5E6661]">
                    {user?.beekeeper_profile?.farm_name || 'Your Apiary'}
                    {user?.village_city || user?.state
                      ? ` • ${[user?.village_city, user?.state].filter(Boolean).join(', ')}`
                      : ''}
                  </p>
                </div>

                <div className="flex flex-col sm:items-end gap-2">
                  <div className="text-right">
                    <div className="text-xs font-medium text-[#B67B17]">{formattedDateLabel}</div>
                    <span className="inline-flex items-center space-x-1 mt-1 px-2.5 py-0.5 rounded-md bg-[#D19428] text-white font-mono text-[11px] font-semibold">
                      <Clock className="w-3 h-3" />
                      <span>{formattedTimeLabel}</span>
                    </span>
                  </div>
                </div>
              </div>

              {/* 6-Card Overview Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {[
                  {
                    label: 'Apiaries',
                    val: isLoading ? '—' : String(apiaries.length),
                    icon: MapPin,
                    circleBg: 'bg-[#F59E0B]/15 text-[#B67B17]',
                    topBorder: 'border-t-[#D19428]',
                    tab: 'apiaries' as SidebarTab,
                  },
                  {
                    label: 'Hives',
                    val: isLoading ? '—' : String(hives.length),
                    icon: Hexagon,
                    circleBg: 'bg-[#78716C]/15 text-[#44403C]',
                    topBorder: 'border-t-[#78716C]',
                    tab: 'beehives' as SidebarTab,
                  },
                  {
                    label: 'Inspections',
                    val: isLoading ? '—' : String(analyticsData?.kpis?.inspections_count ?? 0),
                    icon: ClipboardCheck,
                    circleBg: 'bg-[#7E22CE]/15 text-[#7E22CE]',
                    topBorder: 'border-t-[#7E22CE]',
                    tab: 'beehives' as SidebarTab,
                  },
                  {
                    label: 'Balance',
                    val: isLoading
                      ? '—'
                      : `₹${Number(analyticsData?.kpis?.net_balance ?? 0).toLocaleString()}`,
                    icon: Wallet,
                    circleBg: 'bg-[#059669]/15 text-[#065F46]',
                    topBorder: 'border-t-[#059669]',
                    tab: 'analytics' as SidebarTab,
                  },
                  {
                    label: 'Strength',
                    val: isLoading
                      ? '—'
                      : `${analyticsData?.kpis?.average_strength_percent ?? 0}%`,
                    icon: HeartPulse,
                    circleBg: 'bg-[#0284C7]/15 text-[#0369A1]',
                    topBorder: 'border-t-[#0284C7]',
                    tab: 'beehives' as SidebarTab,
                  },
                  {
                    label: 'Open Tasks',
                    val: isLoading ? '—' : String(analyticsData?.kpis?.open_tasks ?? 0),
                    icon: CheckSquare,
                    circleBg: 'bg-[#E11D48]/15 text-[#BE123C]',
                    topBorder: 'border-t-[#E11D48]',
                    tab: 'tasks' as SidebarTab,
                  },
                ].map((card) => (
                  <button
                    key={card.label}
                    type="button"
                    onClick={() => setActiveTab(card.tab)}
                    className={`bg-white rounded-xl border border-[#E5E3DC] border-t-4 ${card.topBorder} p-6 shadow-xs hover:shadow-soft transition-all text-center space-y-2 cursor-pointer`}
                  >
                    <div
                      className={`w-11 h-11 rounded-full ${card.circleBg} flex items-center justify-center mx-auto`}
                    >
                      <card.icon className="w-5 h-5" />
                    </div>
                    <div className="font-serif text-3xl font-bold text-[#18241E]">{card.val}</div>
                    <div className="text-xs font-medium text-[#5E6661]">{card.label}</div>
                  </button>
                ))}
              </div>

              {/* Last 5 Tasks Table */}
              <div className="bg-white rounded-2xl border border-[#E5E3DC] shadow-soft overflow-hidden">
                <div className="px-6 py-4 border-b border-[#F3F1EC] flex items-center justify-between">
                  <h2 className="font-serif text-base font-bold text-[#18241E] flex items-center space-x-2">
                    <CheckSquare className="w-4 h-4 text-[#B67B17]" />
                    <span>Last 5 Tasks</span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('tasks')}
                    className="text-xs font-semibold text-[#B67B17] hover:underline cursor-pointer"
                  >
                    Manage All &rarr;
                  </button>
                </div>

                {!(analyticsData?.recent_tasks?.length > 0) ? (
                  <div className="p-6 text-center text-xs text-[#707872] space-y-2">
                    <p>No tasks scheduled yet.</p>
                    <button
                      type="button"
                      onClick={() => setActiveTab('tasks')}
                      className="hc-btn-secondary py-1.5 px-4 text-xs"
                    >
                      + Create First Task
                    </button>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#FAF9F6] text-[#5E6661] text-[10px] uppercase font-bold border-b border-[#E5E3DC]">
                        <tr>
                          <th className="px-5 py-3">Title</th>
                          <th className="px-5 py-3">Due Date</th>
                          <th className="px-5 py-3">Apiary / Hive</th>
                          <th className="px-5 py-3">Category</th>
                          <th className="px-5 py-3 text-right">Completed</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F3F1EC]">
                        {analyticsData.recent_tasks.map((t: any) => (
                          <tr key={t.id} className="hover:bg-[#FAF9F6]">
                            <td className="px-5 py-3 font-medium text-[#18241E]">{t.title}</td>
                            <td className="px-5 py-3 font-mono text-[#5E6661]">{t.due_date}</td>
                            <td className="px-5 py-3 text-[#5E6661]">
                              {[t.apiary_name, t.hive_code].filter(Boolean).join(' • ') || 'General'}
                            </td>
                            <td className="px-5 py-3">
                              <span className="px-2 py-0.5 rounded-full bg-[#FAF9F6] border border-[#E5E3DC] text-[10px] font-semibold">
                                {t.category}
                              </span>
                            </td>
                            <td className="px-5 py-3 text-right">
                              <button
                                type="button"
                                onClick={async () => {
                                  await beekeepingApi.toggleTask(t.id);
                                  loadData();
                                }}
                                className="text-[#B67B17] hover:text-[#18241E] cursor-pointer"
                                title="Toggle complete"
                              >
                                {t.is_completed ? (
                                  <CheckCircle2 className="w-4 h-4 text-[#059669] inline" />
                                ) : (
                                  <Circle className="w-4 h-4 inline" />
                                )}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Recent Registered Honey Batches */}
              <div className="bg-white rounded-2xl border border-[#E5E3DC] shadow-soft overflow-hidden">
                <div className="px-6 py-4 border-b border-[#F3F1EC] flex items-center justify-between">
                  <div>
                    <h2 className="font-serif text-base font-bold text-[#18241E]">Recent Honey Batches</h2>
                  </div>
                  <div className="flex items-center space-x-3">
                    {batches.length > 0 && (
                      <button
                        onClick={() => setActiveTab('my-batches')}
                        className="text-xs font-semibold text-[#B67B17] hover:underline cursor-pointer"
                      >
                        View All ({batches.length}) &rarr;
                      </button>
                    )}
                    <button
                      onClick={() => setActiveTab('add-batch')}
                      className="hc-btn-primary py-1.5 px-3 text-[11px]"
                    >
                      <Plus className="w-3.5 h-3.5 text-[#E2AB46]" />
                      <span>New Batch</span>
                    </button>
                  </div>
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
              TAB 4A: APIARY MANAGEMENT (Phase 1)
             ------------------------------------------------------------------- */}
          {activeTab === 'apiaries' && (
            <ApiaryManagementView
              apiaries={apiaries}
              onRefresh={loadData}
              onNotify={showNotice}
              onError={showError}
              onOpenHive={() => setActiveTab('beehives')}
            />
          )}

          {/* -------------------------------------------------------------------
              TAB 4B: BEEHIVE MANAGEMENT (Phase 1)
             ------------------------------------------------------------------- */}
          {activeTab === 'beehives' && (
            <BeehiveManagementView
              apiaries={apiaries}
              hives={hives}
              onRefresh={loadData}
              onNotify={showNotice}
              onError={showError}
              onLogInspection={(hiveId) => {
                setNewInspection((prev) => ({ ...prev, beehive_id: hiveId }));
                setInspectionModalOpen(true);
              }}
            />
          )}

          {/* -------------------------------------------------------------------
              TAB 4C: TREATMENTS & FEEDINGS
             ------------------------------------------------------------------- */}
          {activeTab === 'treatments' && (
            <TreatmentsAndFeedingsPanel
              hives={hives}
              offlineMode={offlineMode}
              onQueued={() => setOfflineQueueCount(readOfflineQueue().length)}
              onNotify={showNotice}
              onError={showError}
            />
          )}

          {/* -------------------------------------------------------------------
              TAB 4B: TASKS & SEASONAL PLANNER
             ------------------------------------------------------------------- */}
          {activeTab === 'tasks' && (
            <TasksAndCalendarPanel
              apiaries={apiaries}
              hives={hives}
              calendar={calendar}
              offlineMode={offlineMode}
              onQueued={() => setOfflineQueueCount(readOfflineQueue().length)}
              onNotify={showNotice}
              onError={showError}
            />
          )}

          {/* -------------------------------------------------------------------
              TAB 4C: FINANCES & ANALYTICS
             ------------------------------------------------------------------- */}
          {activeTab === 'analytics' && (
            <FinancesAndAnalyticsPanel
              onNotify={showNotice}
              onError={showError}
            />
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
                            <img src={getBackendResourceUrl(b.qr_code_url)} alt={b.batch_id} className="w-36 h-36 object-contain" />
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
