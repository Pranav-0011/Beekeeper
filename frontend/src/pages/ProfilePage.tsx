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
  ExternalLink,
  Save,
  LogOut,
  MapPin,
  Phone,
  Mail,
  Building,
  Award,
  Layers,
  Loader2,
  ArrowRight,
  Hexagon,
} from 'lucide-react';

interface ProfilePageProps {
  onNavigate: (view: string, param?: string) => void;
}

const ROLE_META: Record<
  string,
  { label: string; badgeClass: string; summary: string; capabilities: string[] }
> = {
  beekeeper: {
    label: 'Beekeeper Account',
    badgeClass: 'bg-[#FDF9F0] text-[#936110] border-[#F3E2BA]',
    summary: 'Producer access for managing apiaries, beehives, harvest batches, and blockchain proof.',
    capabilities: [
      'Register apiaries, hives, and colony inspections',
      'Create honey harvest batches & upload certificates',
      'Anchor batch digests to Ethereum Sepolia',
      'Assign processors/distributors & print QR seals',
    ],
  },
  processor: {
    label: 'Processor & Lab Account',
    badgeClass: 'bg-[#EEF2FF] text-[#3730A3] border-[#C7D2FE]',
    summary: 'Refinery and quality lab access for filtration metrics, lab certificates, and jar packaging.',
    capabilities: [
      'Accept harvested honey batches into processing',
      'Record moisture, HMF, acidity, and diastase metrics',
      'Upload ISO lab certificates for admin approval',
      'Log bottling & tamper-evident jar packaging',
    ],
  },
  distributor: {
    label: 'Distributor Account',
    badgeClass: 'bg-[#F0FDFA] text-[#115E59] border-[#99F6E4]',
    summary: 'Cold-chain logistics access for warehouse intake, transit custody transfers, and retail delivery.',
    capabilities: [
      'Log warehouse intake and temperature checks',
      'Record transit custody transfers with proof docs',
      'Confirm final retail delivery status',
    ],
  },
  admin: {
    label: 'Administrator Account',
    badgeClass: 'bg-[#18241E] text-white border-[#18241E]',
    summary: 'Full platform governance, partner approval, certificate auditing, and ledger oversight.',
    capabilities: [
      'Approve or manage beekeeper, processor & distributor accounts',
      'Review and verify uploaded laboratory quality reports',
      'Audit all batches, QR seals, and Sepolia transactions',
    ],
  },
  customer: {
    label: 'Customer Account',
    badgeClass: 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]',
    summary: 'Consumer access for exploring pure single-origin honey and verifying jar authenticity.',
    capabilities: [
      'Browse verified public honey batches',
      'Bookmark favourite honey harvests',
      'Inspect SHA-256 & Ethereum Sepolia provenance proofs',
      'Report suspicious packaging or counterfeit labels',
    ],
  },
  guest: {
    label: 'Customer / Guest Account',
    badgeClass: 'bg-[#FAF9F6] text-[#5E6661] border-[#E5E3DC]',
    summary: 'Standard consumer account for browsing the catalog and verifying bottle QR codes.',
    capabilities: [
      'Browse public honey harvests',
      'Save favourite honey batches',
      'Verify any batch ID or QR seal',
    ],
  },
};

export const ProfilePage: React.FC<ProfilePageProps> = ({ onNavigate }) => {
  const { user, updateProfile, uploadAvatar, logout, refreshUser } = useAuth();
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

  const roleInfo = ROLE_META[user.role] || ROLE_META.customer;
  const bcSummary = user.blockchain_summary;
  const walletTrimmed = form.wallet_address.trim();
  const validWallet = /^0x[a-fA-F0-9]{40}$/.test(walletTrimmed);
  const memberSince = user.created_at ? new Date(user.created_at).toLocaleDateString() : 'Active';

  const handleAvatarSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedback(null);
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
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      {/* Header Banner with Avatar & Account Type */}
      <div className="bg-white rounded-3xl border border-[#E5E3DC] shadow-soft p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          {/* Avatar + Upload Button */}
          <div className="relative w-24 h-24 flex-shrink-0">
            <div className="w-24 h-24 rounded-2xl overflow-hidden bg-[#FDF9F0] border border-[#F3E2BA] flex items-center justify-center shadow-xs">
              {user.avatar_url ? (
                <img
                  src={user.avatar_url}
                  alt={user.full_name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="font-serif text-3xl font-bold text-[#B67B17]">
                  {user.full_name?.charAt(0)?.toUpperCase() || <UserIcon className="w-9 h-9" />}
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
              className="absolute -bottom-2 -right-2 w-8 h-8 rounded-xl bg-[#18241E] text-white border-2 border-white flex items-center justify-center shadow-sm hover:bg-[#23342B] cursor-pointer"
            >
              {uploadingAvatar ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Camera className="w-3.5 h-3.5 text-[#E2AB46]" />
              )}
            </button>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`px-3 py-0.5 rounded-full text-[11px] font-semibold border ${roleInfo.badgeClass}`}>
                {roleInfo.label}
              </span>
              {user.is_verified ? (
                <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] text-[11px] font-semibold">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Email Verified</span>
                </span>
              ) : (
                <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-[#FDF9F0] border border-[#F3E2BA] text-[#936110] text-[11px] font-semibold">
                  <Clock className="w-3 h-3" />
                  <span>Email Unverified</span>
                </span>
              )}
              {['beekeeper', 'processor', 'distributor'].includes(user.role) && (
                <span
                  className={`inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                    user.is_approved
                      ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                      : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                  }`}
                >
                  <ShieldCheck className="w-3 h-3" />
                  <span>{user.is_approved ? 'Admin Approved' : 'Pending Admin Approval'}</span>
                </span>
              )}
            </div>

            <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#18241E]">
              {user.full_name}
            </h1>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#5E6661]">
              <span className="inline-flex items-center space-x-1">
                <Mail className="w-3.5 h-3.5 text-[#707872]" />
                <span>{user.email}</span>
              </span>
              <span className="font-mono text-[11px] bg-[#FAF9F6] border border-[#E5E3DC] px-2 py-0.5 rounded-md">
                {user.account_id || `HC-${String(user.id).padStart(4, '0')}`}
              </span>
              <span>Joined {memberSince}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate(dashboardRoute)}
            className="hc-btn-primary rounded-xl px-4 py-2.5"
          >
            <Layers className="w-4 h-4 text-[#E2AB46]" />
            <span>
              {['beekeeper', 'processor', 'distributor', 'admin'].includes(user.role)
                ? 'Open Dashboard'
                : 'Honey Catalog'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              logout();
              onNavigate('landing');
            }}
            className="hc-btn-danger rounded-xl px-4 py-2.5"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* LEFT COLUMN: Account Type + Blockchain Identity */}
        <div className="lg:col-span-5 space-y-6">
          {/* Account Type & Capabilities */}
          <div className="bg-white rounded-2xl border border-[#E5E3DC] shadow-soft p-6 space-y-4">
            <div className="flex items-center space-x-2">
              <Award className="w-4 h-4 text-[#B67B17]" />
              <h2 className="font-serif text-lg font-bold text-[#18241E]">Account Type &amp; Access</h2>
            </div>
            <p className="text-xs text-[#5E6661] leading-relaxed">{roleInfo.summary}</p>
            <ul className="space-y-2 text-xs text-[#18241E]">
              {roleInfo.capabilities.map((cap) => (
                <li key={cap} className="flex items-start space-x-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#059669] flex-shrink-0 mt-0.5" />
                  <span>{cap}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Blockchain Identity Card */}
          <div className="bg-white rounded-2xl border border-[#E5E3DC] shadow-soft p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Wallet className="w-4 h-4 text-[#B67B17]" />
                <h2 className="font-serif text-lg font-bold text-[#18241E]">Blockchain Profile</h2>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${
                  bcSummary?.configured
                    ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                    : 'bg-[#FDF9F0] border-[#F3E2BA] text-[#936110]'
                }`}
              >
                {bcSummary?.configured ? 'Sepolia Connected' : 'Sepolia Not Configured'}
              </span>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC] flex items-center justify-between">
                <span className="text-[#5E6661]">Network</span>
                <span className="font-semibold text-[#18241E]">
                  {bcSummary?.network || 'Ethereum Sepolia Testnet'}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC] space-y-1">
                <div className="text-[#5E6661]">Wallet Address</div>
                {user.wallet_address ? (
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-[#18241E] truncate">
                      {user.wallet_address}
                    </span>
                    <a
                      href={`https://sepolia.etherscan.io/address/${user.wallet_address}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center space-x-1 text-[#B67B17] hover:underline flex-shrink-0"
                    >
                      <span>Etherscan</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                ) : (
                  <span className="text-[#707872]">No wallet linked yet — add one on the right.</span>
                )}
              </div>

              {bcSummary?.contract_address && (
                <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC] space-y-1">
                  <div className="text-[#5E6661]">Registry Contract</div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-[#18241E] truncate">
                      {bcSummary.contract_address}
                    </span>
                    <a
                      href={`https://sepolia.etherscan.io/address/${bcSummary.contract_address}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center space-x-1 text-[#B67B17] hover:underline flex-shrink-0"
                    >
                      <span>View</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC] text-center">
                  <div className="font-serif text-xl font-bold text-[#18241E]">
                    {bcSummary?.batches_count ?? 0}
                  </div>
                  <div className="text-[11px] text-[#5E6661]">Associated Batches</div>
                </div>
                <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC] text-center">
                  <div className="font-serif text-xl font-bold text-[#059669]">
                    {bcSummary?.onchain_batches_count ?? 0}
                  </div>
                  <div className="text-[11px] text-[#5E6661]">On-Chain Confirmed</div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Edit Profile Details */}
        <div className="lg:col-span-7">
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-2xl border border-[#E5E3DC] shadow-soft p-6 sm:p-7 space-y-5 text-xs"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#F3F1EC]">
              <h2 className="font-serif text-lg font-bold text-[#18241E]">Personal &amp; Account Details</h2>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-xs font-semibold text-[#B67B17] hover:underline cursor-pointer"
              >
                Change Photo
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold text-[#18241E] mb-1">Full Name</label>
                <div className="relative">
                  <UserIcon className="w-3.5 h-3.5 text-[#707872] absolute left-3 top-3" />
                  <input
                    type="text"
                    required
                    value={form.full_name}
                    onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[#D5D2C8]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#18241E] mb-1">Mobile Number</label>
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 text-[#707872] absolute left-3 top-3" />
                  <input
                    type="tel"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="+91 98765 43210"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[#D5D2C8]"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold text-[#18241E] mb-1">City</label>
                <div className="relative">
                  <MapPin className="w-3.5 h-3.5 text-[#707872] absolute left-3 top-3" />
                  <input
                    type="text"
                    value={form.village_city}
                    onChange={(e) => setForm({ ...form, village_city: e.target.value })}
                    placeholder="e.g. Sirsi"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[#D5D2C8]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#18241E] mb-1">State</label>
                <input
                  type="text"
                  value={form.state}
                  onChange={(e) => setForm({ ...form, state: e.target.value })}
                  placeholder="e.g. Karnataka"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D5D2C8]"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-[#18241E] mb-1">Organization / Company</label>
              <div className="relative">
                <Building className="w-3.5 h-3.5 text-[#707872] absolute left-3 top-3" />
                <input
                  type="text"
                  value={form.organization}
                  onChange={(e) => setForm({ ...form, organization: e.target.value })}
                  placeholder="Optional farm, lab, or logistics organization"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[#D5D2C8]"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-[#18241E] mb-1">
                Ethereum Sepolia Wallet Address
              </label>
              <div className="relative">
                <Wallet className="w-3.5 h-3.5 text-[#707872] absolute left-3 top-3" />
                <input
                  type="text"
                  value={form.wallet_address}
                  onChange={(e) => setForm({ ...form, wallet_address: e.target.value })}
                  placeholder="0x71C... (optional Sepolia address)"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[#D5D2C8] font-mono"
                />
              </div>
            </div>

            {user.role === 'beekeeper' && (
              <div className="pt-2 border-t border-[#F3F1EC] space-y-4">
                <div className="flex items-center space-x-2 text-[#18241E] font-bold">
                  <Hexagon className="w-4 h-4 text-[#B67B17]" />
                  <span>Apiary Profile</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-[#18241E] mb-1">Farm / Apiary Name</label>
                    <input
                      type="text"
                      value={form.farm_name}
                      onChange={(e) => setForm({ ...form, farm_name: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#D5D2C8]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#18241E] mb-1">Years Experience</label>
                    <input
                      type="number"
                      min={0}
                      value={form.experience_years}
                      onChange={(e) => setForm({ ...form, experience_years: Number(e.target.value) })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#D5D2C8]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-[#18241E] mb-1">Apiculture License Number</label>
                  <input
                    type="text"
                    value={form.license_number}
                    onChange={(e) => setForm({ ...form, license_number: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#D5D2C8] font-mono"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block font-semibold text-[#18241E] mb-1">Bio / Notes</label>
              <textarea
                rows={3}
                value={form.bio}
                onChange={(e) => setForm({ ...form, bio: e.target.value })}
                placeholder="Tell customers about your beekeeping, testing, or sourcing practices..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#D5D2C8]"
              />
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="submit"
                disabled={saving}
                className="hc-btn-primary rounded-xl px-6 py-2.5"
              >
                <Save className="w-4 h-4 text-[#E2AB46]" />
                <span>{saving ? 'Saving...' : 'Save Changes'}</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate(dashboardRoute)}
                className="inline-flex items-center space-x-1 text-xs font-semibold text-[#B67B17] hover:underline cursor-pointer"
              >
                <span>Go to {dashboardRoute === 'customer' ? 'Catalog' : 'Dashboard'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
