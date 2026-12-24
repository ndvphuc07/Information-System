import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AppLayout } from '../components/AppLayout';
import { useLanguage } from '../i18n/LanguageContext';
import { CATALOG_TRANSLATIONS } from '../i18n/translations';
import {
  addProductSupplier, createSupplier, deleteSupplier, getDemoStatus, getProduct, importDemo,
  importEntities, listProducts, listSuppliers, productTypes, removeProductSupplier,
  saveLeadTime, saveProduct, saveSupplier, uploadCsvImport,
  type CsvImportResult, type CsvImportRowError, type ImportEntity,
  type ProductDetail, type ProductType, type Supplier, type SupplierLink,
} from '../services/catalogService';
import { ApiError, type Account } from '../types/api';

type Props = { user: Account; onLogout: () => void };
const control = 'border border-slate-300 rounded-lg px-3 py-2 bg-white disabled:bg-slate-50 disabled:text-slate-600';
const button = 'rounded-lg border border-slate-300 px-3 py-2 bg-white font-semibold disabled:opacity-45';
const danger = 'rounded-lg border border-red-300 px-3 py-2 bg-white text-red-700 font-semibold disabled:opacity-45';
const primary = 'rounded-lg bg-blue-600 px-4 py-2 text-white font-semibold disabled:opacity-50';
const th = 'px-4 py-3 text-left font-semibold whitespace-nowrap';
const td = 'px-4 py-3';
const editable = (user: Account) => user.role === 'INVENTORY_AND_WAREHOUSE_MANAGER';
const canImport = (user: Account) => user.role === 'STORE_OWNER' || user.role === 'INVENTORY_AND_WAREHOUSE_MANAGER';

function useCatalog() {
  const { lang } = useLanguage();
  return { labels: CATALOG_TRANSLATIONS[lang], lang };
}

function useResource<T>(fetchData: () => Promise<T>) {
  const [state, setState] = useState<{ data?: T; failed?: boolean }>({});
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    setState({});
    fetchData().then(
      (data) => { if (live) setState({ data }); },
      () => { if (live) setState({ failed: true }); },
    );
    return () => { live = false; };
  }, [fetchData, version]);
  return { ...state, retry: () => setVersion((value) => value + 1) };
}

function Loading({ failed, retry }: { failed?: boolean; retry: () => void }) {
  const { labels } = useCatalog();
  return failed ? <div role="alert" className="p-4 text-red-700">{labels.error}{' '}
    <button className={button} onClick={retry}>{labels.retry}</button></div>
    : <p role="status" className="p-4 text-slate-500">{labels.loading}</p>;
}

function Screen({ user, onLogout, title, children }: Props & { title: string; children: ReactNode }) {
  return <AppLayout user={user} onLogout={onLogout}><div className="space-y-5">
    <h1 className="text-2xl font-bold text-slate-900">{title}</h1>{children}
  </div></AppLayout>;
}

function Card({ children }: { children: ReactNode }) {
  return <section className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">{children}</section>;
}

function Field({ name, children }: { name: string; children: ReactNode }) {
  return <label className="grid gap-1.5 text-sm font-medium">{name}{children}</label>;
}

function useSave() {
  const [state, setState] = useState<'idle' | 'busy' | 'saved' | 'error'>('idle');
  const [errorCode, setErrorCode] = useState('');
  async function run(action: () => Promise<unknown>) {
    setState('busy');
    setErrorCode('');
    try { await action(); setState('saved'); }
    catch (err) {
      setErrorCode(err instanceof ApiError ? err.code : '');
      setState('error');
    }
  }
  return { state, errorCode, run };
}

function SaveStatus({ state, errorCode }: { state: ReturnType<typeof useSave>['state']; errorCode?: string }) {
  const { labels } = useCatalog();
  if (state === 'error') {
    const msg = errorCode === 'DUPLICATE_SUPPLIER_CODE' ? labels.duplicateSupplier
      : errorCode === 'SUPPLIER_IN_USE' ? labels.supplierInUse
      : errorCode === 'SUPPLIER_ALREADY_LINKED' ? labels.supplierLinked
      : labels.saveError;
    return <span role="alert" className="text-sm text-red-700">{msg}</span>;
  }
  return state === 'saved' ? <span role="status" className="text-sm text-emerald-700">{labels.saved}</span> : null;
}

function Status({ active }: { active: number }) {
  const { labels } = useCatalog();
  return <span className={`rounded-full px-2 py-1 whitespace-nowrap ${active ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
    {active ? labels.active : labels.inactive}
  </span>;
}

export function ProductsPage(props: Props) {
  const { labels, lang } = useCatalog();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState({ q: '', category: '', page: 1 });
  const fetchProducts = useCallback(() => listProducts(filter.q, filter.category, filter.page), [filter]);
  const result = useResource(fetchProducts);
  const number = new Intl.NumberFormat(lang, { maximumFractionDigits: 4 });
  return <Screen {...props} title={labels.products}>
    <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); setFilter({ ...filter, q: query, page: 1 }); }}>
      <input className={`${control} w-72`} type="search" aria-label={labels.search} placeholder={labels.search}
        maxLength={120} value={query} onChange={(event) => setQuery(event.target.value)} />
      <button className={button} type="submit">{labels.searchAction}</button>
      <select className={control} aria-label={labels.category} value={filter.category}
        onChange={(event) => setFilter({ ...filter, category: event.target.value, page: 1 })}>
        <option value="">{labels.all}</option>
        {(result.data?.categories ?? (filter.category ? [filter.category] : [])).map((category) => <option key={category}>{category}</option>)}
      </select>
    </form>
    <Card>{!result.data ? <Loading {...result} /> : result.data.items.length === 0 ?
      <p className="p-5 text-slate-600">{labels.empty}</p> :
      <table className="w-full text-sm">
        <thead className="bg-slate-100"><tr>{[labels.sku, labels.name, labels.category, labels.type, labels.price, labels.status]
          .map((value) => <th key={value} scope="col" className={th}>{value}</th>)}</tr></thead>
        <tbody>{result.data.items.map((product) => <tr key={product.skuId} className="border-t border-slate-100 hover:bg-slate-50">
          <td className={td}><Link className="font-semibold text-blue-700 hover:underline" to={String(product.skuId)}>{product.skuCode}</Link></td>
          <td className={td}>{product.skuName}</td><td className={td}>{product.categoryName}</td>
          <td className={td}>{labels.types[product.productType]}</td><td className={td}>{number.format(product.unitPrice)}</td>
          <td className={td}><Status active={product.isActive} /></td>
        </tr>)}</tbody>
      </table>}</Card>
    {result.data && <div className="flex items-center justify-end gap-3 text-sm">
      <button className={button} disabled={filter.page === 1} onClick={() => setFilter({ ...filter, page: filter.page - 1 })}>{labels.prev}</button>
      <span>{number.format(filter.page)} / {number.format(Math.max(1, Math.ceil(result.data.total / 20)))}</span>
      <button className={button} disabled={filter.page * 20 >= result.data.total} onClick={() => setFilter({ ...filter, page: filter.page + 1 })}>{labels.next}</button>
    </div>}
  </Screen>;
}

export function ProductPage(props: Props) {
  const { labels } = useCatalog();
  const { id } = useParams();
  const read = useCallback(() => getProduct(Number(id)), [id]);
  const result = useResource(read);
  return <Screen {...props} title={result.data?.skuCode ?? labels.details}>
    <Link className="text-sm font-semibold text-blue-700" to="/catalog/products">← {labels.products}</Link>
    {result.data ? <ProductForm key={id} product={result.data} canEdit={editable(props.user)} /> :
      <Card><Loading {...result} /></Card>}
  </Screen>;
}

function ProductForm({ product, canEdit }: { product: ProductDetail; canEdit: boolean }) {
  const { labels, lang } = useCatalog();
  const [current, setCurrent] = useState(product);
  const [type, setType] = useState(product.productType);
  const [allSuppliers, setAllSuppliers] = useState<Supplier[]>([]);
  const save = useSave();
  const addLinkSave = useSave();

  useEffect(() => {
    if (!canEdit) return;
    let live = true;
    listSuppliers().then((items) => { if (live) setAllSuppliers(items); }, () => {});
    return () => { live = false; };
  }, [canEdit]);

  async function refresh() {
    setCurrent(await getProduct(product.skuId));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void save.run(async () => {
      await saveProduct(product.skuId, { skuName: String(data.get('name')), unitPrice: Number(data.get('price')),
        productType: type, isActive: data.get('active') === '1' });
      await refresh();
    });
  }

  const linkedIds = new Set(current.suppliers.map((s) => s.supplierId));
  const availableSuppliers = allSuppliers.filter((s) => s.isActive && !linkedIds.has(s.supplierId));

  function addLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const supId = Number(data.get('supplierId'));
    if (!supId) return;
    const rawCost = String(data.get('unitCost') ?? '').trim();
    void addLinkSave.run(async () => {
      await addProductSupplier(product.skuId, {
        supplierId: supId,
        leadTimeDays: Number(data.get('leadTimeDays')),
        isPreferred: data.get('isPreferred') === 'on',
        orderCutoffTime: String(data.get('orderCutoffTime') ?? '').trim() || null,
        receivingDays: String(data.get('receivingDays') ?? '').trim() || null,
        unitCost: rawCost ? Number(rawCost) : null,
      });
      form.reset();
      await refresh();
    });
  }

  return <>
    <Card>
      <div className="px-5 pt-5 flex flex-wrap gap-4 text-sm text-slate-600">
        <span>{labels.style} · {current.styleName}</span><span>{labels.category} · {current.categoryName}</span>
        <span>{labels.color} · {current.color}</span><span>{labels.size} · {current.size}</span>
      </div>
      <form className="p-5 space-y-4" onSubmit={submit}>
        <fieldset disabled={!canEdit || save.state === 'busy'} className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field name={labels.name}><input className={control} name="name" required maxLength={120} defaultValue={current.skuName} /></Field>
          <Field name={labels.price}>{canEdit ? <input className={control} name="price" type="number" min="0" max="1000000000000"
            step="any" required defaultValue={current.unitPrice} /> : <span>{new Intl.NumberFormat(lang, { maximumFractionDigits: 4 }).format(current.unitPrice)}</span>}</Field>
          <Field name={labels.type}><select className={control} value={type} onChange={(event) => setType(event.target.value as ProductType)}>
            {productTypes.map((value) => <option key={value} value={value}>{labels.types[value]}</option>)}</select>
            <span className="text-slate-500">{type !== current.productType ? labels.typeHelp :
              current.productTypeSource === 'assumed' ? labels.assumed : labels.manual}</span></Field>
          <Field name={labels.status}><select className={control} name="active" defaultValue={current.isActive}>
            <option value="1">{labels.active}</option><option value="0">{labels.inactive}</option></select></Field>
        </fieldset>
        {canEdit && <div className="flex items-center gap-3"><button className={primary} disabled={save.state === 'busy'}>{labels.save}</button>
          <SaveStatus state={save.state} errorCode={save.errorCode} /></div>}
      </form>
    </Card>
    {(current.suppliers.length > 0 || canEdit) && <Card><div className="p-5 space-y-4">
      <h2 className="font-semibold">{labels.suppliers}</h2>
      {current.suppliers.map((supplier) => (
        <LeadTimeForm key={supplier.supplierId} skuId={product.skuId} supplier={supplier} canEdit={canEdit} onChange={refresh} />
      ))}
      {canEdit && availableSuppliers.length > 0 && (
        <form className="border-t border-slate-200 pt-4 space-y-3" onSubmit={addLink}>
          <div className="text-sm font-semibold text-slate-700">{labels.linkSupplier}</div>
          <fieldset disabled={addLinkSave.state === 'busy'} className="flex flex-wrap items-end gap-3">
            <Field name={labels.suppliers}>
              <select className={control} name="supplierId" required defaultValue="">
                <option value="" disabled>{labels.suppliers}</option>
                {availableSuppliers.map((sup) => (
                  <option key={sup.supplierId} value={sup.supplierId}>{sup.supplierCode} · {sup.supplierName}</option>
                ))}
              </select>
            </Field>
            <Field name={labels.lead}>
              <input className={`${control} w-28`} type="number" name="leadTimeDays" min="1" max="3650" step="1" defaultValue="5" required />
            </Field>
            <Field name={labels.cutoffTime}>
              <input className={`${control} w-28`} name="orderCutoffTime" placeholder="16:00" maxLength={20} />
            </Field>
            <Field name={labels.receivingDays}>
              <input className={`${control} w-36`} name="receivingDays" placeholder="Mon,Wed,Fri" maxLength={60} />
            </Field>
            <Field name={labels.unitCost}>
              <input className={`${control} w-32`} type="number" name="unitCost" min="0" step="any" />
            </Field>
            <label className="flex items-center gap-2 text-sm pb-2">
              <input type="checkbox" name="isPreferred" />
              {labels.preferred}
            </label>
            <button className={primary} disabled={addLinkSave.state === 'busy'}>{labels.linkSupplier}</button>
            <SaveStatus state={addLinkSave.state} errorCode={addLinkSave.errorCode} />
          </fieldset>
        </form>
      )}
    </div></Card>}
  </>;
}

function LeadTimeForm({ skuId, supplier, canEdit, onChange }: {
  skuId: number; supplier: SupplierLink; canEdit: boolean; onChange: () => Promise<void>;
}) {
  const { labels } = useCatalog();
  const save = useSave();
  return <form className="flex flex-wrap items-end gap-3 border-t border-slate-200 pt-3"
    onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const rawCost = String(data.get('unitCost') ?? '').trim();
      void save.run(async () => {
        await saveLeadTime(skuId, supplier.supplierId, {
          leadTimeDays: Number(data.get('days')),
          orderCutoffTime: String(data.get('orderCutoffTime') ?? '').trim() || null,
          receivingDays: String(data.get('receivingDays') ?? '').trim() || null,
          unitCost: rawCost ? Number(rawCost) : null,
        });
        await onChange();
      });
    }}>
    <div className="self-center grow text-sm font-medium min-w-52">
      {supplier.supplierCode} · {supplier.supplierName}
      {supplier.isPreferred ? <span className="ml-2 rounded-full bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">{labels.preferred}</span> : ''}
      {supplier.source === 'assumed' && save.state !== 'saved' ? ` · ${labels.assumed}` : ''}
    </div>
    <Field name={labels.lead}><input className={`${control} w-24`} type="number" name="days" min="1" max="3650"
      step="1" required disabled={!canEdit || save.state === 'busy'} defaultValue={supplier.leadTimeDays} /></Field>
    <Field name={labels.cutoffTime}><input className={`${control} w-24`} name="orderCutoffTime" maxLength={20}
      disabled={!canEdit || save.state === 'busy'} defaultValue={supplier.orderCutoffTime ?? ''} /></Field>
    <Field name={labels.receivingDays}><input className={`${control} w-32`} name="receivingDays" maxLength={60}
      disabled={!canEdit || save.state === 'busy'} defaultValue={supplier.receivingDays ?? ''} /></Field>
    <Field name={labels.unitCost}><input className={`${control} w-28`} type="number" name="unitCost" min="0" step="any"
      disabled={!canEdit || save.state === 'busy'} defaultValue={supplier.unitCost ?? ''} /></Field>
    {canEdit && <>
      <button className={button} disabled={save.state === 'busy'}>{labels.save}</button>
      {!supplier.isPreferred && (
        <button type="button" className={button} disabled={save.state === 'busy'}
          onClick={() => void save.run(async () => {
            await saveLeadTime(skuId, supplier.supplierId, { leadTimeDays: supplier.leadTimeDays, isPreferred: true });
            await onChange();
          })}>
          {labels.setPreferred}
        </button>
      )}
      <button type="button" className={danger} disabled={save.state === 'busy'}
        onClick={() => void save.run(async () => {
          await removeProductSupplier(skuId, supplier.supplierId);
          await onChange();
        })}>
        {labels.remove}
      </button>
      <SaveStatus state={save.state} errorCode={save.errorCode} />
    </>}
  </form>;
}

export function SuppliersPage(props: Props) {
  const { labels, lang } = useCatalog();
  const result = useResource(listSuppliers);
  const canEdit = editable(props.user);
  const addSave = useSave();
  const [sortBy, setSortBy] = useState<'avgLead' | 'avgCost' | 'products' | 'code'>('avgLead');
  const num = new Intl.NumberFormat(lang, { maximumFractionDigits: 2 });

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const rawLt = String(values.get('defaultLeadTimeDays') ?? '').trim();
    void addSave.run(async () => {
      await createSupplier({
        supplierCode: String(values.get('code') ?? '').trim(),
        supplierName: String(values.get('name') ?? '').trim(),
        contactName: String(values.get('contactName') ?? '').trim() || null,
        contactEmail: String(values.get('contactEmail') ?? '').trim() || null,
        phone: String(values.get('phone') ?? '').trim() || null,
        defaultLeadTimeDays: rawLt ? Number(rawLt) : null,
        isActive: values.get('active') === '1',
      });
      form.reset();
      result.retry();
    });
  }

  const compared = result.data ? [...result.data].sort((a, b) => {
    if (sortBy === 'avgLead') return (a.avgLeadTimeDays ?? a.defaultLeadTimeDays ?? 9999) - (b.avgLeadTimeDays ?? b.defaultLeadTimeDays ?? 9999);
    if (sortBy === 'avgCost') return (a.avgUnitCost ?? 1e12) - (b.avgUnitCost ?? 1e12);
    if (sortBy === 'products') return b.productCount - a.productCount;
    return a.supplierCode.localeCompare(b.supplierCode);
  }) : [];

  return <Screen {...props} title={labels.suppliers}>
    {result.data && result.data.length > 0 && (
      <Card>
        <div className="p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold text-slate-900">{labels.compareSuppliers}</h2>
            <Field name={labels.sortBy}>
              <select className={control} value={sortBy} onChange={(e) => setSortBy(e.target.value as typeof sortBy)}>
                <option value="avgLead">{labels.avgLeadTime}</option>
                <option value="avgCost">{labels.avgUnitCost}</option>
                <option value="products">SKU</option>
                <option value="code">{labels.supplierCode}</option>
              </select>
            </Field>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-100 text-left">
                <tr>
                  <th className="px-3 py-2 whitespace-nowrap">{labels.supplierCode}</th>
                  <th className="px-3 py-2 whitespace-nowrap">{labels.supplierName}</th>
                  <th className="px-3 py-2 whitespace-nowrap">{labels.defaultLeadTime}</th>
                  <th className="px-3 py-2 whitespace-nowrap">{labels.leadTimeRange}</th>
                  <th className="px-3 py-2 whitespace-nowrap">{labels.avgLeadTime}</th>
                  <th className="px-3 py-2 whitespace-nowrap">{labels.avgUnitCost}</th>
                  <th className="px-3 py-2 whitespace-nowrap">{labels.cutoffTime}</th>
                  <th className="px-3 py-2 whitespace-nowrap">{labels.receivingDays}</th>
                  <th className="px-3 py-2 whitespace-nowrap">SKU</th>
                </tr>
              </thead>
              <tbody>
                {compared.map((sup) => (
                  <tr key={sup.supplierId} className="border-t border-slate-100">
                    <td className="px-3 py-2 font-semibold">{sup.supplierCode}</td>
                    <td className="px-3 py-2">
                      <div>{sup.supplierName}</div>
                      {sup.missingLeadTime ? <span className="inline-block mt-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">{labels.missingLeadTime}</span> : null}
                    </td>
                    <td className="px-3 py-2 tabular-nums">{sup.defaultLeadTimeDays != null ? num.format(sup.defaultLeadTimeDays) : '—'}</td>
                    <td className="px-3 py-2 tabular-nums">
                      {sup.minLeadTimeDays != null && sup.maxLeadTimeDays != null
                        ? (sup.minLeadTimeDays === sup.maxLeadTimeDays ? num.format(sup.minLeadTimeDays) : `${num.format(sup.minLeadTimeDays)} – ${num.format(sup.maxLeadTimeDays)}`)
                        : '—'}
                    </td>
                    <td className="px-3 py-2 tabular-nums">{sup.avgLeadTimeDays != null ? num.format(sup.avgLeadTimeDays) : '—'}</td>
                    <td className="px-3 py-2 tabular-nums">{sup.avgUnitCost != null ? num.format(sup.avgUnitCost) : '—'}</td>
                    <td className="px-3 py-2">{sup.cutoffTimes || '—'}</td>
                    <td className="px-3 py-2">{sup.receivingDaysSummary || '—'}</td>
                    <td className="px-3 py-2 tabular-nums">{num.format(sup.productCount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Card>
    )}
    {canEdit && <Card>
      <form className="p-5 space-y-3" onSubmit={create}>
        <h2 className="font-semibold text-slate-900">{labels.addSupplier}</h2>
        <fieldset disabled={addSave.state === 'busy'} className="grid gap-3 md:grid-cols-3">
          <Field name={labels.supplierCode}><input className={control} name="code" maxLength={40} required /></Field>
          <Field name={labels.supplierName}><input className={control} name="name" maxLength={120} required /></Field>
          <Field name={labels.defaultLeadTime}><input className={control} name="defaultLeadTimeDays" type="number" min="1" max="3650" step="1" /></Field>
          <Field name={labels.status}><select className={control} name="active" defaultValue="1">
            <option value="1">{labels.active}</option><option value="0">{labels.inactive}</option>
          </select></Field>
          <Field name={labels.contactName}><input className={control} name="contactName" maxLength={120} /></Field>
          <Field name={labels.contactEmail}><input className={control} name="contactEmail" type="email" maxLength={120} /></Field>
          <Field name={labels.phone}><input className={control} name="phone" maxLength={40} /></Field>
        </fieldset>
        <div className="flex items-center gap-3">
          <button className={primary} disabled={addSave.state === 'busy'}>{labels.addSupplier}</button>
          <SaveStatus state={addSave.state} errorCode={addSave.errorCode} />
        </div>
      </form>
    </Card>}
    <Card>
      {!result.data ? <Loading {...result} /> : result.data.length ?
        result.data.map((supplier) => (
          <SupplierForm key={supplier.supplierId} supplier={supplier} canEdit={canEdit} onChanged={result.retry} />
        ))
        : <p className="p-5 text-slate-600">{labels.empty}</p>}
    </Card>
  </Screen>;
}

function SupplierForm({ supplier, canEdit, onChanged }: { supplier: Supplier; canEdit: boolean; onChanged: () => void }) {
  const { labels, lang } = useCatalog();
  const save = useSave();
  return <form className="p-5 space-y-3 border-b last:border-b-0"
    onSubmit={(event) => {
      event.preventDefault();
      const values = new FormData(event.currentTarget);
      const rawLt = String(values.get('defaultLeadTimeDays') ?? '').trim();
      void save.run(async () => {
        await saveSupplier(supplier.supplierId, {
          supplierName: String(values.get('name')),
          contactName: String(values.get('contactName') ?? '').trim() || null,
          contactEmail: String(values.get('contactEmail') ?? '').trim() || null,
          phone: String(values.get('phone') ?? '').trim() || null,
          defaultLeadTimeDays: rawLt ? Number(rawLt) : null,
          isActive: values.get('active') === '1',
        });
        onChanged();
      });
    }}>
    <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
      <span>{supplier.supplierCode} · SKU {new Intl.NumberFormat(lang).format(supplier.productCount)}</span>
      {supplier.avgLeadTimeDays != null && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">{labels.avgLeadTime}: {supplier.avgLeadTimeDays}d</span>}
      {supplier.missingLeadTime ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">{labels.missingLeadTime}</span> : null}
      {supplier.source === 'synthetic' ? <span className="text-slate-500">· {labels.synthetic}</span> : null}
    </div>
    <fieldset disabled={!canEdit || save.state === 'busy'} className="grid gap-3 md:grid-cols-3">
      <Field name={labels.supplierName}><input className={control} name="name" defaultValue={supplier.supplierName} maxLength={120} required /></Field>
      <Field name={labels.defaultLeadTime}><input className={control} name="defaultLeadTimeDays" type="number" min="1" max="3650" step="1" defaultValue={supplier.defaultLeadTimeDays ?? ''} /></Field>
      <Field name={labels.status}><select className={control} name="active" defaultValue={supplier.isActive}>
        <option value="1">{labels.active}</option><option value="0">{labels.inactive}</option></select></Field>
      <Field name={labels.contactName}><input className={control} name="contactName" defaultValue={supplier.contactName ?? ''} maxLength={120} /></Field>
      <Field name={labels.contactEmail}><input className={control} name="contactEmail" type="email" defaultValue={supplier.contactEmail ?? ''} maxLength={120} /></Field>
      <Field name={labels.phone}><input className={control} name="phone" defaultValue={supplier.phone ?? ''} maxLength={40} /></Field>
    </fieldset>
    {canEdit && <div className="flex flex-wrap items-center gap-3">
      <button className={primary} disabled={save.state === 'busy'}>{labels.save}</button>
      <button type="button" className={danger} disabled={save.state === 'busy'}
        onClick={() => void save.run(async () => { await deleteSupplier(supplier.supplierId); onChanged(); })}>
        {labels.remove}
      </button>
      <SaveStatus state={save.state} errorCode={save.errorCode} />
    </div>}
  </form>;
}

export function ImportsPage(props: Props) {
  const { labels, lang } = useCatalog();
  const result = useResource(getDemoStatus);
  const save = useSave();
  const [entity, setEntity] = useState<ImportEntity>('products');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState<CsvImportResult>();
  const [uploadError, setUploadError] = useState<{ message: string; errors: CsvImportRowError[] }>();

  const data = result.data;
  const allowWrite = canImport(props.user);
  const number = new Intl.NumberFormat(lang);
  const date = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeZone: 'UTC' });

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || uploading) return;
    setUploading(true);
    setUploadResult(undefined);
    setUploadError(undefined);
    try {
      const csvText = await file.text();
      const res = await uploadCsvImport(entity, file.name, csvText);
      setUploadResult(res);
      setFile(null);
      result.retry();
    } catch (err) {
      if (err instanceof ApiError) {
        const detail = err.details as { message?: string; errors?: CsvImportRowError[] } | undefined;
        setUploadError({
          message: detail?.message || err.message || labels.importError,
          errors: Array.isArray(detail?.errors) ? detail.errors : [],
        });
      } else {
        setUploadError({ message: labels.importError, errors: [] });
      }
    } finally {
      setUploading(false);
    }
  }

  return <Screen {...props} title={labels.imports}>
    {allowWrite && <Card>
      <form className="p-5 space-y-4" onSubmit={handleUpload}>
        <h2 className="font-semibold text-slate-900">{labels.uploadTitle}</h2>
        <fieldset disabled={uploading} className="flex flex-wrap items-end gap-4">
          <Field name={labels.uploadEntity}>
            <select className={control} value={entity} onChange={(e) => setEntity(e.target.value as ImportEntity)}>
              {importEntities.map((item) => (
                <option key={item} value={item}>{labels.entities[item]}</option>
              ))}
            </select>
          </Field>
          <Field name={labels.uploadFile}>
            <input className={control} type="file" accept=".csv,text/csv" required
              onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </Field>
          <button className={primary} disabled={!file || uploading}>
            {uploading ? labels.loading : labels.uploadAction}
          </button>
        </fieldset>
        {uploadResult && (
          <p role="status" className="text-sm text-emerald-700">
            {labels.uploadSuccess} {number.format(uploadResult.importedRows)} {labels.uploadRows} ({uploadResult.filename})
          </p>
        )}
        {uploadError && (
          <div role="alert" className="space-y-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            <p className="font-semibold">{labels.uploadFailed} {uploadError.message}</p>
            {uploadError.errors.length > 0 && (
              <ul className="list-disc pl-5 space-y-1 max-h-48 overflow-auto">
                {uploadError.errors.map((item, idx) => (
                  <li key={idx}>Row {item.row}: {item.message}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </form>
    </Card>}
    <Card>
      {!data ? <Loading {...result} /> : <div className="p-5 space-y-4">
        <p role="status" className="font-semibold">{data.importedAt ? labels.imported : labels.waiting}</p>
        {data.importedAt ? <>
          <dl className="grid gap-3 md:grid-cols-3">
            {[[labels.products, data.products], [labels.suppliers, data.suppliers], [labels.demand, data.demandRows],
              [labels.store, data.storeSnapshots], [labels.warehouse, data.warehouseSnapshots]].map(([label, value]) =>
              <div className="rounded-xl bg-slate-50 p-3" key={label}><dt className="text-sm">{label}</dt>
                <dd className="text-lg font-semibold">{number.format(Number(value))}</dd></div>)}
          </dl>
          {data.firstDate && data.lastDate && <p className="text-sm">{labels.period} · {date.format(new Date(data.firstDate))} – {date.format(new Date(data.lastDate))}</p>}
          <p className="text-sm">{labels.importedAt} · {new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(data.importedAt))}</p>
        </> : allowWrite && <button className={primary} disabled={save.state === 'busy'}
          onClick={() => void save.run(async () => { await importDemo(); result.retry(); })}>
          {save.state === 'busy' ? labels.loading : labels.importAction}</button>}
        {save.state === 'error' && <p role="alert" className="text-red-700">{labels.importError}</p>}
      </div>}
    </Card>
  </Screen>;
}
