import { getCurrentUser, realFetch, USE_MOCK } from './apiService';
import { ApiError } from '../types/api';

export const productTypes = ['T_SHIRT', 'POLO', 'SHIRT', 'HOODIE', 'JACKET', 'PANTS', 'SHORTS'] as const;
export type ProductType = typeof productTypes[number];
export const importEntities = [
  'products', 'suppliers', 'product_suppliers',
  'store_inventory', 'warehouse_inventory', 'historical_demand',
] as const;
export type ImportEntity = typeof importEntities[number];

export type Product = {
  skuId: number; skuCode: string; skuName: string; color: string; size: string; unitPrice: number;
  isActive: number; styleName: string; segment: string; categoryName: string;
  productType: ProductType; productTypeSource: string;
};
export type Supplier = {
  supplierId: number; supplierCode: string; supplierName: string;
  contactName: string | null; contactEmail: string | null; phone: string | null;
  defaultLeadTimeDays?: number | null;
  minLeadTimeDays?: number | null; maxLeadTimeDays?: number | null; avgLeadTimeDays?: number | null;
  avgUnitCost?: number | null; cutoffTimes?: string | null; receivingDaysSummary?: string | null;
  missingLeadTime?: number;
  isActive: number; source: string; productCount: number;
};
export type SupplierLink = Omit<Supplier, 'productCount'> & {
  leadTimeDays: number; isPreferred: number;
  orderCutoffTime: string | null; receivingDays: string | null; unitCost: number | null;
};
export type ProductDetail = Product & { suppliers: SupplierLink[] };
type ProductUpdate = Pick<Product, 'skuName' | 'unitPrice' | 'productType'> & { isActive: boolean };
export type SupplierCreateInput = {
  supplierCode: string; supplierName: string;
  contactName?: string | null; contactEmail?: string | null; phone?: string | null; defaultLeadTimeDays?: number | null; isActive: boolean;
};
export type SupplierUpdateInput = {
  supplierName: string;
  contactName?: string | null; contactEmail?: string | null; phone?: string | null; defaultLeadTimeDays?: number | null; isActive: boolean;
};
export type ProductSupplierCreateInput = {
  supplierId: number; leadTimeDays: number; isPreferred: boolean;
  orderCutoffTime?: string | null; receivingDays?: string | null; unitCost?: number | null;
};
export type LeadTimeUpdateInput = {
  leadTimeDays: number; isPreferred?: boolean;
  orderCutoffTime?: string | null; receivingDays?: string | null; unitCost?: number | null;
};
type ProductList = { total: number; categories: string[]; items: Product[] };
export type DemoStatus = {
  importedAt: string | null; products: number; suppliers: number; demandRows: number;
  storeSnapshots: number; warehouseSnapshots: number; firstDate: string | null; lastDate: string | null;
};
export type CsvImportResult = {
  importedRows: number; entity: ImportEntity; filename: string; importedAt: string;
};
export type CsvImportRowError = { row: number; message: string };

const supplierRoles = ['STORE_OWNER', 'INVENTORY_AND_WAREHOUSE_MANAGER'];
const managerRoles = ['INVENTORY_AND_WAREHOUSE_MANAGER'];
const importRoles = [...supplierRoles, 'DEMAND_PLANNER'];
const sampleProduct: Product = {
  skuId: 1, skuCode: 'SKU-1', skuName: 'DragonWear MA-01', styleName: 'DragonWear MA-01',
  categoryName: 'Casual', segment: 'All-weather', size: 'M', color: 'black',
  productType: 'T_SHIRT', productTypeSource: 'assumed', unitPrice: 4945.5, isActive: 1,
};
const mockSuppliers: Supplier[] = [
  {
    supplierId: 1, supplierCode: 'SUP01', supplierName: 'Saigon Apparel Manufacturing',
    contactName: 'Nguyen Minh Tuan', contactEmail: 'tuan.nguyen@saigonapparel.vn', phone: '+84-28-3822-1101',
    source: 'synthetic', productCount: 1, isActive: 1,
  },
];
let importedAt: string | null = null;
let leadTimeDays = 5;
let leadSource = 'assumed';

async function mockUser(roles?: string[]) {
  const user = await getCurrentUser();
  if (!user) throw new ApiError(401, 'AUTH_REQUIRED', '');
  if (roles && !roles.includes(user.role)) throw new ApiError(403, 'FORBIDDEN', '');
  return user;
}

function requireMockItem(exists: boolean) {
  if (!importedAt || !exists) throw new ApiError(404, 'NOT_FOUND', '');
}

function patch(body: object): RequestInit {
  return { method: 'PATCH', body: JSON.stringify(body) };
}

function post(body: object): RequestInit {
  return { method: 'POST', body: JSON.stringify(body) };
}

export async function listProducts(q: string, category: string, page: number) {
  if (!USE_MOCK) {
    return realFetch<ProductList>('/catalog/products?' + new URLSearchParams({ q, category, page: String(page) }));
  }
  await mockUser();
  const query = q.trim().toLowerCase();
  const matches = importedAt && (!category || category === sampleProduct.categoryName) &&
    [sampleProduct.skuName, sampleProduct.skuCode].some((value) => value.toLowerCase().includes(query));
  return { total: matches ? 1 : 0, categories: importedAt ? [sampleProduct.categoryName] : [],
    items: matches && page === 1 ? [{ ...sampleProduct }] : [] };
}

export async function getProduct(id: number): Promise<ProductDetail> {
  if (!USE_MOCK) return realFetch<ProductDetail>(`/catalog/products/${id}`);
  const user = await mockUser();
  requireMockItem(id === sampleProduct.skuId);
  return { ...sampleProduct, suppliers: supplierRoles.includes(user.role) ?
    mockSuppliers.map((sup, i) => ({
      ...sup, source: leadSource, leadTimeDays, isPreferred: i === 0 ? 1 : 0,
      orderCutoffTime: '16:00', receivingDays: 'Mon,Wed,Fri', unitCost: 2732.88,
    })) : [] };
}

export async function saveProduct(id: number, values: ProductUpdate) {
  if (!USE_MOCK) return realFetch<void>(`/catalog/products/${id}`, patch(values));
  await mockUser(managerRoles);
  requireMockItem(id === sampleProduct.skuId);
  if (values.productType !== sampleProduct.productType) sampleProduct.productTypeSource = 'manual';
  Object.assign(sampleProduct, values, { isActive: Number(values.isActive) });
}

export async function listSuppliers() {
  if (!USE_MOCK) return realFetch<Supplier[]>('/catalog/suppliers');
  await mockUser(supplierRoles);
  return importedAt ? mockSuppliers.map((s) => ({ ...s })) : [];
}

export async function createSupplier(values: SupplierCreateInput): Promise<Supplier> {
  if (!USE_MOCK) return realFetch<Supplier>('/catalog/suppliers', post(values));
  await mockUser(managerRoles);
  const created: Supplier = {
    supplierId: mockSuppliers.length + 1,
    supplierCode: values.supplierCode,
    supplierName: values.supplierName,
    contactName: values.contactName ?? null,
    contactEmail: values.contactEmail ?? null,
    phone: values.phone ?? null,
    isActive: Number(values.isActive),
    source: 'manual',
    productCount: 0,
  };
  mockSuppliers.push(created);
  return { ...created };
}

export async function saveSupplier(id: number, values: SupplierUpdateInput) {
  if (!USE_MOCK) return realFetch<void>(`/catalog/suppliers/${id}`, patch(values));
  await mockUser(managerRoles);
  const found = mockSuppliers.find((s) => s.supplierId === id);
  requireMockItem(Boolean(found));
  Object.assign(found!, values, { isActive: Number(values.isActive) });
}

export async function deleteSupplier(id: number) {
  if (!USE_MOCK) return realFetch<void>(`/catalog/suppliers/${id}`, { method: 'DELETE' });
  await mockUser(managerRoles);
  const idx = mockSuppliers.findIndex((s) => s.supplierId === id);
  requireMockItem(idx >= 0);
  mockSuppliers.splice(idx, 1);
}

export async function addProductSupplier(skuId: number, values: ProductSupplierCreateInput): Promise<SupplierLink> {
  if (!USE_MOCK) return realFetch<SupplierLink>(`/catalog/products/${skuId}/suppliers`, post(values));
  await mockUser(managerRoles);
  const sup = mockSuppliers.find((s) => s.supplierId === values.supplierId);
  requireMockItem(Boolean(sup));
  return {
    ...sup!, leadTimeDays: values.leadTimeDays, isPreferred: Number(values.isPreferred),
    orderCutoffTime: values.orderCutoffTime ?? null, receivingDays: values.receivingDays ?? null,
    unitCost: values.unitCost ?? null,
  };
}

export async function saveLeadTime(skuId: number, supplierId: number, values: LeadTimeUpdateInput) {
  if (!USE_MOCK) return realFetch<void>(`/catalog/products/${skuId}/suppliers/${supplierId}`, patch(values));
  await mockUser(managerRoles);
  requireMockItem(skuId === sampleProduct.skuId);
  leadTimeDays = values.leadTimeDays;
  leadSource = 'manual';
}

export async function removeProductSupplier(skuId: number, supplierId: number) {
  if (!USE_MOCK) return realFetch<void>(`/catalog/products/${skuId}/suppliers/${supplierId}`, { method: 'DELETE' });
  await mockUser(managerRoles);
}

export async function getDemoStatus(): Promise<DemoStatus> {
  if (!USE_MOCK) return realFetch<DemoStatus>('/data/imports/demo');
  await mockUser(importRoles);
  const size = Number(Boolean(importedAt));
  return { importedAt, products: size, suppliers: mockSuppliers.length * size, demandRows: size * 210,
    storeSnapshots: size, warehouseSnapshots: size, firstDate: importedAt && '2026-05-17',
    lastDate: importedAt && '2026-12-12' };
}

export async function importDemo() {
  if (!USE_MOCK) return realFetch<{ imported: boolean }>('/data/imports/demo', { method: 'POST' });
  await mockUser(supplierRoles);
  const imported = !importedAt;
  importedAt ??= new Date().toISOString();
  return { imported };
}

export async function uploadCsvImport(entity: ImportEntity, filename: string, csvText: string): Promise<CsvImportResult> {
  if (!USE_MOCK) return realFetch<CsvImportResult>('/data/imports/csv', post({ entity, filename, csvText }));
  await mockUser(supplierRoles);
  const lines = csvText.trim().split(/\r?\n/);
  return { importedRows: Math.max(0, lines.length - 1), entity, filename, importedAt: new Date().toISOString() };
}
