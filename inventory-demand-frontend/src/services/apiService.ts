import {
  ApiError,
  type Account,
  type LoginResult,
  type PlanningSettings,
  type SettingsPatch,
  type ZScoreResult,
} from '../types/api';

export const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true';
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');
const TOKEN_KEY = USE_MOCK ? 'idp_phase1_mock_token' : 'idp_phase1_api_token';
export const SESSION_EXPIRED_EVENT = 'idp-session-expired';

export interface MockUserRecord extends Account {
  isActive: boolean;
  mockPassword?: string;
}

export const MOCK_ACCOUNTS: MockUserRecord[] = [
  { userId: 1, username: 'store_owner', email: 'owner@s01-retail.vn', role: 'STORE_OWNER', isActive: true },
  { userId: 2, username: 'demand_planner', email: 'planner@s01-retail.vn', role: 'DEMAND_PLANNER', isActive: true },
  { userId: 3, username: 'warehouse_manager', email: 'manager@w01-retail.vn', role: 'INVENTORY_AND_WAREHOUSE_MANAGER', isActive: true },
  { userId: 4, username: 'store_staff', email: 'staff@s01-retail.vn', role: 'STORE_STAFF', isActive: true },
  { userId: 5, username: 'locked_user', email: 'locked@s01-retail.vn', role: 'DEMAND_PLANNER', isActive: false },
];

let mockSettings: PlanningSettings = {
  settingId: 1,
  targetServiceLevel: 95,
  zScore: 1.64485362695,
  trendSpikeThreshold: 25,
  overstockThresholdPct: 30,
  forecastErrorThreshold: null, // Demonstrates "Chưa cấu hình" when null
  forecastBiasThreshold: 10,
  sessionIdleTimeoutMin: 30,
  updatedBy: 1,
  updatedAt: '2022-12-31T14:30:00+07:00',
};

function normSInv(p: number): number {
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const plow = 0.02425;
  const phigh = 1 - plow;
  if (p < plow) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (phigh < p) {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  const q = p - 0.5;
  const r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

const delay = (ms = 220) => new Promise((res) => setTimeout(res, ms));

let memoryToken: string | null = null;

function getStoredToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return memoryToken;
  }
}

function setStoredToken(token: string | null) {
  memoryToken = token;
  try {
    if (token) sessionStorage.setItem(TOKEN_KEY, token);
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage error
  }
}

export async function realFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = path === '/auth/login' ? null : getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE_URL}${path}`, { ...init, headers });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const code = body?.detail?.code || `HTTP_${res.status}`;
    const msg = body?.detail?.message || res.statusText;
    if (res.status === 401 && token && token === getStoredToken()) {
      setStoredToken(null);
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    }
    throw new ApiError(res.status, code, msg, body?.detail);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** POST /auth/login */
export async function login(identifier: string, password: string): Promise<LoginResult> {
  if (!USE_MOCK) {
    const data = await realFetch<LoginResult>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    });
    setStoredToken(data.accessToken);
    return data;
  }

  await delay(300);
  const idNorm = identifier.trim().toLowerCase();
  if (!idNorm || !password || password.toLowerCase() === 'wrong') {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Incorrect username/email or password');
  }

  const matched = MOCK_ACCOUNTS.find(
    (acc) => acc.username.toLowerCase() === idNorm || acc.email.toLowerCase() === idNorm
  );
  if (!matched || (matched.mockPassword !== undefined && matched.mockPassword !== password)) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Incorrect username/email or password');
  }
  if (!matched.isActive) {
    throw new ApiError(403, 'ACCOUNT_DISABLED', 'This account has been deactivated');
  }

  const token = `mock-token-${matched.userId}`;
  setStoredToken(token);
  const { isActive: _ignored, mockPassword: _password, ...user } = matched;
  return { accessToken: token, tokenType: 'Bearer', user };
}

/** GET /auth/me */
export async function getCurrentUser(): Promise<Account | null> {
  if (!USE_MOCK) {
    if (!getStoredToken()) return null;
    try {
      return await realFetch<Account>('/auth/me');
    } catch {
      return null;
    }
  }

  await delay(100);
  const token = getStoredToken();
  if (!token) return null;
  const id = Number(token.replace('mock-token-', ''));
  const matched = MOCK_ACCOUNTS.find((a) => a.userId === id && a.isActive);
  if (!matched) return null;
  const { isActive: _ignored, mockPassword: _password, ...user } = matched;
  return user;
}

/** POST /auth/logout */
export async function logout(): Promise<void> {
  if (!USE_MOCK) {
    try {
      await realFetch<void>('/auth/logout', { method: 'POST' });
    } catch {
      // A failed request still ends the session in this browser tab.
    } finally {
      setStoredToken(null);
    }
    return;
  }

  await delay(100);
  setStoredToken(null);
}

/** GET /settings/planning */
export async function getPlanningSettings(): Promise<PlanningSettings> {
  if (!USE_MOCK) {
    return await realFetch<PlanningSettings>('/settings/planning');
  }

  await delay(200);
  const user = await getCurrentUser();
  if (!user) throw new ApiError(401, 'AUTH_REQUIRED', 'Authentication required');
  if (user.role !== 'STORE_OWNER' && user.role !== 'DEMAND_PLANNER') {
    throw new ApiError(403, 'FORBIDDEN', 'Forbidden');
  }
  return { ...mockSettings };
}

/** POST /settings/planning/z-score */
export async function suggestZScore(targetServiceLevel: number): Promise<ZScoreResult> {
  if (!USE_MOCK) {
    return await realFetch<ZScoreResult>('/settings/planning/z-score', {
      method: 'POST',
      body: JSON.stringify({ targetServiceLevel }),
    });
  }

  await delay(80);
  if (!(targetServiceLevel > 50 && targetServiceLevel <= 99.99)) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Service level must be > 50 and <= 99.99');
  }
  return {
    targetServiceLevel,
    zScore: normSInv(targetServiceLevel / 100),
  };
}

/** PATCH /settings/planning */
export async function updatePlanningSettings(changes: SettingsPatch): Promise<PlanningSettings> {
  if (!USE_MOCK) {
    return await realFetch<PlanningSettings>('/settings/planning', {
      method: 'PATCH',
      body: JSON.stringify(changes),
    });
  }

  await delay(260);
  const user = await getCurrentUser();
  if (!user) throw new ApiError(401, 'AUTH_REQUIRED', 'Authentication required');
  if (user.role !== 'STORE_OWNER') {
    throw new ApiError(403, 'FORBIDDEN', 'Only Store Owner can update planning settings');
  }
  if (Object.keys(changes).length === 0) {
    throw new ApiError(422, 'EMPTY_PATCH', 'No changes provided');
  }

  const nextSl = changes.targetServiceLevel ?? mockSettings.targetServiceLevel;
  if (!(nextSl > 50 && nextSl <= 99.99)) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Invalid targetServiceLevel');
  }

  mockSettings = {
    ...mockSettings,
    ...changes,
    targetServiceLevel: nextSl,
    zScore: normSInv(nextSl / 100),
    updatedBy: user.userId,
    updatedAt: new Date().toISOString(),
  };

  return { ...mockSettings };
}
