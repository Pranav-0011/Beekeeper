const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');
const API_ORIGIN = new URL(API_BASE, window.location.origin).origin;

export function getApiUrl(path: string): string {
  return `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
}

export function getBackendResourceUrl(path: string | null | undefined): string | undefined {
  if (!path) return undefined;
  if (/^(?:[a-z][a-z\d+.-]*:)?\/\//i.test(path) || /^[a-z][a-z\d+.-]*:/i.test(path)) {
    return path;
  }
  return new URL(path, `${API_ORIGIN}/`).toString();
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

export async function apiFetch<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  if (token) {
    (headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(getApiUrl(endpoint), {
    ...options,
    headers,
  });

  if (!response.ok) {
    let errorDetail = 'API request failed';
    let errorPayload: any = null;
    try {
      errorPayload = await response.json();
      errorDetail = errorPayload.detail || errorPayload.error || errorPayload.message || errorDetail;
    } catch {
      errorDetail = `Error ${response.status}: ${response.statusText}`;
    }
    const err: any = new Error(errorDetail);
    if (errorPayload) {
      err.payload = errorPayload;
      err.status = response.status;
    }
    throw err;
  }

  return response.json();
}

// Sub-APIs
export const authApi = {
  login: (data: any) => apiFetch<{ access_token: string; user: any }>('/auth/login', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  register: (data: any) => apiFetch<{ access_token: string; user: any; verification_required?: boolean; email_delivery_mode?: string; dev_verification_code?: string }>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  verifyEmail: (data: { email: string; code: string }) => apiFetch<{ success: boolean; message: string; user: any }>('/auth/verify-email', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  resendVerification: (email: string) => apiFetch<{ success: boolean; message: string; email_delivery_mode?: string; dev_verification_code?: string }>('/auth/resend-verification', {
    method: 'POST',
    body: JSON.stringify({ email }),
  }),
  getOAuthConfig: () => apiFetch<{ google_enabled: boolean; google_client_id: string | null; smtp_enabled: boolean }>('/auth/oauth-config'),
  googleLogin: (id_token: string, role: string = 'customer') => apiFetch<{ access_token: string; user: any }>('/auth/google', {
    method: 'POST',
    body: JSON.stringify({ id_token, role }),
  }),
  logout: () => apiFetch<{ success: boolean; message: string }>('/auth/logout', {
    method: 'POST',
  }),
  me: () => apiFetch<any>('/auth/me'),
  updateProfile: (data: any) => apiFetch<any>('/auth/me', {
    method: 'PUT',
    body: JSON.stringify(data),
  }),
  uploadAvatar: (data: { filename: string; content_base64: string }) => apiFetch<any>('/auth/me/avatar', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  forgotPassword: (email: string) => apiFetch<{ success: boolean; message: string; demo_verification_code?: string }>('/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  }),
  resetPassword: (data: { email: string; reset_code: string; new_password: string }) => apiFetch<{ success: boolean; message: string }>('/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify(data),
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
  } = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    if (params.stage) query.append('stage', params.stage);
    if (params.variety) query.append('variety', params.variety);
    if (params.location) query.append('location', params.location);
    if (params.sort_by) query.append('sort_by', params.sort_by);
    if (params.public_only !== undefined) query.append('public_only', String(params.public_only));
    if (params.is_approved !== undefined) query.append('is_approved', String(params.is_approved));
    const qs = query.toString() ? `?${query.toString()}` : '';
    return apiFetch<any[]>(`/batches${qs}`);
  },
  updateVisibility: (batchId: string, isPublic: boolean) =>
    apiFetch<any>(`/batches/${batchId}/visibility`, {
      method: 'POST',
      body: JSON.stringify({ is_public: isPublic }),
    }),
  getMyBatches: () => apiFetch<any[]>('/batches/my-batches'),
  getNextBatchId: () => apiFetch<{ suggested_batch_id: string }>('/batches/next-id'),
  uploadBatchFile: (data: { filename: string; content_base64: string; category: 'product' | 'harvest' | 'certificate' }) =>
    apiFetch<{ success: boolean; url: string; filename: string; size_bytes: number }>('/batches/upload', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  verifyBatch: (batchId: string) => apiFetch<any>(`/batches/verify/${batchId}`),
  createBatch: (data: any) => apiFetch<any>('/batches', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  updateBatch: (batchId: string, data: any) => apiFetch<any>(`/batches/${batchId}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),
  registerOnBlockchain: (batchId: string, beekeeperWallet?: string) => apiFetch<any>(`/batches/${batchId}/register-blockchain`, {
    method: 'POST',
    body: JSON.stringify({ beekeeper_wallet: beekeeperWallet || null }),
  }),
  addBatchEvent: (batchId: string, data: { event_type: string; description: string; actor_name?: string; location: string }) =>
    apiFetch<any>(`/batches/${batchId}/events`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getBlockchainConfigStatus: () => apiFetch<any>('/batches/blockchain/config-status'),
  getPartners: () => apiFetch<{ processors: any[]; distributors: any[] }>('/batches/partners'),
  assignBatch: (batchId: string, data: { processor_id?: number | null; distributor_id?: number | null }) =>
    apiFetch<any>(`/batches/${batchId}/assign`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getFavorites: () => apiFetch<{ batch_ids: string[]; batches: any[] }>('/batches/favorites'),
  toggleFavorite: (batchId: string) =>
    apiFetch<{ success: boolean; batch_id: string; is_favorite: boolean; batch_ids: string[] }>(
      `/batches/${batchId}/favorite`,
      { method: 'POST' }
    ),
  getQrCodeUrl: (batchId: string, baseUrl?: string) =>
    getApiUrl(`/batches/${batchId}/qrcode${baseUrl ? `?base_url=${encodeURIComponent(baseUrl)}` : ''}`),
  updateStage: (batchId: string, data: any) => apiFetch<any>(`/batches/${batchId}/stage`, {
    method: 'POST',
    body: JSON.stringify(data),
  }),
};

export const beekeepingApi = {
  getApiaries: (beekeeperId?: number) => apiFetch<any[]>(`/beekeeping/apiaries${beekeeperId ? `?beekeeper_id=${beekeeperId}` : ''}`),
  getApiaryDetails: (apiaryId: number) => apiFetch<any>(`/beekeeping/apiaries/${apiaryId}`),
  createApiary: (data: any) => apiFetch<any>('/beekeeping/apiaries', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  updateApiary: (apiaryId: number, data: any) => apiFetch<any>(`/beekeeping/apiaries/${apiaryId}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),
  deleteApiary: (apiaryId: number) => apiFetch<any>(`/beekeeping/apiaries/${apiaryId}`, {
    method: 'DELETE',
  }),
  getHives: (apiaryId?: number) => apiFetch<any[]>(`/beekeeping/hives${apiaryId ? `?apiary_id=${apiaryId}` : ''}`),
  getHiveDetails: (hiveId: number) => apiFetch<any>(`/beekeeping/hives/${hiveId}`),
  createHive: (data: any) => apiFetch<any>('/beekeeping/hives', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  updateHive: (hiveId: number, data: any) => apiFetch<any>(`/beekeeping/hives/${hiveId}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),
  deleteHive: (hiveId: number) => apiFetch<any>(`/beekeeping/hives/${hiveId}`, {
    method: 'DELETE',
  }),
  getInspections: (hiveId: number) => apiFetch<any[]>(`/beekeeping/hives/${hiveId}/inspections`),
  recordInspection: (data: any) => apiFetch<any>('/beekeeping/inspections', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  getSeasonalCalendar: () => apiFetch<any[]>('/beekeeping/seasonal-calendar'),
  getTreatments: (beehiveId?: number) =>
    apiFetch<any[]>(`/beekeeping/treatments${beehiveId ? `?beehive_id=${beehiveId}` : ''}`),
  createTreatment: (data: any) =>
    apiFetch<any>('/beekeeping/treatments', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  deleteTreatment: (id: number) =>
    apiFetch<any>(`/beekeeping/treatments/${id}`, { method: 'DELETE' }),
  getTasks: () => apiFetch<any[]>('/beekeeping/tasks'),
  createTask: (data: any) =>
    apiFetch<any>('/beekeeping/tasks', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  toggleTask: (id: number) =>
    apiFetch<any>(`/beekeeping/tasks/${id}/toggle`, { method: 'POST' }),
  deleteTask: (id: number) =>
    apiFetch<any>(`/beekeeping/tasks/${id}`, { method: 'DELETE' }),
  getFinances: () => apiFetch<{ entries: any[]; summary: { total_income: number; total_expense: number; net_balance: number } }>('/beekeeping/finances'),
  createFinance: (data: any) =>
    apiFetch<any>('/beekeeping/finances', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  deleteFinance: (id: number) =>
    apiFetch<any>(`/beekeeping/finances/${id}`, { method: 'DELETE' }),
  getAnalytics: () => apiFetch<any>('/beekeeping/analytics'),
};

export const processorApi = {
  getBatches: () => apiFetch<any[]>('/processor/batches'),
  acceptBatch: (batchId: string) => apiFetch<any>(`/processor/batches/${batchId}/accept`, {
    method: 'POST',
  }),
  saveProcessingAndQuality: (batchId: string, data: any) => apiFetch<any>(`/processor/batches/${batchId}/process-and-test`, {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  savePackaging: (batchId: string, data: any) => apiFetch<any>(`/processor/batches/${batchId}/packaging`, {
    method: 'POST',
    body: JSON.stringify(data),
  }),
};

export const distributorApi = {
  getBatches: () => apiFetch<any[]>('/distributor/batches'),
  receiveBatch: (batchId: string, data: { warehouse_name: string; warehouse_location: string; notes?: string }) =>
    apiFetch<any>(`/distributor/batches/${batchId}/receive`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  dispatchBatch: (batchId: string, data: any) => apiFetch<any>(`/distributor/batches/${batchId}/dispatch`, {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  markDelivered: (
    batchId: string,
    location: string,
    recipientName: string,
    extra?: { warehouse_name?: string; delivery_document_url?: string; notes?: string }
  ) =>
    apiFetch<any>(`/distributor/batches/${batchId}/deliver`, {
      method: 'POST',
      body: JSON.stringify({
        location,
        recipient_name: recipientName,
        ...(extra || {}),
      }),
    }),
};

export const iotApi = {
  getDevices: () => apiFetch<any[]>('/iot/devices'),
  registerDevice: (data: { device_serial: string; device_name: string; apiary_id: number; beehive_id?: number | null }) =>
    apiFetch<any>('/iot/devices', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getTelemetryHistory: (deviceId: number) => apiFetch<any>(`/iot/devices/${deviceId}/telemetry`),
  simulatePulse: (deviceId: number) => apiFetch<any>(`/iot/simulate-fluctuation?device_id=${deviceId}`, {
    method: 'POST',
  }),
};

export const adminApi = {
  getMetrics: () => apiFetch<any>('/admin/metrics'),
  listUsers: () => apiFetch<any[]>('/admin/users'),
  listBatches: () => apiFetch<any[]>('/admin/batches'),
  listTransactions: () => apiFetch<any[]>('/admin/transactions'),
  listSuspiciousReports: () => apiFetch<any[]>('/admin/suspicious-reports'),
  updateSuspiciousReportStatus: (reportId: number, status: string = 'Resolved') =>
    apiFetch<any>(`/admin/suspicious-reports/${reportId}/status?new_status=${encodeURIComponent(status)}`, {
      method: 'POST',
    }),
  toggleUserStatus: (userId: number) => apiFetch<any>(`/admin/users/${userId}/toggle-status`, {
    method: 'POST',
  }),
  approveUser: (userId: number) => apiFetch<any>(`/admin/users/${userId}/approve`, {
    method: 'POST',
  }),
  approveBeekeeper: (userId: number) => apiFetch<any>(`/admin/users/${userId}/approve-beekeeper`, {
    method: 'POST',
  }),
  approveBatch: (batchId: string) => apiFetch<any>(`/admin/batches/${batchId}/approve`, {
    method: 'POST',
  }),
  rejectBatch: (batchId: string, reason: string) => apiFetch<any>(`/admin/batches/${batchId}/reject?reason=${encodeURIComponent(reason)}`, {
    method: 'POST',
  }),
  listQualityReports: () => apiFetch<any[]>('/admin/quality-reports'),
  reviewQualityReport: (reportId: number, status: 'Under Review' | 'Verified' | 'Rejected', notes?: string) =>
    apiFetch<any>(`/admin/quality-reports/${reportId}/review`, {
      method: 'POST',
      body: JSON.stringify({ status, notes }),
    }),
  getAuditLogs: () => apiFetch<any[]>('/admin/audit-logs'),
};

export const reportApi = {
  getPublicStats: () => apiFetch<{
    total_batches: number;
    public_batches: number;
    confirmed_blockchain_records: number;
    total_beekeepers: number;
    total_apiaries: number;
    total_production_kg: number;
  }>('/reports/public-stats'),
  getPdfUrl: (batchId: string) => getApiUrl(`/reports/batch/${batchId}/pdf`),
  getExcelUrl: () => getApiUrl('/reports/production/excel'),
  downloadComplianceReport: async (reportType: string, format: 'pdf' | 'excel') => {
    const token = getAuthToken();
    const res = await fetch(getApiUrl(`/reports/export/${reportType}/${format}`), {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      let msg = `Download failed (${res.status})`;
      try {
        const body = await res.json();
        msg = body.detail || msg;
      } catch {
        // ignore JSON parse error
      }
      throw new Error(msg);
    }
    const blob = await res.blob();
    const ext = format === 'pdf' ? 'pdf' : 'xlsx';
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `HiveTrace_${reportType}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  },
  getLedger: (params: { search?: string; record_type?: string; verification_result?: string; stage?: string } = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    if (params.record_type) query.append('record_type', params.record_type);
    if (params.verification_result) query.append('verification_result', params.verification_result);
    if (params.stage) query.append('stage', params.stage);
    const qs = query.toString() ? `?${query.toString()}` : '';
    return apiFetch<any[]>(`/reports/ledger${qs}`);
  },
  getLedgerCsvUrl: (params: { search?: string; record_type?: string; verification_result?: string; stage?: string } = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    if (params.record_type) query.append('record_type', params.record_type);
    if (params.verification_result) query.append('verification_result', params.verification_result);
    if (params.stage) query.append('stage', params.stage);
    const qs = query.toString() ? `?${query.toString()}` : '';
    return getApiUrl(`/reports/ledger/csv${qs}`);
  },
};

export const notifApi = {
  getNotifications: () => apiFetch<any[]>('/notifications'),
  markRead: (id: number) => apiFetch<any>(`/notifications/${id}/read`, {
    method: 'POST',
  }),
  reportSuspicious: (data: any) => apiFetch<any>('/notifications/report-suspicious', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
};
