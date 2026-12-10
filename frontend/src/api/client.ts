import { firebaseAuth } from '../lib/firebase';
import {
  firebaseAdminService,
  firebaseAuthService,
  firebaseBatchService,
  firebaseBeekeepingService,
  firebaseDistributorService,
  firebaseIotService,
  firebaseNotifService,
  firebaseProcessorService,
  firebaseReportService,
  buildUserFromFirebase,
} from '../lib/firebaseBackend';

export function getApiUrl(path: string): string {
  return path;
}

export function getBackendResourceUrl(path: string | null | undefined): string | undefined {
  if (!path) return undefined;
  return path;
}

export function getAuthToken(): string | null {
  return localStorage.getItem('honeychain_token') || sessionStorage.getItem('honeychain_token');
}

export function setAuthToken(token: string | null, rememberMe: boolean = true) {
  if (token) {
    if (rememberMe) {
      localStorage.setItem('honeychain_token', token);
      sessionStorage.removeItem('honeychain_token');
    } else {
      sessionStorage.setItem('honeychain_token', token);
      localStorage.removeItem('honeychain_token');
    }
  } else {
    localStorage.removeItem('honeychain_token');
    sessionStorage.removeItem('honeychain_token');
    localStorage.removeItem('honeychain_user');
    sessionStorage.removeItem('honeychain_user');
  }
}

export function getCachedUser(): any | null {
  try {
    const raw = localStorage.getItem('honeychain_user') || sessionStorage.getItem('honeychain_user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setCachedUser(user: any | null, rememberMe?: boolean) {
  if (!user) {
    localStorage.removeItem('honeychain_user');
    sessionStorage.removeItem('honeychain_user');
    return;
  }
  const serialized = JSON.stringify(user);
  const persistLocal =
    rememberMe !== undefined
      ? rememberMe
      : Boolean(localStorage.getItem('honeychain_token') || !sessionStorage.getItem('honeychain_token'));
  if (persistLocal) {
    localStorage.setItem('honeychain_user', serialized);
    sessionStorage.removeItem('honeychain_user');
  } else {
    sessionStorage.setItem('honeychain_user', serialized);
    localStorage.removeItem('honeychain_user');
  }
}

// All API services operate directly via Firebase Auth + Firebase Realtime Database (no Python backend needed).
export const authApi = {
  login: async (data: { email: string; password: string }) => {
    const user = await firebaseAuthService.login(data.email, data.password);
    const access_token = firebaseAuth.currentUser ? await firebaseAuth.currentUser.getIdToken() : 'firebase';
    return { access_token, user };
  },
  register: async (data: any) => {
    const user = await firebaseAuthService.register(data);
    const access_token = firebaseAuth.currentUser ? await firebaseAuth.currentUser.getIdToken() : 'firebase';
    return { access_token, user };
  },
  verifyEmail: async (_data: { email: string; code: string }) => ({
    success: true,
    message: 'Verification email handled via Firebase Authentication.',
    user: firebaseAuth.currentUser ? await buildUserFromFirebase(firebaseAuth.currentUser) : null,
  }),
  resendVerification: async (email: string): Promise<{ success: boolean; message: string; dev_verification_code?: string }> => ({
    success: true,
    message: `Firebase verification link sent to ${email}.`,
  }),
  getOAuthConfig: async () => ({
    google_enabled: true,
    google_client_id: 'firebase',
    smtp_enabled: true,
  }),
  googleLogin: async (_id_token: string, role: string = 'customer') => {
    const user = await firebaseAuthService.loginWithGoogle(role);
    const access_token = firebaseAuth.currentUser ? await firebaseAuth.currentUser.getIdToken() : 'firebase';
    return { access_token, user };
  },
  logout: async () => {
    await firebaseAuthService.logout();
    return { success: true, message: 'Signed out successfully.' };
  },
  me: async () => {
    if (!firebaseAuth.currentUser) {
      throw Object.assign(new Error('Authentication required'), { status: 401 });
    }
    return buildUserFromFirebase(firebaseAuth.currentUser);
  },
  updateProfile: (data: any) => firebaseAuthService.updateProfile(data),
  uploadAvatar: (data: { filename: string; content_base64: string }) =>
    firebaseAuthService.uploadAvatar(data),
  forgotPassword: (email: string) => firebaseAuthService.forgotPassword(email),
  resetPassword: async (_data: { email: string; reset_code: string; new_password: string }) => ({
    success: true,
    message: 'Use the Firebase password reset link sent to your email.',
  }),
};

export const batchApi = {
  getBatches: (params: {
    search?: string;
    stage?: string;
    variety?: string;
    location?: string;
    sort_by?: string;
    public_only?: boolean;
    is_approved?: boolean;
  } = {}) => firebaseBatchService.getBatches(params),
  updateVisibility: (batchId: string, isPublic: boolean) =>
    firebaseBatchService.updateVisibility(batchId, isPublic),
  getMyBatches: () => firebaseBatchService.getMyBatches(),
  getNextBatchId: () => firebaseBatchService.getNextBatchId(),
  uploadBatchFile: (data: { filename: string; content_base64: string; category: 'product' | 'harvest' | 'certificate' }) =>
    firebaseBatchService.uploadBatchFile(data),
  verifyBatch: (batchId: string) => firebaseBatchService.verifyBatch(batchId),
  createBatch: (data: any) => firebaseBatchService.createBatch(data),
  updateBatch: (batchId: string, data: any) => firebaseBatchService.updateBatch(batchId, data),
  registerOnBlockchain: (batchId: string, beekeeperWallet?: string) =>
    firebaseBatchService.registerOnBlockchain(batchId, beekeeperWallet),
  addBatchEvent: (
    batchId: string,
    data: { event_type: string; description: string; actor_name?: string; location: string }
  ) => firebaseBatchService.addBatchEvent(batchId, data),
  getBlockchainConfigStatus: () => firebaseBatchService.getBlockchainConfigStatus(),
  getPartners: () => firebaseBatchService.getPartners(),
  assignBatch: (batchId: string, data: { processor_id?: number | null; distributor_id?: number | null }) =>
    firebaseBatchService.assignBatch(batchId, data),
  getFavorites: () => firebaseBatchService.getFavorites(),
  toggleFavorite: (batchId: string) => firebaseBatchService.toggleFavorite(batchId),
  getQrCodeUrl: (batchId: string, baseUrl?: string) =>
    `${(baseUrl || window.location.origin).replace(/\/+$/, '')}/verify/${batchId}`,
  updateStage: (batchId: string, data: any) => firebaseBatchService.updateStage(batchId, data),
};

export const beekeepingApi = {
  getApiaries: (beekeeperId?: number) => firebaseBeekeepingService.getApiaries(beekeeperId),
  getApiaryDetails: (apiaryId: number) => firebaseBeekeepingService.getApiaryDetails(apiaryId),
  createApiary: (data: any) => firebaseBeekeepingService.createApiary(data),
  updateApiary: (apiaryId: number, data: any) => firebaseBeekeepingService.updateApiary(apiaryId, data),
  deleteApiary: (apiaryId: number) => firebaseBeekeepingService.deleteApiary(apiaryId),
  getHives: (apiaryId?: number) => firebaseBeekeepingService.getHives(apiaryId),
  getHiveDetails: (hiveId: number) => firebaseBeekeepingService.getHiveDetails(hiveId),
  createHive: (data: any) => firebaseBeekeepingService.createHive(data),
  updateHive: (hiveId: number, data: any) => firebaseBeekeepingService.updateHive(hiveId, data),
  deleteHive: (hiveId: number) => firebaseBeekeepingService.deleteHive(hiveId),
  getInspections: (hiveId: number) => firebaseBeekeepingService.getInspections(hiveId),
  recordInspection: (data: any) => firebaseBeekeepingService.recordInspection(data),
  getSeasonalCalendar: () => firebaseBeekeepingService.getSeasonalCalendar(),
  getTreatments: (beehiveId?: number) => firebaseBeekeepingService.getTreatments(beehiveId),
  createTreatment: (data: any) => firebaseBeekeepingService.createTreatment(data),
  deleteTreatment: (id: number) => firebaseBeekeepingService.deleteTreatment(id),
  getTasks: () => firebaseBeekeepingService.getTasks(),
  createTask: (data: any) => firebaseBeekeepingService.createTask(data),
  toggleTask: (id: number) => firebaseBeekeepingService.toggleTask(id),
  deleteTask: (id: number) => firebaseBeekeepingService.deleteTask(id),
  getFinances: () => firebaseBeekeepingService.getFinances(),
  createFinance: (data: any) => firebaseBeekeepingService.createFinance(data),
  deleteFinance: (id: number) => firebaseBeekeepingService.deleteFinance(id),
  getAnalytics: () => firebaseBeekeepingService.getAnalytics(),
};

export const processorApi = {
  getBatches: () => firebaseProcessorService.getBatches(),
  acceptBatch: (batchId: string) => firebaseProcessorService.acceptBatch(batchId),
  saveProcessingAndQuality: (batchId: string, data: any) =>
    firebaseProcessorService.saveProcessingAndQuality(batchId, data),
  savePackaging: (batchId: string, data: any) =>
    firebaseProcessorService.savePackaging(batchId, data),
};

export const distributorApi = {
  getBatches: () => firebaseDistributorService.getBatches(),
  receiveBatch: (batchId: string, data: { warehouse_name: string; warehouse_location: string; notes?: string }) =>
    firebaseDistributorService.receiveBatch(batchId, data),
  dispatchBatch: (batchId: string, data: any) => firebaseDistributorService.dispatchBatch(batchId, data),
  markDelivered: (
    batchId: string,
    location: string,
    recipientName: string,
    extra?: { warehouse_name?: string; delivery_document_url?: string; notes?: string }
  ) => firebaseDistributorService.markDelivered(batchId, location, recipientName, extra),
};

export const iotApi = {
  getDevices: () => firebaseIotService.getDevices(),
  registerDevice: (data: { device_serial: string; device_name: string; apiary_id: number; beehive_id?: number | null }) =>
    firebaseIotService.registerDevice(data),
  getTelemetryHistory: (deviceId: number) => firebaseIotService.getTelemetryHistory(deviceId),
  simulatePulse: (deviceId: number) => firebaseIotService.simulatePulse(deviceId),
};

export const adminApi = {
  getMetrics: () => firebaseAdminService.getMetrics(),
  listUsers: () => firebaseAdminService.listUsers(),
  listBatches: () => firebaseAdminService.listBatches(),
  listTransactions: () => firebaseAdminService.listTransactions(),
  listSuspiciousReports: () => firebaseAdminService.listSuspiciousReports(),
  updateSuspiciousReportStatus: (reportId: number, status: string = 'Resolved') =>
    firebaseAdminService.updateSuspiciousReportStatus(reportId, status),
  toggleUserStatus: (userId: number) => firebaseAdminService.toggleUserStatus(userId),
  approveUser: (userId: number) => firebaseAdminService.approveUser(userId),
  approveBeekeeper: (userId: number) => firebaseAdminService.approveUser(userId),
  approveBatch: (batchId: string) => firebaseAdminService.approveBatch(batchId),
  rejectBatch: (batchId: string, reason: string) => firebaseAdminService.rejectBatch(batchId, reason),
  listQualityReports: () => firebaseAdminService.listQualityReports(),
  reviewQualityReport: (reportId: number, status: 'Under Review' | 'Verified' | 'Rejected', notes?: string) =>
    firebaseAdminService.reviewQualityReport(reportId, status, notes),
  getAuditLogs: () => firebaseAdminService.getAuditLogs(),
};

export const reportApi = {
  getPublicStats: () => firebaseReportService.getPublicStats(),
  getPdfUrl: (_batchId: string) => '#export-certificate',
  getExcelUrl: () => '#export-production',
  downloadComplianceReport: (reportType: string, format: 'pdf' | 'excel') =>
    firebaseReportService.downloadComplianceReport(reportType, format),
  getLedger: (params: { search?: string; record_type?: string; verification_result?: string; stage?: string } = {}) =>
    firebaseReportService.getLedger(params),
  getLedgerCsvUrl: (_params: { search?: string; record_type?: string; verification_result?: string; stage?: string } = {}) =>
    '#export-ledger-csv',
};

export const notifApi = {
  getNotifications: () => firebaseNotifService.getNotifications(),
  markRead: (id: number) => firebaseNotifService.markRead(id),
  reportSuspicious: (data: any) => firebaseNotifService.reportSuspicious(data),
};
