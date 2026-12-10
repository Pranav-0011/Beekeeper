import React, { useState, useEffect, useCallback } from 'react';
import {
  CheckCircle2,
  Circle,
  Plus,
  Trash2,
  Calendar,
  Droplet,
  TrendingUp,
  TrendingDown,
  Wallet,
  Wifi,
  WifiOff,
  RefreshCw,
  AlertTriangle,
  Syringe,
  BarChart3,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { beekeepingApi } from '../api/client';
import { Apiary, Beehive } from '../types';

export interface OfflineQueueItem {
  id: string;
  kind: 'inspection' | 'treatment' | 'task';
  label: string;
  payload: any;
  createdAt: string;
}

const OFFLINE_QUEUE_KEY = 'honeychain_offline_field_queue';

export function readOfflineQueue(): OfflineQueueItem[] {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineItem(item: Omit<OfflineQueueItem, 'id' | 'createdAt'>): OfflineQueueItem[] {
  const next: OfflineQueueItem[] = [
    ...readOfflineQueue(),
    {
      ...item,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toLocaleTimeString(),
    },
  ];
  localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(next));
  return next;
}

/* ============================================================================
   1. OFFLINE FIELD MODE & SYNC BANNER
   ============================================================================ */
interface OfflineBarProps {
  offlineMode: boolean;
  onToggleOfflineMode: (val: boolean) => void;
  queueCount: number;
  onSyncComplete: () => void;
  onNotify: (msg: string) => void;
}

export const OfflineFieldSyncBar: React.FC<OfflineBarProps> = ({
  offlineMode,
  onToggleOfflineMode,
  queueCount,
  onSyncComplete,
  onNotify,
}) => {
  const [browserOnline, setBrowserOnline] = useState<boolean>(navigator.onLine);
  const [syncing, setSyncing] = useState(false);

  const syncQueue = useCallback(async () => {
    const items = readOfflineQueue();
    if (items.length === 0) return;
    setSyncing(true);
    const remaining: OfflineQueueItem[] = [];
    let synced = 0;
    for (const item of items) {
      try {
        if (item.kind === 'inspection') {
          await beekeepingApi.recordInspection(item.payload);
        } else if (item.kind === 'treatment') {
          await beekeepingApi.createTreatment(item.payload);
        } else if (item.kind === 'task') {
          await beekeepingApi.createTask(item.payload);
        }
        synced += 1;
      } catch {
        remaining.push(item);
      }
    }
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(remaining));
    setSyncing(false);
    if (synced > 0) {
      onNotify(`Synced ${synced} offline field ${synced === 1 ? 'record' : 'records'} to server.`);
      onSyncComplete();
    }
  }, [onNotify, onSyncComplete]);

  useEffect(() => {
    const goOnline = () => {
      setBrowserOnline(true);
      if (!offlineMode) syncQueue();
    };
    const goOffline = () => setBrowserOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, [offlineMode, syncQueue]);

  const effectiveOffline = !browserOnline || offlineMode;

  return (
    <div
      className={`rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
        effectiveOffline
          ? 'bg-[#FDF9F0] border-[#F3E2BA] text-[#754D0D]'
          : 'bg-white border-[#E5E3DC] text-[#5E6661]'
      }`}
    >
      <div className="flex items-center space-x-2.5">
        {effectiveOffline ? (
          <WifiOff className="w-4 h-4 text-[#B67B17] flex-shrink-0" />
        ) : (
          <Wifi className="w-4 h-4 text-[#059669] flex-shrink-0" />
        )}
        <span>
          {effectiveOffline
            ? 'Offline Field Mode active — inspections, treatments, and tasks queue locally until back online.'
            : 'Field Sync Online — all apiary records sync directly.'}
        </span>
        {queueCount > 0 && (
          <span className="px-2 py-0.5 rounded-full bg-[#18241E] text-white font-mono text-[10px] font-bold">
            {queueCount} queued
          </span>
        )}
      </div>

      <div className="flex items-center space-x-2">
        {queueCount > 0 && !effectiveOffline && (
          <button
            type="button"
            onClick={syncQueue}
            disabled={syncing}
            className="hc-btn-primary py-1.5 px-3 text-[11px]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Syncing...' : 'Sync Now'}</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => onToggleOfflineMode(!offlineMode)}
          className="hc-btn-secondary py-1.5 px-3 text-[11px]"
        >
          {offlineMode ? 'Go Online & Sync' : 'Offline Mode'}
        </button>
      </div>
    </div>
  );
};

/* ============================================================================
   2. TREATMENTS & FEEDINGS PANEL
   ============================================================================ */
interface TreatmentsPanelProps {
  hives: Beehive[];
  offlineMode: boolean;
  onQueued: () => void;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
}

export const TreatmentsAndFeedingsPanel: React.FC<TreatmentsPanelProps> = ({
  hives,
  offlineMode,
  onQueued,
  onNotify,
  onError,
}) => {
  const [records, setRecords] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({
    beehive_id: hives[0]?.id || 0,
    record_type: 'Treatment',
    product_name: '',
    dosage: '',
    applied_date: new Date().toISOString().split('T')[0],
    next_due_date: '',
    notes: '',
  });

  useEffect(() => {
    if (hives.length > 0 && !form.beehive_id) {
      setForm((prev) => ({ ...prev, beehive_id: hives[0].id }));
    }
  }, [hives, form.beehive_id]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await beekeepingApi.getTreatments();
      setRecords(Array.isArray(data) ? data : []);
    } catch {
      setRecords([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.beehive_id || !form.product_name.trim()) return;

    if (!navigator.onLine || offlineMode) {
      enqueueOfflineItem({
        kind: 'treatment',
        label: `${form.record_type}: ${form.product_name}`,
        payload: { ...form, beehive_id: Number(form.beehive_id) },
      });
      onQueued();
      onNotify(`Saved ${form.record_type.toLowerCase()} offline — will sync automatically.`);
      setForm((prev) => ({ ...prev, product_name: '', dosage: '', notes: '' }));
      return;
    }

    try {
      await beekeepingApi.createTreatment({ ...form, beehive_id: Number(form.beehive_id) });
      onNotify(`${form.record_type} recorded for hive.`);
      setForm((prev) => ({ ...prev, product_name: '', dosage: '', notes: '' }));
      load();
    } catch (err: any) {
      onError(err?.message || 'Failed to log record.');
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-[#E5E3DC] shadow-soft p-6 space-y-5">
      <div className="flex items-center justify-between pb-3 border-b border-[#F3F1EC]">
        <div className="flex items-center space-x-2">
          <Syringe className="w-4 h-4 text-[#B67B17]" />
          <h2 className="font-serif text-lg font-bold text-[#18241E]">
            Treatments &amp; Feedings Log
          </h2>
        </div>
        <span className="text-xs text-[#5E6661]">{records.length} logged</span>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs items-end">
        <div>
          <label className="block font-semibold text-[#18241E] mb-1">Hive</label>
          <select
            required
            value={form.beehive_id}
            onChange={(e) => setForm({ ...form, beehive_id: Number(e.target.value) })}
            className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8] bg-white"
          >
            {hives.length === 0 ? (
              <option value={0}>No hives available</option>
            ) : (
              hives.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.hive_code}
                </option>
              ))
            )}
          </select>
        </div>
        <div>
          <label className="block font-semibold text-[#18241E] mb-1">Type</label>
          <select
            value={form.record_type}
            onChange={(e) => setForm({ ...form, record_type: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8] bg-white"
          >
            <option value="Treatment">Treatment</option>
            <option value="Feeding">Feeding</option>
          </select>
        </div>
        <div>
          <label className="block font-semibold text-[#18241E] mb-1">Product / Feed</label>
          <input
            type="text"
            required
            value={form.product_name}
            onChange={(e) => setForm({ ...form, product_name: e.target.value })}
            placeholder="Oxalic Acid / 1:1 Syrup"
            className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8]"
          />
        </div>
        <div>
          <label className="block font-semibold text-[#18241E] mb-1">Dosage</label>
          <input
            type="text"
            value={form.dosage}
            onChange={(e) => setForm({ ...form, dosage: e.target.value })}
            placeholder="e.g. 2g / 1.5L"
            className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8]"
          />
        </div>
        <div>
          <label className="block font-semibold text-[#18241E] mb-1">Date</label>
          <input
            type="date"
            required
            value={form.applied_date}
            onChange={(e) => setForm({ ...form, applied_date: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8]"
          />
        </div>
        <button
          type="submit"
          disabled={hives.length === 0}
          className="hc-btn-primary py-2.5 w-full"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Log</span>
        </button>
      </form>

      {loading ? (
        <p className="text-xs text-[#707872] py-4 text-center">Loading records...</p>
      ) : records.length === 0 ? (
        <p className="text-xs text-[#707872] py-4 text-center">
          No treatments or feedings logged yet.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FAF9F6] text-[#5E6661] text-[10px] uppercase font-bold">
              <tr>
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Hive</th>
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5">Product</th>
                <th className="px-4 py-2.5">Dosage</th>
                <th className="px-4 py-2.5 text-right">Remove</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3F1EC]">
              {records.map((r) => (
                <tr key={r.id} className="hover:bg-[#FAF9F6]">
                  <td className="px-4 py-2.5 font-mono text-[#5E6661]">{r.applied_date}</td>
                  <td className="px-4 py-2.5 font-mono font-semibold text-[#18241E]">{r.hive_code}</td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                        r.record_type === 'Feeding'
                          ? 'bg-[#FDF9F0] border-[#F3E2BA] text-[#936110]'
                          : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                      }`}
                    >
                      {r.record_type === 'Feeding' ? (
                        <Droplet className="w-3 h-3" />
                      ) : (
                        <Syringe className="w-3 h-3" />
                      )}
                      <span>{r.record_type}</span>
                    </span>
                  </td>
                  <td className="px-4 py-2.5 font-semibold text-[#18241E]">{r.product_name}</td>
                  <td className="px-4 py-2.5 text-[#5E6661]">{r.dosage || '—'}</td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={async () => {
                        await beekeepingApi.deleteTreatment(r.id);
                        load();
                      }}
                      className="text-[#707872] hover:text-[#991B1B] p-1 cursor-pointer"
                      title="Delete"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   3. TASKS & SEASONAL PLANNER TAB
   ============================================================================ */
interface TasksPanelProps {
  apiaries: Apiary[];
  hives: Beehive[];
  calendar: any[];
  offlineMode: boolean;
  onQueued: () => void;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
}

export const TasksAndCalendarPanel: React.FC<TasksPanelProps> = ({
  apiaries,
  hives,
  calendar,
  offlineMode,
  onQueued,
  onNotify,
  onError,
}) => {
  const [tasks, setTasks] = useState<any[]>([]);
  const [filter, setFilter] = useState<'all' | 'open' | 'overdue' | 'done'>('all');
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({
    title: '',
    category: 'Inspection',
    apiary_id: '',
    beehive_id: '',
    due_date: new Date().toISOString().split('T')[0],
    priority: 'Medium',
  });

  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      const data = await beekeepingApi.getTasks();
      setTasks(Array.isArray(data) ? data : []);
    } catch {
      setTasks([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    const payload = {
      title: form.title.trim(),
      category: form.category,
      apiary_id: form.apiary_id ? Number(form.apiary_id) : null,
      beehive_id: form.beehive_id ? Number(form.beehive_id) : null,
      due_date: form.due_date,
      priority: form.priority,
    };

    if (!navigator.onLine || offlineMode) {
      enqueueOfflineItem({
        kind: 'task',
        label: `Task: ${payload.title}`,
        payload,
      });
      onQueued();
      onNotify('Task queued offline — will sync when online.');
      setForm((p) => ({ ...p, title: '' }));
      return;
    }

    try {
      await beekeepingApi.createTask(payload);
      onNotify('Task scheduled.');
      setForm((p) => ({ ...p, title: '' }));
      loadTasks();
    } catch (err: any) {
      onError(err?.message || 'Failed to schedule task.');
    }
  };

  const visibleTasks = tasks.filter((t) => {
    if (filter === 'open') return !t.is_completed;
    if (filter === 'done') return t.is_completed;
    if (filter === 'overdue') return t.is_overdue;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-[#E5E3DC] shadow-soft p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#F3F1EC]">
          <div>
            <h2 className="font-serif text-xl font-bold text-[#18241E]">Apiary Task Planner</h2>
            <p className="text-xs text-[#5E6661]">Schedule hive checks, supering, treatments, and harvest dates.</p>
          </div>
          <div className="flex items-center gap-1.5">
            {(['all', 'open', 'overdue', 'done'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold capitalize cursor-pointer border ${
                  filter === f
                    ? 'bg-[#18241E] text-white border-[#18241E]'
                    : 'bg-[#FAF9F6] text-[#5E6661] border-[#E5E3DC]'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleAddTask} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs items-end">
          <div className="lg:col-span-2">
            <label className="block font-semibold text-[#18241E] mb-1">Task Title</label>
            <input
              type="text"
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g. Check honey supers & queen cells"
              className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8]"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#18241E] mb-1">Category</label>
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8] bg-white"
            >
              <option value="Inspection">Inspection</option>
              <option value="Supering">Supering</option>
              <option value="Treatment">Treatment</option>
              <option value="Feeding">Feeding</option>
              <option value="Harvest">Harvest</option>
              <option value="Equipment">Equipment</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-[#18241E] mb-1">Apiary</label>
            <select
              value={form.apiary_id}
              onChange={(e) => setForm({ ...form, apiary_id: e.target.value, beehive_id: '' })}
              className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8] bg-white"
            >
              <option value="">All Apiaries</option>
              {apiaries.map((ap) => (
                <option key={ap.id} value={ap.id}>
                  {ap.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-[#18241E] mb-1">Hive (Optional)</label>
            <select
              value={form.beehive_id}
              onChange={(e) => setForm({ ...form, beehive_id: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8] bg-white"
            >
              <option value="">All Hives</option>
              {hives
                .filter((h) => !form.apiary_id || h.apiary_id === Number(form.apiary_id))
                .map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.hive_code}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-[#18241E] mb-1">Due Date</label>
            <input
              type="date"
              required
              value={form.due_date}
              onChange={(e) => setForm({ ...form, due_date: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8]"
            />
          </div>
          <div className="flex gap-2">
            <select
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value })}
              className="px-2.5 py-2 rounded-xl border border-[#D5D2C8] bg-white"
            >
              <option value="Low">Low</option>
              <option value="Medium">Med</option>
              <option value="High">High</option>
            </select>
            <button type="submit" className="hc-btn-primary py-2 px-4 flex-1">
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </div>
        </form>

        {loading ? (
          <p className="text-xs text-[#707872] py-6 text-center">Loading tasks...</p>
        ) : visibleTasks.length === 0 ? (
          <p className="text-xs text-[#707872] py-6 text-center">No matching tasks scheduled.</p>
        ) : (
          <div className="divide-y divide-[#F3F1EC] border border-[#E5E3DC] rounded-xl overflow-hidden">
            {visibleTasks.map((t) => (
              <div
                key={t.id}
                className={`p-3.5 flex items-center justify-between gap-3 text-xs ${
                  t.is_completed ? 'bg-[#FAF9F6] opacity-70' : 'bg-white'
                }`}
              >
                <div className="flex items-center space-x-3 min-w-0">
                  <button
                    type="button"
                    onClick={async () => {
                      await beekeepingApi.toggleTask(t.id);
                      loadTasks();
                    }}
                    className="text-[#B67B17] hover:text-[#18241E] flex-shrink-0 cursor-pointer"
                  >
                    {t.is_completed ? (
                      <CheckCircle2 className="w-5 h-5 text-[#059669]" />
                    ) : (
                      <Circle className="w-5 h-5" />
                    )}
                  </button>
                  <div className="min-w-0">
                    <div
                      className={`font-semibold text-[#18241E] truncate ${
                        t.is_completed ? 'line-through text-[#707872]' : ''
                      }`}
                    >
                      {t.title}
                    </div>
                    <div className="text-[11px] text-[#5E6661] flex flex-wrap items-center gap-2 mt-0.5">
                      <span>{t.category}</span>
                      {t.apiary_name && <span>&bull; {t.apiary_name}</span>}
                      {t.hive_code && <span className="font-mono">&bull; {t.hive_code}</span>}
                      <span>&bull; Due {t.due_date}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center space-x-2 flex-shrink-0">
                  {t.is_overdue && (
                    <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-[10px] font-semibold">
                      <AlertTriangle className="w-3 h-3" />
                      <span>Overdue</span>
                    </span>
                  )}
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                      t.priority === 'High'
                        ? 'bg-[#FDF9F0] border-[#F3E2BA] text-[#936110]'
                        : 'bg-[#FAF9F6] border-[#E5E3DC] text-[#5E6661]'
                    }`}
                  >
                    {t.priority}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await beekeepingApi.deleteTask(t.id);
                      loadTasks();
                    }}
                    className="text-[#707872] hover:text-[#991B1B] p-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Seasonal Calendar */}
      {calendar.length > 0 && (
        <div className="bg-white rounded-2xl border border-[#E5E3DC] shadow-soft p-6 space-y-4">
          <h3 className="font-serif text-lg font-bold text-[#18241E] flex items-center space-x-2">
            <Calendar className="w-4 h-4 text-[#B67B17]" />
            <span>Seasonal Apicultural Calendar</span>
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {calendar.map((c, i) => (
              <div key={i} className="p-4 bg-[#FAF9F6] rounded-xl border border-[#E5E3DC] space-y-1.5 text-xs">
                <div className="font-serif font-bold text-[#18241E] text-sm">{c.season}</div>
                <div className="text-[10px] font-bold text-[#B67B17] uppercase">{c.focus}</div>
                <p className="text-[11px] text-[#5E6661]">Flora: {c.nectar_sources}</p>
                <div className="pt-1.5 border-t border-[#E5E3DC] text-[10px] text-[#707872]">
                  Harvest: {c.harvest_window}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   4. FINANCES & ANALYTICS TAB
   ============================================================================ */
interface FinancesPanelProps {
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
}

export const FinancesAndAnalyticsPanel: React.FC<FinancesPanelProps> = ({
  onNotify,
  onError,
}) => {
  const [finData, setFinData] = useState<{
    entries: any[];
    summary: { total_income: number; total_expense: number; net_balance: number };
  }>({ entries: [], summary: { total_income: 0, total_expense: 0, net_balance: 0 } });
  const [analytics, setAnalytics] = useState<any>(null);
  const [form, setForm] = useState({
    entry_type: 'Income',
    category: 'Honey Sales',
    description: '',
    amount: '',
    entry_date: new Date().toISOString().split('T')[0],
    apiary_id: '',
  });

  const loadAll = useCallback(async () => {
    try {
      const [fin, ana] = await Promise.all([
        beekeepingApi.getFinances(),
        beekeepingApi.getAnalytics(),
      ]);
      if (fin) setFinData(fin);
      if (ana) setAnalytics(ana);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleAddFinance = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(form.amount);
    if (!amt || amt <= 0) {
      onError('Enter a valid amount greater than 0.');
      return;
    }
    try {
      await beekeepingApi.createFinance({
        entry_type: form.entry_type,
        category: form.category,
        description: form.description.trim(),
        amount: amt,
        entry_date: form.entry_date,
        apiary_id: form.apiary_id ? Number(form.apiary_id) : null,
      });
      onNotify(`${form.entry_type} entry added.`);
      setForm((p) => ({ ...p, description: '', amount: '' }));
      loadAll();
    } catch (err: any) {
      onError(err?.message || 'Failed to add entry.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Financial & Production Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-[#E5E3DC] shadow-soft space-y-1">
          <div className="flex items-center justify-between text-xs text-[#5E6661]">
            <span>Total Income</span>
            <TrendingUp className="w-4 h-4 text-[#059669]" />
          </div>
          <div className="font-serif text-2xl font-bold text-[#065F46]">
            &#8377;{finData.summary.total_income.toLocaleString()}
          </div>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-[#E5E3DC] shadow-soft space-y-1">
          <div className="flex items-center justify-between text-xs text-[#5E6661]">
            <span>Total Expenses</span>
            <TrendingDown className="w-4 h-4 text-[#991B1B]" />
          </div>
          <div className="font-serif text-2xl font-bold text-[#991B1B]">
            &#8377;{finData.summary.total_expense.toLocaleString()}
          </div>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-[#E5E3DC] shadow-soft space-y-1">
          <div className="flex items-center justify-between text-xs text-[#5E6661]">
            <span>Net Balance</span>
            <Wallet className="w-4 h-4 text-[#B67B17]" />
          </div>
          <div className="font-serif text-2xl font-bold text-[#18241E]">
            &#8377;{finData.summary.net_balance.toLocaleString()}
          </div>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-[#E5E3DC] shadow-soft space-y-1">
          <div className="flex items-center justify-between text-xs text-[#5E6661]">
            <span>Harvest Yield</span>
            <BarChart3 className="w-4 h-4 text-[#B67B17]" />
          </div>
          <div className="font-serif text-2xl font-bold text-[#18241E]">
            {analytics?.kpis?.total_yield_kg ?? 0} kg
          </div>
        </div>
      </div>

      {/* Charts: Monthly Honey Yield & Income vs Expense */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-2xl border border-[#E5E3DC] shadow-soft space-y-3">
          <h3 className="font-serif text-base font-bold text-[#18241E]">Monthly Honey Yield (kg)</h3>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics?.monthly_yield || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E3DC" />
                <XAxis dataKey="month" stroke="#5E6661" fontSize={11} />
                <YAxis stroke="#5E6661" fontSize={11} />
                <Tooltip />
                <Bar dataKey="yield_kg" fill="#D19428" radius={[6, 6, 0, 0]} name="Yield (kg)" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-[#E5E3DC] shadow-soft space-y-3">
          <h3 className="font-serif text-base font-bold text-[#18241E]">Income vs Expenses</h3>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics?.monthly_finance || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E3DC" />
                <XAxis dataKey="month" stroke="#5E6661" fontSize={11} />
                <YAxis stroke="#5E6661" fontSize={11} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="income" fill="#18241E" radius={[6, 6, 0, 0]} name="Income" />
                <Bar dataKey="expense" fill="#D19428" radius={[6, 6, 0, 0]} name="Expense" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Expense & Sales Ledger */}
      <div className="bg-white rounded-2xl border border-[#E5E3DC] shadow-soft p-6 space-y-5">
        <h3 className="font-serif text-lg font-bold text-[#18241E]">Expenses &amp; Honey Sales</h3>

        <form onSubmit={handleAddFinance} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs items-end">
          <div>
            <label className="block font-semibold text-[#18241E] mb-1">Type</label>
            <select
              value={form.entry_type}
              onChange={(e) =>
                setForm({
                  ...form,
                  entry_type: e.target.value,
                  category: e.target.value === 'Income' ? 'Honey Sales' : 'Equipment',
                })
              }
              className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8] bg-white"
            >
              <option value="Income">Income</option>
              <option value="Expense">Expense</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-[#18241E] mb-1">Category</label>
            <input
              type="text"
              required
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              placeholder="Honey Sales / Equipment"
              className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8]"
            />
          </div>
          <div className="lg:col-span-2">
            <label className="block font-semibold text-[#18241E] mb-1">Description</label>
            <input
              type="text"
              required
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="e.g. 50 glass jars or 20kg Acacia sale"
              className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8]"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#18241E] mb-1">Amount (&#8377;)</label>
            <input
              type="number"
              min="1"
              step="0.01"
              required
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              placeholder="1500"
              className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8]"
            />
          </div>
          <div className="flex gap-2">
            <input
              type="date"
              required
              value={form.entry_date}
              onChange={(e) => setForm({ ...form, entry_date: e.target.value })}
              className="px-2.5 py-2 rounded-xl border border-[#D5D2C8] w-full"
            />
            <button type="submit" className="hc-btn-primary py-2 px-4 flex-shrink-0">
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </form>

        {finData.entries.length === 0 ? (
          <p className="text-xs text-[#707872] py-4 text-center">No income or expense entries recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF9F6] text-[#5E6661] text-[10px] uppercase font-bold">
                <tr>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Type</th>
                  <th className="px-4 py-2.5">Category</th>
                  <th className="px-4 py-2.5">Description</th>
                  <th className="px-4 py-2.5 text-right">Amount</th>
                  <th className="px-4 py-2.5 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F1EC]">
                {finData.entries.map((row) => (
                  <tr key={row.id} className="hover:bg-[#FAF9F6]">
                    <td className="px-4 py-2.5 font-mono text-[#5E6661]">{row.entry_date}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          row.entry_type === 'Income'
                            ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                            : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                        }`}
                      >
                        {row.entry_type}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-medium text-[#18241E]">{row.category}</td>
                    <td className="px-4 py-2.5 text-[#5E6661]">{row.description}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold text-[#18241E]">
                      &#8377;{row.amount.toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          await beekeepingApi.deleteFinance(row.id);
                          loadAll();
                        }}
                        className="text-[#707872] hover:text-[#991B1B] p-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
