export type Role =
  | 'STORE_OWNER'
  | 'DEMAND_PLANNER'
  | 'INVENTORY_AND_WAREHOUSE_MANAGER'
  | 'STORE_STAFF';

export interface Account {
  userId: number;
  username: string;
  email: string;
  role: Role;
}

export interface LoginResult {
  accessToken: string;
  tokenType: 'Bearer';
  user: Account;
}

export interface ZScoreResult {
  targetServiceLevel: number;
  zScore: number;
}

export interface PlanningSettings {
  settingId: number;
  targetServiceLevel: number;
  zScore: number;
  trendSpikeThreshold: number | null;
  overstockThresholdPct: number | null;
  forecastErrorThreshold: number | null;
  forecastBiasThreshold: number | null;
  sessionIdleTimeoutMin: number;
  updatedBy: number | null;
  updatedAt: string | null;
}

export interface SettingsPatch {
  targetServiceLevel?: number;
  trendSpikeThreshold?: number | null;
  overstockThresholdPct?: number | null;
  forecastErrorThreshold?: number | null;
  forecastBiasThreshold?: number | null;
  sessionIdleTimeoutMin?: number;
}

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
