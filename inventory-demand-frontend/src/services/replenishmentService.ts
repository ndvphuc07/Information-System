import { ApiError } from '../types/api';
import { getCurrentUser, getPlanningSettings, realFetch, USE_MOCK } from './apiService';
import { getProduct } from './catalogService';
import { canReadInventory, listStock, managerRole, postMockTransfer, type LocationCode } from './inventoryService';

export const risks = ['LOW', 'OVERSTOCK', 'NORMAL', 'UNAVAILABLE'] as const;
export const statuses = ['PENDING', 'CONFIRMED', 'APPROVED', 'REJECTED'] as const;
export type Risk = typeof risks[number];
export type TransferStatus = typeof statuses[number];
export type Decision = 'CONFIRM' | 'APPROVE' | 'REJECT';
export type PlanningRow = {
  skuId: number; skuCode: string; skuName: string; location: LocationCode;
  supplierName: string | null; leadTimeDays: number | null;
  leadSource: string | null; availableQty: number | null;
  storeAvailable: number | null; inventoryPosition: number | null;
  warehouseAvailable?: number | null; pendingQty: number; historyDays: number; historyStart: string | null;
  historyEnd: string | null; serviceLevel: number | null; zScore: number | null;
  averageDemand: number | null; demandStdDev: number | null; safetyStock: number | null; reorderPoint: number | null;
  targetQty: number | null; suggestedQty: number; netNeed: number;
  daysOfCover?: number | null; orderCutoffTime?: string | null; receivingDays?: string | null;
  nextOrderDate?: string | null; nextReceivingDate?: string | null;
  risk: Risk; warning: string | null;
};
export type Transfer = {
  transferId: number; skuId: number; skuCode: string; skuName: string; fromLocation: 'W01'; toLocation: 'S01';
  quantity: number; note: string; status: TransferStatus; requestedAt: string; confirmedAt: string | null;
  decidedAt: string | null; rejectionReason: string | null; movementId: number | null; requestedBy: string;
  confirmedBy: string | null; decidedBy: string | null;
};
export type TransferInput = { requestId: string; skuId: number; quantity: number; note: string };
export const poStatuses = ['ORDERED', 'RECEIVED', 'CANCELLED'] as const;
export type POStatus = typeof poStatuses[number];
export type PurchaseOrder = {
  poId: number; skuId: number; skuCode: string; skuName: string;
  supplierId: number; supplierCode: string; supplierName: string;
  quantity: number; leadTimeDays: number; orderDate: string; expectedDate: string;
  status: POStatus; receivedDate: string | null; delayDays: number;
  isOverdue: boolean; overdueDays: number; note: string;
  createdBy: string; createdAt: string; receivedBy: string | null; receivedAt: string | null;
  movementId: number | null;
};
export type PurchaseOrderPage = Page<PurchaseOrder> & { overdueCount: number };
export type PurchaseOrderInput = { skuId: number; supplierId: number; quantity: number; orderDate?: string; note?: string };
type Page<T> = { items: T[]; total: number; pageSize: number };

const mockTransfers = new Map<string, { value: Transfer; owner: number }>();
const deciding = new Set<number>();

function fail(status: number, code: string): never {
  throw new ApiError(status, code, '');
}

async function mockAccess() {
  const user = await getCurrentUser();
  if (!user) fail(401, 'AUTH_REQUIRED');
  if (!canReadInventory(user.role)) fail(403, 'FORBIDDEN');
  return user;
}

function endpoint(path: string, values: Record<string, string>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value) query.set(key, value);
  return `/replenishment/${path}?${query}`;
}

function post(value: object): RequestInit {
  return { method: 'POST', body: JSON.stringify(value) };
}

function paginate<T>(items: T[], page: number): Page<T> {
  return { items: items.slice((page - 1) * 20, page * 20), total: items.length, pageSize: 20 };
}

export async function listPlanning(
  q: string, risk: Risk | '', page: number, location: LocationCode | '' = '',
): Promise<Page<PlanningRow>> {
  if (!USE_MOCK) return realFetch(endpoint('planning', { q, risk, location, page: String(page) }));
  const user = await mockAccess();
  const effectiveLoc: LocationCode | '' = user.role === 'STORE_STAFF' ? 'S01' : location;
  const stock = (await listStock({ q, location: effectiveLoc, start: '', end: '', page: 1, kind: '' })).items;
  const warehouse = user.role === 'STORE_STAFF' ? undefined :
    (await listStock({ q, location: 'W01', start: '', end: '', page: 1, kind: '' })).items;
  const settings = user.role === 'STORE_OWNER' ? await getPlanningSettings() : undefined;
  const results = await Promise.all(stock.filter((item) => item.isActive).map(async (item): Promise<PlanningRow> => {
    const supplier = user.role === 'STORE_STAFF' ? undefined : (await getProduct(item.skuId)).suppliers[0];
    const lead = supplier?.leadTimeDays ?? 5;
    const zScore = settings?.zScore ?? 1.64485362695;
    const safetyStock = zScore * 2 * Math.sqrt(lead);
    const reorderPoint = 4 * lead + safetyStock;
    const targetQty = Math.ceil(reorderPoint);
    const pendingQty = item.location === 'S01' ? [...mockTransfers.values()].filter(({ value }) =>
      value.skuId === item.skuId && (value.status === 'PENDING' || value.status === 'CONFIRMED'))
      .reduce((total, { value }) => total + value.quantity, 0) : 0;
    const inventoryPosition = item.availableQty + item.incomingQty;
    const netNeed = Math.max(0, targetQty - inventoryPosition - pendingQty);
    const warehouseAvailable = warehouse?.find((stockRow) => stockRow.skuId === item.skuId)?.availableQty;
    return {
      skuId: item.skuId, skuCode: item.skuCode, skuName: item.skuName, location: item.location,
      leadTimeDays: lead, supplierName: supplier?.supplierName ?? 'Saigon Apparel Manufacturing',
      leadSource: 'assumed', availableQty: item.availableQty,
      storeAvailable: item.location === 'S01' ? item.availableQty : null,
      warehouseAvailable, inventoryPosition, pendingQty, historyDays: 210, historyStart: '2026-05-17',
      historyEnd: '2026-12-12', serviceLevel: user.role === 'STORE_STAFF' ? null : settings?.targetServiceLevel ?? 95,
      zScore: user.role === 'STORE_STAFF' ? null : zScore,
      averageDemand: 4, demandStdDev: 2, safetyStock, reorderPoint, targetQty,
      suggestedQty: item.location === 'S01' ? Math.min(netNeed, Math.max(0, warehouseAvailable ?? 120)) : netNeed,
      netNeed, risk: inventoryPosition < targetQty ? 'LOW' : 'NORMAL', warning: null,
    };
  }));
  return paginate(results.filter((item) => !risk || item.risk === risk), page);
}

export async function recalculate(skuId: number, location: LocationCode = 'S01'): Promise<PlanningRow> {
  if (!USE_MOCK) return realFetch(`/replenishment/planning/${skuId}/recalculate?location=${location}`, post({}));
  const user = await mockAccess();
  if (user.role !== managerRole) fail(403, 'FORBIDDEN');
  const row = (await listPlanning('', '', 1, location)).items.find((item) => item.skuId === skuId);
  return row ?? fail(404, 'NOT_FOUND');
}

export async function listTransfers(q: string, status: TransferStatus | '', page: number): Promise<Page<Transfer>> {
  if (!USE_MOCK) return realFetch(endpoint('transfers', { q, status, page: String(page) }));
  const user = await mockAccess();
  const query = q.trim().toLowerCase();
  const records = [...mockTransfers.values()].reverse().filter(({ value, owner }) =>
    (user.role !== 'STORE_STAFF' || owner === user.userId) && (!status || value.status === status)
    && (value.skuCode.toLowerCase().includes(query) || value.skuName.toLowerCase().includes(query)));
  return paginate(records.map(({ value }) => ({ ...value })), page);
}

export async function readTransfer(transferId: number): Promise<Transfer> {
  if (!USE_MOCK) return realFetch(`/replenishment/transfers/${transferId}`);
  const user = await mockAccess();
  const record = [...mockTransfers.values()].find(({ value }) => value.transferId === transferId);
  if (!record || (user.role === 'STORE_STAFF' && record.owner !== user.userId)) fail(404, 'NOT_FOUND');
  return { ...record.value };
}

export async function requestTransfer(input: TransferInput): Promise<Transfer> {
  if (!USE_MOCK) return realFetch('/replenishment/transfers', post(input));
  const user = await mockAccess();
  if (user.role !== 'STORE_STAFF') fail(403, 'FORBIDDEN');
  const product = await getProduct(input.skuId);
  if (!product.isActive) fail(409, 'INACTIVE_SKU');
  const existing = mockTransfers.get(input.requestId);
  if (existing) {
    if (existing.owner !== user.userId || existing.value.skuId !== input.skuId ||
        existing.value.quantity !== input.quantity || existing.value.note !== input.note) fail(409, 'REQUEST_CONFLICT');
    return { ...existing.value };
  }
  const value: Transfer = { transferId: mockTransfers.size + 1, skuId: product.skuId, skuCode: product.skuCode, skuName: product.skuName,
    fromLocation: 'W01', toLocation: 'S01', quantity: input.quantity, note: input.note, status: 'PENDING',
    requestedAt: new Date().toISOString(), requestedBy: user.username, confirmedAt: null, confirmedBy: null,
    decidedAt: null, decidedBy: null, rejectionReason: null, movementId: null };
  mockTransfers.set(input.requestId, { value, owner: user.userId });
  return { ...value };
}

export async function decideTransfer(id: number, action: Decision, reason?: string): Promise<Transfer> {
  if (!USE_MOCK) return realFetch(`/replenishment/transfers/${id}/decision`, post({ action, reason }));
  const user = await mockAccess();
  if (user.role !== managerRole) fail(403, 'FORBIDDEN');
  const record = [...mockTransfers.values()].find(({ value }) => value.transferId === id);
  if (!record) fail(404, 'NOT_FOUND');
  const item = record.value;
  if (deciding.has(id)) fail(409, 'INVALID_STATUS');
  deciding.add(id);
  try {
    const now = new Date().toISOString();
    if (action === 'CONFIRM' && item.status === 'PENDING') {
      Object.assign(item, { status: 'CONFIRMED', confirmedAt: now, confirmedBy: user.username });
    } else if (action === 'APPROVE' && item.status === 'CONFIRMED') {
      const movementId = await postMockTransfer(item.skuId, item.quantity, item.note);
      Object.assign(item, { status: 'APPROVED', decidedAt: now, decidedBy: user.username, movementId });
    } else if (action === 'REJECT' && reason && (item.status === 'PENDING' || item.status === 'CONFIRMED')) {
      Object.assign(item, { status: 'REJECTED', decidedAt: now, decidedBy: user.username, rejectionReason: reason });
    } else if (!(action === 'CONFIRM' && item.status === 'CONFIRMED') && !(action === 'APPROVE' && item.status === 'APPROVED')) {
      fail(409, 'INVALID_STATUS');
    }
    return { ...item };
  } finally { deciding.delete(id); }
}


export async function listPurchaseOrders(q: string, status: POStatus | '', page: number): Promise<PurchaseOrderPage> {
  if (!USE_MOCK) return realFetch(endpoint('purchase-orders', { q, status, page: String(page) }));
  return { items: [], total: 0, pageSize: 20, overdueCount: 0 };
}

export async function createPurchaseOrder(input: PurchaseOrderInput): Promise<PurchaseOrder> {
  if (!USE_MOCK) return realFetch('/replenishment/purchase-orders', post(input));
  fail(501, 'NOT_IMPLEMENTED');
}

export async function receivePurchaseOrder(poId: number, receivedDate?: string, note?: string): Promise<PurchaseOrder> {
  if (!USE_MOCK) return realFetch(`/replenishment/purchase-orders/${poId}/receive`, post({
    ...(receivedDate ? { receivedDate } : {}),
    ...(note ? { note } : {}),
  }));
  fail(501, 'NOT_IMPLEMENTED');
}

export async function cancelPurchaseOrder(poId: number): Promise<PurchaseOrder> {
  if (!USE_MOCK) return realFetch(`/replenishment/purchase-orders/${poId}/cancel`, post({}));
  fail(501, 'NOT_IMPLEMENTED');
}
