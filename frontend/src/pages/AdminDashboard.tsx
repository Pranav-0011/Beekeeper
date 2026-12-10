import React, { useState, useEffect } from 'react';
import {
  Users,
  Hexagon,
  ShieldCheck,
  Clock,
  FileSpreadsheet,
  CheckCircle2,
  XCircle,
  Search,
  ExternalLink,
  UserCheck,
  Link2,
  Eye,
  AlertTriangle,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { adminApi, batchApi, reportApi } from '../api/client';
import { useAuth } from '../context/AuthContext';

interface AdminDashboardProps {
  onNavigate: (view: string, param?: string) => void;
}

const COLORS = ['#18241E', '#D19428', '#B67B17', '#78716C'];

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ onNavigate }) => {
  const { user: currentUser } = useAuth();
  const [metrics, setMetrics] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [suspiciousReports, setSuspiciousReports] = useState<any[]>([]);
  const [qualityReports, setQualityReports] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [actionMsg, setActionMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [activeTab, setActiveTab] = useState<'overview' | 'batches' | 'quality' | 'users' | 'ledger' | 'audit'>('overview');

  const [batchSearch, setBatchSearch] = useState('');
  const [userFilter, setUserFilter] = useState<'all' | 'pending' | 'beekeeper' | 'processor' | 'distributor'>('all');

  const notify = (type: 'ok' | 'err', text: string) => {
    setActionMsg({ type, text });
    setTimeout(() => setActionMsg(null), 4000);
  };

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [m, u, b, txs, logs, reps, qreps] = await Promise.all([
        adminApi.getMetrics(),
        adminApi.listUsers(),
        adminApi.listBatches(),
        adminApi.listTransactions(),
        adminApi.getAuditLogs(),
        adminApi.listSuspiciousReports(),
        adminApi.listQualityReports(),
      ]);
      setMetrics(m);
      setUsers(u);
      setBatches(b);
      setTransactions(txs);
      setAuditLogs(logs);
      setSuspiciousReports(reps);
      setQualityReports(qreps);
    } catch (err: any) {
      notify('err', err?.message || 'Failed to load admin governance data.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleApproveBatch = async (batchId: string) => {
    try {
      await adminApi.approveBatch(batchId);
      notify('ok', `Batch ${batchId} approved by platform administrator.`);
      loadData();
    } catch (err: any) {
      notify('err', err?.message || 'Approval failed.');
    }
  };

  const handleRejectBatch = async (batchId: string) => {
    const reason = prompt('Please specify reason for rejection:');
    if (reason) {
      try {
        await adminApi.rejectBatch(batchId, reason);
        notify('ok', `Batch ${batchId} marked unapproved.`);
        loadData();
      } catch (err: any) {
        notify('err', err?.message || 'Reject action failed.');
      }
    }
  };

  const handleToggleVisibility = async (batchId: string, nextPublic: boolean) => {
    try {
      await batchApi.updateVisibility(batchId, nextPublic);
      notify('ok', `Batch ${batchId} set to ${nextPublic ? 'Public Catalog' : 'Private'}.`);
      loadData();
    } catch (err: any) {
      notify('err', err?.message || 'Visibility update failed.');
    }
  };

  const handleApproveBeekeeper = async (userId: number) => {
    try {
      const res = await adminApi.approveUser(userId);
      notify('ok', res?.message || 'Business account approved.');
      loadData();
    } catch (err: any) {
      notify('err', err?.message || 'Approval failed.');
    }
  };

  const handleToggleUser = async (userId: number) => {
    try {
      await adminApi.toggleUserStatus(userId);
      notify('ok', 'Account status updated.');
      loadData();
    } catch (err: any) {
      notify('err', err?.message || 'Could not update account status.');
    }
  };

  const handleResolveReport = async (id: number, newStatus: string) => {
    try {
      await adminApi.updateSuspiciousReportStatus(id, newStatus);
      notify('ok', `Verification alert #${id} marked ${newStatus}.`);
      loadData();
    } catch (err: any) {
      notify('err', err?.message || 'Could not update report.');
    }
  };

  const handleReviewQualityReport = async (reportId: number, status: 'Under Review' | 'Verified' | 'Rejected') => {
    const notes =
      status === 'Rejected'
        ? prompt('Enter reason for rejecting this laboratory report:') || 'Rejected during verification review'
        : undefined;
    try {
      await adminApi.reviewQualityReport(reportId, status, notes);
      notify('ok', `Quality report #${reportId} marked ${status}.`);
      loadData();
    } catch (err: any) {
      notify('err', err?.message || 'Failed to review quality report.');
    }
  };

  const filteredBatches = batches.filter((b) => {
    if (!batchSearch.trim()) return true;
    const q = batchSearch.toLowerCase();
    return (
      b.batch_id.toLowerCase().includes(q) ||
      b.product_name.toLowerCase().includes(q) ||
      (b.beekeeper_name || '').toLowerCase().includes(q)
    );
  });

  const filteredUsers = users.filter((u) => {
    if (userFilter === 'pending') return !u.is_approved && ['beekeeper', 'processor', 'distributor'].includes(u.role);
    if (userFilter === 'all') return true;
    return u.role === userFilter;
  });

  if (isLoading && !metrics) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-8">
        <div className="w-12 h-12 rounded-2xl bg-forest-900 flex items-center justify-center animate-spin">
          <Hexagon className="w-6 h-6 text-honey-500" />
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#E5E3DC]">
        <div>
          <h1 className="font-serif text-3xl font-bold text-[#18241E]">
            Admin Dashboard
          </h1>
          <p className="text-xs text-[#5E6661] mt-0.5">
            Manage batches, quality reviews, users, and verification records.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          <button
            type="button"
            onClick={() => reportApi.downloadComplianceReport('honey_production', 'excel')}
            className="hc-btn-primary cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#E2AB46]" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {actionMsg && (
        <div
          className={`p-3.5 rounded-2xl border text-xs flex items-center space-x-2 ${
            actionMsg.type === 'ok'
              ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#18241E]'
              : 'bg-[#FDF2F0] border-[#ECC3BD] text-[#7A2016]'
          }`}
        >
          {actionMsg.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 text-[#23342B] flex-shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-[#9F2D20] flex-shrink-0" />
          )}
          <span>{actionMsg.text}</span>
        </div>
      )}

      {/* KPI METRICS CARDS (100% Live Database Queries) */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          {
            label: 'Registered Users',
            val: metrics?.total_users || 0,
            sub: 'All platform accounts',
            icon: Users,
            color: 'text-forest-900',
          },
          {
            label: 'Total Beekeepers',
            val: metrics?.total_beekeepers || 0,
            sub: `${metrics?.total_apiaries || 0} registered apiaries`,
            icon: UserCheck,
            color: 'text-honey-600',
          },
          {
            label: 'Total Honey Batches',
            val: metrics?.total_batches || 0,
            sub: `${metrics?.total_production_kg || 0} kg harvested`,
            icon: Hexagon,
            color: 'text-honey-600',
          },
          {
            label: 'Confirmed Blockchain',
            val: metrics?.confirmed_blockchain_records || 0,
            sub: 'Sepolia contract verified',
            icon: ShieldCheck,
            color: 'text-[#23342B]',
          },
          {
            label: 'Pending Records',
            val: metrics?.pending_records || 0,
            sub: 'Awaiting Sepolia / confirmation',
            icon: Clock,
            color: 'text-[#B67B17]',
          },
        ].map((stat, idx) => (
          <div key={idx} className="bg-white p-5 rounded-2xl border border-sage-200 shadow-soft space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase text-sage-600">{stat.label}</span>
              <stat.icon className={`w-4 h-4 ${stat.color}`} />
            </div>
            <div className="font-serif text-2xl font-bold text-forest-900">{stat.val}</div>
            <div className="text-[10px] text-sage-500">{stat.sub}</div>
          </div>
        ))}
      </div>

      {/* TABS NAVIGATION */}
      <div className="flex space-x-2 border-b border-sage-200 pb-2 overflow-x-auto">
        {[
          { id: 'overview', label: 'Overview & Recent Registrations' },
          { id: 'batches', label: `Manage Honey Batches (${batches.length})` },
          { id: 'quality', label: `Quality Reports (${qualityReports.length})` },
          { id: 'users', label: `Manage Accounts & Beekeepers (${users.length})` },
          { id: 'ledger', label: `Blockchain Transactions (${transactions.length})` },
          { id: 'audit', label: `Verification & Audit Activity (${auditLogs.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === tab.id
                ? 'bg-forest-900 text-cream-100 shadow-sm'
                : 'text-charcoal-700 hover:bg-cream-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: OVERVIEW CHARTS & RECENT REGISTRATIONS */}
      {activeTab === 'overview' && (
        <div className="space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-7 bg-white p-6 rounded-3xl border border-sage-200 shadow-soft space-y-4">
              <div>
                <h3 className="font-serif text-base font-bold text-forest-900">Monthly Honey Yield (kg)</h3>
                <p className="text-[11px] text-sage-600">Dynamically aggregated from batch harvest dates</p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={metrics?.monthly_production || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1ede1" />
                    <XAxis dataKey="month" stroke="#A8B99A" fontSize={11} />
                    <YAxis stroke="#A8B99A" fontSize={11} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#18241E',
                        color: '#F8F5EC',
                        borderRadius: '8px',
                        border: 'none',
                        fontSize: '11px',
                      }}
                    />
                    <Bar dataKey="production_kg" fill="#B67B17" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white p-6 rounded-3xl border border-sage-200 shadow-soft space-y-4">
              <div>
                <h3 className="font-serif text-base font-bold text-forest-900">Honey Variety Distribution (kg)</h3>
                <p className="text-[11px] text-sage-600">Live production breakdown across floral varieties</p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={metrics?.regional_distribution || []}
                      cx="50%"
                      cy="50%"
                      innerRadius={50}
                      outerRadius={80}
                      paddingAngle={5}
                      dataKey="value"
                    >
                      {(metrics?.regional_distribution || []).map((_: any, index: number) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#18241E',
                        color: '#F8F5EC',
                        borderRadius: '8px',
                        border: 'none',
                        fontSize: '11px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Extended Analytics Charts (Stage Distribution, Regional Production, Beekeeper Activity & Quality Stats) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <div className="bg-white p-6 rounded-3xl border border-sage-200 shadow-soft space-y-4">
              <div>
                <h3 className="font-serif text-base font-bold text-forest-900">Batch Stage Distribution</h3>
                <p className="text-[11px] text-sage-600">Current counts across lifecycle stages from Harvested to Delivered</p>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={metrics?.stage_distribution || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1ede1" />
                    <XAxis dataKey="stage" stroke="#A8B99A" fontSize={10} />
                    <YAxis stroke="#A8B99A" fontSize={11} allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#315D45" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white p-6 rounded-3xl border border-sage-200 shadow-soft space-y-4">
              <div>
                <h3 className="font-serif text-base font-bold text-forest-900">Production by Region &amp; Beekeeper Yield</h3>
                <p className="text-[11px] text-sage-600">Live harvested kilograms grouped by origin location</p>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={(metrics?.regional_production || []).slice(0, 6)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1ede1" />
                    <XAxis dataKey="region" stroke="#A8B99A" fontSize={10} />
                    <YAxis stroke="#A8B99A" fontSize={11} />
                    <Tooltip />
                    <Bar dataKey="production_kg" fill="#18241E" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <div className="bg-white p-6 rounded-3xl border border-sage-200 shadow-soft space-y-3">
              <h3 className="font-serif text-base font-bold text-forest-900">Beekeeper Activity Leaderboard</h3>
              <div className="space-y-2 text-xs">
                {(metrics?.beekeeper_activity || []).slice(0, 5).map((bk: any, i: number) => (
                  <div key={i} className="flex items-center justify-between p-2.5 rounded-xl bg-cream-50 border border-sage-200">
                    <span className="font-semibold text-forest-900">{bk.name}</span>
                    <span className="font-mono text-sage-700">{bk.batches} batches · <b>{bk.production_kg} kg</b></span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white p-6 rounded-3xl border border-sage-200 shadow-soft space-y-3">
              <h3 className="font-serif text-base font-bold text-forest-900">Quality Report Verification Statistics</h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-2">
                {(metrics?.quality_report_stats || []).map((qs: any) => (
                  <div key={qs.status} className="p-3 rounded-2xl bg-cream-50 border border-sage-200 text-center">
                    <div className="font-serif text-xl font-bold text-forest-900">{qs.count}</div>
                    <div className="text-[10px] text-sage-700 font-semibold mt-0.5">{qs.status}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Recent Batch Registrations */}
          <div className="bg-white rounded-3xl border border-sage-200 shadow-soft overflow-hidden">
            <div className="px-6 py-4 bg-[#18241E] text-white flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Hexagon className="w-5 h-5 text-[#E2AB46]" />
                <h3 className="font-serif text-sm font-bold">Recent Batch Registrations</h3>
              </div>
              <button
                onClick={() => setActiveTab('batches')}
                className="text-[11px] text-[#E2AB46] hover:underline font-semibold"
              >
                Manage All Batches &rarr;
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-cream-100 text-sage-700 text-[10px] uppercase font-bold">
                  <tr>
                    <th className="px-6 py-3">Batch ID</th>
                    <th className="px-6 py-3">Honey Product</th>
                    <th className="px-6 py-3">Beekeeper</th>
                    <th className="px-6 py-3">Quantity</th>
                    <th className="px-6 py-3">Blockchain Status</th>
                    <th className="px-6 py-3">Catalog</th>
                    <th className="px-6 py-3 text-right">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream-100">
                  {(metrics?.recent_registrations || []).map((r: any) => (
                    <tr key={r.batch_id} className="hover:bg-cream-50">
                      <td className="px-6 py-3 font-mono font-bold text-forest-900">{r.batch_id}</td>
                      <td className="px-6 py-3 font-semibold text-charcoal-900">{r.product_name}</td>
                      <td className="px-6 py-3 text-charcoal-700">{r.beekeeper_name}</td>
                      <td className="px-6 py-3 font-mono">{r.harvest_quantity_kg} kg</td>
                      <td className="px-6 py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            r.blockchain_status === 'Confirmed'
                              ? 'bg-[#ECFDF5] text-[#18241E]'
                              : r.blockchain_status === 'Failed'
                              ? 'bg-[#FAE7E4] text-[#8F281C]'
                              : 'bg-[#FBF1D9] text-[#936110]'
                          }`}
                        >
                          {r.blockchain_status}
                        </span>
                      </td>
                      <td className="px-6 py-3 text-[11px]">{r.is_public ? 'Public' : 'Private'}</td>
                      <td className="px-6 py-3 text-right text-sage-600 font-mono text-[11px]">{r.created_at}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: MANAGE HONEY BATCHES */}
      {activeTab === 'batches' && (
        <div className="bg-white rounded-3xl border border-sage-200 shadow-soft overflow-hidden">
          <div className="px-6 py-4 border-b border-cream-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h3 className="font-serif text-base font-bold text-forest-900">
              Manage Platform Honey Batches
            </h3>
            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 text-sage-500 absolute left-3 top-2.5" />
              <input
                type="text"
                value={batchSearch}
                onChange={(e) => setBatchSearch(e.target.value)}
                placeholder="Search Batch ID, honey, or beekeeper..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-sage-300 text-xs focus:outline-none focus:ring-2 focus:ring-honey-500"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-cream-100 text-sage-700 text-[10px] uppercase font-bold">
                <tr>
                  <th className="px-5 py-3">Batch ID</th>
                  <th className="px-5 py-3">Honey Name &amp; Beekeeper</th>
                  <th className="px-5 py-3">Blockchain Status</th>
                  <th className="px-5 py-3">Admin Oversight</th>
                  <th className="px-5 py-3">Public Catalog</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-100">
                {filteredBatches.map((b) => (
                  <tr key={b.id} className="hover:bg-cream-50">
                    <td className="px-5 py-3.5 font-mono font-bold text-forest-900">{b.batch_id}</td>
                    <td className="px-5 py-3.5">
                      <div className="font-semibold text-charcoal-900">{b.product_name}</div>
                      <div className="text-[11px] text-sage-600">
                        {b.beekeeper_name} &bull; {b.honey_variety} &bull; {b.harvest_quantity_kg} kg
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          b.blockchain_status === 'Confirmed'
                            ? 'bg-[#ECFDF5] text-[#18241E]'
                            : b.blockchain_status === 'Failed'
                            ? 'bg-[#FAE7E4] text-[#8F281C]'
                            : 'bg-[#FBF1D9] text-[#936110]'
                        }`}
                      >
                        {b.blockchain_status || 'Not Registered'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      {b.is_approved_by_admin ? (
                        <span className="text-[#23342B] font-bold inline-flex items-center space-x-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Approved</span>
                        </span>
                      ) : (
                        <span className="text-[#B67B17] font-semibold">Pending Approval</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <button
                        onClick={() => handleToggleVisibility(b.batch_id, !b.is_public)}
                        className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold cursor-pointer ${
                          b.is_public
                            ? 'bg-[#ECFDF5] border-[#6EE7B7] text-[#18241E]'
                            : 'bg-cream-50 border-sage-300 text-charcoal-700'
                        }`}
                      >
                        {b.is_public ? 'Public (Hide)' : 'Private (Publish)'}
                      </button>
                    </td>
                    <td className="px-5 py-3.5 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        onClick={() => onNavigate('verify-public', b.batch_id)}
                        className="px-3 py-1.5 rounded-xl shadow-xs border border-sage-300 text-[10px] font-semibold text-forest-900 hover:bg-cream-100 inline-flex items-center space-x-1"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Inspect</span>
                      </button>
                      {!b.is_approved_by_admin ? (
                        <button
                          onClick={() => handleApproveBatch(b.batch_id)}
                          className="px-3 py-1.5 rounded-xl shadow-xs bg-forest-900 text-cream-100 text-[10px] font-semibold hover:bg-forest-800 inline-flex items-center space-x-1"
                        >
                          <CheckCircle2 className="w-3 h-3 text-honey-400" />
                          <span>Approve</span>
                        </button>
                      ) : (
                        <button
                          onClick={() => handleRejectBatch(b.batch_id)}
                          className="px-3 py-1.5 rounded-xl shadow-xs bg-[#FDF2F0] border border-[#ECC3BD] text-[#9F2D20] text-[10px] font-semibold hover:bg-[#FAE7E4] inline-flex items-center space-x-1"
                        >
                          <XCircle className="w-3 h-3" />
                          <span>Revoke</span>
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

      {/* TAB 2B: QUALITY REPORTS REVIEW */}
      {activeTab === 'quality' && (
        <div className="bg-white rounded-3xl border border-sage-200 shadow-soft overflow-hidden">
          <div className="px-6 py-4 border-b border-cream-200 flex items-center justify-between">
            <div>
              <h3 className="font-serif text-base font-bold text-forest-900">Laboratory Quality Reports Review</h3>
              <p className="text-[11px] text-sage-600">
                Uploaded certificates remain unverified until explicitly reviewed (`Submitted → Under Review → Verified / Rejected`).
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-cream-100 text-sage-700 text-[10px] uppercase font-bold">
                <tr>
                  <th className="px-5 py-3">Batch &amp; Cert #</th>
                  <th className="px-5 py-3">Lab &amp; Metrics</th>
                  <th className="px-5 py-3">Submitted By</th>
                  <th className="px-5 py-3">Review Status</th>
                  <th className="px-5 py-3 text-right">Review Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-100">
                {qualityReports.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-8 text-center text-sage-600">
                      No quality reports submitted yet.
                    </td>
                  </tr>
                ) : (
                  qualityReports.map((qr) => (
                    <tr key={qr.id} className="hover:bg-cream-50">
                      <td className="px-5 py-3.5">
                        <div className="font-mono font-bold text-forest-900">{qr.batch_id}</div>
                        <div className="text-[10px] text-sage-600 font-mono">{qr.certificate_number}</div>
                      </td>
                      <td className="px-5 py-3.5 text-charcoal-800">
                        <div className="font-semibold">{qr.lab_name}</div>
                        <div className="text-[10px] text-sage-600">
                          Moisture {qr.moisture_percent}% · HMF {qr.hmf_value_mg_kg} mg/kg · Acidity {qr.acidity_meq_kg}
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-charcoal-700">{qr.submitted_by_name}</td>
                      <td className="px-5 py-3.5">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                            qr.review_status === 'Verified'
                              ? 'bg-[#ECFDF5] text-[#18241E]'
                              : qr.review_status === 'Rejected'
                              ? 'bg-[#FAE7E4] text-[#8F281C]'
                              : 'bg-[#FBF1D9] text-[#936110]'
                          }`}
                        >
                          {qr.review_status}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          onClick={() => handleReviewQualityReport(qr.id, 'Under Review')}
                          className="px-3 py-1.5 rounded-xl shadow-xs border border-sage-300 text-[10px] font-semibold hover:bg-cream-100"
                        >
                          Under Review
                        </button>
                        <button
                          onClick={() => handleReviewQualityReport(qr.id, 'Verified')}
                          className="px-3 py-1.5 rounded-xl shadow-xs bg-forest-900 text-cream-100 text-[10px] font-semibold hover:bg-forest-800"
                        >
                          Verify
                        </button>
                        <button
                          onClick={() => handleReviewQualityReport(qr.id, 'Rejected')}
                          className="px-3 py-1.5 rounded-xl shadow-xs bg-[#FDF2F0] border border-[#ECC3BD] text-[#9F2D20] text-[10px] font-semibold hover:bg-[#FAE7E4]"
                        >
                          Reject
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: USERS & BEEKEEPERS MANAGEMENT */}
      {activeTab === 'users' && (
        <div className="bg-white rounded-3xl border border-sage-200 shadow-soft overflow-hidden">
          <div className="px-6 py-4 border-b border-cream-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h3 className="font-serif text-base font-bold text-forest-900">
              Manage Platform Users &amp; Partner Approvals
            </h3>
            <div className="flex flex-wrap gap-1.5 text-xs">
              {(
                [
                  { id: 'all', label: `All (${users.length})` },
                  {
                    id: 'pending',
                    label: `Pending Approval (${users.filter((u) => !u.is_approved && ['beekeeper', 'processor', 'distributor'].includes(u.role)).length})`,
                  },
                  { id: 'beekeeper', label: `Beekeepers (${users.filter((u) => u.role === 'beekeeper').length})` },
                  { id: 'processor', label: `Processors (${users.filter((u) => u.role === 'processor').length})` },
                  { id: 'distributor', label: `Distributors (${users.filter((u) => u.role === 'distributor').length})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  onClick={() => setUserFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg font-semibold ${
                    userFilter === f.id ? 'bg-forest-900 text-cream-100' : 'bg-cream-100 text-charcoal-700'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-cream-100 text-sage-700 text-[10px] uppercase font-bold">
                <tr>
                  <th className="px-6 py-3">Name</th>
                  <th className="px-6 py-3">Email &amp; Region</th>
                  <th className="px-6 py-3">Role</th>
                  <th className="px-6 py-3">Farm / Certification</th>
                  <th className="px-6 py-3">Status</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-100">
                {filteredUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-cream-50 transition-colors">
                    <td className="px-6 py-3.5 font-bold text-forest-900">{u.full_name}</td>
                    <td className="px-6 py-3.5">
                      <div className="text-charcoal-800">{u.email}</div>
                      {(u.village_city || u.state) && (
                        <div className="text-[10px] text-sage-600">
                          {[u.village_city, u.state].filter(Boolean).join(', ')}
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-3.5 capitalize">
                      <span className="px-2 py-0.5 rounded-full bg-cream-200 font-semibold text-[10px] text-forest-900">
                        {u.role}
                      </span>
                    </td>
                    <td className="px-6 py-3.5 text-charcoal-700">
                      <div>{u.farm_name || u.organization || 'Independent'}</div>
                      {['beekeeper', 'processor', 'distributor'].includes(u.role) && (
                        <div className={`text-[10px] font-semibold ${u.is_approved ? 'text-[#23342B]' : 'text-[#B67B17]'}`}>
                          {u.is_approved ? `Approved ${u.role}` : 'Approval Pending'}
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-3.5">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          u.is_active ? 'bg-[#ECFDF5] text-[#18241E]' : 'bg-[#FAE7E4] text-[#8F281C]'
                        }`}
                      >
                        {u.is_active ? 'Active' : 'Suspended'}
                      </span>
                    </td>
                    <td className="px-6 py-3.5 text-right space-x-2 whitespace-nowrap">
                      {['beekeeper', 'processor', 'distributor'].includes(u.role) && !u.is_approved && (
                        <button
                          onClick={() => handleApproveBeekeeper(u.id)}
                          className="px-3 py-1.5 rounded-xl shadow-xs bg-forest-900 text-cream-100 text-[10px] font-semibold hover:bg-forest-800"
                        >
                          Approve
                        </button>
                      )}
                      {u.id !== currentUser?.id && (
                        <button
                          onClick={() => handleToggleUser(u.id)}
                          className={`px-3 py-1.5 rounded-xl shadow-xs border text-[10px] font-semibold ${
                            u.is_active
                              ? 'border-[#ECC3BD] text-[#9F2D20] hover:bg-[#FDF2F0]'
                              : 'border-[#6EE7B7] text-[#18241E] hover:bg-[#ECFDF5]'
                          }`}
                        >
                          {u.is_active ? 'Suspend' : 'Activate'}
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

      {/* TAB 4: BLOCKCHAIN TRANSACTIONS */}
      {activeTab === 'ledger' && (
        <div className="bg-white rounded-3xl border border-sage-200 shadow-soft overflow-hidden">
          <div className="px-6 py-4 bg-[#18241E] text-white flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Link2 className="w-5 h-5 text-[#E2AB46]" />
              <h3 className="font-serif text-sm font-bold">Blockchain Registration &amp; Event Transactions</h3>
            </div>
            <span className="text-[11px] font-mono text-[#D6D3D1]">Ethereum Sepolia Contract Ledger</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-cream-100 text-sage-700 text-[10px] uppercase font-bold">
                <tr>
                  <th className="px-5 py-3">Timestamp</th>
                  <th className="px-5 py-3">Type</th>
                  <th className="px-5 py-3">Batch ID</th>
                  <th className="px-5 py-3">Stage / Event</th>
                  <th className="px-5 py-3">Transaction Hash</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Explorer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-100">
                {transactions.map((t, i) => (
                  <tr key={i} className="hover:bg-cream-50">
                    <td className="px-5 py-3 font-mono text-[11px] text-sage-600">{t.timestamp || '—'}</td>
                    <td className="px-5 py-3 font-semibold text-forest-900">{t.record_kind}</td>
                    <td className="px-5 py-3 font-mono font-bold text-forest-900">{t.batch_id || '—'}</td>
                    <td className="px-5 py-3 text-charcoal-800">{t.stage}</td>
                    <td className="px-5 py-3 font-mono text-[11px] text-honey-700 max-w-[180px] truncate">
                      {t.transaction_hash || 'Not submitted'}
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          t.blockchain_status === 'Confirmed'
                            ? 'bg-[#ECFDF5] text-[#18241E]'
                            : t.blockchain_status === 'Failed'
                            ? 'bg-[#FAE7E4] text-[#8F281C]'
                            : 'bg-[#FBF1D9] text-[#936110]'
                        }`}
                      >
                        {t.blockchain_status}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right">
                      {t.explorer_url ? (
                        <a
                          href={t.explorer_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center space-x-1 text-forest-900 font-semibold hover:underline"
                        >
                          <span>Sepolia</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <span className="text-sage-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: VERIFICATION ACTIVITY & AUDIT LOGS */}
      {activeTab === 'audit' && (
        <div className="space-y-6">
          {suspiciousReports.length > 0 && (
            <div className="bg-white rounded-3xl border border-[#ECC3BD] shadow-soft overflow-hidden">
              <div className="px-6 py-4 bg-[#FDF2F0] border-b border-[#ECC3BD] flex items-center justify-between">
                <h3 className="font-serif text-sm font-bold text-[#7A2016] flex items-center space-x-2">
                  <AlertTriangle className="w-4 h-4 text-[#B53729]" />
                  <span>Consumer Verification &amp; Suspicious Packaging Alerts ({suspiciousReports.length})</span>
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-cream-100 text-sage-700 text-[10px] uppercase font-bold">
                    <tr>
                      <th className="px-5 py-3">Date</th>
                      <th className="px-5 py-3">Batch ID</th>
                      <th className="px-5 py-3">Reporter</th>
                      <th className="px-5 py-3">Reason</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-100">
                    {suspiciousReports.map((rep) => (
                      <tr key={rep.id}>
                        <td className="px-5 py-3 font-mono text-[11px]">{rep.created_at}</td>
                        <td className="px-5 py-3 font-mono font-bold">{rep.batch_id}</td>
                        <td className="px-5 py-3">{rep.reporter_name}</td>
                        <td className="px-5 py-3">{rep.reason}</td>
                        <td className="px-5 py-3 font-semibold">{rep.status}</td>
                        <td className="px-5 py-3 text-right">
                          {rep.status === 'Under Review' && (
                            <button
                              onClick={() => handleResolveReport(rep.id, 'Resolved')}
                              className="px-3 py-1.5 rounded-xl shadow-xs bg-forest-900 text-cream-100 text-[10px] font-semibold"
                            >
                              Mark Resolved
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

          <div className="bg-white rounded-3xl border border-sage-200 shadow-soft overflow-hidden">
            <div className="px-6 py-4 border-b border-cream-200">
              <h3 className="font-serif text-sm font-bold text-forest-900">
                Verification &amp; System Audit Activity Log
              </h3>
            </div>
            <div className="divide-y divide-cream-100 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-cream-100 text-sage-700 text-[10px] uppercase font-bold">
                  <tr>
                    <th className="px-6 py-3">Timestamp</th>
                    <th className="px-6 py-3">Action</th>
                    <th className="px-6 py-3">User</th>
                    <th className="px-6 py-3">Entity</th>
                    <th className="px-6 py-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream-100">
                  {auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-cream-50 transition-colors">
                      <td className="px-6 py-3 text-sage-600 font-mono text-[11px]">{log.timestamp}</td>
                      <td className="px-6 py-3 font-semibold text-forest-900">{log.action}</td>
                      <td className="px-6 py-3 text-charcoal-700">
                        {log.user_name} ({log.user_role})
                      </td>
                      <td className="px-6 py-3 font-mono text-[11px] text-honey-700">
                        {log.entity_type} #{log.entity_id}
                      </td>
                      <td className="px-6 py-3 text-charcoal-700">{log.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
