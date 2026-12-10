import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  User as UserIcon,
  Camera,
  ShieldCheck,
  CheckCircle2,
  Clock,
  AlertCircle,
  Wallet,
  Save,
  MapPin,
  Phone,
  Building,
  Loader2,
} from 'lucide-react';
import { getBackendResourceUrl } from '../api/client';

const MAX_AVATAR_BYTES =
  (import.meta.env.VITE_SERVERLESS_UPLOAD_LIMITS === 'true' ? 3 : 5) * 1024 * 1024;

interface ProfilePageProps {
  onNavigate: (view: string, param?: string) => void;
}

const ROLE_LABELS: Record<string, string> = {
  admin: 'Administrator',
  beekeeper: 'Beekeeper',
  processor: 'Processor',
  distributor: 'Distributor',
  customer: 'Customer',
  guest: 'Guest',
};

export const ProfilePage: React.FC<ProfilePageProps> = ({ onNavigate }) => {
  const { user, updateProfile, uploadAvatar, refreshUser } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [form, setForm] = useState({
    full_name: '',
    phone: '',
    village_city: '',
    state: '',
    organization: '',
    wallet_address: '',
    farm_name: '',
    license_number: '',
    experience_years: 5,
    bio: '',
  });

  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    refreshUser();
  }, []);

  useEffect(() => {
    if (user) {
      setForm({
        full_name: user.full_name || '',
        phone: user.phone || '',
        village_city: user.village_city || '',
        state: user.state || '',
        organization: user.organization || '',
        wallet_address: user.wallet_address || '',
        farm_name: user.beekeeper_profile?.farm_name || '',
        license_number: user.beekeeper_profile?.license_number || '',
        experience_years: user.beekeeper_profile?.experience_years ?? 5,
        bio: user.bio || user.beekeeper_profile?.bio || '',
      });
    }
  }, [user]);

  if (!user) {
    return null;
  }

  const roleLabel = ROLE_LABELS[user.role] || 'Account';
  const walletTrimmed = form.wallet_address.trim();
  const validWallet = /^0x[a-fA-F0-9]{40}$/.test(walletTrimmed);

  const handleAvatarSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedback(null);
    if (file.size > MAX_AVATAR_BYTES) {
      setFeedback({
        type: 'err',
        text: `Profile photo must be ${Math.round(MAX_AVATAR_BYTES / 1024 / 1024)} MB or smaller.`,
      });
      e.target.value = '';
      return;
    }
    setUploadingAvatar(true);

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const base64 = String(reader.result || '').split(',')[1] || '';
        await uploadAvatar({ filename: file.name, content_base64: base64 });
        setFeedback({ type: 'ok', text: 'Profile photo updated.' });
      } catch (err: any) {
        setFeedback({ type: 'err', text: err?.message || 'Failed to upload profile photo.' });
      } finally {
        setUploadingAvatar(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (walletTrimmed && !validWallet) {
      setFeedback({
        type: 'err',
        text: 'Wallet address must be a valid 42-character Ethereum address starting with 0x.',
      });
      return;
    }

    setSaving(true);
    try {
      await updateProfile({
        full_name: form.full_name,
        phone: form.phone,
        village_city: form.village_city,
        state: form.state,
        organization: form.organization,
        wallet_address: walletTrimmed,
        bio: form.bio,
        ...(user.role === 'beekeeper'
          ? {
              farm_name: form.farm_name,
              license_number: form.license_number,
              experience_years: Number(form.experience_years) || 0,
            }
          : {}),
      });
      setFeedback({ type: 'ok', text: 'Profile and blockchain wallet details saved.' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Failed to save profile.' });
    } finally {
      setSaving(false);
    }
  };

  const dashboardRoute =
    ['beekeeper', 'processor', 'distributor', 'admin'].includes(user.role) ? user.role : 'customer';

  return (
    <main className="min-h-full bg-[#F7F8F5] px-4 py-8 sm:px-6 sm:py-10">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#D99213]">Account</p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-[-0.035em] text-[#173E31] sm:text-3xl">
              Profile settings
            </h1>
            <p className="mt-1 text-sm text-[#69756E]">Keep your contact and account details up to date.</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate(dashboardRoute)}
            className="hc-btn-secondary min-h-10 rounded-xl px-4 py-2.5 text-sm"
          >
            {dashboardRoute === 'customer' ? 'Browse honey' : 'Open dashboard'}
          </button>
        </div>

        <section className="rounded-2xl border border-[#E4E9E4] bg-white p-5 shadow-[0_8px_24px_-20px_rgba(23,62,49,0.3)] sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <div className="relative h-16 w-16 flex-shrink-0">
              <div className="h-16 w-16 overflow-hidden rounded-full border border-[#DDE9E0] bg-[#EAF4EF] flex items-center justify-center">
              {user.avatar_url ? (
                <img
                  src={getBackendResourceUrl(user.avatar_url)}
                  alt={user.full_name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-2xl font-extrabold text-[#276046]">
                  {user.full_name?.charAt(0)?.toUpperCase() || <UserIcon className="h-7 w-7" />}
                </span>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleAvatarSelected}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingAvatar}
              title="Upload profile photo"
              aria-label="Change profile photo"
              className="absolute bottom-0 right-0 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-[#173E31] text-white shadow-sm hover:bg-[#20523F] cursor-pointer"
            >
              {uploadingAvatar ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Camera className="h-3.5 w-3.5 text-[#F4BE45]" />
              )}
            </button>
          </div>

            <div className="min-w-0 flex-1">
              <h2 className="truncate text-lg font-bold text-[#173E31]">{user.full_name}</h2>
              <p className="mt-0.5 break-all text-sm text-[#68746D]">{user.email}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#F1F5F1] px-2.5 py-1 text-[11px] font-bold text-[#395B47]">
                  {roleLabel}
                </span>
              {user.is_verified ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#21734B]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Email verified</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#936110]">
                  <Clock className="h-3.5 w-3.5" />
                  <span>Email not verified</span>
                </span>
              )}
              {['beekeeper', 'processor', 'distributor'].includes(user.role) && (
                <span className={`inline-flex items-center gap-1 text-[11px] font-semibold ${user.is_approved ? 'text-[#21734B]' : 'text-[#936110]'}`}>
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>{user.is_approved ? 'Approved' : 'Approval pending'}</span>
                </span>
              )}
            </div>
          </div>
        </div>
        </section>

      {feedback && (
        <div
          role="status"
          aria-live="polite"
          className={`p-3.5 rounded-2xl border text-xs flex items-center space-x-2 ${
            feedback.type === 'ok'
              ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
              : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <section>
          <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-[#E4E9E4] bg-white p-5 shadow-[0_8px_24px_-20px_rgba(23,62,49,0.3)] sm:p-7"
          >
            <div className="mb-6 border-b border-[#EDF0ED] pb-4">
              <h2 className="text-base font-bold text-[#173E31]">Personal details</h2>
              <p className="mt-1 text-sm text-[#758078]">Your email address is used for sign-in and cannot be changed here.</p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[#34463B]">Full name</label>
                <div className="relative">
                  <UserIcon className="absolute left-3 top-3 h-4 w-4 text-[#8A948D]" />
                  <input
                    type="text"
                    required
                    value={form.full_name}
                    onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                    className="w-full rounded-xl border border-[#DCE3DD] bg-white py-2.5 pl-10 pr-3 text-sm text-[#23372B] focus:border-[#72A486] focus:outline-none focus:ring-3 focus:ring-[#EAF4EF]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[#34463B]">Phone number</label>
                <div className="relative">
                  <Phone className="absolute left-3 top-3 h-4 w-4 text-[#8A948D]" />
                  <input
                    type="tel"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="+91 98765 43210"
                    className="w-full rounded-xl border border-[#DCE3DD] bg-white py-2.5 pl-10 pr-3 text-sm text-[#23372B] focus:border-[#72A486] focus:outline-none focus:ring-3 focus:ring-[#EAF4EF]"
                  />
                </div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[#34463B]">City</label>
                <div className="relative">
                  <MapPin className="absolute left-3 top-3 h-4 w-4 text-[#8A948D]" />
                  <input
                    type="text"
                    value={form.village_city}
                    onChange={(e) => setForm({ ...form, village_city: e.target.value })}
                    placeholder="e.g. Sirsi"
                    className="w-full rounded-xl border border-[#DCE3DD] bg-white py-2.5 pl-10 pr-3 text-sm text-[#23372B] focus:border-[#72A486] focus:outline-none focus:ring-3 focus:ring-[#EAF4EF]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[#34463B]">State</label>
                <input
                  type="text"
                  value={form.state}
                  onChange={(e) => setForm({ ...form, state: e.target.value })}
                  placeholder="e.g. Karnataka"
                  className="w-full rounded-xl border border-[#DCE3DD] bg-white px-3.5 py-2.5 text-sm text-[#23372B] focus:border-[#72A486] focus:outline-none focus:ring-3 focus:ring-[#EAF4EF]"
                />
              </div>
            </div>

            <div className="mt-4">
              <label className="mb-1.5 block text-sm font-semibold text-[#34463B]">Organization <span className="font-normal text-[#8A948D]">· optional</span></label>
              <div className="relative">
                <Building className="absolute left-3 top-3 h-4 w-4 text-[#8A948D]" />
                <input
                  type="text"
                  value={form.organization}
                  onChange={(e) => setForm({ ...form, organization: e.target.value })}
                  placeholder="Optional farm, lab, or logistics organization"
                  className="w-full rounded-xl border border-[#DCE3DD] bg-white py-2.5 pl-10 pr-3 text-sm text-[#23372B] focus:border-[#72A486] focus:outline-none focus:ring-3 focus:ring-[#EAF4EF]"
                />
              </div>
            </div>

            {user.role === 'beekeeper' && (
              <div className="mt-6 space-y-4 border-t border-[#EDF0ED] pt-5">
                <div>
                  <h3 className="text-sm font-bold text-[#173E31]">Beekeeper details</h3>
                  <p className="mt-1 text-xs text-[#758078]">These details help identify your apiary profile.</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <label className="mb-1.5 block text-sm font-semibold text-[#34463B]">Farm / apiary name</label>
                    <input
                      type="text"
                      value={form.farm_name}
                      onChange={(e) => setForm({ ...form, farm_name: e.target.value })}
                      className="w-full rounded-xl border border-[#DCE3DD] bg-white px-3.5 py-2.5 text-sm text-[#23372B] focus:border-[#72A486] focus:outline-none focus:ring-3 focus:ring-[#EAF4EF]"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-[#34463B]">Years experience</label>
                    <input
                      type="number"
                      min={0}
                      value={form.experience_years}
                      onChange={(e) => setForm({ ...form, experience_years: Number(e.target.value) })}
                      className="w-full rounded-xl border border-[#DCE3DD] bg-white px-3.5 py-2.5 text-sm text-[#23372B] focus:border-[#72A486] focus:outline-none focus:ring-3 focus:ring-[#EAF4EF]"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-[#34463B]">Apiculture license number</label>
                  <input
                    type="text"
                    value={form.license_number}
                    onChange={(e) => setForm({ ...form, license_number: e.target.value })}
                    className="w-full rounded-xl border border-[#DCE3DD] bg-white px-3.5 py-2.5 font-mono text-sm text-[#23372B] focus:border-[#72A486] focus:outline-none focus:ring-3 focus:ring-[#EAF4EF]"
                  />
                </div>
              </div>
            )}

            <div className="mt-4">
              <label className="mb-1.5 block text-sm font-semibold text-[#34463B]">About you <span className="font-normal text-[#8A948D]">· optional</span></label>
              <textarea
                rows={3}
                value={form.bio}
                onChange={(e) => setForm({ ...form, bio: e.target.value })}
                placeholder="Tell customers about your beekeeping, testing, or sourcing practices..."
                className="w-full rounded-xl border border-[#DCE3DD] bg-white px-3.5 py-2.5 text-sm text-[#23372B] focus:border-[#72A486] focus:outline-none focus:ring-3 focus:ring-[#EAF4EF]"
              />
            </div>

            <div className="mt-6 border-t border-[#EDF0ED] pt-5">
              <div className="mb-4 flex items-center gap-2">
                <Wallet className="h-4 w-4 text-[#52715E]" />
                <div>
                  <h3 className="text-sm font-bold text-[#173E31]">Blockchain wallet</h3>
                  <p className="mt-0.5 text-xs text-[#758078]">Optional · used to associate your account with on-chain batches.</p>
                </div>
              </div>
              <input
                type="text"
                value={form.wallet_address}
                onChange={(e) => setForm({ ...form, wallet_address: e.target.value })}
                placeholder="0x…"
                aria-label="Ethereum Sepolia wallet address"
                className="w-full rounded-xl border border-[#DCE3DD] bg-white px-3.5 py-2.5 font-mono text-sm text-[#23372B] focus:border-[#72A486] focus:outline-none focus:ring-3 focus:ring-[#EAF4EF]"
              />
            </div>

            <div className="mt-6 flex flex-col-reverse gap-3 border-t border-[#EDF0ED] pt-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-[#7A857E]">Your email and account role are managed securely.</p>
              <button
                type="submit"
                disabled={saving}
                className="hc-btn-primary rounded-xl px-5 py-2.5"
              >
                <Save className="h-4 w-4 text-[#F4BE45]" />
                <span>{saving ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </div>
          </form>
      </section>
      </div>
    </main>
  );
};
