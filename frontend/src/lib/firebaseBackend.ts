import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  signOut,
  updateProfile as fbUpdateProfile,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  GoogleAuthProvider,
  signInWithPopup,
  User as FirebaseUser,
} from 'firebase/auth';
import { ref, get, set, update, remove, runTransaction } from 'firebase/database';
import { firebaseAuth, firebaseRtdb, sanitizeRtdbKey } from './firebase';
import { BatchStage, User, UserRole } from '../types';

// ---------------- Helpers ----------------

function toArray<T = any>(snapshotVal: any): T[] {
  if (!snapshotVal) return [];
  if (Array.isArray(snapshotVal)) {
    return snapshotVal.filter((item) => item !== null && item !== undefined);
  }
  if (typeof snapshotVal === 'object') {
    return Object.entries(snapshotVal)
      .filter(([, v]) => v !== null && v !== undefined)
      .map(([, v]) => v as T);
  }
  return [];
}

async function readNode(path: string): Promise<any> {
  const snap = await get(ref(firebaseRtdb, path));
  return snap.exists() ? snap.val() : null;
}

async function readCollection<T = any>(path: string): Promise<T[]> {
  return toArray<T>(await readNode(path));
}

async function allocateNumericId(counterName: string, collectionPath?: string): Promise<number> {
  let minFloor = 10;
  if (collectionPath) {
    const items = await readCollection<any>(collectionPath);
    for (const item of items) {
      const idNum = Number(item?.id || 0);
      if (idNum > minFloor) minFloor = idNum;
    }
  }
  const counterRef = ref(firebaseRtdb, `meta/counters/${counterName}`);
  const tx = await runTransaction(counterRef, (curr) => {
    const base = typeof curr === 'number' && curr >= minFloor ? curr : minFloor;
    return base + 1;
  });
  return Number(tx.snapshot.val() || minFloor + 1);
}

function nowIso(): string {
  return new Date().toISOString();
}

export function mapFirebaseAuthError(err: any): string {
  const code = String(err?.code || '');
  if (code === 'auth/email-already-in-use') return 'An account with this email address already exists.';
  if (code === 'auth/invalid-email') return 'Please enter a valid email address.';
  if (code === 'auth/weak-password') return 'Password must be at least 6 characters long.';
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return 'Incorrect email or password.';
  }
  if (code === 'auth/user-disabled') return 'This account is currently disabled.';
  if (code === 'auth/too-many-requests') {
    return 'Too many login attempts. Please wait a moment and try again.';
  }
  if (code === 'auth/popup-closed-by-user') return 'Sign-in popup was closed before completing.';
  return err?.message || 'Authentication failed. Please try again.';
}

async function sha256Hex(payload: any): Promise<string> {
  const canonical = JSON.stringify(payload, Object.keys(payload).sort());
  const buf = new TextEncoder().encode(canonical);
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return (
    '0x' +
    Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
  );
}

async function computeBatchCanonicalHash(batch: any): Promise<string> {
  return sha256Hex({
    batch_id: batch.batch_id,
    apiary_id: batch.apiary_id,
    beekeeper_id: batch.beekeeper_id,
    product_name: batch.product_name,
    honey_type: batch.honey_type,
    harvest_date: batch.harvest_date || '',
    quantity_kg: Number(batch.quantity_kg || 0),
    floral_source: batch.floral_source || batch.flower_source || '',
  });
}

async function compactMediaDataUrl(contentBase64: string, maxDim = 640): Promise<string> {
  const raw = contentBase64.trim();
  const dataUrl = raw.startsWith('data:') ? raw : `data:image/jpeg;base64,${raw}`;
  if (!dataUrl.startsWith('data:image/') || typeof document === 'undefined') {
    return dataUrl;
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(dataUrl);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/webp', 0.82));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

async function logAudit(
  user: { id: number; full_name: string; role: string } | null,
  action: string,
  entityType: string,
  entityId: string,
  details: string
): Promise<void> {
  try {
    const id = await allocateNumericId('audit_logs', 'audit_logs');
    await set(ref(firebaseRtdb, `audit_logs/${id}`), {
      id,
      user_id: user?.id ?? null,
      user_name: user?.full_name || 'System',
      user_role: user?.role || 'system',
      action,
      entity_type: entityType,
      entity_id: entityId,
      details,
      created_at: nowIso(),
    });
  } catch {
    // Non-fatal
  }
}

async function createNotification(
  userId: number,
  title: string,
  message: string,
  type: 'info' | 'success' | 'warning' = 'info',
  link?: string
): Promise<void> {
  try {
    const id = await allocateNumericId('notifications', 'notifications');
    await set(ref(firebaseRtdb, `notifications/${id}`), {
      id,
      user_id: userId,
      title,
      message,
      type,
      link: link || null,
      is_read: false,
      created_at: nowIso(),
    });
  } catch {
    // Non-fatal
  }
}

async function getCurrentActiveUser(): Promise<User> {
  const fbUser = firebaseAuth.currentUser;
  if (!fbUser) {
    throw Object.assign(new Error('Please sign in to continue.'), { status: 401 });
  }
  return buildUserFromFirebase(fbUser);
}

async function getOptionalActiveUser(): Promise<User | null> {
  const fbUser = firebaseAuth.currentUser;
  if (!fbUser) return null;
  try {
    return await buildUserFromFirebase(fbUser);
  } catch {
    return null;
  }
}

async function findExistingUserByEmail(emailClean: string): Promise<any | null> {
  const emailKey = sanitizeRtdbKey(emailClean);
  const idx = await readNode(`user_index/${emailKey}`);
  if (idx?.uid) {
    const profile = await readNode(`users/${idx.uid}`);
    if (profile) return { nodeKey: idx.uid, profile };
  }
  const allUsers = await readNode('users');
  if (allUsers && typeof allUsers === 'object') {
    for (const [k, v] of Object.entries<any>(allUsers)) {
      if (v && String(v.email || '').trim().toLowerCase() === emailClean) {
        return { nodeKey: k, profile: v };
      }
    }
  }
  return null;
}

async function enrichUserSummary(profile: any): Promise<User> {
  const uid = profile.firebase_uid;
  const userId = Number(profile.id || 0);
  const role: UserRole = (profile.role || 'customer') as UserRole;

  let batchesCount = 0;
  let onchainCount = 0;
  try {
    const batches = await readCollection<any>('batches');
    const scoped = batches.filter((b) => {
      if (role === 'beekeeper') return b.beekeeper_id === userId || b.beekeeper_uid === uid;
      if (role === 'processor') return b.assigned_processor_id === userId;
      if (role === 'distributor') return b.assigned_distributor_id === userId;
      if (role === 'customer' || role === 'guest') return Boolean(b.is_public);
      return true;
    });
    batchesCount = scoped.length;
    onchainCount = scoped.filter(
      (b) => b.is_blockchain_registered && b.blockchain_status === 'Confirmed'
    ).length;
  } catch {
    // ignore stats failures
  }

  let beekeeperProfile = undefined;
  if (role === 'beekeeper') {
    const bpMap = await readNode('beekeeper_profiles');
    const bpList = toArray<any>(bpMap);
    const bp =
      (uid && bpMap?.[uid]) ||
      bpList.find((p) => Number(p.user_id) === userId || p.firebase_uid === uid);
    if (bp) {
      beekeeperProfile = {
        farm_name: bp.farm_name,
        license_number: bp.license_number,
        address: bp.address,
        bio: bp.bio,
        certification_status: bp.certification_status,
        experience_years: bp.experience_years,
      };
    }
  }

  return {
    id: userId,
    account_id: profile.account_id || `HC-${String(userId).padStart(4, '0')}`,
    firebase_uid: uid || null,
    auth_provider: 'firebase',
    realtime_db_synced: true,
    email: profile.email,
    full_name: profile.full_name,
    role,
    phone: profile.phone || undefined,
    village_city: profile.village_city || undefined,
    state: profile.state || undefined,
    organization: profile.organization || undefined,
    avatar_url: profile.avatar_url || undefined,
    wallet_address: profile.wallet_address || undefined,
    bio: profile.bio || beekeeperProfile?.bio || undefined,
    is_active: profile.is_active !== false,
    is_approved: profile.is_approved !== false,
    is_verified: Boolean(profile.is_verified),
    oauth_provider: profile.oauth_provider || 'firebase',
    created_at: profile.created_at,
    blockchain_summary: {
      network: 'Ethereum Sepolia Testnet',
      configured: false,
      contract_address: null,
      user_wallet_address: profile.wallet_address || null,
      batches_count: batchesCount,
      onchain_batches_count: onchainCount,
    },
    beekeeper_profile: beekeeperProfile,
  };
}

export async function buildUserFromFirebase(fbUser: FirebaseUser): Promise<User> {
  const uid = fbUser.uid;
  const emailClean = (fbUser.email || '').trim().toLowerCase();
  let profile = await readNode(`users/${uid}`);

  // Migrate/re-key any local_<id> RTDB record matching this email into users/{uid}
  if (!profile && emailClean) {
    const existing = await findExistingUserByEmail(emailClean);
    if (existing?.profile) {
      profile = {
        ...existing.profile,
        firebase_uid: uid,
        oauth_provider: 'firebase',
        oauth_subject_id: uid,
        is_verified: fbUser.emailVerified || existing.profile.is_verified,
      };
      const updates: Record<string, any> = {
        [`users/${uid}`]: profile,
        [`user_index/${sanitizeRtdbKey(emailClean)}`]: {
          uid,
          user_id: profile.id,
          account_id: profile.account_id || `HC-${String(profile.id).padStart(4, '0')}`,
          role: profile.role,
          is_approved: profile.is_approved !== false,
          is_active: profile.is_active !== false,
        },
      };
      if (existing.nodeKey && existing.nodeKey !== uid && existing.nodeKey.startsWith('local_')) {
        updates[`users/${existing.nodeKey}`] = null;
      }
      await update(ref(firebaseRtdb, '/'), updates);
    }
  }

  // Provision clean customer profile if created directly in Firebase Console / Google Popup
  if (!profile) {
    const newId = await allocateNumericId('users', 'users');
    const displayName = fbUser.displayName || emailClean.split('@')[0] || 'Honey Chain User';
    profile = {
      id: newId,
      account_id: `HC-${String(newId).padStart(4, '0')}`,
      firebase_uid: uid,
      email: emailClean,
      full_name: displayName,
      role: 'customer',
      avatar_url: fbUser.photoURL || null,
      is_active: true,
      is_approved: true,
      is_verified: Boolean(fbUser.emailVerified),
      oauth_provider: 'firebase',
      oauth_subject_id: uid,
      created_at: nowIso(),
      synced_at: nowIso(),
    };
    await update(ref(firebaseRtdb, '/'), {
      [`users/${uid}`]: profile,
      [`user_index/${sanitizeRtdbKey(emailClean)}`]: {
        uid,
        user_id: newId,
        account_id: profile.account_id,
        role: 'customer',
        is_approved: true,
        is_active: true,
      },
    });
  }

  if (profile.is_active === false) {
    await signOut(firebaseAuth);
    throw Object.assign(new Error('Account is currently suspended. Contact an administrator.'), {
      status: 403,
    });
  }

  return enrichUserSummary(profile);
}

// ---------------- Auth Service ----------------

export const firebaseAuthService = {
  async login(email: string, password: string, rememberMe = true): Promise<User> {
    const emailClean = email.trim().toLowerCase();
    try {
      await setPersistence(
        firebaseAuth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence
      );
      const cred = await signInWithEmailAndPassword(firebaseAuth, emailClean, password);
      const user = await buildUserFromFirebase(cred.user);
      await update(ref(firebaseRtdb, `users/${cred.user.uid}`), {
        last_login_at: nowIso(),
        synced_at: nowIso(),
      });
      await logAudit(user, 'USER_LOGIN', 'User', String(user.id), `Firebase login as ${user.role}`);
      return user;
    } catch (err: any) {
      throw new Error(mapFirebaseAuthError(err));
    }
  },

  async register(data: any, rememberMe = true): Promise<User> {
    const emailClean = String(data.email || '').trim().toLowerCase();
    const fullName = String(data.full_name || '').trim();
    const requestedRole = String(data.role || 'customer').trim().toLowerCase();
    const allowedRoles = ['beekeeper', 'processor', 'distributor', 'customer', 'guest'];
    const role: UserRole = (allowedRoles.includes(requestedRole) ? requestedRole : 'customer') as UserRole;

    try {
      await setPersistence(
        firebaseAuth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence
      );
      const cred = await createUserWithEmailAndPassword(firebaseAuth, emailClean, data.password);
      await fbUpdateProfile(cred.user, { displayName: fullName });
      try {
        await sendEmailVerification(cred.user);
      } catch {
        // optional email verification send
      }

      const newId = await allocateNumericId('users', 'users');
      const accountId = `HC-${String(newId).padStart(4, '0')}`;
      const locationStr = [data.village_city?.trim(), data.state?.trim()].filter(Boolean).join(', ') || null;
      const now = nowIso();

      const userProfile: Record<string, any> = {
        id: newId,
        account_id: accountId,
        firebase_uid: cred.user.uid,
        email: emailClean,
        full_name: fullName,
        role,
        phone: data.phone?.trim() || null,
        village_city: data.village_city?.trim() || null,
        state: data.state?.trim() || null,
        organization: data.organization?.trim() || null,
        bio: data.bio?.trim() || null,
        avatar_url: null,
        wallet_address: null,
        is_active: true,
        is_approved: true,
        is_verified: Boolean(cred.user.emailVerified),
        oauth_provider: 'firebase',
        oauth_subject_id: cred.user.uid,
        created_at: now,
        synced_at: now,
      };

      const rtdbWrites: Record<string, any> = {
        [`users/${cred.user.uid}`]: userProfile,
        [`user_index/${sanitizeRtdbKey(emailClean)}`]: {
          uid: cred.user.uid,
          user_id: newId,
          account_id: accountId,
          role,
          is_approved: true,
          is_active: true,
        },
      };

      if (role === 'beekeeper') {
        const bpId = await allocateNumericId('beekeeper_profiles', 'beekeeper_profiles');
        rtdbWrites[`beekeeper_profiles/${cred.user.uid}`] = {
          id: bpId,
          user_id: newId,
          firebase_uid: cred.user.uid,
          farm_name: data.farm_name?.trim() || `${fullName}'s Apiary`,
          license_number: `APIC-${String(newId).padStart(4, '0')}`,
          address: locationStr,
          bio: data.bio?.trim() || 'Independent sustainable apiculturist.',
          certification_status: 'Verified Apiary Partner',
          experience_years: 1,
        };
      }

      await update(ref(firebaseRtdb, '/'), rtdbWrites);
      const user = await enrichUserSummary(userProfile);
      await logAudit(
        user,
        'USER_REGISTERED',
        'User',
        String(newId),
        `Registered via Firebase Auth with role '${role}'`
      );
      await createNotification(
        newId,
        'Welcome to Honey Chain',
        `Your Firebase-backed ${role} account (${accountId}) is active and synced with Realtime Database.`,
        'success'
      );
      return user;
    } catch (err: any) {
      throw new Error(mapFirebaseAuthError(err));
    }
  },

  async loginWithGoogle(role: string = 'customer'): Promise<User> {
    try {
      const provider = new GoogleAuthProvider();
      const cred = await signInWithPopup(firebaseAuth, provider);
      const uid = cred.user.uid;
      const existing = await readNode(`users/${uid}`);
      if (!existing && role && role !== 'customer' && role !== 'admin') {
        const emailClean = (cred.user.email || '').trim().toLowerCase();
        const newId = await allocateNumericId('users', 'users');
        await update(ref(firebaseRtdb, '/'), {
          [`users/${uid}`]: {
            id: newId,
            account_id: `HC-${String(newId).padStart(4, '0')}`,
            firebase_uid: uid,
            email: emailClean,
            full_name: cred.user.displayName || emailClean.split('@')[0],
            role,
            avatar_url: cred.user.photoURL || null,
            is_active: true,
            is_approved: true,
            is_verified: true,
            oauth_provider: 'google',
            oauth_subject_id: uid,
            created_at: nowIso(),
            synced_at: nowIso(),
          },
          [`user_index/${sanitizeRtdbKey(emailClean)}`]: {
            uid,
            user_id: newId,
            account_id: `HC-${String(newId).padStart(4, '0')}`,
            role,
            is_approved: true,
            is_active: true,
          },
        });
      }
      return buildUserFromFirebase(cred.user);
    } catch (err: any) {
      throw new Error(mapFirebaseAuthError(err));
    }
  },

  async forgotPassword(email: string): Promise<{ success: boolean; message: string; firebase_email_sent: boolean }> {
    const emailClean = email.trim().toLowerCase();
    try {
      await sendPasswordResetEmail(firebaseAuth, emailClean);
      return {
        success: true,
        message: `Password reset email sent to ${emailClean} via Firebase Authentication. Check your inbox (and spam folder).`,
        firebase_email_sent: true,
      };
    } catch (err: any) {
      throw new Error(mapFirebaseAuthError(err));
    }
  },

  async updateProfile(data: any): Promise<User> {
    const user = await getCurrentActiveUser();
    const uid = user.firebase_uid || firebaseAuth.currentUser?.uid;
    if (!uid) throw new Error('Firebase user session missing.');

    if (data.wallet_address !== undefined && String(data.wallet_address).trim()) {
      const w = String(data.wallet_address).trim();
      if (!/^0x[a-fA-F0-9]{40}$/.test(w)) {
        throw new Error('Wallet address must be a valid 42-character Ethereum address (0x...).');
      }
    }

    const patch: Record<string, any> = { synced_at: nowIso() };
    for (const key of [
      'full_name',
      'phone',
      'village_city',
      'state',
      'organization',
      'avatar_url',
      'wallet_address',
      'bio',
    ]) {
      if (data[key] !== undefined) {
        patch[key] = typeof data[key] === 'string' ? data[key].trim() || null : data[key];
      }
    }

    await update(ref(firebaseRtdb, `users/${uid}`), patch);

    if (firebaseAuth.currentUser && data.full_name) {
      await fbUpdateProfile(firebaseAuth.currentUser, { displayName: String(data.full_name).trim() });
    }

    if (user.role === 'beekeeper') {
      const bpUpdates: Record<string, any> = {};
      if (data.farm_name) bpUpdates.farm_name = String(data.farm_name).trim();
      if (data.bio !== undefined) bpUpdates.bio = String(data.bio || '').trim();
      if (data.license_number) bpUpdates.license_number = String(data.license_number).trim();
      if (data.experience_years !== undefined) bpUpdates.experience_years = Number(data.experience_years);
      const loc = [data.village_city ?? user.village_city, data.state ?? user.state]
        .filter(Boolean)
        .join(', ');
      if (loc) bpUpdates.address = loc;
      if (Object.keys(bpUpdates).length > 0) {
        await update(ref(firebaseRtdb, `beekeeper_profiles/${uid}`), bpUpdates);
      }
    }

    return getCurrentActiveUser();
  },

  async uploadAvatar(data: { filename: string; content_base64: string }): Promise<User> {
    const user = await getCurrentActiveUser();
    const uid = user.firebase_uid || firebaseAuth.currentUser?.uid;
    if (!uid) throw new Error('Firebase user session missing.');
    const compacted = await compactMediaDataUrl(data.content_base64, 320);
    await update(ref(firebaseRtdb, `users/${uid}`), {
      avatar_url: compacted,
      synced_at: nowIso(),
    });
    return getCurrentActiveUser();
  },

  async logout(): Promise<void> {
    const user = await getOptionalActiveUser();
    if (user) {
      await logAudit(user, 'USER_LOGOUT', 'User', String(user.id), 'User signed out');
    }
    await signOut(firebaseAuth);
  },
};

// ---------------- Batch & Traceability Service ----------------

async function resolveBatchKeyAndRecord(batchId: string): Promise<{ key: string; batch: any } | null> {
  const directKey = sanitizeRtdbKey(batchId);
  const direct = await readNode(`batches/${directKey}`);
  if (direct) return { key: directKey, batch: direct };

  const all = await readNode('batches');
  if (all && typeof all === 'object') {
    for (const [k, v] of Object.entries<any>(all)) {
      if (v && String(v.batch_id || '').toUpperCase() === batchId.trim().toUpperCase()) {
        return { key: k, batch: v };
      }
    }
  }
  return null;
}

export const firebaseBatchService = {
  async getBatches(params: any = {}): Promise<any[]> {
    const [batches, apiaries, usersMap, events, qrs] = await Promise.all([
      readCollection<any>('batches'),
      readCollection<any>('apiaries'),
      readNode('users'),
      readCollection<any>('supply_chain_events'),
      readCollection<any>('quality_reports'),
    ]);
    const users = toArray<any>(usersMap);

    let list = batches.map((b) => {
      const apiary = apiaries.find((a) => Number(a.id) === Number(b.apiary_id));
      const beekeeper = users.find((u) => Number(u.id) === Number(b.beekeeper_id));
      const batchEvents = events.filter((e) => Number(e.batch_id) === Number(b.id));
      const qr = qrs.find((q) => Number(q.batch_id) === Number(b.id));
      return {
        ...b,
        apiary_name: b.apiary_name || apiary?.name || 'Registered Apiary',
        beekeeper_name: b.beekeeper_name || beekeeper?.full_name || 'Honey Chain Apiarist',
        harvest_location: b.harvest_location || apiary?.location_name || 'Verified Origin',
        events_count: batchEvents.length,
        latest_quality: qr || null,
      };
    });

    if (params.public_only) list = list.filter((b) => b.is_public !== false);
    if (params.is_approved !== undefined) {
      list = list.filter((b) => Boolean(b.is_approved_by_admin) === Boolean(params.is_approved));
    }
    if (params.stage) list = list.filter((b) => b.current_stage === params.stage);
    if (params.variety) {
      const v = String(params.variety).toLowerCase();
      list = list.filter((b) => String(b.honey_type || '').toLowerCase().includes(v));
    }
    if (params.location) {
      const loc = String(params.location).toLowerCase();
      list = list.filter(
        (b) =>
          String(b.harvest_location || '').toLowerCase().includes(loc) ||
          String(b.apiary_name || '').toLowerCase().includes(loc)
      );
    }
    if (params.search) {
      const q = String(params.search).toLowerCase();
      list = list.filter(
        (b) =>
          String(b.batch_id || '').toLowerCase().includes(q) ||
          String(b.product_name || '').toLowerCase().includes(q) ||
          String(b.honey_type || '').toLowerCase().includes(q) ||
          String(b.harvest_location || '').toLowerCase().includes(q) ||
          String(b.beekeeper_name || '').toLowerCase().includes(q)
      );
    }

    if (params.sort_by === 'quantity') {
      list.sort((a, b) => Number(b.quantity_kg || 0) - Number(a.quantity_kg || 0));
    } else if (params.sort_by === 'name') {
      list.sort((a, b) => String(a.product_name || '').localeCompare(String(b.product_name || '')));
    } else {
      list.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    }
    return list;
  },

  async getMyBatches(): Promise<any[]> {
    const user = await getCurrentActiveUser();
    const all = await firebaseBatchService.getBatches();
    if (user.role === 'admin') return all;
    return all.filter(
      (b) => Number(b.beekeeper_id) === user.id || (user.firebase_uid && b.beekeeper_uid === user.firebase_uid)
    );
  },

  async getNextBatchId(): Promise<{ suggested_batch_id: string }> {
    const batches = await readCollection<any>('batches');
    const year = new Date().getFullYear();
    let maxSeq = batches.length;
    for (const b of batches) {
      const m = String(b.batch_id || '').match(/HNY-\d{4}-(\d+)/i);
      if (m) {
        const n = Number(m[1]);
        if (n > maxSeq) maxSeq = n;
      }
    }
    return { suggested_batch_id: `HNY-${year}-${String(maxSeq + 1).padStart(4, '0')}` };
  },

  async uploadBatchFile(data: { filename: string; content_base64: string }): Promise<any> {
    const compacted = await compactMediaDataUrl(data.content_base64, 800);
    return {
      success: true,
      url: compacted,
      filename: data.filename,
      size_bytes: compacted.length,
    };
  },

  async verifyBatch(batchId: string): Promise<any> {
    const found = await resolveBatchKeyAndRecord(batchId);
    if (!found) {
      throw Object.assign(new Error(`Honey batch '${batchId}' was not found in Firebase Realtime Database.`), {
        status: 404,
      });
    }
    const batch = found.batch;
    const [apiaries, usersMap, allEvents, processingAll, packagingAll, qualityAll, distAll, txAll] =
      await Promise.all([
        readCollection<any>('apiaries'),
        readNode('users'),
        readCollection<any>('supply_chain_events'),
        readCollection<any>('processing_records'),
        readCollection<any>('packaging_records'),
        readCollection<any>('quality_reports'),
        readCollection<any>('distributions'),
        readCollection<any>('blockchain_transactions'),
      ]);

    const users = toArray<any>(usersMap);
    const apiary = apiaries.find((a) => Number(a.id) === Number(batch.apiary_id));
    const beekeeper = users.find((u) => Number(u.id) === Number(batch.beekeeper_id));
    const timeline = allEvents
      .filter((e) => Number(e.batch_id) === Number(batch.id) || e.batch_code === batch.batch_id)
      .sort((a, b) => String(a.timestamp || a.created_at || '').localeCompare(String(b.timestamp || b.created_at || '')));

    const processing = processingAll.find((p) => Number(p.batch_id) === Number(batch.id)) || null;
    const packaging = packagingAll.find((p) => Number(p.batch_id) === Number(batch.id)) || null;
    const qualityReport = qualityAll.find((q) => Number(q.batch_id) === Number(batch.id)) || null;
    const distribution = distAll.filter((d) => Number(d.batch_id) === Number(batch.id));
    const tx = txAll.find((t) => Number(t.batch_id) === Number(batch.id) || t.batch_code === batch.batch_id) || null;

    const liveSha256 = await computeBatchCanonicalHash(batch);
    const storedHash = batch.data_hash || liveSha256;
    const hashMatches = Boolean(
      batch.is_blockchain_registered &&
        batch.blockchain_status === 'Confirmed' &&
        (!batch.data_hash || batch.data_hash.toLowerCase() === liveSha256.toLowerCase())
    );

    const verificationState = batch.blockchain_status === 'Confirmed' && batch.is_blockchain_registered
      ? hashMatches
        ? 'Verified'
        : 'Tamper Alert: Hash Mismatch'
      : 'Stored in Firebase RTDB (Off-Chain Pending Sepolia)';

    let harvestImages: string[] = [];
    if (Array.isArray(batch.harvest_images)) harvestImages = batch.harvest_images;
    else if (typeof batch.harvest_images_json === 'string' && batch.harvest_images_json) {
      try {
        harvestImages = JSON.parse(batch.harvest_images_json);
      } catch {
        harvestImages = [];
      }
    }

    return {
      ...batch,
      harvest_images: harvestImages,
      apiary_name: apiary?.name || batch.apiary_name || 'Verified Apiary Reserve',
      apiary_location: apiary?.location_name || batch.harvest_location || 'Registered Apiary',
      apiary_gps: batch.gps_coordinates || apiary?.gps_coordinates || null,
      beekeeper_name: beekeeper?.full_name || batch.created_by_name || 'Registered Apiarist',
      beekeeper_organization: beekeeper?.organization || null,
      timeline,
      events: timeline,
      processing,
      packaging,
      quality_report: qualityReport,
      distributions: distribution,
      blockchain_transaction: tx,
      live_sha256: liveSha256,
      stored_hash: storedHash,
      hash_integrity_valid: storedHash.toLowerCase() === liveSha256.toLowerCase(),
      verification_state: verificationState,
    };
  },

  async createBatch(data: any): Promise<any> {
    const user = await getCurrentActiveUser();
    const numericId = await allocateNumericId('honey_batches', 'batches');
    const suggested = (await firebaseBatchService.getNextBatchId()).suggested_batch_id;
    const batchId = (data.batch_id || suggested).trim().toUpperCase();
    const key = sanitizeRtdbKey(batchId);

    if (await readNode(`batches/${key}`)) {
      throw new Error(`Batch ID '${batchId}' already exists.`);
    }

    const apiary = data.apiary_id ? await readNode(`apiaries/${data.apiary_id}`) : null;
    const now = nowIso();
    const batchRecord: any = {
      id: numericId,
      batch_id: batchId,
      beekeeper_id: user.id,
      beekeeper_uid: user.firebase_uid || null,
      created_by_user_id: user.id,
      created_by_name: user.full_name,
      apiary_id: Number(data.apiary_id || 0),
      apiary_name: apiary?.name || null,
      product_name: data.product_name,
      honey_type: data.honey_type,
      harvest_date: data.harvest_date || now.slice(0, 10),
      quantity_kg: Number(data.quantity_kg || 0),
      unit_of_measurement: data.unit_of_measurement || 'kg',
      floral_source: data.floral_source || data.flower_source || '',
      flower_source: data.flower_source || data.floral_source || '',
      harvest_location: data.harvest_location || apiary?.location_name || user.village_city || '',
      gps_coordinates: data.gps_coordinates || apiary?.gps_coordinates || '',
      honey_colour: data.honey_colour || '',
      processing_date: data.processing_date || '',
      storage_info: data.storage_info || '',
      description: data.description || '',
      harvest_images_json: JSON.stringify(data.harvest_images || []),
      lab_certificate_url: data.lab_certificate_url || null,
      hive_id_code: data.hive_id_code || null,
      collection_method: data.collection_method || null,
      beekeeper_observations: data.beekeeper_observations || null,
      wallet_address: data.wallet_address || user.wallet_address || null,
      current_stage: 'Harvested' as BatchStage,
      is_public: data.is_public !== false,
      is_approved_by_admin: true,
      is_blockchain_registered: false,
      blockchain_status: 'Not Registered',
      blockchain_tx_hash: null,
      blockchain_network: null,
      block_number: null,
      contract_address: null,
      created_at: now,
      updated_at: now,
    };

    batchRecord.data_hash = await computeBatchCanonicalHash(batchRecord);

    const eventId = await allocateNumericId('supply_chain_events', 'supply_chain_events');
    const eventRecord = {
      id: eventId,
      batch_id: numericId,
      batch_code: batchId,
      stage: 'Harvested',
      event_title: 'Honey Batch Harvested & Recorded',
      description: `${batchRecord.quantity_kg} ${batchRecord.unit_of_measurement} of ${batchRecord.honey_type} recorded in Firebase Realtime Database.`,
      actor_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      location: batchRecord.harvest_location || 'Registered Apiary',
      document_hash: batchRecord.data_hash,
      timestamp: now,
    };

    await update(ref(firebaseRtdb, '/'), {
      [`batches/${key}`]: batchRecord,
      [`supply_chain_events/${eventId}`]: eventRecord,
    });

    await logAudit(user, 'BATCH_CREATED', 'HoneyBatch', batchId, `Created batch ${batchId} in Firebase RTDB`);
    return batchRecord;
  },

  async updateBatch(batchId: string, data: any): Promise<any> {
    const user = await getCurrentActiveUser();
    const found = await resolveBatchKeyAndRecord(batchId);
    if (!found) throw new Error('Batch not found.');
    const updated = { ...found.batch, ...data, updated_at: nowIso() };
    updated.data_hash = await computeBatchCanonicalHash(updated);
    await set(ref(firebaseRtdb, `batches/${found.key}`), updated);
    await logAudit(user, 'BATCH_UPDATED', 'HoneyBatch', batchId, `Updated batch ${batchId}`);
    return updated;
  },

  async updateVisibility(batchId: string, isPublic: boolean): Promise<any> {
    const found = await resolveBatchKeyAndRecord(batchId);
    if (!found) throw new Error('Batch not found.');
    await update(ref(firebaseRtdb, `batches/${found.key}`), { is_public: isPublic, updated_at: nowIso() });
    return { ...found.batch, is_public: isPublic };
  },

  async updateStage(batchId: string, data: any): Promise<any> {
    const user = await getCurrentActiveUser();
    const found = await resolveBatchKeyAndRecord(batchId);
    if (!found) throw new Error('Batch not found.');

    const stage = data.stage || found.batch.current_stage;
    const now = nowIso();
    const eventId = await allocateNumericId('supply_chain_events', 'supply_chain_events');
    await update(ref(firebaseRtdb, '/'), {
      [`batches/${found.key}/current_stage`]: stage,
      [`batches/${found.key}/updated_at`]: now,
      [`supply_chain_events/${eventId}`]: {
        id: eventId,
        batch_id: found.batch.id,
        batch_code: found.batch.batch_id,
        stage,
        event_title: data.event_title || `Stage Updated to ${stage}`,
        description: data.description || `Updated lifecycle stage to ${stage}.`,
        actor_id: user.id,
        actor_name: user.full_name,
        actor_role: user.role,
        location: data.location || found.batch.harvest_location || 'Supply Chain Node',
        document_hash: found.batch.data_hash,
        timestamp: now,
      },
    });
    return { ...found.batch, current_stage: stage };
  },

  async addBatchEvent(
    batchId: string,
    data: { event_type: string; description: string; actor_name?: string; location: string }
  ): Promise<any> {
    const user = await getCurrentActiveUser();
    const found = await resolveBatchKeyAndRecord(batchId);
    if (!found) throw new Error('Batch not found.');

    const now = nowIso();
    const eventId = await allocateNumericId('supply_chain_events', 'supply_chain_events');
    const eventRecord = {
      id: eventId,
      batch_id: found.batch.id,
      batch_code: found.batch.batch_id,
      stage: found.batch.current_stage,
      event_title: data.event_type,
      description: data.description,
      actor_id: user.id,
      actor_name: data.actor_name || user.full_name,
      actor_role: user.role,
      location: data.location,
      document_hash: found.batch.data_hash,
      timestamp: now,
    };
    await set(ref(firebaseRtdb, `supply_chain_events/${eventId}`), eventRecord);
    return eventRecord;
  },

  async registerOnBlockchain(batchId: string, beekeeperWallet?: string): Promise<any> {
    const found = await resolveBatchKeyAndRecord(batchId);
    if (!found) throw new Error('Batch not found.');
    const errMsg =
      'Direct Sepolia transaction signing requires a backend signer / Ethereum RPC endpoint (SEPOLIA_RPC_URL, CONTRACT_ADDRESS, BLOCKCHAIN_PRIVATE_KEY). Batch SHA-256 hash remains verified in Firebase Realtime Database.';
    await update(ref(firebaseRtdb, `batches/${found.key}`), {
      wallet_address: beekeeperWallet || found.batch.wallet_address || null,
      blockchain_error: errMsg,
      updated_at: nowIso(),
    });
    throw Object.assign(new Error(errMsg), {
      status: 503,
      payload: {
        detail: errMsg,
        missing_config: ['SEPOLIA_RPC_URL', 'CONTRACT_ADDRESS', 'BLOCKCHAIN_PRIVATE_KEY'],
      },
    });
  },

  async getBlockchainConfigStatus(): Promise<any> {
    return {
      configured: false,
      network: 'Ethereum Sepolia Testnet',
      mode: 'Firebase Serverless Mode (SHA-256 integrity verification active)',
      missing_config: ['SEPOLIA_RPC_URL', 'CONTRACT_ADDRESS', 'BLOCKCHAIN_PRIVATE_KEY'],
    };
  },

  async getPartners(): Promise<{ processors: any[]; distributors: any[] }> {
    const users = await readCollection<any>('users');
    return {
      processors: users.filter((u) => u.role === 'processor' && u.is_active !== false),
      distributors: users.filter((u) => u.role === 'distributor' && u.is_active !== false),
    };
  },

  async assignBatch(
    batchId: string,
    data: { processor_id?: number | null; distributor_id?: number | null }
  ): Promise<any> {
    const found = await resolveBatchKeyAndRecord(batchId);
    if (!found) throw new Error('Batch not found.');
    const patch: Record<string, any> = { updated_at: nowIso() };
    if (data.processor_id !== undefined) patch.assigned_processor_id = data.processor_id;
    if (data.distributor_id !== undefined) patch.assigned_distributor_id = data.distributor_id;
    await update(ref(firebaseRtdb, `batches/${found.key}`), patch);
    if (data.processor_id) {
      await createNotification(
        Number(data.processor_id),
        'Batch Assigned for Processing',
        `Honey batch ${found.batch.batch_id} has been assigned to you.`,
        'info',
        'processor'
      );
    }
    if (data.distributor_id) {
      await createNotification(
        Number(data.distributor_id),
        'Batch Assigned for Distribution',
        `Honey batch ${found.batch.batch_id} has been assigned to your logistics queue.`,
        'info',
        'distributor'
      );
    }
    return { ...found.batch, ...patch };
  },

  async getFavorites(): Promise<{ batch_ids: string[]; batches: any[] }> {
    const user = await getCurrentActiveUser();
    const uid = user.firebase_uid || `local_${user.id}`;
    const favMap = (await readNode(`favorites/${uid}`)) || {};
    const batchIds = Object.keys(favMap).filter((k) => Boolean(favMap[k]));
    const all = await firebaseBatchService.getBatches();
    return {
      batch_ids: batchIds,
      batches: all.filter((b) => batchIds.includes(b.batch_id)),
    };
  },

  async toggleFavorite(batchId: string): Promise<any> {
    const user = await getCurrentActiveUser();
    const uid = user.firebase_uid || `local_${user.id}`;
    const cleanBatch = batchId.trim().toUpperCase();
    const favMap = (await readNode(`favorites/${uid}`)) || {};
    const nextState = !favMap[cleanBatch];
    if (nextState) {
      await set(ref(firebaseRtdb, `favorites/${uid}/${cleanBatch}`), true);
    } else {
      await remove(ref(firebaseRtdb, `favorites/${uid}/${cleanBatch}`));
    }
    const updatedMap = (await readNode(`favorites/${uid}`)) || {};
    const ids = Object.keys(updatedMap).filter((k) => Boolean(updatedMap[k]));
    return {
      success: true,
      batch_id: cleanBatch,
      is_favorite: nextState,
      batch_ids: ids,
    };
  },
};

// ---------------- Apiary & Beehive Management Service ----------------

async function enrichApiary(apiary: any, hives: any[], batches: any[]): Promise<any> {
  const apiaryHives = hives.filter((h) => Number(h.apiary_id) === Number(apiary.id));
  const apiaryBatches = batches.filter((b) => Number(b.apiary_id) === Number(apiary.id));
  const totalKg = apiaryBatches.reduce((sum, b) => sum + Number(b.quantity_kg || 0), 0);
  return {
    ...apiary,
    hive_count: apiaryHives.length,
    total_production_kg: Number(totalKg.toFixed(2)),
    batches_count: apiaryBatches.length,
  };
}

export const firebaseBeekeepingService = {
  async getApiaries(beekeeperId?: number): Promise<any[]> {
    const user = await getCurrentActiveUser();
    const [apiaries, hives, batches] = await Promise.all([
      readCollection<any>('apiaries'),
      readCollection<any>('beehives'),
      readCollection<any>('batches'),
    ]);

    const filtered = apiaries.filter((a) => {
      if (beekeeperId) return Number(a.beekeeper_id) === Number(beekeeperId);
      if (user.role === 'admin') return true;
      return (
        Number(a.beekeeper_id) === user.id ||
        (user.firebase_uid && a.beekeeper_uid === user.firebase_uid)
      );
    });

    const enriched = await Promise.all(filtered.map((a) => enrichApiary(a, hives, batches)));
    return enriched.sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
  },

  async getApiaryDetails(apiaryId: number): Promise<any> {
    await getCurrentActiveUser();
    const apiary = await readNode(`apiaries/${apiaryId}`);
    if (!apiary) throw new Error('Apiary not found.');
    const [hives, batches] = await Promise.all([
      readCollection<any>('beehives'),
      readCollection<any>('batches'),
    ]);
    const apiaryHives = hives.filter((h) => Number(h.apiary_id) === Number(apiaryId));
    const apiaryBatches = batches.filter((b) => Number(b.apiary_id) === Number(apiaryId));
    return {
      ...(await enrichApiary(apiary, hives, batches)),
      hives: apiaryHives,
      batches: apiaryBatches,
    };
  },

  async createApiary(data: any): Promise<any> {
    const user = await getCurrentActiveUser();
    const id = await allocateNumericId('apiaries', 'apiaries');
    const now = nowIso();
    const record = {
      id,
      apiary_code: data.apiary_code || `API-${new Date().getFullYear()}-${String(id).padStart(3, '0')}`,
      name: data.name,
      beekeeper_id: user.id,
      beekeeper_uid: user.firebase_uid || null,
      owner_name: data.owner_name || user.full_name,
      location_name:
        data.location_name || [data.village_city, data.state].filter(Boolean).join(', ') || 'Registered Reserve',
      address: data.address || null,
      village_city: data.village_city || null,
      state: data.state || null,
      gps_coordinates: data.gps_coordinates || null,
      apiary_type: data.apiary_type || 'Stationary',
      floral_forage: data.floral_forage || data.forage_sources || null,
      notes: data.notes || null,
      image_url: data.image_url || null,
      established_date: data.established_date || now.slice(0, 10),
      created_at: now,
      updated_at: now,
    };
    await set(ref(firebaseRtdb, `apiaries/${id}`), record);
    await logAudit(user, 'APIARY_CREATED', 'Apiary', String(id), `Created apiary '${record.name}'`);
    return { ...record, hive_count: 0, total_production_kg: 0, batches_count: 0 };
  },

  async updateApiary(apiaryId: number, data: any): Promise<any> {
    const existing = await readNode(`apiaries/${apiaryId}`);
    if (!existing) throw new Error('Apiary not found.');
    const updated = { ...existing, ...data, id: Number(apiaryId), updated_at: nowIso() };
    await set(ref(firebaseRtdb, `apiaries/${apiaryId}`), updated);
    return updated;
  },

  async deleteApiary(apiaryId: number): Promise<any> {
    await remove(ref(firebaseRtdb, `apiaries/${apiaryId}`));
    return { success: true };
  },

  async getHives(apiaryId?: number): Promise<any[]> {
    const user = await getCurrentActiveUser();
    const [hives, apiaries] = await Promise.all([
      readCollection<any>('beehives'),
      firebaseBeekeepingService.getApiaries(),
    ]);
    const allowedApiaryIds = new Set(apiaries.map((a) => Number(a.id)));
    return hives
      .filter((h) => {
        if (apiaryId) return Number(h.apiary_id) === Number(apiaryId);
        if (user.role === 'admin') return true;
        return allowedApiaryIds.has(Number(h.apiary_id)) || Number(h.owner_id) === user.id;
      })
      .map((h) => {
        const ap = apiaries.find((a) => Number(a.id) === Number(h.apiary_id));
        return { ...h, apiary_name: ap?.name || h.apiary_name || 'Apiary' };
      })
      .sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
  },

  async getHiveDetails(hiveId: number): Promise<any> {
    const hive = await readNode(`beehives/${hiveId}`);
    if (!hive) throw new Error('Beehive not found.');
    const [apiary, inspections, treatments] = await Promise.all([
      readNode(`apiaries/${hive.apiary_id}`),
      readCollection<any>('inspections'),
      readCollection<any>('treatments'),
    ]);
    return {
      ...hive,
      apiary_name: apiary?.name || 'Apiary',
      inspections: inspections
        .filter((i) => Number(i.beehive_id) === Number(hiveId))
        .sort((a, b) => String(b.inspection_date || '').localeCompare(String(a.inspection_date || ''))),
      treatments: treatments
        .filter((t) => Number(t.beehive_id) === Number(hiveId))
        .sort((a, b) => String(b.treatment_date || '').localeCompare(String(a.treatment_date || ''))),
    };
  },

  async createHive(data: any): Promise<any> {
    const user = await getCurrentActiveUser();
    const id = await allocateNumericId('beehives', 'beehives');
    const now = nowIso();
    const apiary = await readNode(`apiaries/${data.apiary_id}`);
    const record = {
      id,
      hive_code: data.hive_code || `HIVE-${String(id).padStart(3, '0')}`,
      hive_name: data.hive_name || data.hive_code || `Hive #${id}`,
      apiary_id: Number(data.apiary_id),
      apiary_name: apiary?.name || 'Apiary',
      owner_id: user.id,
      hive_type: data.hive_type || 'Langstroth',
      installation_date: data.installation_date || now.slice(0, 10),
      queen_status: data.queen_status || 'Active Laying',
      queen_year: data.queen_year ? Number(data.queen_year) : new Date().getFullYear(),
      colony_strength: data.colony_strength || 'Strong',
      health_status: data.health_status || 'Healthy',
      frames_count: Number(data.frames_count || 10),
      location_note: data.location_note || null,
      notes: data.notes || null,
      image_url: data.image_url || null,
      last_inspection_date: now.slice(0, 10),
      created_at: now,
      updated_at: now,
    };
    await set(ref(firebaseRtdb, `beehives/${id}`), record);
    return record;
  },

  async updateHive(hiveId: number, data: any): Promise<any> {
    const existing = await readNode(`beehives/${hiveId}`);
    if (!existing) throw new Error('Beehive not found.');
    const updated = { ...existing, ...data, id: Number(hiveId), updated_at: nowIso() };
    await set(ref(firebaseRtdb, `beehives/${hiveId}`), updated);
    return updated;
  },

  async deleteHive(hiveId: number): Promise<any> {
    await remove(ref(firebaseRtdb, `beehives/${hiveId}`));
    return { success: true };
  },

  async getInspections(hiveId: number): Promise<any[]> {
    const all = await readCollection<any>('inspections');
    return all
      .filter((i) => Number(i.beehive_id) === Number(hiveId))
      .sort((a, b) => String(b.inspection_date || '').localeCompare(String(a.inspection_date || '')));
  },

  async recordInspection(data: any): Promise<any> {
    const user = await getCurrentActiveUser();
    const id = await allocateNumericId('inspections', 'inspections');
    const now = nowIso();
    const record = {
      id,
      beehive_id: Number(data.beehive_id),
      inspector_id: user.id,
      inspector_name: user.full_name,
      inspection_date: data.inspection_date || now.slice(0, 10),
      queen_seen: Boolean(data.queen_seen),
      queen_condition: data.queen_condition || 'Active Laying',
      brood_pattern: data.brood_pattern || 'Solid & Uniform',
      colony_strength: data.colony_strength || 'Strong',
      honey_stores: data.honey_stores || 'Full',
      pollen_stores: data.pollen_stores || 'Adequate',
      temperament: data.temperament || 'Calm',
      varroa_mite_count: Number(data.varroa_mite_count || 0),
      pest_disease_notes: data.pest_disease_notes || 'None observed',
      weather_notes: data.weather_notes || null,
      actions_taken: data.actions_taken || null,
      notes: data.notes || null,
      created_at: now,
    };
    await set(ref(firebaseRtdb, `inspections/${id}`), record);
    await update(ref(firebaseRtdb, `beehives/${data.beehive_id}`), {
      last_inspection_date: record.inspection_date,
      colony_strength: record.colony_strength,
      updated_at: now,
    });
    return record;
  },

  async getSeasonalCalendar(): Promise<any[]> {
    return [
      { month: 'Jan - Feb', phase: 'Winter Cluster Watch', recommendation: 'Check fondant stores without breaking brood seal; verify moisture ventilation.' },
      { month: 'Mar - Apr', phase: 'Spring Build-Up', recommendation: 'Inspect brood expansion, assess overwintered queen viability, add supers early.' },
      { month: 'May - Jun', phase: 'Primary Nectar Flow', recommendation: 'Monitor swarm cells every 7-10 days and provide second honey supers.' },
      { month: 'Jul - Aug', phase: 'Main Harvest & Varroa Check', recommendation: 'Extract capped frames cleanly and log batch hashes on Honey Chain.' },
      { month: 'Sep - Oct', phase: 'Autumn Feeding & Preparation', recommendation: 'Consolidate weaker colonies, balance honey stores, treat varroa if needed.' },
      { month: 'Nov - Dec', phase: 'Dormancy & Equipment Repair', recommendation: 'Sanitize spare frames and audit batch yield records for the year.' },
    ];
  },

  async getTreatments(beehiveId?: number): Promise<any[]> {
    const user = await getCurrentActiveUser();
    const list = await readCollection<any>('treatments');
    return list
      .filter((t) => {
        if (beehiveId) return Number(t.beehive_id) === Number(beehiveId);
        if (user.role === 'admin') return true;
        return Number(t.user_id) === user.id;
      })
      .sort((a, b) => String(b.treatment_date || '').localeCompare(String(a.treatment_date || '')));
  },

  async createTreatment(data: any): Promise<any> {
    const user = await getCurrentActiveUser();
    const id = await allocateNumericId('treatments', 'treatments');
    const record = {
      id,
      user_id: user.id,
      beehive_id: Number(data.beehive_id),
      record_type: data.record_type || 'Treatment',
      treatment_date: data.treatment_date || nowIso().slice(0, 10),
      target_issue: data.target_issue || null,
      product_or_feed: data.product_or_feed,
      dosage_or_quantity: data.dosage_or_quantity,
      duration: data.duration || null,
      notes: data.notes || null,
      created_at: nowIso(),
    };
    await set(ref(firebaseRtdb, `treatments/${id}`), record);
    return record;
  },

  async deleteTreatment(id: number): Promise<any> {
    await remove(ref(firebaseRtdb, `treatments/${id}`));
    return { success: true };
  },

  async getTasks(): Promise<any[]> {
    const user = await getCurrentActiveUser();
    const list = await readCollection<any>('tasks');
    return list
      .filter((t) => user.role === 'admin' || Number(t.user_id) === user.id)
      .sort((a, b) => String(a.due_date || '').localeCompare(String(b.due_date || '')));
  },

  async createTask(data: any): Promise<any> {
    const user = await getCurrentActiveUser();
    const id = await allocateNumericId('tasks', 'tasks');
    const record = {
      id,
      user_id: user.id,
      title: data.title,
      category: data.category || 'Inspection',
      description: data.description || null,
      apiary_id: data.apiary_id ? Number(data.apiary_id) : null,
      beehive_id: data.beehive_id ? Number(data.beehive_id) : null,
      due_date: data.due_date || nowIso().slice(0, 10),
      priority: data.priority || 'Medium',
      status: data.status || 'Pending',
      created_at: nowIso(),
    };
    await set(ref(firebaseRtdb, `tasks/${id}`), record);
    return record;
  },

  async toggleTask(id: number): Promise<any> {
    const existing = await readNode(`tasks/${id}`);
    if (!existing) throw new Error('Task not found.');
    const nextStatus = existing.status === 'Completed' ? 'Pending' : 'Completed';
    await update(ref(firebaseRtdb, `tasks/${id}`), { status: nextStatus, updated_at: nowIso() });
    return { ...existing, status: nextStatus };
  },

  async deleteTask(id: number): Promise<any> {
    await remove(ref(firebaseRtdb, `tasks/${id}`));
    return { success: true };
  },

  async getFinances(): Promise<any> {
    const user = await getCurrentActiveUser();
    const list = (await readCollection<any>('finances'))
      .filter((f) => user.role === 'admin' || Number(f.user_id) === user.id)
      .sort((a, b) => String(b.entry_date || '').localeCompare(String(a.entry_date || '')));

    const totalIncome = list
      .filter((e) => e.entry_type === 'Income')
      .reduce((s, e) => s + Number(e.amount || 0), 0);
    const totalExpense = list
      .filter((e) => e.entry_type !== 'Income')
      .reduce((s, e) => s + Number(e.amount || 0), 0);

    return {
      entries: list,
      summary: {
        total_income: Number(totalIncome.toFixed(2)),
        total_expense: Number(totalExpense.toFixed(2)),
        net_balance: Number((totalIncome - totalExpense).toFixed(2)),
      },
    };
  },

  async createFinance(data: any): Promise<any> {
    const user = await getCurrentActiveUser();
    const id = await allocateNumericId('finances', 'finances');
    const record = {
      id,
      user_id: user.id,
      entry_type: data.entry_type || 'Expense',
      category: data.category || 'Equipment',
      amount: Number(data.amount || 0),
      currency: data.currency || 'USD',
      entry_date: data.entry_date || nowIso().slice(0, 10),
      notes: data.notes || null,
      created_at: nowIso(),
    };
    await set(ref(firebaseRtdb, `finances/${id}`), record);
    return record;
  },

  async deleteFinance(id: number): Promise<any> {
    await remove(ref(firebaseRtdb, `finances/${id}`));
    return { success: true };
  },

  async getAnalytics(): Promise<any> {
    const [apiaries, hives, batches, tasks, finances] = await Promise.all([
      firebaseBeekeepingService.getApiaries(),
      firebaseBeekeepingService.getHives(),
      firebaseBatchService.getMyBatches(),
      firebaseBeekeepingService.getTasks(),
      firebaseBeekeepingService.getFinances(),
    ]);
    return {
      total_apiaries: apiaries.length,
      total_hives: hives.length,
      total_batches: batches.length,
      total_honey_kg: batches.reduce((s, b) => s + Number(b.quantity_kg || 0), 0),
      pending_tasks: tasks.filter((t) => t.status !== 'Completed').length,
      finance_summary: finances.summary,
    };
  },
};

// ---------------- Processor, Distributor, IoT, Admin, Reports, Notifications ----------------

export const firebaseProcessorService = {
  async getBatches(): Promise<any[]> {
    const user = await getCurrentActiveUser();
    const all = await firebaseBatchService.getBatches();
    if (user.role === 'admin') return all;
    return all.filter(
      (b) =>
        Number(b.assigned_processor_id) === user.id ||
        ['Harvested', 'Processing', 'Quality Testing', 'Approved', 'Packaged'].includes(b.current_stage)
    );
  },

  async acceptBatch(batchId: string): Promise<any> {
    const user = await getCurrentActiveUser();
    const found = await resolveBatchKeyAndRecord(batchId);
    if (!found) throw new Error('Batch not found.');
    const now = nowIso();
    const eventId = await allocateNumericId('supply_chain_events', 'supply_chain_events');
    await update(ref(firebaseRtdb, '/'), {
      [`batches/${found.key}/assigned_processor_id`]: user.id,
      [`batches/${found.key}/current_stage`]: 'Processing',
      [`batches/${found.key}/updated_at`]: now,
      [`supply_chain_events/${eventId}`]: {
        id: eventId,
        batch_id: found.batch.id,
        batch_code: found.batch.batch_id,
        stage: 'Processing',
        event_title: 'Accepted by Processing Facility',
        description: `${user.full_name} accepted batch ${found.batch.batch_id} for cold-chain filtration.`,
        actor_id: user.id,
        actor_name: user.full_name,
        actor_role: user.role,
        location: user.village_city || 'Honey Refinery Lab',
        timestamp: now,
      },
    });
    return { ...found.batch, current_stage: 'Processing' };
  },

  async saveProcessingAndQuality(batchId: string, data: any): Promise<any> {
    const user = await getCurrentActiveUser();
    const found = await resolveBatchKeyAndRecord(batchId);
    if (!found) throw new Error('Batch not found.');
    const now = nowIso();
    const procId = await allocateNumericId('processing_records', 'processing_records');
    const qrId = await allocateNumericId('quality_reports', 'quality_reports');
    const eventId = await allocateNumericId('supply_chain_events', 'supply_chain_events');

    await update(ref(firebaseRtdb, '/'), {
      [`processing_records/${procId}`]: {
        id: procId,
        batch_id: found.batch.id,
        processor_id: user.id,
        filtration_method: data.filtration_method || 'Coarse Micro-Mesh Filtration',
        temperature_c: Number(data.temperature_c || 34),
        moisture_content_percent: Number(data.moisture_content_percent || 17.2),
        pollen_count: data.pollen_count || 'Natural Floral Pollen Intact',
        antibiotics_detected: Boolean(data.antibiotics_detected),
        heavy_metals_pass: data.heavy_metals_pass !== false,
        adulteration_pass: data.adulteration_pass !== false,
        lab_report_notes: data.lab_report_notes || null,
        processed_at: now,
      },
      [`quality_reports/${qrId}`]: {
        id: qrId,
        batch_id: found.batch.id,
        submitted_by_user_id: user.id,
        moisture_content: Number(data.moisture_content_percent || 17.2),
        sugar_composition: data.sugar_composition || 'Natural Fructose/Glucose Balance',
        acidity: Number(data.acidity || 24),
        hmf_value: Number(data.hmf_value || 8.5),
        laboratory_name: data.laboratory_name || user.organization || 'Bio-Quality Apiculture Lab',
        testing_date: data.testing_date || now.slice(0, 10),
        certificate_number: data.certificate_number || `LAB-${found.batch.batch_id}`,
        verification_status: 'Submitted',
        created_at: now,
      },
      [`batches/${found.key}/current_stage`]: 'Quality Testing',
      [`batches/${found.key}/updated_at`]: now,
      [`supply_chain_events/${eventId}`]: {
        id: eventId,
        batch_id: found.batch.id,
        batch_code: found.batch.batch_id,
        stage: 'Quality Testing',
        event_title: 'Processing & Laboratory Report Submitted',
        description: `Moisture ${data.moisture_content_percent || 17.2}%, filtration: ${data.filtration_method || 'Raw'}.`,
        actor_id: user.id,
        actor_name: user.full_name,
        actor_role: user.role,
        location: data.laboratory_name || 'Processing & Lab Facility',
        timestamp: now,
      },
    });
    return { success: true };
  },

  async savePackaging(batchId: string, data: any): Promise<any> {
    const user = await getCurrentActiveUser();
    const found = await resolveBatchKeyAndRecord(batchId);
    if (!found) throw new Error('Batch not found.');
    const now = nowIso();
    const packId = await allocateNumericId('packaging_records', 'packaging_records');
    const eventId = await allocateNumericId('supply_chain_events', 'supply_chain_events');

    await update(ref(firebaseRtdb, '/'), {
      [`packaging_records/${packId}`]: {
        id: packId,
        batch_id: found.batch.id,
        container_type: data.container_type || 'Amber Glass Jar',
        net_weight_g: Number(data.net_weight_g || 500),
        units_count: Number(data.units_count || 100),
        packaging_date: now,
      },
      [`batches/${found.key}/current_stage`]: 'Packaged',
      [`batches/${found.key}/updated_at`]: now,
      [`supply_chain_events/${eventId}`]: {
        id: eventId,
        batch_id: found.batch.id,
        batch_code: found.batch.batch_id,
        stage: 'Packaged',
        event_title: 'Sealed & Packaged for Distribution',
        description: `${data.units_count || 100} x ${data.net_weight_g || 500}g ${data.container_type || 'Glass Jars'}`,
        actor_id: user.id,
        actor_name: user.full_name,
        actor_role: user.role,
        location: user.village_city || 'Packaging Facility',
        timestamp: now,
      },
    });
    return { success: true };
  },
};

export const firebaseDistributorService = {
  async getBatches(): Promise<any[]> {
    const user = await getCurrentActiveUser();
    const all = await firebaseBatchService.getBatches();
    if (user.role === 'admin') return all;
    return all.filter(
      (b) =>
        Number(b.assigned_distributor_id) === user.id ||
        ['Approved', 'Packaged', 'Distributed', 'Delivered'].includes(b.current_stage)
    );
  },

  async receiveBatch(batchId: string, data: any): Promise<any> {
    const user = await getCurrentActiveUser();
    const found = await resolveBatchKeyAndRecord(batchId);
    if (!found) throw new Error('Batch not found.');
    const now = nowIso();
    const eventId = await allocateNumericId('supply_chain_events', 'supply_chain_events');
    await update(ref(firebaseRtdb, '/'), {
      [`batches/${found.key}/assigned_distributor_id`]: user.id,
      [`batches/${found.key}/updated_at`]: now,
      [`supply_chain_events/${eventId}`]: {
        id: eventId,
        batch_id: found.batch.id,
        batch_code: found.batch.batch_id,
        stage: found.batch.current_stage,
        event_title: `Received at ${data.warehouse_name}`,
        description: data.notes || `Custody transferred to ${data.warehouse_name}.`,
        actor_id: user.id,
        actor_name: user.full_name,
        actor_role: user.role,
        location: data.warehouse_location,
        timestamp: now,
      },
    });
    return { success: true };
  },

  async dispatchBatch(batchId: string, data: any): Promise<any> {
    const user = await getCurrentActiveUser();
    const found = await resolveBatchKeyAndRecord(batchId);
    if (!found) throw new Error('Batch not found.');
    const now = nowIso();
    const distId = await allocateNumericId('distributions', 'distributions');
    const eventId = await allocateNumericId('supply_chain_events', 'supply_chain_events');
    await update(ref(firebaseRtdb, '/'), {
      [`distributions/${distId}`]: {
        id: distId,
        batch_id: found.batch.id,
        distributor_id: user.id,
        warehouse_name: data.warehouse_name || 'Regional Logistics Hub',
        destination: data.destination || 'Retail Fulfillment Center',
        carrier_name: data.carrier_name || user.organization || 'Cold-Chain Courier',
        tracking_code: data.tracking_code || `TRK-${found.batch.batch_id}`,
        status: 'In Transit',
        dispatched_at: now,
      },
      [`batches/${found.key}/current_stage`]: 'Distributed',
      [`batches/${found.key}/updated_at`]: now,
      [`supply_chain_events/${eventId}`]: {
        id: eventId,
        batch_id: found.batch.id,
        batch_code: found.batch.batch_id,
        stage: 'Distributed',
        event_title: 'Dispatched via Temperature-Controlled Logistics',
        description: `Destination: ${data.destination || 'Retail Partner'}.`,
        actor_id: user.id,
        actor_name: user.full_name,
        actor_role: user.role,
        location: data.warehouse_name || 'Distribution Hub',
        timestamp: now,
      },
    });
    return { success: true };
  },

  async markDelivered(
    batchId: string,
    location: string,
    recipientName: string,
    extra?: any
  ): Promise<any> {
    const user = await getCurrentActiveUser();
    const found = await resolveBatchKeyAndRecord(batchId);
    if (!found) throw new Error('Batch not found.');
    const now = nowIso();
    const eventId = await allocateNumericId('supply_chain_events', 'supply_chain_events');
    await update(ref(firebaseRtdb, '/'), {
      [`batches/${found.key}/current_stage`]: 'Delivered',
      [`batches/${found.key}/updated_at`]: now,
      [`supply_chain_events/${eventId}`]: {
        id: eventId,
        batch_id: found.batch.id,
        batch_code: found.batch.batch_id,
        stage: 'Delivered',
        event_title: `Delivered to ${recipientName}`,
        description: extra?.notes || `Final retail delivery confirmed for ${recipientName}.`,
        actor_id: user.id,
        actor_name: user.full_name,
        actor_role: user.role,
        location,
        timestamp: now,
      },
    });
    return { success: true };
  },
};

export const firebaseIotService = {
  async getDevices(): Promise<any[]> {
    const [devices, readings] = await Promise.all([
      readCollection<any>('iot_devices'),
      readCollection<any>('sensor_readings'),
    ]);
    return devices.map((d) => {
      const devReadings = readings
        .filter((r) => Number(r.device_id) === Number(d.id))
        .sort((a, b) => String(b.recorded_at || '').localeCompare(String(a.recorded_at || '')));
      return {
        ...d,
        latest_reading: devReadings[0] || null,
      };
    });
  },

  async registerDevice(data: any): Promise<any> {
    const id = await allocateNumericId('iot_devices', 'iot_devices');
    const key = sanitizeRtdbKey(data.device_serial);
    const now = nowIso();
    const device = {
      id,
      device_id: data.device_serial,
      device_name: data.device_name,
      apiary_id: Number(data.apiary_id),
      beehive_id: data.beehive_id ? Number(data.beehive_id) : null,
      status: 'Online',
      last_seen_at: now,
      created_at: now,
    };
    await set(ref(firebaseRtdb, `iot_devices/${key}`), device);
    return device;
  },

  async getTelemetryHistory(deviceId: number): Promise<any> {
    const devices = await readCollection<any>('iot_devices');
    const device = devices.find((d) => Number(d.id) === Number(deviceId)) || null;
    const readings = (await readCollection<any>('sensor_readings'))
      .filter((r) => Number(r.device_id) === Number(deviceId))
      .sort((a, b) => String(a.recorded_at || '').localeCompare(String(b.recorded_at || '')));
    return { device, telemetry: readings };
  },

  async simulatePulse(deviceId: number): Promise<any> {
    const id = await allocateNumericId('sensor_readings', 'sensor_readings');
    const reading = {
      id,
      device_id: Number(deviceId),
      temperature_c: Number((33.5 + Math.random() * 2.5).toFixed(1)),
      humidity_percent: Number((54 + Math.random() * 10).toFixed(1)),
      weight_kg: Number((36 + Math.random() * 8).toFixed(1)),
      battery_percent: Number((86 + Math.random() * 12).toFixed(0)),
      is_abnormal: false,
      alert_message: null,
      is_simulated: true,
      recorded_at: nowIso(),
    };
    await set(ref(firebaseRtdb, `sensor_readings/${id}`), reading);
    return reading;
  },
};

export const firebaseAdminService = {
  async getMetrics(): Promise<any> {
    const [users, apiaries, hives, batches, qrs, devices] = await Promise.all([
      readCollection<any>('users'),
      readCollection<any>('apiaries'),
      readCollection<any>('beehives'),
      readCollection<any>('batches'),
      readCollection<any>('quality_reports'),
      readCollection<any>('iot_devices'),
    ]);
    return {
      total_users: users.length,
      total_beekeepers: users.filter((u) => u.role === 'beekeeper').length,
      pending_approvals: users.filter((u) => !u.is_approved).length,
      total_apiaries: apiaries.length,
      total_beehives: hives.length,
      total_batches: batches.length,
      total_honey_kg: batches.reduce((s, b) => s + Number(b.quantity_kg || 0), 0),
      verified_batches: batches.filter((b) => b.is_blockchain_registered).length,
      quality_reports_pending: qrs.filter((q) => q.verification_status !== 'Verified').length,
      active_iot_devices: devices.length,
    };
  },

  async listUsers(): Promise<any[]> {
    const list = await readCollection<any>('users');
    return list.sort((a, b) => Number(a.id || 0) - Number(b.id || 0));
  },

  async listBatches(): Promise<any[]> {
    return firebaseBatchService.getBatches();
  },

  async listTransactions(): Promise<any[]> {
    return readCollection<any>('blockchain_transactions');
  },

  async listSuspiciousReports(): Promise<any[]> {
    return readCollection<any>('suspicious_reports');
  },

  async updateSuspiciousReportStatus(reportId: number, status = 'Resolved'): Promise<any> {
    await update(ref(firebaseRtdb, `suspicious_reports/${reportId}`), { status });
    return { id: reportId, status };
  },

  async toggleUserStatus(userId: number): Promise<any> {
    const all = await readNode('users');
    if (all && typeof all === 'object') {
      for (const [k, u] of Object.entries<any>(all)) {
        if (u && Number(u.id) === Number(userId)) {
          const next = u.is_active === false;
          await update(ref(firebaseRtdb, `users/${k}`), { is_active: next });
          return { ...u, is_active: next };
        }
      }
    }
    throw new Error('User not found.');
  },

  async approveUser(userId: number): Promise<any> {
    const all = await readNode('users');
    if (all && typeof all === 'object') {
      for (const [k, u] of Object.entries<any>(all)) {
        if (u && Number(u.id) === Number(userId)) {
          await update(ref(firebaseRtdb, `users/${k}`), { is_approved: true });
          return { ...u, is_approved: true };
        }
      }
    }
    throw new Error('User not found.');
  },

  async approveBatch(batchId: string): Promise<any> {
    const found = await resolveBatchKeyAndRecord(batchId);
    if (!found) throw new Error('Batch not found.');
    await update(ref(firebaseRtdb, `batches/${found.key}`), {
      is_approved_by_admin: true,
      current_stage: 'Approved',
      updated_at: nowIso(),
    });
    return { ...found.batch, is_approved_by_admin: true, current_stage: 'Approved' };
  },

  async rejectBatch(batchId: string, reason: string): Promise<any> {
    const found = await resolveBatchKeyAndRecord(batchId);
    if (!found) throw new Error('Batch not found.');
    await update(ref(firebaseRtdb, `batches/${found.key}`), {
      is_approved_by_admin: false,
      blockchain_error: reason,
      updated_at: nowIso(),
    });
    return { ...found.batch, is_approved_by_admin: false };
  },

  async listQualityReports(): Promise<any[]> {
    return readCollection<any>('quality_reports');
  },

  async reviewQualityReport(reportId: number, status: string, notes?: string): Promise<any> {
    await update(ref(firebaseRtdb, `quality_reports/${reportId}`), {
      verification_status: status,
      reviewer_notes: notes || null,
      reviewed_at: nowIso(),
    });
    return { id: reportId, verification_status: status };
  },

  async getAuditLogs(): Promise<any[]> {
    const logs = await readCollection<any>('audit_logs');
    return logs.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  },
};

export const firebaseReportService = {
  async getPublicStats(): Promise<any> {
    const [batches, apiaries, users] = await Promise.all([
      readCollection<any>('batches'),
      readCollection<any>('apiaries'),
      readCollection<any>('users'),
    ]);
    return {
      total_batches: batches.length,
      public_batches: batches.filter((b) => b.is_public !== false).length,
      confirmed_blockchain_records: batches.filter(
        (b) => b.is_blockchain_registered && b.blockchain_status === 'Confirmed'
      ).length,
      total_beekeepers: users.filter((u) => u.role === 'beekeeper').length,
      total_apiaries: apiaries.length,
      total_production_kg: Number(
        batches.reduce((s, b) => s + Number(b.quantity_kg || 0), 0).toFixed(2)
      ),
    };
  },

  async getLedger(params: any = {}): Promise<any[]> {
    const [batches, events] = await Promise.all([
      firebaseBatchService.getBatches(),
      readCollection<any>('supply_chain_events'),
    ]);
    let rows = batches.map((b) => ({
      batch_id: b.batch_id,
      product_name: b.product_name,
      honey_type: b.honey_type,
      stage: b.current_stage,
      record_type: 'Firebase RTDB + Hash',
      verification_result:
        b.is_blockchain_registered && b.blockchain_status === 'Confirmed'
          ? 'Verified on Sepolia'
          : 'Firebase RTDB Verified Hash',
      data_hash: b.data_hash,
      tx_hash: b.blockchain_tx_hash || null,
      events_count: events.filter((e) => Number(e.batch_id) === Number(b.id)).length,
      timestamp: b.updated_at || b.created_at,
    }));
    if (params.search) {
      const q = String(params.search).toLowerCase();
      rows = rows.filter(
        (r) =>
          String(r.batch_id || '').toLowerCase().includes(q) ||
          String(r.product_name || '').toLowerCase().includes(q)
      );
    }
    if (params.verification_result) {
      rows = rows.filter((r) => r.verification_result === params.verification_result);
    }
    if (params.stage) {
      rows = rows.filter((r) => r.stage === params.stage);
    }
    return rows;
  },

  async downloadComplianceReport(reportType: string, format: 'pdf' | 'excel'): Promise<void> {
    const [batches, apiaries, hives] = await Promise.all([
      firebaseBatchService.getBatches(),
      readCollection<any>('apiaries'),
      readCollection<any>('beehives'),
    ]);
    const rows =
      reportType.includes('apiary')
        ? apiaries
        : reportType.includes('hive')
        ? hives
        : batches;
    const headers = rows.length > 0 ? Object.keys(rows[0]) : ['status'];
    const csvLines = [
      headers.join(','),
      ...rows.map((r) =>
        headers.map((h) => `"${String(r[h] ?? '').replace(/"/g, '""')}"`).join(',')
      ),
    ];
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `HoneyChain_${reportType}_${format === 'excel' ? 'data' : 'summary'}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  },
};

export const firebaseNotifService = {
  async getNotifications(): Promise<any[]> {
    const user = await getCurrentActiveUser();
    const list = await readCollection<any>('notifications');
    return list
      .filter((n) => Number(n.user_id) === user.id)
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  },

  async markRead(id: number): Promise<any> {
    await update(ref(firebaseRtdb, `notifications/${id}`), { is_read: true });
    return { id, is_read: true };
  },

  async reportSuspicious(data: any): Promise<any> {
    const user = await getOptionalActiveUser();
    const id = await allocateNumericId('suspicious_reports', 'suspicious_reports');
    const record = {
      id,
      user_id: user?.id ?? null,
      reporter_name: data.reporter_name || user?.full_name || 'Guest Consumer',
      reporter_email: data.reporter_email || user?.email || null,
      batch_id: data.batch_id,
      reason: data.reason || 'Suspicious Product Report',
      description: data.description || '',
      status: 'Open',
      created_at: nowIso(),
    };
    await set(ref(firebaseRtdb, `suspicious_reports/${id}`), record);
    return { success: true, report: record };
  },
};
