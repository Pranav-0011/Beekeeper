import React, { useState, useEffect, useMemo } from 'react';
import {
  MapPin,
  Plus,
  Edit3,
  Trash2,
  Eye,
  ArrowLeft,
  Search,
  Hexagon,
  Compass,
  X,
  AlertTriangle,
  Package,
} from 'lucide-react';
import { Apiary, Beehive } from '../../types';
import { beekeepingApi, batchApi, getBackendResourceUrl } from '../../api/client';

interface ApiaryManagementViewProps {
  apiaries: Apiary[];
  onRefresh: () => Promise<void> | void;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
  onOpenHive?: (hive: Beehive) => void;
}

const EMPTY_FORM = {
  name: '',
  location_name: '',
  address: '',
  village_city: '',
  state: '',
  latitude: 14.6195,
  longitude: 74.8354,
  altitude_m: 450,
  apiary_type: 'Stationary',
  flora_type: 'Wild Acacia & Forest Blossom',
  bee_species: 'Apis cerana indica',
  established_date: new Date().toISOString().split('T')[0],
  photo_url: '',
  notes: '',
};

export const ApiaryManagementView: React.FC<ApiaryManagementViewProps> = ({
  apiaries,
  onRefresh,
  onNotify,
  onError,
  onOpenHive,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [modalMode, setModalMode] = useState<'create' | 'edit' | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Apiary | null>(null);
  const [detailData, setDetailData] = useState<any | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return apiaries.filter((ap) => {
      if (typeFilter && (ap.apiary_type || 'Stationary') !== typeFilter) return false;
      if (!q) return true;
      return (
        ap.name.toLowerCase().includes(q) ||
        ap.apiary_code.toLowerCase().includes(q) ||
        (ap.location_name || '').toLowerCase().includes(q) ||
        (ap.village_city || '').toLowerCase().includes(q) ||
        (ap.flora_type || '').toLowerCase().includes(q)
      );
    });
  }, [apiaries, search, typeFilter]);

  const openCreate = () => {
    setForm({ ...EMPTY_FORM });
    setEditingId(null);
    setModalMode('create');
  };

  const openEdit = (ap: Apiary) => {
    setForm({
      name: ap.name || '',
      location_name: ap.location_name || '',
      address: ap.address || '',
      village_city: ap.village_city || '',
      state: ap.state || '',
      latitude: ap.latitude ?? 14.6195,
      longitude: ap.longitude ?? 74.8354,
      altitude_m: ap.altitude_m ?? 450,
      apiary_type: ap.apiary_type || 'Stationary',
      flora_type: ap.flora_type || '',
      bee_species: ap.bee_species || '',
      established_date: ap.established_date || '',
      photo_url: ap.photo_url || '',
      notes: ap.notes || '',
    });
    setEditingId(ap.id);
    setModalMode('edit');
  };

  const openDetails = async (apId: number) => {
    setLoadingDetail(true);
    try {
      const data = await beekeepingApi.getApiaryDetails(apId);
      setDetailData(data);
    } catch (err: any) {
      onError(err?.message || 'Failed to load apiary details.');
    } finally {
      setLoadingDetail(false);
    }
  };

  useEffect(() => {
    if (detailData?.id && !apiaries.some((a) => a.id === detailData.id)) {
      setDetailData(null);
    }
  }, [apiaries, detailData?.id]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const locFallback =
        form.location_name.trim() ||
        [form.village_city, form.state].filter(Boolean).join(', ') ||
        'Registered Apiary';
      const payload = { ...form, location_name: locFallback };
      if (modalMode === 'edit' && editingId) {
        await beekeepingApi.updateApiary(editingId, payload);
        onNotify(`Updated apiary "${form.name}".`);
        if (detailData?.id === editingId) await openDetails(editingId);
      } else {
        await beekeepingApi.createApiary(payload);
        onNotify(`Created apiary "${form.name}".`);
      }
      setModalMode(null);
      await onRefresh();
    } catch (err: any) {
      onError(err?.message || 'Failed to save apiary.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await beekeepingApi.deleteApiary(deleteTarget.id);
      onNotify(`Deleted apiary "${deleteTarget.name}".`);
      if (detailData?.id === deleteTarget.id) setDetailData(null);
      setDeleteTarget(null);
      await onRefresh();
    } catch (err: any) {
      onError(err?.message || 'Unable to delete apiary.');
    } finally {
      setSaving(false);
    }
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
        setForm((prev) => ({ ...prev, photo_url: up.url }));
        onNotify(`Uploaded apiary photo: ${up.filename}`);
      } catch (err: any) {
        onError(err?.message || 'Photo upload failed.');
      }
    };
    reader.readAsDataURL(file);
  };

  /* ------------------------------------------------------------------------
     INDIVIDUAL APIARY DETAILS VIEW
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
            <span>Back to Apiaries</span>
          </button>

          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => openEdit(detailData)}
              className="hc-btn-secondary py-2 px-3.5"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit Apiary</span>
            </button>
            <button
              type="button"
              onClick={() => setDeleteTarget(detailData)}
              className="hc-btn-danger py-2 px-3.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
          </div>
        </div>

        {/* Summary Card */}
        <div className="bg-white rounded-2xl border border-[#E5E3DC] shadow-soft overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          <div className="lg:col-span-4 aspect-4/3 lg:aspect-auto bg-[#F3F1EC]">
            <img
              src={getBackendResourceUrl(
                detailData.photo_url ||
                'https://images.unsplash.com/photo-1473081556163-2a17de81fc97?auto=format&fit=crop&w=1200&q=80'
              )}
              alt={detailData.name}
              className="w-full h-full object-cover"
            />
          </div>
          <div className="lg:col-span-8 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#FDF9F0] border border-[#F3E2BA] text-[#936110]">
                  {detailData.apiary_code}
                </span>
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-[#FAF9F6] border border-[#E5E3DC] text-[#5E6661]">
                  {detailData.apiary_type || 'Stationary'}
                </span>
              </div>
              <span className="text-xs text-[#5E6661]">
                Owner: <strong className="text-[#18241E]">{detailData.beekeeper_name}</strong>
              </span>
            </div>

            <div>
              <h2 className="font-serif text-2xl font-bold text-[#18241E]">{detailData.name}</h2>
              <p className="text-xs text-[#5E6661] mt-0.5 flex items-center space-x-1">
                <MapPin className="w-3.5 h-3.5 text-[#B67B17]" />
                <span>
                  {[detailData.address, detailData.village_city, detailData.state].filter(Boolean).join(', ') ||
                    detailData.location_name}
                </span>
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC]">
                <div className="text-[10px] text-[#707872] uppercase font-semibold">Beehives</div>
                <div className="font-serif text-lg font-bold text-[#18241E]">{detailData.hives?.length ?? 0}</div>
              </div>
              <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC]">
                <div className="text-[10px] text-[#707872] uppercase font-semibold">Total Harvest</div>
                <div className="font-serif text-lg font-bold text-[#B67B17]">
                  {detailData.total_production_kg ?? 0} kg
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC]">
                <div className="text-[10px] text-[#707872] uppercase font-semibold">GPS</div>
                <div className="font-mono text-[11px] font-semibold text-[#18241E]">
                  {detailData.latitude}, {detailData.longitude}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC]">
                <div className="text-[10px] text-[#707872] uppercase font-semibold">Forage</div>
                <div className="text-[11px] font-semibold text-[#18241E] truncate" title={detailData.flora_type}>
                  {detailData.flora_type}
                </div>
              </div>
            </div>

            {detailData.notes && (
              <p className="text-xs text-[#5E6661] bg-[#FAF9F6] p-3 rounded-xl border border-[#E5E3DC]">
                {detailData.notes}
              </p>
            )}
          </div>
        </div>

        {/* Linked Beehives */}
        <div className="bg-white rounded-2xl border border-[#E5E3DC] shadow-soft p-6 space-y-4">
          <h3 className="font-serif text-lg font-bold text-[#18241E]">
            Hives at this Apiary ({detailData.hives?.length ?? 0})
          </h3>
          {!detailData.hives?.length ? (
            <p className="text-xs text-[#707872] py-4">No beehives assigned to this apiary yet.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {detailData.hives.map((h: Beehive) => (
                <div
                  key={h.id}
                  onClick={() => onOpenHive?.(h)}
                  className="p-4 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC] hover:border-[#D19428] cursor-pointer space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-[#18241E]">{h.hive_code}</span>
                    <span className="px-2 py-0.5 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] text-[10px] font-semibold">
                      {h.health_status}
                    </span>
                  </div>
                  <div className="font-semibold text-[#18241E]">{h.hive_name || h.hive_type}</div>
                  <div className="text-[11px] text-[#5E6661]">Strength: {h.colony_strength}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Production History */}
        <div className="bg-white rounded-2xl border border-[#E5E3DC] shadow-soft p-6 space-y-4">
          <h3 className="font-serif text-lg font-bold text-[#18241E] flex items-center space-x-2">
            <Package className="w-4 h-4 text-[#B67B17]" />
            <span>Production History ({detailData.batches?.length ?? 0})</span>
          </h3>
          {!detailData.batches?.length ? (
            <p className="text-xs text-[#707872] py-4">No honey batches harvested from this apiary yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF9F6] text-[#5E6661] text-[10px] uppercase font-bold">
                  <tr>
                    <th className="px-4 py-2.5">Batch ID</th>
                    <th className="px-4 py-2.5">Product</th>
                    <th className="px-4 py-2.5">Variety</th>
                    <th className="px-4 py-2.5">Harvest Date</th>
                    <th className="px-4 py-2.5 text-right">Quantity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F1EC]">
                  {detailData.batches.map((b: any) => (
                    <tr key={b.batch_id}>
                      <td className="px-4 py-2.5 font-mono font-bold text-[#18241E]">{b.batch_id}</td>
                      <td className="px-4 py-2.5 font-medium">{b.product_name}</td>
                      <td className="px-4 py-2.5 text-[#5E6661]">{b.honey_variety}</td>
                      <td className="px-4 py-2.5 font-mono text-[#5E6661]">{b.harvest_date}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold">{b.harvest_quantity_kg} kg</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  /* ------------------------------------------------------------------------
     APIARY LIST & MANAGEMENT VIEW
     ------------------------------------------------------------------------ */
  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-[#E5E3DC] shadow-soft p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-serif text-2xl font-bold text-[#18241E]">Apiaries ({apiaries.length})</h2>
          <p className="text-xs text-[#5E6661]">Manage apiary locations, GPS coordinates, forage sources, and hives.</p>
        </div>
        <button type="button" onClick={openCreate} className="hc-btn-primary px-5 py-2.5">
          <Plus className="w-4 h-4 text-[#E2AB46]" />
          <span>Add Apiary</span>
        </button>
      </div>

      {/* Search & Filter */}
      <div className="bg-white rounded-2xl border border-[#E5E3DC] p-4 flex flex-col sm:flex-row gap-3 text-xs">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#707872] absolute left-3.5 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by apiary name, ID, city, or forage..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#D5D2C8]"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-[#D5D2C8] bg-white"
        >
          <option value="">All Types</option>
          <option value="Stationary">Stationary</option>
          <option value="Migratory">Migratory</option>
          <option value="Forest Reserve">Forest Reserve</option>
          <option value="Rooftop">Rooftop</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E5E3DC] p-12 text-center space-y-3">
          <Hexagon className="w-9 h-9 text-[#9EA49F] mx-auto" />
          <h3 className="font-serif text-lg font-bold text-[#18241E]">No Apiaries Found</h3>
          <button type="button" onClick={openCreate} className="hc-btn-primary px-5 py-2">
            Add First Apiary
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filtered.map((ap) => (
            <div
              key={ap.id}
              className="bg-white rounded-2xl border border-[#E5E3DC] shadow-soft overflow-hidden flex flex-col justify-between"
            >
              <div>
                <div className="aspect-[16/8] bg-[#F3F1EC] relative overflow-hidden">
                  <img
                    src={getBackendResourceUrl(
                      ap.photo_url ||
                      'https://images.unsplash.com/photo-1473081556163-2a17de81fc97?auto=format&fit=crop&w=1200&q=80'
                    )}
                    alt={ap.name}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute top-3 left-3 px-2.5 py-0.5 rounded-full bg-white/95 font-mono text-[10px] font-bold text-[#18241E]">
                    {ap.apiary_code}
                  </span>
                  <span className="absolute top-3 right-3 px-2.5 py-0.5 rounded-full bg-[#18241E]/90 text-white text-[10px] font-semibold">
                    {ap.hive_count} {ap.hive_count === 1 ? 'Hive' : 'Hives'}
                  </span>
                </div>

                <div className="p-5 space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] text-[#B67B17] font-semibold">
                    <span>{ap.apiary_type || 'Stationary'}</span>
                    <span className="font-mono text-[#707872]">
                      {ap.latitude}, {ap.longitude}
                    </span>
                  </div>
                  <h3 className="font-serif text-lg font-bold text-[#18241E]">{ap.name}</h3>
                  <p className="text-xs text-[#5E6661] flex items-center space-x-1">
                    <MapPin className="w-3.5 h-3.5 flex-shrink-0" />
                    <span className="truncate">
                      {[ap.village_city, ap.state].filter(Boolean).join(', ') || ap.location_name}
                    </span>
                  </p>
                  <p className="text-[11px] text-[#707872] truncate">Forage: {ap.flora_type}</p>
                </div>
              </div>

              <div className="px-5 pb-5 pt-2 flex items-center justify-between border-t border-[#F3F1EC] text-xs">
                <button
                  type="button"
                  onClick={() => openDetails(ap.id)}
                  disabled={loadingDetail}
                  className="inline-flex items-center space-x-1 font-semibold text-[#18241E] hover:text-[#B67B17] cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Details</span>
                </button>
                <div className="flex items-center space-x-3">
                  <button
                    type="button"
                    onClick={() => openEdit(ap)}
                    className="inline-flex items-center space-x-1 text-[#5E6661] hover:text-[#18241E] cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(ap)}
                    className="inline-flex items-center space-x-1 text-[#991B1B] hover:underline cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ADD / EDIT APIARY MODAL */}
      {modalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl border border-[#E5E3DC]">
            <div className="flex items-center justify-between pb-3 border-b border-[#F3F1EC]">
              <h3 className="font-serif text-lg font-bold text-[#18241E]">
                {modalMode === 'edit' ? 'Edit Apiary' : 'Add New Apiary'}
              </h3>
              <button type="button" onClick={() => setModalMode(null)} className="p-1 text-[#707872]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Apiary Name *</label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Sahyadri Forest Yard"
                    className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Apiary Type</label>
                  <select
                    value={form.apiary_type}
                    onChange={(e) => setForm({ ...form, apiary_type: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8] bg-white"
                  >
                    <option value="Stationary">Stationary</option>
                    <option value="Migratory">Migratory</option>
                    <option value="Forest Reserve">Forest Reserve</option>
                    <option value="Rooftop">Rooftop</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">Address / Area Name *</label>
                <input
                  type="text"
                  required
                  value={form.location_name}
                  onChange={(e) => setForm({ ...form, location_name: e.target.value })}
                  placeholder="Wildflower Valley, Reserve Block 4"
                  className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Village / City</label>
                  <input
                    type="text"
                    value={form.village_city}
                    onChange={(e) => setForm({ ...form, village_city: e.target.value })}
                    placeholder="Sirsi"
                    className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">State</label>
                  <input
                    type="text"
                    value={form.state}
                    onChange={(e) => setForm({ ...form, state: e.target.value })}
                    placeholder="Karnataka"
                    className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Latitude</label>
                  <input
                    type="number"
                    step="0.0001"
                    required
                    value={form.latitude}
                    onChange={(e) => setForm({ ...form, latitude: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Longitude</label>
                  <input
                    type="number"
                    step="0.0001"
                    required
                    value={form.longitude}
                    onChange={(e) => setForm({ ...form, longitude: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Altitude (m)</label>
                  <input
                    type="number"
                    value={form.altitude_m}
                    onChange={(e) => setForm({ ...form, altitude_m: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Forage Sources</label>
                  <input
                    type="text"
                    value={form.flora_type}
                    onChange={(e) => setForm({ ...form, flora_type: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Bee Species</label>
                  <input
                    type="text"
                    value={form.bee_species}
                    onChange={(e) => setForm({ ...form, bee_species: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">Apiary Photo</label>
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

              <div className="flex items-center justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalMode(null)} className="hc-btn-secondary py-2 px-4">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="hc-btn-primary py-2 px-5">
                  <Compass className="w-3.5 h-3.5" />
                  <span>{saving ? 'Saving...' : modalMode === 'edit' ? 'Save Apiary' : 'Create Apiary'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-2xl border border-[#FECACA]">
            <div className="flex items-center space-x-2 text-[#991B1B]">
              <AlertTriangle className="w-5 h-5" />
              <h3 className="font-serif text-lg font-bold">Delete Apiary?</h3>
            </div>
            <p className="text-xs text-[#5E6661]">
              Are you sure you want to delete <strong>{deleteTarget.name}</strong> ({deleteTarget.apiary_code})? Hives
              without honey batches will also be removed.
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
