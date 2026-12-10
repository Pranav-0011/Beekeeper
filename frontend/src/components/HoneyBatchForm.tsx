import React, { useState, useEffect } from 'react';
import {
  Hexagon,
  MapPin,
  Upload,
  FileText,
  Image as ImageIcon,
  Eye,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  X,
  ArrowLeft,
  Save,
  Compass,
  Clock,
} from 'lucide-react';
import { Apiary, Beehive, User } from '../types';
import { batchApi, getBackendResourceUrl } from '../api/client';

export interface HoneyBatchFormValues {
  batch_id: string;
  product_name: string;
  honey_variety: string;
  apiary_id: number;
  harvest_date: string;
  harvest_location: string;
  gps_coordinates: string;
  flower_source: string;
  harvest_quantity_kg: number | '';
  honey_colour: string;
  processing_date: string;
  storage_info: string;
  description: string;
  product_image_url: string;
  harvest_images: string[];
  lab_certificate_url: string;
  hive_id_code: string;
  notes: string;
  collection_method: string;
  beekeeper_observations: string;
  is_public?: boolean;
}

interface HoneyBatchFormProps {
  mode: 'create' | 'edit';
  user: User | null;
  apiaries: Apiary[];
  hives: Beehive[];
  initialValues?: Partial<HoneyBatchFormValues>;
  onSaved: (savedBatch: any) => void;
  onCancel?: () => void;
  onRegisterApiaryClick?: () => void;
}

const IMAGE_ALLOWED_EXTS = ['.jpg', '.jpeg', '.png', '.webp'];
const DOC_ALLOWED_EXTS = ['.pdf', '.jpg', '.jpeg', '.png'];
const SERVERLESS_UPLOAD_LIMITS = import.meta.env.VITE_SERVERLESS_UPLOAD_LIMITS === 'true';
const MAX_IMAGE_BYTES = (SERVERLESS_UPLOAD_LIMITS ? 3 : 5) * 1024 * 1024;
const MAX_DOC_BYTES = (SERVERLESS_UPLOAD_LIMITS ? 3 : 10) * 1024 * 1024;

export const HoneyBatchForm: React.FC<HoneyBatchFormProps> = ({
  mode,
  user,
  apiaries,
  hives,
  initialValues,
  onSaved,
  onCancel,
  onRegisterApiaryClick,
}) => {
  const defaultLoc =
    [user?.village_city, user?.state].filter(Boolean).join(', ') ||
    (apiaries[0]?.location_name || '');

  const [form, setForm] = useState<HoneyBatchFormValues>({
    batch_id: initialValues?.batch_id || '',
    product_name: initialValues?.product_name || '',
    honey_variety: initialValues?.honey_variety || 'Wild Acacia',
    apiary_id: initialValues?.apiary_id || apiaries[0]?.id || 0,
    harvest_date: initialValues?.harvest_date || new Date().toISOString().split('T')[0],
    harvest_location: initialValues?.harvest_location || defaultLoc,
    gps_coordinates:
      initialValues?.gps_coordinates ||
      (apiaries[0] ? `${apiaries[0].latitude}, ${apiaries[0].longitude}` : ''),
    flower_source: initialValues?.flower_source || 'Wild Acacia & Forest Blossom',
    harvest_quantity_kg: initialValues?.harvest_quantity_kg ?? '',
    honey_colour: initialValues?.honey_colour || 'Golden Amber',
    processing_date: initialValues?.processing_date || '',
    storage_info:
      initialValues?.storage_info || 'Food-grade Stainless Steel Tank at 18–22°C',
    description: initialValues?.description || '',
    product_image_url: initialValues?.product_image_url || '',
    harvest_images: initialValues?.harvest_images || [],
    lab_certificate_url: initialValues?.lab_certificate_url || '',
    hive_id_code: initialValues?.hive_id_code || hives[0]?.hive_code || '',
    notes: initialValues?.notes || '',
    collection_method: initialValues?.collection_method || 'Cold Centrifugal Extraction',
    beekeeper_observations: initialValues?.beekeeper_observations || '',
    is_public: initialValues?.is_public ?? false,
  });

  const [showPreview, setShowPreview] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [uploadingField, setUploadingField] = useState<'product' | 'harvest' | 'certificate' | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loadingId, setLoadingId] = useState(false);

  const fetchNextBatchId = async () => {
    if (mode !== 'create') return;
    setLoadingId(true);
    try {
      const res = await batchApi.getNextBatchId();
      setForm((prev) => ({ ...prev, batch_id: res.suggested_batch_id }));
    } catch {
      // fallback timestamped unique ID preview if offline
      const rand = Math.floor(1000 + Math.random() * 9000);
      setForm((prev) => ({ ...prev, batch_id: `HNY-2026-${rand}` }));
    } finally {
      setLoadingId(false);
    }
  };

  useEffect(() => {
    if (mode === 'create' && !initialValues?.batch_id) {
      fetchNextBatchId();
    }
  }, [mode]);

  // Update location & GPS if user changes apiary
  const handleApiarySelect = (apiaryId: number) => {
    const ap = apiaries.find((a) => a.id === apiaryId);
    setForm((prev) => ({
      ...prev,
      apiary_id: apiaryId,
      harvest_location: ap ? ap.location_name : prev.harvest_location,
      gps_coordinates: ap ? `${ap.latitude}, ${ap.longitude}` : prev.gps_coordinates,
    }));
  };

  const handleUseBrowserGps = () => {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by your browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`;
        setForm((prev) => ({ ...prev, gps_coordinates: coords }));
      },
      () => {
        setError('Unable to access GPS location. You can enter coordinates manually.');
      }
    );
  };

  const readFileAsBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read selected file.'));
      reader.readAsDataURL(file);
    });

  const validateAndUploadFile = async (
    file: File,
    category: 'product' | 'harvest' | 'certificate'
  ) => {
    setError(null);
    setUploadNotice(null);

    const ext = '.' + (file.name.split('.').pop()?.toLowerCase() || '');
    const allowed = category === 'certificate' ? DOC_ALLOWED_EXTS : IMAGE_ALLOWED_EXTS;
    const maxBytes = category === 'certificate' ? MAX_DOC_BYTES : MAX_IMAGE_BYTES;

    if (!allowed.includes(ext)) {
      setError(
        `Invalid file type "${file.name}". Allowed formats: ${allowed.join(', ')}.`
      );
      return null;
    }

    if (file.size === 0 || file.size > maxBytes) {
      const mb = maxBytes / (1024 * 1024);
      setError(`File "${file.name}" exceeds the maximum allowed size of ${mb} MB.`);
      return null;
    }

    setUploadingField(category);
    try {
      const base64 = await readFileAsBase64(file);
      const res = await batchApi.uploadBatchFile({
        filename: file.name,
        content_base64: base64,
        category,
      });
      setUploadNotice(`Uploaded ${file.name} (${(res.size_bytes / 1024).toFixed(1)} KB).`);
      return res.url;
    } catch (err: any) {
      setError(err.message || `Failed to upload ${file.name}.`);
      return null;
    } finally {
      setUploadingField(null);
    }
  };

  const handleProductImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = await validateAndUploadFile(file, 'product');
    if (url) setForm((prev) => ({ ...prev, product_image_url: url }));
    e.target.value = '';
  };

  const handleHarvestImagesChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    if (form.harvest_images.length + files.length > 5) {
      setError('You can attach up to 5 harvest images per batch.');
      return;
    }
    for (const f of files) {
      const url = await validateAndUploadFile(f, 'harvest');
      if (url) {
        setForm((prev) => ({
          ...prev,
          harvest_images: [...prev.harvest_images, url],
        }));
      }
    }
    e.target.value = '';
  };

  const handleCertificateChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = await validateAndUploadFile(file, 'certificate');
    if (url) setForm((prev) => ({ ...prev, lab_certificate_url: url }));
    e.target.value = '';
  };

  const validateAllSections = (): string | null => {
    if (!form.batch_id.trim()) return 'Batch ID is required.';
    if (!form.product_name.trim()) return 'Section 1: Honey name is required.';
    if (!form.honey_variety.trim()) return 'Section 1: Honey type is required.';
    if (!form.harvest_date.trim()) return 'Section 1: Harvest date is required.';
    if (!form.harvest_location.trim()) return 'Section 1: Harvest location is required.';

    if (!form.flower_source.trim()) return 'Section 2: Flower source is required.';
    if (form.harvest_quantity_kg === '' || Number(form.harvest_quantity_kg) <= 0)
      return 'Section 2: Honey quantity must be greater than 0 kg.';
    if (!form.honey_colour.trim()) return 'Section 2: Honey colour is required.';
    if (!form.storage_info.trim()) return 'Section 2: Storage information is required.';
    if (!form.description.trim()) return 'Section 2: Description is required.';

    if (!form.hive_id_code.trim()) return 'Section 4: Hive identification is required.';
    if (!form.collection_method.trim()) return 'Section 4: Collection method is required.';
    if (!form.notes.trim()) return 'Section 4: Harvest notes are required.';

    return null;
  };

  const handleOpenPreview = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const validationErr = validateAllSections();
    if (validationErr) {
      setError(validationErr);
      return;
    }
    setShowPreview(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleConfirmSave = async () => {
    setError(null);
    const validationErr = validateAllSections();
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        batch_id: form.batch_id.trim(),
        product_name: form.product_name.trim(),
        honey_variety: form.honey_variety.trim(),
        apiary_id: form.apiary_id > 0 ? form.apiary_id : null,
        harvest_date: form.harvest_date,
        harvest_location: form.harvest_location.trim(),
        gps_coordinates: form.gps_coordinates.trim() || null,
        flower_source: form.flower_source.trim(),
        harvest_quantity_kg: Number(form.harvest_quantity_kg),
        honey_colour: form.honey_colour.trim(),
        processing_date: form.processing_date || null,
        storage_info: form.storage_info.trim(),
        description: form.description.trim(),
        product_image_url: form.product_image_url || null,
        harvest_images: form.harvest_images,
        lab_certificate_url: form.lab_certificate_url || null,
        hive_id_code: form.hive_id_code.trim(),
        notes: form.notes.trim(),
        collection_method: form.collection_method.trim(),
        beekeeper_observations: form.beekeeper_observations.trim() || null,
        register_on_blockchain: false, // Saved to DB only; blockchain verification happens in the next stage
        is_public: Boolean(form.is_public),
      };

      const saved =
        mode === 'create'
          ? await batchApi.createBatch(payload)
          : await batchApi.updateBatch(form.batch_id, payload);

      setShowPreview(false);
      onSaved(saved);
    } catch (err: any) {
      setShowPreview(false);
      setError(err.message || 'Failed to save honey batch.');
    } finally {
      setSubmitting(false);
    }
  };

  // ===========================================================================
  // PREVIEW BEFORE SAVING VIEW
  // ===========================================================================
  if (showPreview) {
    return (
      <div className="bg-white rounded-3xl border border-sage-200 shadow-soft p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-cream-200">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-honey-600">
              Pre-Submission Review
            </span>
            <h2 className="font-serif text-2xl font-bold text-forest-900">
              Preview Honey Batch Details
            </h2>
            <p className="text-xs text-sage-600 mt-0.5">
              Review all 4 sections carefully before saving. Batches remain editable prior to blockchain registration.
            </p>
          </div>
          <span className="px-3 py-1.5 rounded-full bg-honey-100 border border-honey-300 text-honey-900 text-[11px] font-bold inline-flex items-center space-x-1.5 self-start">
            <Clock className="w-3.5 h-3.5" />
            <span>Pending Blockchain Registration</span>
          </span>
        </div>

        {error && (
          <div className="p-3.5 rounded-2xl bg-[#FDF2F0] border border-[#ECC3BD] text-[#8F281C] text-xs flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
          {/* Preview Section 1 */}
          <div className="p-5 rounded-2xl bg-cream-50 border border-sage-200 space-y-2.5">
            <h3 className="font-serif font-bold text-sm text-forest-900 border-b border-cream-200 pb-2">
              Section 1: Basic Information
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <div><span className="text-sage-600 block">Batch ID</span><b className="font-mono text-forest-900">{form.batch_id}</b></div>
              <div><span className="text-sage-600 block">Honey Name</span><b>{form.product_name}</b></div>
              <div><span className="text-sage-600 block">Honey Type</span><b>{form.honey_variety}</b></div>
              <div><span className="text-sage-600 block">Harvest Date</span><b>{form.harvest_date}</b></div>
              <div><span className="text-sage-600 block">Beekeeper</span><b>{user?.full_name} (ID #{user?.id})</b></div>
              <div><span className="text-sage-600 block">GPS Coordinates</span><b>{form.gps_coordinates || 'Not provided'}</b></div>
            </div>
            <div><span className="text-sage-600 block">Harvest Location</span><b>{form.harvest_location}</b></div>
          </div>

          {/* Preview Section 2 */}
          <div className="p-5 rounded-2xl bg-cream-50 border border-sage-200 space-y-2.5">
            <h3 className="font-serif font-bold text-sm text-forest-900 border-b border-cream-200 pb-2">
              Section 2: Honey Information
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <div><span className="text-sage-600 block">Flower Source</span><b>{form.flower_source}</b></div>
              <div><span className="text-sage-600 block">Quantity</span><b className="font-mono">{form.harvest_quantity_kg} kg</b></div>
              <div><span className="text-sage-600 block">Honey Colour</span><b>{form.honey_colour}</b></div>
              <div><span className="text-sage-600 block">Processing Date</span><b>{form.processing_date || 'Not processed yet'}</b></div>
            </div>
            <div><span className="text-sage-600 block">Storage Info</span><b>{form.storage_info}</b></div>
            <div><span className="text-sage-600 block">Description</span><p className="text-charcoal-800">{form.description}</p></div>
          </div>

          {/* Preview Section 3 */}
          <div className="p-5 rounded-2xl bg-cream-50 border border-sage-200 space-y-2.5">
            <h3 className="font-serif font-bold text-sm text-forest-900 border-b border-cream-200 pb-2">
              Section 3: Images &amp; Documents
            </h3>
            <div className="space-y-2">
              <div>
                <span className="text-sage-600 block mb-1">Product Image:</span>
                {form.product_image_url ? (
                  <img src={getBackendResourceUrl(form.product_image_url)} alt="Product preview" className="w-28 h-28 object-cover rounded-xl border border-sage-300" />
                ) : (
                  <span className="text-sage-500 italic">Default product visual will be used</span>
                )}
              </div>
              <div>
                <span className="text-sage-600 block mb-1">Harvest Images ({form.harvest_images.length}):</span>
                {form.harvest_images.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {form.harvest_images.map((url, idx) => (
                      <img key={idx} src={getBackendResourceUrl(url)} alt={`Harvest ${idx + 1}`} className="w-16 h-16 object-cover rounded-lg border border-sage-300" />
                    ))}
                  </div>
                ) : (
                  <span className="text-sage-500 italic">None attached</span>
                )}
              </div>
              <div>
                <span className="text-sage-600 block">Laboratory Certificate:</span>
                {form.lab_certificate_url ? (
                  <span className="text-[#23342B] font-semibold inline-flex items-center space-x-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Uploaded &amp; Validated</span>
                  </span>
                ) : (
                  <span className="text-sage-500 italic">Not uploaded yet</span>
                )}
              </div>
            </div>
          </div>

          {/* Preview Section 4 */}
          <div className="p-5 rounded-2xl bg-cream-50 border border-sage-200 space-y-2.5">
            <h3 className="font-serif font-bold text-sm text-forest-900 border-b border-cream-200 pb-2">
              Section 4: Harvest Details
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <div><span className="text-sage-600 block">Hive Identification</span><b className="font-mono">{form.hive_id_code}</b></div>
              <div><span className="text-sage-600 block">Collection Method</span><b>{form.collection_method}</b></div>
            </div>
            <div><span className="text-sage-600 block">Harvest Notes</span><p className="text-charcoal-800">{form.notes}</p></div>
            {form.beekeeper_observations && (
              <div><span className="text-sage-600 block">Observations</span><p className="text-charcoal-800">{form.beekeeper_observations}</p></div>
            )}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-honey-50 border border-honey-200 text-xs text-honey-900">
          <strong>Important Notice:</strong> Saving this batch stores it in the HiveTrace database as an editable record. It will <b>not</b> be marked blockchain verified until registered on-chain in the next stage.
        </div>

        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <button
            type="button"
            onClick={() => setShowPreview(false)}
            className="sm:w-1/3 py-3 rounded-2xl border border-sage-300 text-forest-900 font-bold text-xs hover:bg-cream-100 flex items-center justify-center space-x-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Edit</span>
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={handleConfirmSave}
            className="sm:w-2/3 py-3 rounded-2xl bg-forest-900 text-cream-100 font-bold text-xs hover:bg-forest-800 shadow-md flex items-center justify-center space-x-2 cursor-pointer disabled:opacity-60"
          >
            {submitting ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Saving Honey Batch to Database...</span>
              </>
            ) : (
              <>
                <Save className="w-4 h-4 text-honey-400" />
                <span>{mode === 'create' ? 'Confirm & Save Honey Batch' : 'Save Updated Batch Details'}</span>
              </>
            )}
          </button>
        </div>
      </div>
    );
  }

  // ===========================================================================
  // 4-SECTION FORM VIEW
  // ===========================================================================
  return (
    <form onSubmit={handleOpenPreview} className="space-y-6 text-xs">
      {/* Header */}
      <div className="bg-white rounded-3xl border border-sage-200 shadow-soft p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-honey-600">
            {mode === 'create' ? 'New Harvest Batch Registration' : 'Edit Saved Batch (Pre-Blockchain)'}
          </span>
          <h2 className="font-serif text-2xl sm:text-3xl font-bold text-forest-900">
            {mode === 'create' ? 'Add Honey Batch' : `Edit Batch ${form.batch_id}`}
          </h2>
          <p className="text-xs text-sage-600 mt-0.5">
            Complete all four sections below. You can preview and edit details before blockchain registration.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 rounded-xl border border-sage-300 text-forest-900 font-semibold hover:bg-cream-100"
            >
              Cancel
            </button>
          )}
          {onRegisterApiaryClick && (
            <button
              type="button"
              onClick={onRegisterApiaryClick}
              className="px-4 py-2 rounded-xl border border-sage-300 text-forest-900 font-semibold hover:bg-cream-100 inline-flex items-center space-x-1.5"
            >
              <MapPin className="w-3.5 h-3.5 text-honey-600" />
              <span>+ New Apiary</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-[#FDF2F0] border border-[#ECC3BD] text-[#7A2016] text-xs flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 text-[#9F2D20] flex-shrink-0" />
          <span className="font-medium">{error}</span>
        </div>
      )}

      {uploadNotice && (
        <div className="p-3.5 rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#18241E] text-xs flex items-center space-x-2">
          <CheckCircle2 className="w-4 h-4 text-[#23342B] flex-shrink-0" />
          <span>{uploadNotice}</span>
        </div>
      )}

      {/* SECTION 1: BASIC INFORMATION */}
      <div className="bg-white rounded-3xl border border-sage-200 shadow-soft p-6 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-cream-200">
          <div className="flex items-center space-x-2.5">
            <span className="w-7 h-7 rounded-xl bg-forest-900 text-honey-400 font-mono font-bold flex items-center justify-center">
              01
            </span>
            <div>
              <h3 className="font-serif text-lg font-bold text-forest-900">Basic Information</h3>
              <p className="text-[11px] text-sage-600">Unique identifier, beekeeper attribution, and harvest origin</p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block font-bold text-forest-900 mb-1.5">
              Unique Batch ID (Auto-Generated)
            </label>
            <div className="flex items-center space-x-2">
              <input
                type="text"
                readOnly
                value={loadingId ? 'Generating...' : form.batch_id}
                className="flex-1 px-3.5 py-2.5 rounded-xl border border-sage-300 bg-cream-100 font-mono font-bold text-forest-900"
              />
              {mode === 'create' && (
                <button
                  type="button"
                  onClick={fetchNextBatchId}
                  className="p-2.5 rounded-xl border border-sage-300 hover:bg-cream-100 text-forest-900"
                  title="Refresh unique Batch ID"
                >
                  <RefreshCw className={`w-4 h-4 ${loadingId ? 'animate-spin' : ''}`} />
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="block font-bold text-forest-900 mb-1.5">Beekeeper ID</label>
            <input
              type="text"
              readOnly
              value={`BK-${user?.id || 0}`}
              className="w-full px-3.5 py-2.5 rounded-xl border border-sage-200 bg-cream-100 font-mono text-sage-700"
            />
          </div>

          <div>
            <label className="block font-bold text-forest-900 mb-1.5">Beekeeper Name</label>
            <input
              type="text"
              readOnly
              value={user?.full_name || ''}
              className="w-full px-3.5 py-2.5 rounded-xl border border-sage-200 bg-cream-100 text-sage-700 font-semibold"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block font-bold text-forest-900 mb-1.5">
              Honey Name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={form.product_name}
              onChange={(e) => setForm({ ...form, product_name: e.target.value })}
              placeholder="e.g. Sahyadri Wild Forest Honey"
              className="w-full px-3.5 py-2.5 rounded-xl border border-sage-300 focus:outline-none focus:ring-2 focus:ring-honey-500"
            />
          </div>

          <div>
            <label className="block font-bold text-forest-900 mb-1.5">
              Honey Type <span className="text-red-500">*</span>
            </label>
            <select
              value={form.honey_variety}
              onChange={(e) => setForm({ ...form, honey_variety: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-sage-300 bg-white focus:outline-none focus:ring-2 focus:ring-honey-500"
            >
              <option value="Wild Acacia">Wild Acacia</option>
              <option value="Wildflower Multiflora">Wildflower Multiflora</option>
              <option value="Forest Honeydew">Forest Honeydew</option>
              <option value="Alpine Heather">Alpine Heather</option>
              <option value="Clover & Thyme">Clover &amp; Thyme</option>
              <option value="Eucalyptus Raw">Eucalyptus Raw</option>
              <option value="Jamun / Forest Nectar">Jamun / Forest Nectar</option>
            </select>
          </div>

          <div>
            <label className="block font-bold text-forest-900 mb-1.5">
              Harvest Date <span className="text-red-500">*</span>
            </label>
            <input
              type="date"
              required
              value={form.harvest_date}
              onChange={(e) => setForm({ ...form, harvest_date: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-sage-300 focus:outline-none focus:ring-2 focus:ring-honey-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {apiaries.length > 0 && (
            <div>
              <label className="block font-bold text-forest-900 mb-1.5">Registered Apiary</label>
              <select
                value={form.apiary_id}
                onChange={(e) => handleApiarySelect(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 rounded-xl border border-sage-300 bg-white focus:outline-none focus:ring-2 focus:ring-honey-500"
              >
                {apiaries.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className={apiaries.length > 0 ? '' : 'md:col-span-2'}>
            <label className="block font-bold text-forest-900 mb-1.5">
              Harvest Location <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={form.harvest_location}
              onChange={(e) => setForm({ ...form, harvest_location: e.target.value })}
              placeholder="Village, District, State"
              className="w-full px-3.5 py-2.5 rounded-xl border border-sage-300 focus:outline-none focus:ring-2 focus:ring-honey-500"
            />
          </div>

          <div>
            <label className="block font-bold text-forest-900 mb-1.5">
              GPS Coordinates (Optional)
            </label>
            <div className="flex items-center space-x-1.5">
              <input
                type="text"
                value={form.gps_coordinates}
                onChange={(e) => setForm({ ...form, gps_coordinates: e.target.value })}
                placeholder="14.6195, 74.8354"
                className="flex-1 px-3.5 py-2.5 rounded-xl border border-sage-300 font-mono focus:outline-none focus:ring-2 focus:ring-honey-500"
              />
              <button
                type="button"
                onClick={handleUseBrowserGps}
                className="p-2.5 rounded-xl bg-cream-100 border border-sage-300 hover:bg-cream-200 text-forest-900"
                title="Capture current GPS coordinates"
              >
                <Compass className="w-4 h-4 text-honey-700" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION 2: HONEY INFORMATION */}
      <div className="bg-white rounded-3xl border border-sage-200 shadow-soft p-6 space-y-4">
        <div className="flex items-center space-x-2.5 pb-3 border-b border-cream-200">
          <span className="w-7 h-7 rounded-xl bg-forest-900 text-honey-400 font-mono font-bold flex items-center justify-center">
            02
          </span>
          <div>
            <h3 className="font-serif text-lg font-bold text-forest-900">Honey Information</h3>
            <p className="text-[11px] text-sage-600">Botanical nectar source, yield weight, colour, and storage</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block font-bold text-forest-900 mb-1.5">
              Flower Source <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={form.flower_source}
              onChange={(e) => setForm({ ...form, flower_source: e.target.value })}
              placeholder="e.g. Acacia, Clover, Forest Flora"
              className="w-full px-3.5 py-2.5 rounded-xl border border-sage-300 focus:outline-none focus:ring-2 focus:ring-honey-500"
            />
          </div>

          <div>
            <label className="block font-bold text-forest-900 mb-1.5">
              Honey Quantity (kg) <span className="text-red-500">*</span>
            </label>
            <input
              type="number"
              step="0.1"
              min="0.1"
              required
              value={form.harvest_quantity_kg}
              onChange={(e) =>
                setForm({
                  ...form,
                  harvest_quantity_kg: e.target.value === '' ? '' : Number(e.target.value),
                })
              }
              placeholder="e.g. 125.5"
              className="w-full px-3.5 py-2.5 rounded-xl border border-sage-300 font-mono focus:outline-none focus:ring-2 focus:ring-honey-500"
            />
          </div>

          <div>
            <label className="block font-bold text-forest-900 mb-1.5">
              Honey Colour <span className="text-red-500">*</span>
            </label>
            <select
              value={form.honey_colour}
              onChange={(e) => setForm({ ...form, honey_colour: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-sage-300 bg-white focus:outline-none focus:ring-2 focus:ring-honey-500"
            >
              <option value="Water White / Pale Gold">Water White / Pale Gold</option>
              <option value="Golden Amber">Golden Amber</option>
              <option value="Light Amber">Light Amber</option>
              <option value="Rich Amber">Rich Amber</option>
              <option value="Dark Forest Amber">Dark Forest Amber</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block font-bold text-forest-900 mb-1.5">
              Processing Date (Optional)
            </label>
            <input
              type="date"
              value={form.processing_date}
              onChange={(e) => setForm({ ...form, processing_date: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-sage-300 focus:outline-none focus:ring-2 focus:ring-honey-500"
            />
          </div>

          <div>
            <label className="block font-bold text-forest-900 mb-1.5">
              Storage Information <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={form.storage_info}
              onChange={(e) => setForm({ ...form, storage_info: e.target.value })}
              placeholder="e.g. Sealed stainless drum, cool dry room (18°C)"
              className="w-full px-3.5 py-2.5 rounded-xl border border-sage-300 focus:outline-none focus:ring-2 focus:ring-honey-500"
            />
          </div>
        </div>

        <div>
          <label className="block font-bold text-forest-900 mb-1.5">
            Description <span className="text-red-500">*</span>
          </label>
          <textarea
            rows={3}
            required
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="Describe aroma, tasting profile, botanical purity, and raw extraction characteristics..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-sage-300 focus:outline-none focus:ring-2 focus:ring-honey-500"
          />
        </div>
      </div>

      {/* SECTION 3: IMAGES AND DOCUMENTS */}
      <div className="bg-white rounded-3xl border border-sage-200 shadow-soft p-6 space-y-4">
        <div className="flex items-center space-x-2.5 pb-3 border-b border-cream-200">
          <span className="w-7 h-7 rounded-xl bg-forest-900 text-honey-400 font-mono font-bold flex items-center justify-center">
            03
          </span>
          <div>
            <h3 className="font-serif text-lg font-bold text-forest-900">Images and Documents</h3>
            <p className="text-[11px] text-sage-600">
              Accepted images: JPG, PNG, WEBP (max {Math.round(MAX_IMAGE_BYTES / 1024 / 1024)} MB). Lab certificate: PDF, JPG, PNG (max {Math.round(MAX_DOC_BYTES / 1024 / 1024)} MB).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Product Image */}
          <div className="p-4 rounded-2xl bg-cream-50 border border-dashed border-sage-300 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-forest-900 flex items-center space-x-1.5">
                <ImageIcon className="w-4 h-4 text-honey-600" />
                <span>Honey Product Image</span>
              </span>
            </div>

            {form.product_image_url ? (
              <div className="relative rounded-xl overflow-hidden border border-sage-300">
                <img src={getBackendResourceUrl(form.product_image_url)} alt="Honey product" className="w-full h-32 object-cover" />
                <button
                  type="button"
                  onClick={() => setForm({ ...form, product_image_url: '' })}
                  className="absolute top-2 right-2 p-1 rounded-full bg-white/90 text-[#9F2D20] hover:bg-white shadow"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <label className="flex flex-col items-center justify-center h-28 rounded-xl bg-white border border-sage-200 cursor-pointer hover:bg-cream-100 transition-colors text-center px-2">
                {uploadingField === 'product' ? (
                  <RefreshCw className="w-5 h-5 animate-spin text-honey-600" />
                ) : (
                  <>
                    <Upload className="w-5 h-5 text-honey-600 mb-1" />
                    <span className="text-[11px] font-semibold text-forest-900">Upload Product Photo</span>
                    <span className="text-[10px] text-sage-500">JPG, PNG, WEBP &bull; Max {Math.round(MAX_IMAGE_BYTES / 1024 / 1024)} MB</span>
                  </>
                )}
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp"
                  onChange={handleProductImageChange}
                  className="hidden"
                />
              </label>
            )}
          </div>

          {/* Harvest Images */}
          <div className="p-4 rounded-2xl bg-cream-50 border border-dashed border-sage-300 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-forest-900 flex items-center space-x-1.5">
                <ImageIcon className="w-4 h-4 text-honey-600" />
                <span>Harvest Images ({form.harvest_images.length}/5)</span>
              </span>
            </div>

            <label className="flex flex-col items-center justify-center h-20 rounded-xl bg-white border border-sage-200 cursor-pointer hover:bg-cream-100 transition-colors text-center px-2">
              {uploadingField === 'harvest' ? (
                <RefreshCw className="w-5 h-5 animate-spin text-honey-600" />
              ) : (
                <>
                  <Upload className="w-4 h-4 text-honey-600 mb-1" />
                  <span className="text-[11px] font-semibold text-forest-900">Add Harvest Photos</span>
                </>
              )}
              <input
                type="file"
                multiple
                accept=".jpg,.jpeg,.png,.webp"
                onChange={handleHarvestImagesChange}
                className="hidden"
              />
            </label>

            {form.harvest_images.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {form.harvest_images.map((url, idx) => (
                  <div key={idx} className="relative w-14 h-14 rounded-lg overflow-hidden border border-sage-300">
                    <img src={getBackendResourceUrl(url)} alt={`Harvest ${idx + 1}`} className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() =>
                        setForm({
                          ...form,
                          harvest_images: form.harvest_images.filter((_, i) => i !== idx),
                        })
                      }
                      className="absolute top-0.5 right-0.5 p-0.5 rounded-full bg-white/90 text-[#9F2D20]"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Laboratory Certificate */}
          <div className="p-4 rounded-2xl bg-cream-50 border border-dashed border-sage-300 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-forest-900 flex items-center space-x-1.5">
                <FileText className="w-4 h-4 text-honey-600" />
                <span>Lab Certificate (Optional)</span>
              </span>
            </div>

            {form.lab_certificate_url ? (
              <div className="p-3 rounded-xl bg-white border border-[#6EE7B7] flex items-center justify-between">
                <a
                  href={getBackendResourceUrl(form.lab_certificate_url)}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] font-semibold text-[#18241E] hover:underline truncate pr-2"
                >
                  Certificate Uploaded
                </a>
                <button
                  type="button"
                  onClick={() => setForm({ ...form, lab_certificate_url: '' })}
                  className="text-[#B53729] hover:text-[#8F281C]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <label className="flex flex-col items-center justify-center h-28 rounded-xl bg-white border border-sage-200 cursor-pointer hover:bg-cream-100 transition-colors text-center px-2">
                {uploadingField === 'certificate' ? (
                  <RefreshCw className="w-5 h-5 animate-spin text-honey-600" />
                ) : (
                  <>
                    <Upload className="w-5 h-5 text-honey-600 mb-1" />
                    <span className="text-[11px] font-semibold text-forest-900">Upload Lab Report</span>
                    <span className="text-[10px] text-sage-500">PDF, JPG, PNG &bull; Max {Math.round(MAX_DOC_BYTES / 1024 / 1024)} MB</span>
                  </>
                )}
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  onChange={handleCertificateChange}
                  className="hidden"
                />
              </label>
            )}
          </div>
        </div>
      </div>

      {/* SECTION 4: HARVEST DETAILS */}
      <div className="bg-white rounded-3xl border border-sage-200 shadow-soft p-6 space-y-4">
        <div className="flex items-center space-x-2.5 pb-3 border-b border-cream-200">
          <span className="w-7 h-7 rounded-xl bg-forest-900 text-honey-400 font-mono font-bold flex items-center justify-center">
            04
          </span>
          <div>
            <h3 className="font-serif text-lg font-bold text-forest-900">Harvest Details</h3>
            <p className="text-[11px] text-sage-600">Hive identification, extraction method, and field observations</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block font-bold text-forest-900 mb-1.5">
              Hive Identification <span className="text-red-500">*</span>
            </label>
            {hives.length > 0 ? (
              <select
                value={form.hive_id_code}
                onChange={(e) => setForm({ ...form, hive_id_code: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-sage-300 bg-white font-mono focus:outline-none focus:ring-2 focus:ring-honey-500"
              >
                {hives.map((h) => (
                  <option key={h.id} value={h.hive_code}>
                    {h.hive_code} — {h.apiary_name} ({h.hive_type})
                  </option>
                ))}
                <option value="Multiple / Combined Hives">Multiple / Combined Hives</option>
              </select>
            ) : (
              <input
                type="text"
                required
                value={form.hive_id_code}
                onChange={(e) => setForm({ ...form, hive_id_code: e.target.value })}
                placeholder="e.g. HIVE-01, Langstroth Box #4"
                className="w-full px-3.5 py-2.5 rounded-xl border border-sage-300 font-mono focus:outline-none focus:ring-2 focus:ring-honey-500"
              />
            )}
          </div>

          <div>
            <label className="block font-bold text-forest-900 mb-1.5">
              Collection Method <span className="text-red-500">*</span>
            </label>
            <select
              value={form.collection_method}
              onChange={(e) => setForm({ ...form, collection_method: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-sage-300 bg-white focus:outline-none focus:ring-2 focus:ring-honey-500"
            >
              <option value="Cold Centrifugal Extraction">Cold Centrifugal Extraction (Unheated)</option>
              <option value="Raw Crush & Strain">Raw Crush &amp; Strain</option>
              <option value="Gravity Drip Extraction">Gravity Drip Extraction</option>
              <option value="Hand-Cut Honeycomb Harvest">Hand-Cut Honeycomb Harvest</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block font-bold text-forest-900 mb-1.5">
              Harvest Notes <span className="text-red-500">*</span>
            </label>
            <textarea
              rows={3}
              required
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Capped frames >85%, ambient extraction temperature, moisture check..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-sage-300 focus:outline-none focus:ring-2 focus:ring-honey-500"
            />
          </div>

          <div>
            <label className="block font-bold text-forest-900 mb-1.5">
              Beekeeper Observations (Optional)
            </label>
            <textarea
              rows={3}
              value={form.beekeeper_observations}
              onChange={(e) => setForm({ ...form, beekeeper_observations: e.target.value })}
              placeholder="Colony temperament, pollen flow intensity, seasonal weather observations..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-sage-300 focus:outline-none focus:ring-2 focus:ring-honey-500"
            />
          </div>
        </div>
      </div>

      {/* Submit / Preview Bar */}
      <div className="bg-white rounded-3xl border border-sage-200 shadow-soft p-6 space-y-4">
        <label className="flex items-start space-x-3 p-3.5 rounded-2xl bg-cream-50 border border-sage-200 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(form.is_public)}
            onChange={(e) => setForm({ ...form, is_public: e.target.checked })}
            className="mt-0.5 rounded border-sage-300 text-forest-900 focus:ring-honey-500"
          />
          <div>
            <div className="font-bold text-forest-900">Publish in Public Honey Catalog</div>
            <div className="text-[11px] text-sage-600">
              Only batches marked publicly visible by you or an administrator appear in the consumer catalog. You can toggle this anytime later.
            </div>
          </div>
        </label>

        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center space-x-2 text-[11px] text-sage-600">
            <Hexagon className="w-4 h-4 text-honey-600 flex-shrink-0" />
            <span>
              Batches are saved to the database first and remain editable until blockchain registration in the next stage.
            </span>
          </div>

          <button
            type="submit"
            disabled={uploadingField !== null}
            className="w-full sm:w-auto px-7 py-3.5 rounded-2xl bg-forest-900 text-cream-100 font-bold text-xs hover:bg-forest-800 shadow-md flex items-center justify-center space-x-2 cursor-pointer disabled:opacity-50"
          >
            <Eye className="w-4 h-4 text-honey-400" />
            <span>Preview &amp; Save Batch</span>
          </button>
        </div>
      </div>
    </form>
  );
};
