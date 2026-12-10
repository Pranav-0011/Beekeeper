import React, { useState, useMemo } from 'react';
import {
  Plus,
  Edit3,
  Trash2,
  Eye,
  ArrowLeft,
  Search,
  Hexagon,
  X,
  AlertTriangle,
  Columns3,
  ClipboardCheck,
  Syringe,
} from 'lucide-react';
import { Apiary, Beehive } from '../../types';
import { beekeepingApi, batchApi } from '../../api/client';

interface BeehiveManagementViewProps {
  apiaries: Apiary[];
  hives: Beehive[];
  onRefresh: () => Promise<void> | void;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
  onLogInspection?: (hiveId: number) => void;
}

const EMPTY_HIVE = {
  hive_code: '',
  hive_name: '',
  apiary_id: 0,
  hive_type: 'Langstroth 10-Frame',
  installation_date: new Date().toISOString().split('T')[0],
  queen_status: 'Marked - Vigorous',
  queen_age_months: 6,
  colony_strength: 'Strong',
  health_status: 'Healthy',
  location: '',
  notes: '',
  image_url: '',
};

export const BeehiveManagementView: React.FC<BeehiveManagementViewProps> = ({
  apiaries,
  hives,
  onRefresh,
  onNotify,
  onError,
  onLogInspection,
}) => {
  const [search, setSearch] = useState('');
  const [apiaryFilter, setApiaryFilter] = useState('');
  const [strengthFilter, setStrengthFilter] = useState('');
  const [healthFilter, setHealthFilter] = useState('');

  const [modalMode, setModalMode] = useState<'create' | 'edit' | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState({ ...EMPTY_HIVE });
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Beehive | null>(null);
  const [detailData, setDetailData] = useState<any | null>(null);

  const [compareIds, setCompareIds] = useState<number[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return hives.filter((h) => {
      if (apiaryFilter && String(h.apiary_id) !== apiaryFilter) return false;
      if (strengthFilter && !h.colony_strength.toLowerCase().includes(strengthFilter.toLowerCase())) return false;
      if (healthFilter && !h.health_status.toLowerCase().includes(healthFilter.toLowerCase())) return false;
      if (!q) return true;
      return (
        h.hive_code.toLowerCase().includes(q) ||
        (h.hive_name || '').toLowerCase().includes(q) ||
        (h.apiary_name || '').toLowerCase().includes(q) ||
        (h.location || '').toLowerCase().includes(q)
      );
    });
  }, [hives, search, apiaryFilter, strengthFilter, healthFilter]);

  const openCreate = () => {
    setForm({
      ...EMPTY_HIVE,
      apiary_id: apiaries[0]?.id || 0,
      location: apiaries[0]?.location_name || '',
    });
    setEditingId(null);
    setModalMode('create');
  };

  const openEdit = (h: Beehive) => {
    setForm({
      hive_code: h.hive_code,
      hive_name: h.hive_name || h.hive_code,
      apiary_id: h.apiary_id,
      hive_type: h.hive_type || 'Langstroth 10-Frame',
      installation_date: h.installation_date || '',
      queen_status: h.queen_status || '',
      queen_age_months: h.queen_age_months ?? 6,
      colony_strength: h.colony_strength || 'Strong',
      health_status: h.health_status || 'Healthy',
      location: h.location || '',
      notes: h.notes || '',
      image_url: h.image_url || '',
    });
    setEditingId(h.id);
    setModalMode('edit');
  };

  const openDetails = async (hiveId: number) => {
    try {
      const data = await beekeepingApi.getHiveDetails(hiveId);
      setDetailData(data);
    } catch (err: any) {
      onError(err?.message || 'Failed to load hive history.');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.apiary_id) {
      onError('Select an apiary first.');
      return;
    }
    setSaving(true);
    try {
      if (modalMode === 'edit' && editingId) {
        await beekeepingApi.updateHive(editingId, form);
        onNotify(`Updated hive "${form.hive_code}".`);
        if (detailData?.id === editingId) await openDetails(editingId);
      } else {
        await beekeepingApi.createHive(form);
        onNotify(`Added beehive.`);
      }
      setModalMode(null);
      await onRefresh();
    } catch (err: any) {
      onError(err?.message || 'Failed to save beehive.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await beekeepingApi.deleteHive(deleteTarget.id);
      onNotify(`Deleted hive ${deleteTarget.hive_code}.`);
      setCompareIds((prev) => prev.filter((id) => id !== deleteTarget.id));
      if (detailData?.id === deleteTarget.id) setDetailData(null);
      setDeleteTarget(null);
      await onRefresh();
    } catch (err: any) {
      onError(err?.message || 'Failed to delete beehive.');
    } finally {
      setSaving(false);
    }
  };

  const toggleCompare = (id: number) => {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 4 ? [...prev, id] : prev
    );
  };

  const handlePhotoUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const base64 = String(reader.result || '').split(',')[1] || '';
        const up = await batchApi.uploadBatchFile({
          filename: file.name,
          content_base64: base64,
          category: 'harvest',
        });
        setForm((prev) => ({ ...prev, image_url: up.url }));
        onNotify(`Uploaded hive image: ${up.filename}`);
      } catch (err: any) {
        onError(err?.message || 'Image upload failed.');
      }
    };
    reader.readAsDataURL(file);
  };

  /* ------------------------------------------------------------------------
     INDIVIDUAL HIVE DETAILS & HISTORY VIEW
     ------------------------------------------------------------------------ */
  if (detailData) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setDetailData(null)}
            className="inline-flex items-center space-x-1.5 text-xs font-semibold text-[#5E6661] hover:text-[#18241E] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Beehives</span>
          </button>

          <div className="flex items-center space-x-2">
            {onLogInspection && (
              <button
                type="button"
                onClick={() => onLogInspection(detailData.id)}
                className="hc-btn-primary py-2 px-3.5"
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                <span>Log Inspection</span>
              </button>
            )}
            <button type="button" onClick={() => openEdit(detailData)} className="hc-btn-secondary py-2 px-3.5">
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit</span>
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E5E3DC] shadow-soft p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#FDF9F0] border border-[#F3E2BA] text-[#936110]">
                  {detailData.hive_code}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] text-xs font-semibold">
                  {detailData.health_status}
                </span>
              </div>
              <h2 className="font-serif text-2xl font-bold text-[#18241E] mt-1">
                {detailData.hive_name || detailData.hive_code}
              </h2>
              <p className="text-xs text-[#5E6661]">
                {detailData.apiary_name} &bull; {detailData.hive_type}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC]">
              <div className="text-[10px] text-[#707872] uppercase font-semibold">Colony Strength</div>
              <div className="font-semibold text-[#18241E] mt-0.5">{detailData.colony_strength}</div>
            </div>
            <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC]">
              <div className="text-[10px] text-[#707872] uppercase font-semibold">Queen Status</div>
              <div className="font-semibold text-[#18241E] mt-0.5">{detailData.queen_status}</div>
            </div>
            <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC]">
              <div className="text-[10px] text-[#707872] uppercase font-semibold">Installed</div>
              <div className="font-mono font-semibold text-[#18241E] mt-0.5">
                {detailData.installation_date || 'N/A'}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC]">
              <div className="text-[10px] text-[#707872] uppercase font-semibold">Last Inspection</div>
              <div className="font-mono font-semibold text-[#18241E] mt-0.5">
                {detailData.last_inspection_date || 'Pending'}
              </div>
            </div>
          </div>

          {detailData.notes && (
            <p className="text-xs text-[#5E6661] bg-[#FAF9F6] p-3 rounded-xl border border-[#E5E3DC]">
              {detailData.notes}
            </p>
          )}
        </div>

        {/* Inspection History */}
        <div className="bg-white rounded-2xl border border-[#E5E3DC] shadow-soft p-6 space-y-3">
          <h3 className="font-serif text-lg font-bold text-[#18241E] flex items-center space-x-2">
            <ClipboardCheck className="w-4 h-4 text-[#B67B17]" />
            <span>Inspection History ({detailData.inspections?.length ?? 0})</span>
          </h3>
          {!detailData.inspections?.length ? (
            <p className="text-xs text-[#707872] py-4">No inspections logged for this hive yet.</p>
          ) : (
            <div className="space-y-3">
              {detailData.inspections.map((ins: any) => (
                <div key={ins.id} className="p-4 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC] text-xs space-y-1">
                  <div className="flex justify-between font-semibold text-[#18241E]">
                    <span>{ins.inspection_date} — {ins.inspector_name}</span>
                    <span className="text-[#B67B17]">Stores: {ins.honey_stores_kg} kg</span>
                  </div>
                  <div className="text-[#5E6661]">
                    Brood: {ins.brood_pattern} &bull; Pests: {ins.pests_diseases} &bull; Temper: {ins.temper}
                  </div>
                  {ins.notes && <p className="text-[#707872] italic">{ins.notes}</p>}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Treatments & Feedings History */}
        <div className="bg-white rounded-2xl border border-[#E5E3DC] shadow-soft p-6 space-y-3">
          <h3 className="font-serif text-lg font-bold text-[#18241E] flex items-center space-x-2">
            <Syringe className="w-4 h-4 text-[#B67B17]" />
            <span>Treatments &amp; Feedings ({detailData.treatments?.length ?? 0})</span>
          </h3>
          {!detailData.treatments?.length ? (
            <p className="text-xs text-[#707872] py-4">No treatments or feedings logged for this hive yet.</p>
          ) : (
            <div className="space-y-2">
              {detailData.treatments.map((tr: any) => (
                <div key={tr.id} className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC] text-xs flex justify-between">
                  <div>
                    <span className="font-semibold text-[#18241E]">{tr.record_type}: {tr.product_name}</span>
                    {tr.dosage && <span className="text-[#5E6661]"> ({tr.dosage})</span>}
                  </div>
                  <span className="font-mono text-[#707872]">{tr.applied_date}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  const comparedHives = hives.filter((h) => compareIds.includes(h.id));

  /* ------------------------------------------------------------------------
     BEEHIVE LIST & COMPARISON VIEW
     ------------------------------------------------------------------------ */
  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-[#E5E3DC] shadow-soft p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-serif text-2xl font-bold text-[#18241E]">Beehives ({hives.length})</h2>
          <p className="text-xs text-[#5E6661]">Track individual colonies, queen status, health, and compare hives.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {compareIds.length >= 2 && (
            <button type="button" onClick={() => setCompareOpen(true)} className="hc-btn-secondary px-4 py-2.5">
              <Columns3 className="w-4 h-4 text-[#B67B17]" />
              <span>Compare ({compareIds.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={openCreate}
            disabled={apiaries.length === 0}
            className="hc-btn-primary px-5 py-2.5"
          >
            <Plus className="w-4 h-4 text-[#E2AB46]" />
            <span>Add Hive</span>
          </button>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="bg-white rounded-2xl border border-[#E5E3DC] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="relative">
          <Search className="w-4 h-4 text-[#707872] absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Hive ID, name, location..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#D5D2C8]"
          />
        </div>
        <select
          value={apiaryFilter}
          onChange={(e) => setApiaryFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-[#D5D2C8] bg-white"
        >
          <option value="">All Apiaries</option>
          {apiaries.map((ap) => (
            <option key={ap.id} value={ap.id}>
              {ap.name}
            </option>
          ))}
        </select>
        <select
          value={strengthFilter}
          onChange={(e) => setStrengthFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-[#D5D2C8] bg-white"
        >
          <option value="">All Colony Strengths</option>
          <option value="Strong">Strong</option>
          <option value="Moderate">Moderate</option>
          <option value="Weak">Weak</option>
        </select>
        <select
          value={healthFilter}
          onChange={(e) => setHealthFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-[#D5D2C8] bg-white"
        >
          <option value="">All Conditions</option>
          <option value="Healthy">Healthy</option>
          <option value="Observation">Under Observation</option>
          <option value="Treated">Treated</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E5E3DC] p-12 text-center space-y-3">
          <Hexagon className="w-9 h-9 text-[#9EA49F] mx-auto" />
          <h3 className="font-serif text-lg font-bold text-[#18241E]">No Beehives Found</h3>
          {apiaries.length > 0 && (
            <button type="button" onClick={openCreate} className="hc-btn-primary px-5 py-2">
              Add First Hive
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#E5E3DC] shadow-soft overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF9F6] text-[#5E6661] text-[10px] uppercase font-bold border-b border-[#E5E3DC]">
                <tr>
                  <th className="px-4 py-3">Compare</th>
                  <th className="px-4 py-3">Hive ID / Name</th>
                  <th className="px-4 py-3">Apiary</th>
                  <th className="px-4 py-3">Queen Status</th>
                  <th className="px-4 py-3">Strength</th>
                  <th className="px-4 py-3">Health</th>
                  <th className="px-4 py-3">Inspections</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F1EC]">
                {filtered.map((h) => (
                  <tr key={h.id} className="hover:bg-[#FAF9F6]">
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={compareIds.includes(h.id)}
                        onChange={() => toggleCompare(h.id)}
                        aria-label={`Select ${h.hive_code} for comparison`}
                        className="w-4 h-4 rounded border-[#D5D2C8]"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-mono font-bold text-[#18241E]">{h.hive_code}</div>
                      <div className="text-[11px] text-[#5E6661]">
                        {h.hive_name && h.hive_name !== h.hive_code ? h.hive_name : h.hive_type}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[#5E6661]">{h.apiary_name}</td>
                    <td className="px-4 py-3 text-[#18241E]">{h.queen_status}</td>
                    <td className="px-4 py-3 font-medium text-[#18241E]">{h.colony_strength}</td>
                    <td className="px-4 py-3">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] text-[10px] font-semibold">
                        {h.health_status}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-[#5E6661]">{h.inspections_count ?? 0}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-2.5">
                      <button
                        type="button"
                        onClick={() => openDetails(h.id)}
                        className="text-[#18241E] font-semibold hover:text-[#B67B17] cursor-pointer"
                      >
                        History
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(h)}
                        className="text-[#5E6661] hover:text-[#18241E] cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(h)}
                        className="text-[#991B1B] hover:underline cursor-pointer"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* COMPARE HIVES MODAL */}
      {compareOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl border border-[#E5E3DC]">
            <div className="flex items-center justify-between pb-3 border-b border-[#F3F1EC]">
              <h3 className="font-serif text-lg font-bold text-[#18241E]">
                Compare Beehives ({comparedHives.length})
              </h3>
              <button type="button" onClick={() => setCompareOpen(false)} className="p-1 text-[#707872]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border border-[#E5E3DC] rounded-xl">
                <thead className="bg-[#FAF9F6]">
                  <tr>
                    <th className="p-3 font-bold text-[#5E6661]">Attribute</th>
                    {comparedHives.map((h) => (
                      <th key={h.id} className="p-3 font-mono font-bold text-[#18241E]">
                        {h.hive_code}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F1EC]">
                  {[
                    { label: 'Apiary', fn: (h: Beehive) => h.apiary_name || '—' },
                    { label: 'Hive Type', fn: (h: Beehive) => h.hive_type },
                    { label: 'Queen Status', fn: (h: Beehive) => h.queen_status },
                    { label: 'Queen Age (mo)', fn: (h: Beehive) => String(h.queen_age_months) },
                    { label: 'Colony Strength', fn: (h: Beehive) => h.colony_strength },
                    { label: 'Health Condition', fn: (h: Beehive) => h.health_status },
                    { label: 'Inspections', fn: (h: Beehive) => String(h.inspections_count ?? 0) },
                    { label: 'Last Checked', fn: (h: Beehive) => h.last_inspection_date || 'N/A' },
                  ].map((row) => (
                    <tr key={row.label}>
                      <td className="p-3 font-semibold text-[#5E6661]">{row.label}</td>
                      {comparedHives.map((h) => (
                        <td key={h.id} className="p-3 text-[#18241E]">
                          {row.fn(h)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ADD / EDIT HIVE MODAL */}
      {modalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl border border-[#E5E3DC]">
            <div className="flex items-center justify-between pb-3 border-b border-[#F3F1EC]">
              <h3 className="font-serif text-lg font-bold text-[#18241E]">
                {modalMode === 'edit' ? 'Edit Beehive' : 'Add Beehive'}
              </h3>
              <button type="button" onClick={() => setModalMode(null)} className="p-1 text-[#707872]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Hive ID / Code</label>
                  <input
                    type="text"
                    value={form.hive_code}
                    onChange={(e) => setForm({ ...form, hive_code: e.target.value })}
                    placeholder="Auto-generated if blank (e.g. HIVE-006)"
                    className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Hive Name</label>
                  <input
                    type="text"
                    value={form.hive_name}
                    onChange={(e) => setForm({ ...form, hive_name: e.target.value })}
                    placeholder="North Sunny Box #1"
                    className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Apiary *</label>
                  <select
                    required
                    value={form.apiary_id}
                    onChange={(e) => setForm({ ...form, apiary_id: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8] bg-white"
                  >
                    {apiaries.map((ap) => (
                      <option key={ap.id} value={ap.id}>
                        {ap.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Hive Type</label>
                  <select
                    value={form.hive_type}
                    onChange={(e) => setForm({ ...form, hive_type: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8] bg-white"
                  >
                    <option value="Langstroth 10-Frame">Langstroth 10-Frame</option>
                    <option value="Top-Bar Hive">Top-Bar Hive</option>
                    <option value="Warre Hive">Warre Hive</option>
                    <option value="Flow Hive">Flow Hive</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Colony Strength</label>
                  <select
                    value={form.colony_strength}
                    onChange={(e) => setForm({ ...form, colony_strength: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8] bg-white"
                  >
                    <option value="Strong">Strong</option>
                    <option value="Moderate">Moderate</option>
                    <option value="Weak">Weak</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Health Condition</label>
                  <select
                    value={form.health_status}
                    onChange={(e) => setForm({ ...form, health_status: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8] bg-white"
                  >
                    <option value="Healthy">Healthy</option>
                    <option value="Under Observation">Under Observation</option>
                    <option value="Treated">Treated</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Installed Date</label>
                  <input
                    type="date"
                    value={form.installation_date}
                    onChange={(e) => setForm({ ...form, installation_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Queen Status</label>
                  <input
                    type="text"
                    value={form.queen_status}
                    onChange={(e) => setForm({ ...form, queen_status: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Location / Stand</label>
                  <input
                    type="text"
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">Hive Image</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handlePhotoUpload(f);
                  }}
                  className="w-full text-xs"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalMode(null)} className="hc-btn-secondary py-2 px-4">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="hc-btn-primary py-2 px-5">
                  {saving ? 'Saving...' : modalMode === 'edit' ? 'Save Hive' : 'Create Hive'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-2xl border border-[#FECACA]">
            <div className="flex items-center space-x-2 text-[#991B1B]">
              <AlertTriangle className="w-5 h-5" />
              <h3 className="font-serif text-lg font-bold">Delete Beehive?</h3>
            </div>
            <p className="text-xs text-[#5E6661]">
              Are you sure you want to delete hive <strong>{deleteTarget.hive_code}</strong> and its inspection history?
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteTarget(null)} className="hc-btn-secondary py-2 px-4">
                Cancel
              </button>
              <button type="button" onClick={handleDelete} disabled={saving} className="hc-btn-danger py-2 px-4">
                {saving ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
