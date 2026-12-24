import { ApiError, type Account } from '../types/api';
import { getCurrentUser, realFetch, USE_MOCK } from './apiService';
import { getProduct, listProducts } from './catalogService';

export const managerRole = 'INVENTORY_AND_WAREHOUSE_MANAGER';
export function canReadInventory(role: Account['role']) {
  return role === 'STORE_OWNER' || role === managerRole || role === 'STORE_STAFF';
}
export function canPostInventory(role: Account['role']) {
  return role === managerRole || role === 'STORE_STAFF';
}

export type LocationCode = 'S01' | 'W01';
export type MovementKind = 'RECEIPT' | 'ISSUE' | 'TRANSFER' | 'ADJUSTMENT';
export type ManualKind = Exclude<MovementKind, 'TRANSFER'>;
export type Stock = {
  skuId: number; skuCode: string; skuName: string; location: LocationCode; snapshotDate: string;
  onHandQty: number; availableQty: number; reservedQty: number; incomingQty: number; isActive: number;
};
export type Movement = {
  movementId: number; kind: MovementKind; skuCode: string; skuName: string; quantity: number;
  fromLocation: LocationCode | null; toLocation: LocationCode | null;
  supplierId: number | null; supplierCode: string | null; supplierName: string | null;
  note: string; postedAt: string; postedBy: string;
};
export type MovementInput = {
  requestId: string; kind: ManualKind; direction?: 'IN' | 'OUT'; skuId: number; location: LocationCode; quantity: number; note: string;
  supplierId?: number | null;
};
export type InventoryFilter = {
  location: LocationCode | ''; q: string; page: number; kind: MovementKind | ''; start: string; end: string;
};
type Page<T> = { items: T[]; total: number; pageSize: number };

const mockLedger: Array<{ movement: Movement; skuId: number; input?: MovementInput; postedById: number }> = [];
const businessDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short' });

function endpoint(resource: string, params: Partial<InventoryFilter>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, String(value));
  return `/inventory/${resource}?${query}`;
}

async function mockScope(location: LocationCode | '') {
  const user = await getCurrentUser();
  if (!user) throw new ApiError(401, 'AUTH_REQUIRED', '');
  if (!canReadInventory(user.role) || (user.role === 'STORE_STAFF' && location === 'W01')) {
    throw new ApiError(403, 'FORBIDDEN', '');
  }
  return { user, location: user.role === 'STORE_STAFF' ? 'S01' : location };
}

function page<T>(items: T[], current: number): Page<T> {
  return { items: items.slice((current - 1) * 20, current * 20), total: items.length, pageSize: 20 };
}

export async function listStock(filter: InventoryFilter): Promise<Page<Stock>> {
  const { location, q, page: current } = filter;
  if (!USE_MOCK) return realFetch(endpoint('stock', { location, q, page: current }));
  const scope = await mockScope(location);
  const catalog = await listProducts(q, '', 1);
  const locations: LocationCode[] = scope.location ? [scope.location as LocationCode] : ['S01', 'W01'];
  return page(catalog.items.flatMap((product) => locations.map((code) => {
    const delta = mockLedger.reduce((total, { movement, skuId }) => {
      if (skuId !== product.skuId) return total;
      return total + ((movement.toLocation === code ? 1 : 0) - (movement.fromLocation === code ? 1 : 0)) * movement.quantity;
    }, 0);
    const count = (code === 'S01' ? 3 : 120) + delta;
    return { ...product, location: code, snapshotDate: '2026-12-12', onHandQty: count, availableQty: count,
      reservedQty: 0, incomingQty: 0 };
  })), current);
}

export async function listMovements(filter: InventoryFilter): Promise<Page<Movement>> {
  if (!USE_MOCK) return realFetch(endpoint('transactions', filter));
  const { location } = await mockScope(filter.location);
  if (filter.start && filter.end && filter.start > filter.end) throw new ApiError(422, 'INVALID_DATES', '');
  const query = filter.q.trim().toLowerCase();
  return page(mockLedger.map(({ movement }) => movement).filter((item) => {
    const day = businessDay.format(new Date(item.postedAt));
    return (!location || item.fromLocation === location || item.toLocation === location)
      && (!filter.kind || item.kind === filter.kind)
      && (!filter.start || day >= filter.start) && (!filter.end || day <= filter.end)
      && [item.skuCode, item.skuName].some((value) => value.toLowerCase().includes(query));
  }).reverse(), filter.page);
}

export async function postMovement(input: MovementInput): Promise<Movement> {
  if (!USE_MOCK) return realFetch('/inventory/transactions', { method: 'POST', body: JSON.stringify(input) });
  const { user } = await mockScope(input.location);
  if (!canPostInventory(user.role)) throw new ApiError(403, 'FORBIDDEN', '');
  if (user.role === 'STORE_STAFF' && (input.location !== 'S01' || input.kind !== 'ISSUE')) {
    throw new ApiError(403, 'FORBIDDEN', '');
  }
  const product = await getProduct(input.skuId);
  const stock = (await listStock({ location: input.location, q: product.skuCode, page: 1,
    start: '', end: '', kind: '' })).items.find((item) => item.skuId === product.skuId);
  const duplicate = mockLedger.find((entry) => entry.input?.requestId === input.requestId);
  if (duplicate) {
    if (duplicate.postedById === user.userId && JSON.stringify(duplicate.input) === JSON.stringify(input)) return duplicate.movement;
    throw new ApiError(409, 'REQUEST_CONFLICT', '');
  }
  if (!stock) throw new ApiError(404, 'STOCK_NOT_FOUND', '');
  if (!stock.isActive) throw new ApiError(409, 'INACTIVE_SKU', '');
  if (input.kind === 'ISSUE' && input.quantity > stock.availableQty) throw new ApiError(409, 'INSUFFICIENT_STOCK', '');
  const sup = product.suppliers.find((s) => s.supplierId === input.supplierId);
  const movement: Movement = { movementId: mockLedger.length + 1, kind: input.kind, skuCode: product.skuCode,
    skuName: product.skuName, quantity: input.quantity, note: input.note,
    fromLocation: input.kind === 'ISSUE' ? input.location : null, toLocation: input.kind === 'RECEIPT' ? input.location : null,
    supplierId: sup?.supplierId ?? null, supplierCode: sup?.supplierCode ?? null, supplierName: sup?.supplierName ?? null,
    postedAt: new Date().toISOString(), postedBy: user.username };
  mockLedger.push({ movement, skuId: input.skuId, input, postedById: user.userId });
  return movement;
}

export async function postMockTransfer(skuId: number, quantity: number, note: string) {
  const { user } = await mockScope('W01');
  if (user.role !== managerRole) throw new ApiError(403, 'FORBIDDEN', '');
  const product = await getProduct(skuId);
  const stock = (await listStock({ location: 'W01', q: product.skuCode, page: 1, start: '', end: '', kind: '' }))
    .items.find((item) => item.skuId === skuId);
  if (!stock) throw new ApiError(404, 'STOCK_NOT_FOUND', '');
  if (!stock.isActive) throw new ApiError(409, 'INACTIVE_SKU', '');
  if (quantity > stock.availableQty) throw new ApiError(409, 'INSUFFICIENT_STOCK', '');
  const movement: Movement = {
    movementId: mockLedger.length + 1, kind: 'TRANSFER', skuCode: product.skuCode, skuName: product.skuName,
    quantity, fromLocation: 'W01', toLocation: 'S01', supplierId: null, supplierCode: null, supplierName: null,
    note, postedAt: new Date().toISOString(), postedBy: user.username,
  };
  mockLedger.push({ movement, skuId, postedById: user.userId });
  return movement.movementId;
}
