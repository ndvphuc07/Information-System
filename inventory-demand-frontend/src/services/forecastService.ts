import { getCurrentUser, realFetch, USE_MOCK } from './apiService';
import { ApiError } from '../types/api';
import { listProducts } from './catalogService';

export const methods = ['MEAN_7', 'MEAN_28', 'WEEKDAY_28'] as const;
export type Method = typeof methods[number];
export type SKU = { skuId: number; skuCode: string; skuName: string };
export type DemandSKU = SKU & { firstDate: string | null; lastDate: string | null };
export type SignalChannel = 'WEATHER' | 'TREND' | 'CALENDAR';
export type SignalDriver = { channel: SignalChannel; impactPct: number; weightedPct?: number; note: string };
export type SignalStatus = {
  totalSignals: number;
  byChannel: Record<SignalChannel, number>;
  lastSyncedAt: string | null;
  minDate: string | null;
  maxDate: string | null;
  spikeCount: number;
  spikeThreshold: number;
  sampleCsv: string;
};
export type SignalSyncResult = {
  weatherSynced: boolean;
  weatherSource: string;
  weatherDays: number;
  calendarSignals: number;
  totalSignals: number;
  spikeCount: number;
  spikeThreshold: number;
  lastSyncedAt: string;
  warning: string | null;
};
export type SignalCsvImportResult = {
  imported: number;
  errors: { row: number; message: string }[];
};
export type ForecastInput = {
  skuId: number; asOfDate: string | null; horizonDays: number; method: Method;
  adjustmentPct: number; eventStart: string | null; eventEnd: string | null;
  applyMarketSignals?: boolean;
};
export type Point = {
  date: string; baselineQty: number; forecastQty: number;
  marketSignalPct?: number; signalDrivers?: SignalDriver[];
};
export type ForecastResult = {
  sku: SKU; store: 'S01'; asOfDate: string; latestDataDate: string; trainingStart: string;
  method: Method; horizonDays: number; history: { date: string; qty: number | null; source: string | null }[];
  points: Point[]; baselineTotal: number; forecastTotal: number;
  applyMarketSignals?: boolean; avgMarketSignalPct?: number;
};
export type Metric = { method: Method; mae: number; wapePct: number | null; biasPct: number | null };
export type Evaluation = {
  sku: SKU; store: 'S01'; trainingEnd: string; firstDate: string; lastDate: string; bestMethod?: Method; metrics: Metric[];
  points: { date: string; actualQty: number; predicted: Record<Method, number> }[];
};
export type Scenario = Omit<ForecastInput, 'asOfDate'> & SKU & {
  scenarioId: number; name: string; asOfDate: string; createdAt: string; createdByUsername?: string;
  avgMarketSignalPct?: number;
};
export type ScenarioDetail = Scenario & Pick<ForecastResult, 'points' | 'baselineTotal' | 'forecastTotal'>;
export type CategoryEvaluationItem = { category: string; skuCount: number; bestMethod: Method; metrics: Metric[] };
export type CategoryEvaluation = {
  store: 'S01'; testDays: number; trainingEnd: string; firstDate: string; lastDate: string; items: CategoryEvaluationItem[];
};
export type ScenarioComparison = {
  left: ScenarioDetail; right: ScenarioDetail;
  diff: { sameSku: boolean; sameMethod: boolean; horizonDiff: number; adjustmentDiff: number; baselineTotalDiff: number; forecastTotalDiff: number };
};
export type Page<T> = { items: T[]; total: number; pageSize: number };

const mockScenarios: { owner: number; detail: ScenarioDetail }[] = [];
const mockFirst = '2022-11-02';
const mockLast = '2022-12-31';

function fail(status: number, code: string): never {
  throw new ApiError(status, code, '');
}

async function mockAccess(allowOwner = false) {
  const user = await getCurrentUser();
  if (!user) fail(401, 'AUTH_REQUIRED');
  if (user.role !== 'DEMAND_PLANNER' && !(allowOwner && user.role === 'STORE_OWNER')) fail(403, 'FORBIDDEN');
  return user;
}

function after(date: string, offset: number) {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + offset);
  return result.toISOString().slice(0, 10);
}

const sample = Array.from({ length: 60 }, (_, index) => ({
  date: after(mockFirst, index), qty: (index * 7 % 11) + (index % 7 === 5 ? 5 : 0), source: 'synthetic',
}));
const average = (numbers: number[]) => numbers.reduce((total, value) => total + value, 0) / numbers.length;

function predict(cutoff: string, method: Method, dates: string[]) {
  const count = method === 'MEAN_7' ? 7 : 28;
  const training = sample.filter((point) => point.date <= cutoff).slice(-count);
  if (training.length < count || training[training.length - 1]?.date !== cutoff) fail(422, 'INSUFFICIENT_HISTORY');
  return dates.map((date) => average(training.filter((point) => method !== 'WEEKDAY_28' ||
    new Date(point.date).getUTCDay() === new Date(date).getUTCDay()).map((point) => point.qty)));
}

async function mockSKU(id: number) {
  const products = await listProducts('', '', 1);
  return products.items.find((product) => product.skuId === id) ?? fail(422, 'NO_HISTORY');
}

export async function demandProducts(q: string, page = 1, pageSize = 500): Promise<Page<DemandSKU>> {
  if (!USE_MOCK) return realFetch('/forecast/products?' + new URLSearchParams({ q, page: String(page), pageSize: String(pageSize) }));
  await mockAccess(true);
  const result = await listProducts(q, '', page);
  return { items: result.items.map((product) => ({ ...product, firstDate: mockFirst, lastDate: mockLast })),
    total: result.total, pageSize: 20 };
}

function post(body: object): RequestInit {
  return { method: 'POST', body: JSON.stringify(body) };
}

export async function previewForecast(input: ForecastInput): Promise<ForecastResult> {
  if (!USE_MOCK) return realFetch('/forecast/preview', post(input));
  await mockAccess();
  const sku = await mockSKU(input.skuId);
  const cutoff = input.asOfDate ?? mockLast;
  const dates = Array.from({ length: input.horizonDays }, (_, index) => after(cutoff, index + 1));
  const baseline = predict(cutoff, input.method, dates);
  if (input.eventStart && input.eventEnd &&
      (input.eventStart < dates[0] || input.eventEnd > dates[dates.length - 1])) fail(422, 'EVENT_OUTSIDE_HORIZON');
  const points = dates.map((date, index) => ({
    date, baselineQty: baseline[index],
    forecastQty: baseline[index] * ((!input.eventStart || (date >= input.eventStart && date <= (input.eventEnd ?? '')))
      ? 1 + input.adjustmentPct / 100 : 1),
  }));
  return { sku, store: 'S01', asOfDate: cutoff, latestDataDate: mockLast,
    trainingStart: after(cutoff, input.method === 'MEAN_7' ? -6 : -27), method: input.method,
    horizonDays: input.horizonDays, history: sample.filter((point) => point.date <= cutoff).slice(-28),
    points, baselineTotal: baseline.reduce((sum, qty) => sum + qty, 0),
    forecastTotal: points.reduce((sum, point) => sum + point.forecastQty, 0) };
}

export async function evaluateForecast(skuId: number, testDays: number): Promise<Evaluation> {
  if (!USE_MOCK) return realFetch('/forecast/evaluation', post({ skuId, testDays }));
  await mockAccess(true);
  const sku = await mockSKU(skuId);
  const holdout = sample.slice(-testDays);
  const trainingEnd = after(mockLast, -testDays);
  const points: Evaluation['points'] = holdout.map((point) => ({ date: point.date, actualQty: point.qty,
    predicted: { MEAN_7: 0, MEAN_28: 0, WEEKDAY_28: 0 } }));
  const actual = holdout.reduce((sum, point) => sum + point.qty, 0);
  const metrics = methods.map((method): Metric => {
    const values = predict(trainingEnd, method, points.map((point) => point.date));
    const errors = points.map((point, index) => {
      point.predicted[method] = values[index];
      return values[index] - point.actualQty;
    });
    const absolute = errors.reduce((sum, error) => sum + Math.abs(error), 0);
    return { method, mae: absolute / testDays, wapePct: actual ? 100 * absolute / actual : null,
      biasPct: actual ? 100 * errors.reduce((sum, error) => sum + error, 0) / actual : null };
  });
  return { sku, store: 'S01', trainingEnd, firstDate: points[0].date, lastDate: mockLast, metrics, points };
}

export async function listScenarios(page: number): Promise<Page<Scenario>> {
  if (!USE_MOCK) return realFetch(`/forecast/scenarios?page=${page}`);
  const user = await mockAccess();
  const matches = mockScenarios.filter((scenario) => scenario.owner === user.userId).reverse();
  return { items: matches.slice((page-1)*20,page*20).map(({ detail }) => ({ ...detail })),
    total: matches.length, pageSize: 20 };
}

export async function readScenario(id: number): Promise<ScenarioDetail> {
  if (!USE_MOCK) return realFetch(`/forecast/scenarios/${id}`);
  const user = await mockAccess();
  const match = mockScenarios.find(({ owner, detail }) => owner === user.userId && detail.scenarioId === id);
  return match ? { ...match.detail } : fail(404, 'NOT_FOUND');
}

function validateName(name: string, owner: number, excludeId = 0) {
  if (mockScenarios.some((item) => item.owner === owner && item.detail.scenarioId !== excludeId &&
    item.detail.name.toLowerCase() === name.toLowerCase())) fail(409, 'SCENARIO_NAME_USED');
}

export async function saveScenario(name: string, input: ForecastInput): Promise<Scenario> {
  if (!USE_MOCK) return realFetch('/forecast/scenarios', post({ ...input, name }));
  const user = await mockAccess();
  const result = await previewForecast(input);
  validateName(name, user.userId);
  const detail = { ...input, ...result.sku, name, asOfDate: result.asOfDate, createdAt: new Date().toISOString(),
    scenarioId: mockScenarios.length + 1, points: result.points, baselineTotal: result.baselineTotal,
    forecastTotal: result.forecastTotal };
  mockScenarios.push({ owner: user.userId, detail });
  return detail;
}

export async function renameScenario(id: number, name: string): Promise<Scenario> {
  if (!USE_MOCK) return realFetch(`/forecast/scenarios/${id}`, { ...post({ name }), method: 'PATCH' });
  const user = await mockAccess();
  const current = await readScenario(id);
  validateName(name, user.userId, id);
  const stored = mockScenarios.find(({ detail }) => detail.scenarioId === id);
  if (stored) stored.detail.name = name;
  return { ...current, name };
}

export async function evaluateByCategory(testDays: number): Promise<CategoryEvaluation> {
  if (!USE_MOCK) return realFetch('/forecast/evaluation/by-category', post({ testDays }));
  await mockAccess(true);
  return { store: 'S01', testDays, trainingEnd: mockFirst, firstDate: mockFirst, lastDate: mockLast, items: [] };
}

export async function compareScenarios(leftId: number, rightId: number): Promise<ScenarioComparison> {
  if (!USE_MOCK) return realFetch('/forecast/scenarios/compare?' + new URLSearchParams({ leftId: String(leftId), rightId: String(rightId) }));
  await mockAccess(true);
  const left = await readScenario(leftId);
  const right = await readScenario(rightId);
  return {
    left, right,
    diff: {
      sameSku: left.skuId === right.skuId,
      sameMethod: left.method === right.method,
      horizonDiff: right.horizonDays - left.horizonDays,
      adjustmentDiff: Math.round((right.adjustmentPct - left.adjustmentPct) * 100) / 100,
      baselineTotalDiff: right.baselineTotal - left.baselineTotal,
      forecastTotalDiff: right.forecastTotal - left.forecastTotal,
    },
  };
}


export async function getSignalStatus(): Promise<SignalStatus> {
  if (!USE_MOCK) return realFetch('/signals/status');
  return {
    totalSignals: 0,
    byChannel: { WEATHER: 0, TREND: 0, CALENDAR: 0 },
    lastSyncedAt: null, minDate: null, maxDate: null,
    spikeCount: 0, spikeThreshold: 20, sampleCsv: '',
  };
}

export async function syncMarketSignals(): Promise<SignalSyncResult> {
  if (!USE_MOCK) return realFetch('/signals/sync', { method: 'POST' });
  return {
    weatherSynced: true, weatherSource: 'Open-Meteo (TP.HCM)', weatherDays: 16,
    calendarSignals: 20, totalSignals: 36, spikeCount: 0, spikeThreshold: 20,
    lastSyncedAt: new Date().toISOString(), warning: null,
  };
}

export async function importSignalsCsv(csvText: string): Promise<SignalCsvImportResult> {
  if (!USE_MOCK) return realFetch('/signals/import-csv', post({ csvText }));
  return { imported: 0, errors: [] };
}
