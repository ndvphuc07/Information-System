import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AppLayout } from '../components/AppLayout';
import { useLanguage } from '../i18n/LanguageContext';
import { CATALOG_TRANSLATIONS, INVENTORY_TRANSLATIONS } from '../i18n/translations';
import { ApiError, type Account } from '../types/api';
import { getProduct, listSuppliers, type Supplier, type SupplierLink } from '../services/catalogService';
import {
  canPostInventory, listMovements, listStock, postMovement,
  type InventoryFilter, type ManualKind, type Movement, type Stock,
} from '../services/inventoryService';

type Props = { user: Account; onLogout: () => void; mode: 'stock' | 'transactions' };
const emptyFilter: InventoryFilter = { location: '', q: '', page: 1, kind: '', start: '', end: '' };
const control = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';
const primary = 'rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';
const secondary = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold disabled:opacity-50';
const cell = 'px-3 py-3 text-left align-top';
const card = 'rounded-2xl border border-slate-200 bg-white';

function useLabels() {
  const { lang } = useLanguage();
  return { nav: INVENTORY_TRANSLATIONS[lang], common: CATALOG_TRANSLATIONS[lang], lang };
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="grid gap-1 text-sm font-medium">{label}{children}</label>;
}

type Data = { items: Stock[]; total: number; pageSize: number } |
  { items: Movement[]; total: number; pageSize: number };

export function InventoryPage({ user, onLogout, mode }: Props) {
  const { nav, common, lang } = useLabels();
  const storeOnly = user.role === 'STORE_STAFF';
  const canPost = canPostInventory(user.role);
  const [filter, setFilter] = useState<InventoryFilter>({ ...emptyFilter, location: storeOnly ? 'S01' : '' });
  const [draftLocation, setDraftLocation] = useState(filter.location);
  const [data, setData] = useState<Data>();
  const [failure, setFailure] = useState<'dates' | 'load'>();
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState<Stock>();
  const [posted, setPosted] = useState(false);

  useEffect(() => {
    let live = true;
    setData(undefined);
    setFailure(undefined);
    const load = mode === 'stock' ? listStock : listMovements;
    load(filter).then(
      (result) => { if (live) setData(result); },
      () => { if (live) setFailure('load'); },
    );
    return () => { live = false; };
  }, [filter, mode, revision]);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const start = String(fields.get('start') ?? '');
    const end = String(fields.get('end') ?? '');
    if (start && end && start > end) {
      setFailure('dates');
      return;
    }
    setEditing(undefined);
    setPosted(false);
    setFilter({ location: draftLocation, q: String(fields.get('q') ?? ''), page: 1, start, end,
      kind: String(fields.get('kind') ?? '') as InventoryFilter['kind'] });
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const number = new Intl.NumberFormat(lang);
  return <AppLayout user={user} onLogout={onLogout}>
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{mode === 'stock' ? nav.stock : nav.transactions}</h1>
        <Link className={secondary} to={mode === 'stock' ? '/inventory/transactions' : '/inventory/stock'}>
          {mode === 'stock' ? nav.transactions : nav.stock}
        </Link>
      </div>
      <form className={`${card} flex flex-wrap items-end gap-3 p-4`} onSubmit={apply}>
        <Field label={nav.location}>
          <select className={control} value={draftLocation} disabled={storeOnly}
            onChange={(event) => setDraftLocation(event.target.value as InventoryFilter['location'])}>
            {!storeOnly && <option value="">{nav.allLocations}</option>}<option>S01</option>
            {!storeOnly && <option>W01</option>}
          </select>
        </Field>
        <Field label={common.search}><input type="search" name="q" maxLength={120} className={control} /></Field>
        {mode === 'transactions' && <>
          <Field label={nav.kind}><select name="kind" className={control}>
            <option value="">{nav.allKinds}</option>
            {Object.entries(nav.kinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></Field>
          <Field label={nav.start}><input className={control} type="date" name="start" /></Field>
          <Field label={nav.end}><input className={control} type="date" name="end" /></Field>
        </>}
        <button className={primary}>{nav.apply}</button>
      </form>
      {failure === 'dates' && <p role="alert" className="text-sm text-red-700">{nav.invalidDates}</p>}
      {editing && <PostForm key={`${editing.location}-${editing.skuId}`} stock={editing} storeOnly={storeOnly}
        onClose={() => setEditing(undefined)} onSuccess={() => {
          setEditing(undefined);
          setPosted(true);
          setRevision((value) => value + 1);
        }} />}
      {posted && <p role="status" className="text-sm text-emerald-700">{common.saved}</p>}
      <section className={`${card} overflow-x-auto`}>
        {failure === 'load' ? <p role="alert" className="p-4 text-sm text-red-700">{common.error}{' '}
          <button className={secondary} onClick={() => setRevision((value) => value + 1)}>{common.retry}</button></p>
          : !data ? <p role="status" className="p-4 text-sm text-slate-600">{common.loading}</p>
          : data.items.length === 0 ? <p className="p-4 text-sm text-slate-600">{mode === 'stock' ? nav.noStock : nav.noMovements}</p>
          : mode === 'stock' ? <StockTable rows={data.items as Stock[]} storeOnly={storeOnly} onPost={canPost ? (item) => {
              setPosted(false); setEditing(item);
            } : undefined} /> : <MovementTable rows={data.items as Movement[]} />}
      </section>
      {data && pages > 1 && <div className="flex items-center justify-end gap-3 text-sm">
        <button className={secondary} disabled={filter.page === 1} onClick={() => setFilter({ ...filter, page: filter.page - 1 })}>{common.prev}</button>
        <span>{number.format(filter.page)} / {number.format(pages)}</span>
        <button className={secondary} disabled={filter.page >= pages} onClick={() => setFilter({ ...filter, page: filter.page + 1 })}>{common.next}</button>
      </div>}
    </div>
  </AppLayout>;
}

function Table({ headings, children }: { headings: string[]; children: ReactNode }) {
  return <table className="w-full text-sm"><thead className="bg-slate-100"><tr>
    {headings.map((heading, index) => <th scope="col" key={index} className={`${cell} whitespace-nowrap`}>{heading}</th>)}
  </tr></thead><tbody>{children}</tbody></table>;
}

function StockTable({ rows, storeOnly, onPost }: { rows: Stock[]; storeOnly: boolean; onPost?: (item: Stock) => void }) {
  const { nav, common, lang } = useLabels();
  const number = new Intl.NumberFormat(lang);
  const date = new Intl.DateTimeFormat(lang, { dateStyle: 'short', timeZone: 'UTC' });
  const actionLabel = storeOnly ? nav.kinds.ISSUE : nav.record;
  return <Table headings={[common.sku, nav.location, nav.onHand, nav.available, nav.reserved, nav.incoming,
    nav.opening, ...(onPost ? [actionLabel] : [])]}>
    {rows.map((item) => <tr key={`${item.skuId}-${item.location}`} className="border-t border-slate-100">
      <td className={cell}><Link to={`/catalog/products/${item.skuId}`} className="font-semibold text-blue-700">{item.skuCode}</Link>
        <div className="text-slate-600">{item.skuName}</div></td>
      <td className={cell}>{item.location}</td><td className={cell}>{number.format(item.onHandQty)}</td>
      <td className={`${cell} font-semibold`}>{number.format(item.availableQty)}</td>
      <td className={cell}>{number.format(item.reservedQty)}</td><td className={cell}>{number.format(item.incomingQty)}</td>
      <td className={cell}>{date.format(new Date(item.snapshotDate))}</td>
      {onPost && <td className={cell}>{item.isActive ?
        <button className={secondary} onClick={() => onPost(item)}>{actionLabel}</button> : common.inactive}</td>}
    </tr>)}
  </Table>;
}

function MovementTable({ rows }: { rows: Movement[] }) {
  const { common, nav, lang } = useLabels();
  const date = new Intl.DateTimeFormat(lang, { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });
  const number = new Intl.NumberFormat(lang);
  return <Table headings={[nav.postedAt, common.sku, nav.kind, nav.from, nav.to, nav.supplier, nav.quantity, nav.by, nav.note]}>
    {rows.map((item) => <tr key={item.movementId} className="border-t border-slate-100">
      <td className={cell}>{date.format(new Date(item.postedAt))}</td>
      <td className={cell}>{item.skuCode}<div className="text-slate-600">{item.skuName}</div></td>
      <td className={cell}>{nav.kinds[item.kind]}</td><td className={cell}>{item.fromLocation ?? '—'}</td>
      <td className={cell}>{item.toLocation ?? '—'}</td>
      <td className={cell}>{item.supplierCode ? `${item.supplierCode} · ${item.supplierName}` : '—'}</td>
      <td className={cell}>{number.format(item.quantity)}</td>
      <td className={cell}>{item.postedBy}</td><td className={`${cell} min-w-36 break-words`}>{item.note}</td>
    </tr>)}
  </Table>;
}

function PostForm({ stock, storeOnly, onClose, onSuccess }: {
  stock: Stock; storeOnly: boolean; onClose: () => void; onSuccess: () => void;
}) {
  const { nav, common, lang } = useLabels();
  const canReceipt = !storeOnly && stock.location === 'W01';
  const [kind, setKind] = useState<ManualKind>(canReceipt ? 'RECEIPT' : 'ISSUE');
  const [direction, setDirection] = useState<'IN' | 'OUT'>('IN');
  const [supplierOptions, setSupplierOptions] = useState<Array<{ supplierId: number; supplierCode: string; supplierName: string; isPreferred?: number }>>([]);
  const [supplierId, setSupplierId] = useState<number | ''>('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const attempt = useRef<{ fingerprint: string; id: string }>();
  const number = new Intl.NumberFormat(lang);
  const needsSupplier = !storeOnly && stock.location === 'W01' && kind === 'RECEIPT';

  useEffect(() => {
    if (storeOnly || stock.location !== 'W01') return;
    let live = true;
    Promise.all([getProduct(stock.skuId), listSuppliers()]).then(
      ([detail, all]) => {
        if (!live) return;
        const linkedActive: SupplierLink[] = detail.suppliers.filter((s) => s.isActive);
        const allActive: Supplier[] = all.filter((s) => s.isActive);
        const linkedIds = new Set(linkedActive.map((s) => s.supplierId));
        const combined = [
          ...linkedActive.map((s) => ({ supplierId: s.supplierId, supplierCode: s.supplierCode, supplierName: s.supplierName, isPreferred: s.isPreferred })),
          ...allActive.filter((s) => !linkedIds.has(s.supplierId)).map((s) => ({ supplierId: s.supplierId, supplierCode: s.supplierCode, supplierName: s.supplierName, isPreferred: 0 })),
        ];
        setSupplierOptions(combined);
        const preferred = combined.find((s) => s.isPreferred) ?? combined[0];
        if (preferred) setSupplierId(preferred.supplierId);
      },
      () => {},
    );
    return () => { live = false; };
  }, [stock.skuId, stock.location, storeOnly]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const note = String(fields.get('note') ?? '').trim();
    if (!note) { setFailure(nav.noteRequired); return; }
    if (needsSupplier && !supplierId) { setFailure(nav.supplierRequired); return; }
    const values = {
      kind,
      ...(kind === 'ADJUSTMENT' ? { direction } : {}),
      skuId: stock.skuId,
      location: stock.location,
      quantity: Number(fields.get('quantity')),
      note,
      supplierId: needsSupplier ? Number(supplierId) : null,
    };
    const fingerprint = JSON.stringify(values);
    if (attempt.current?.fingerprint !== fingerprint) attempt.current = { fingerprint, id: window.crypto.randomUUID() };

    setFailure('');
    setBusy(true);
    try {
      await postMovement({ ...values, requestId: attempt.current.id });
      onSuccess();
    } catch (error) {
      const code = error instanceof ApiError ? error.code : '';
      setFailure(
        code === 'INSUFFICIENT_STOCK' ? nav.insufficient :
        code === 'INACTIVE_SKU' ? nav.inactive :
        code === 'SUPPLIER_REQUIRED' ? nav.supplierRequired :
        common.saveError
      );
      setBusy(false);
    }
  }

  return <form className={`${card} space-y-3 p-4`} onSubmit={submit}>
    <h2 className="font-semibold">{nav.record} · {stock.skuCode} · {stock.location}</h2>
    <fieldset className="flex flex-wrap gap-3" disabled={busy}>
      <Field label={nav.kind}>
        <select value={kind} className={control}
          onChange={(event) => setKind(event.target.value as ManualKind)}>
          {canReceipt && <option value="RECEIPT">{nav.kinds.RECEIPT}</option>}
          <option value="ISSUE">{nav.kinds.ISSUE}</option>
          <option value="ADJUSTMENT">{nav.kinds.ADJUSTMENT}</option>
        </select>
      </Field>
      {kind === 'ADJUSTMENT' && (
        <Field label={nav.adjustDirection}>
          <select value={direction} className={control}
            onChange={(event) => setDirection(event.target.value as 'IN' | 'OUT')}>
            <option value="IN">{nav.adjustIn}</option>
            <option value="OUT">{nav.adjustOut}</option>
          </select>
        </Field>
      )}
      {needsSupplier && (
        <Field label={nav.supplier}>
          <select className={control} value={supplierId} required
            onChange={(event) => setSupplierId(event.target.value ? Number(event.target.value) : '')}>
            <option value="" disabled>{nav.selectSupplier}</option>
            {supplierOptions.map((sup) => (
              <option key={sup.supplierId} value={sup.supplierId}>
                {sup.supplierCode} · {sup.supplierName}{sup.isPreferred ? ` (${common.preferred})` : ''}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label={nav.quantity}><input className={`${control} w-28`} name="quantity" type="number"
        min={1} max={1000000} step={1} required /></Field>
      <Field label={nav.note}><input name="note" className={`${control} w-72`} required maxLength={300} /></Field>
    </fieldset>
    {kind === 'ISSUE' && <p className="text-sm text-slate-600">{nav.available} · {number.format(stock.availableQty)}</p>}
    {failure && <p role="alert" className="text-sm text-red-700">{failure}</p>}
    <div className="flex gap-2"><button disabled={busy} className={primary}>{busy ? common.loading : common.save}</button>
      <button disabled={busy} type="button" className={secondary} onClick={onClose}>{nav.cancel}</button></div>
  </form>;
}
