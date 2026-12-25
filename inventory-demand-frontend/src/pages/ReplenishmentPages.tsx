import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { AppLayout } from '../components/AppLayout';
import { useLanguage } from '../i18n/LanguageContext';
import { CATALOG_TRANSLATIONS, REPLENISH_TRANSLATIONS } from '../i18n/translations';
import { ApiError, type Account } from '../types/api';
import { getProduct, listSuppliers, type Supplier, type SupplierLink } from '../services/catalogService';
import { managerRole, type LocationCode } from '../services/inventoryService';
import {
  cancelPurchaseOrder, createPurchaseOrder, decideTransfer, listPlanning, listPurchaseOrders, listTransfers,
  poStatuses, readTransfer, recalculate, receivePurchaseOrder, requestTransfer, risks, statuses,
  type Decision, type POStatus, type PlanningRow, type PurchaseOrder, type Risk, type Transfer, type TransferInput, type TransferStatus,
} from '../services/replenishmentService';

type Props = { user: Account; onLogout: () => void };
const card = 'rounded-2xl border border-slate-200 bg-white p-4 md:p-5';
const control = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';
const primary = 'rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';
const secondary = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold disabled:opacity-50';
const cell = 'px-3 py-2 text-left align-top';
const riskColor: Record<Risk,string> = { LOW:'bg-amber-100 text-amber-900',OVERSTOCK:'bg-violet-100 text-violet-900',
  NORMAL:'bg-emerald-100 text-emerald-900',UNAVAILABLE:'bg-slate-100 text-slate-700' };
const transferColor: Record<TransferStatus,string> = { PENDING:'bg-amber-100 text-amber-900',CONFIRMED:'bg-blue-100 text-blue-900',
  APPROVED:'bg-emerald-100 text-emerald-900',REJECTED:'bg-red-100 text-red-900' };

function useLabels() {
  const { lang } = useLanguage();
  return { nav:REPLENISH_TRANSLATIONS[lang], common:CATALOG_TRANSLATIONS[lang],
    number:new Intl.NumberFormat(lang,{maximumFractionDigits:2}),
    percent:new Intl.NumberFormat(lang,{style:'percent',maximumFractionDigits:2}),
    businessDate:new Intl.DateTimeFormat(lang,{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Ho_Chi_Minh'}),
    date:new Intl.DateTimeFormat(lang,{dateStyle:'short',timeZone:'UTC'}) };
}
type Labels = ReturnType<typeof useLabels>;

function errorText(error: unknown, labels: Labels, fallback = labels.common.error) {
  if (error instanceof ApiError) {
    if (error.code === 'INSUFFICIENT_STOCK') return labels.nav.insufficient;
    if (error.code === 'INVALID_STATUS') return labels.nav.invalidStatus;
    if (error.code === 'INACTIVE_SKU') return labels.common.inactive;
  }
  return fallback;
}

function Screen({ user,onLogout,title,children }: Props & { title:string;children:ReactNode }) {
  return <AppLayout user={user} onLogout={onLogout}><div className="space-y-5">
    <h1 className="text-2xl font-bold">{title}</h1>{children}
  </div></AppLayout>;
}

function Field({ label,children }: { label:string;children:ReactNode }) {
  return <label className="grid gap-1 text-sm font-medium">{label}{children}</label>;
}

function ErrorMessage({ children }: {children:ReactNode}) {
  return <p role="alert" className="text-sm text-red-700">{children}</p>;
}

function Table({ headings,children }: {headings:string[];children:ReactNode}) {
  return <div className="overflow-x-auto"><table className="w-full text-sm">
    <thead className="bg-slate-100"><tr>{headings.map((label,index) => <th key={index} scope="col"
      className={`${cell} whitespace-nowrap`}>{label}</th>)}</tr></thead><tbody>{children}</tbody>
  </table></div>;
}

function Pill({ label, color }: { label:string;color:string }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-1 text-xs font-semibold ${color}`}>{label}</span>;
}

function LoadMessage({ failed,onRetry }: {failed:boolean;onRetry:()=>void}) {
  const { common } = useLabels();
  return failed ? <div className="flex items-center gap-2"><ErrorMessage>{common.error}</ErrorMessage>
    <button type="button" className={secondary} onClick={onRetry}>{common.retry}</button></div>
    : <p role="status" className="text-sm text-slate-600">{common.loading}</p>;
}

function Pager({ page,total,size,onPage }: {page:number;total:number;size:number;onPage:(page:number)=>void}) {
  const { common,number } = useLabels();
  const count = Math.max(1,Math.ceil(total/size));
  return count > 1 ? <div className="flex items-center justify-end gap-3 text-sm">
    <button className={secondary} disabled={page===1} onClick={()=>onPage(page-1)}>{common.prev}</button>
    <span>{number.format(page)} / {number.format(count)}</span>
    <button className={secondary} disabled={page>=count} onClick={()=>onPage(page+1)}>{common.next}</button></div> : null;
}

export function PlanningPage(props: Props & { mode:'planning'|'risks' }) {
  const labels=useLabels();
  const {nav,common,number}=labels;
  const staff=props.user.role==='STORE_STAFF';
  const manager=props.user.role===managerRole;
  const riskView=props.mode==='risks';
  const [filter,setFilter]=useState<{q:string;risk:Risk|'';location:LocationCode|'';page:number}>({q:'',risk:riskView?'LOW':'',location:staff?'S01':'',page:1});
  const [data,setData]=useState<Awaited<ReturnType<typeof listPlanning>>>();
  const [failure,setFailure]=useState(false);
  const [revision,setRevision]=useState(0);
  const [detail,setDetail]=useState<PlanningRow>();
  const [busy,setBusy]=useState(false);
  const [actionError,setActionError]=useState('');

  useEffect(()=>{
    let live=true;
    setFailure(false); setData(undefined);
    listPlanning(filter.q,filter.risk,filter.page,filter.location).then(
      (value)=>{if(live)setData(value);},()=>{if(live)setFailure(true);},
    );
    return ()=>{live=false;};
  },[filter,revision]);

  function search(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    setDetail(undefined);setActionError('');
    setFilter({q:String(form.get('q')??''),risk:String(form.get('risk')??'') as Risk|'',location:staff?'S01':(String(form.get('location')??'') as LocationCode|''),page:1});
  }
  async function compute(row:PlanningRow) {
    if (busy) return;
    setBusy(true);setActionError('');
    try { setDetail(await recalculate(row.skuId, row.location));setRevision(value=>value+1); }
    catch(error) { setActionError(errorText(error,labels)); }
    finally { setBusy(false); }
  }
  const format=(value:number|null|undefined)=>value==null?'—':number.format(value);

  return <Screen {...props} title={riskView?nav.risks:nav.planning}>
    <form className={`${card} flex flex-wrap items-end gap-3`} onSubmit={search}>
      <Field label={common.search}><input className={control} type="search" name="q" maxLength={120}/></Field>
      {!staff && <Field label={nav.location}><select className={control} name="location" defaultValue={filter.location}>
        <option value="">{nav.allLocations}</option>
        <option value="S01">S01</option>
        <option value="W01">W01</option>
      </select></Field>}
      <Field label={nav.risk}><select className={control} name="risk" defaultValue={filter.risk}>
        <option value="">{nav.anyRisk}</option>
        {risks.map(risk=><option key={risk} value={risk}>{nav.modes[risk]}</option>)}
      </select></Field>
      <button className={primary}>{common.searchAction}</button>
    </form>
    {detail && <PlanningDetail row={detail} isManager={manager} onClose={()=>setDetail(undefined)} onOrderCreated={()=>setRevision(r=>r+1)}/>}
    {actionError && <ErrorMessage>{actionError}</ErrorMessage>}
    <section className={card}>
      {!data ? <LoadMessage failed={failure} onRetry={()=>setRevision(revision+1)}/> :
        !data.items.length ? <p className="text-sm text-slate-600">{nav.noPlan}</p> :
        <Table headings={[common.sku,nav.location,nav.position,nav.daysOfCover,nav.safety,nav.point,nav.risk,nav.suggestedOrder,common.details]}>
          {data.items.map(row=><tr key={`${row.skuId}-${row.location}`} className="border-t border-slate-100">
            <td className={cell}><div className="font-semibold">{row.skuCode}</div><div className="text-slate-600">{row.skuName}</div></td>
            <td className={cell}><span className="font-semibold">{row.location}</span></td>
            <td className={cell}>{format(row.inventoryPosition)}</td><td className={cell}>{format(row.daysOfCover)}</td><td className={cell}>{format(row.safetyStock)}</td>
            <td className={cell}>{format(row.reorderPoint)}</td>
            <td className={cell}><Pill label={nav.modes[row.risk]} color={riskColor[row.risk]}/></td>
            <td className={cell}>{row.warning?'—':format(row.suggestedQty)}</td>
            <td className={`${cell} space-y-2`}>
              <button type="button" className={secondary} disabled={busy} onClick={()=>{setDetail(row);setActionError('');}}>{common.details}</button>
              {!riskView && manager && <button type="button" className={`${secondary} ml-2`} disabled={busy}
                onClick={()=>void compute(row)}>{nav.recalculate}</button>}
              {staff && row.location==='S01' && row.suggestedQty>0 && <Link className="block font-semibold text-blue-700 underline"
                to="/replenishment/transfers/new" state={{ sku:row }}>{nav.newRequest}</Link>}
            </td>
          </tr>)}
        </Table>}
    </section>
    {data && <Pager page={filter.page} total={data.total} size={data.pageSize}
      onPage={page=>{setDetail(undefined);setFilter({...filter,page});}}/>}
  </Screen>;
}

function todayIsoVN() {
  return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

function PlanningDetail({row,isManager,onClose,onOrderCreated}:{
  row:PlanningRow; isManager:boolean; onClose:()=>void; onOrderCreated:()=>void;
}) {
  const {nav,common,number,percent,date}=useLabels();
  const [showOrder,setShowOrder]=useState(false);
  const [supOptions,setSupOptions]=useState<Array<{supplierId:number;supplierCode:string;supplierName:string;leadTimeDays?:number;isPreferred?:number}>>([]);
  const [supplierId,setSupplierId]=useState<number|''>('');
  const [qty,setQty]=useState<number>(Math.max(1, row.suggestedQty || 1));
  const [orderDate,setOrderDate]=useState<string>(todayIsoVN());
  const [note,setNote]=useState<string>('');
  const [ordering,setOrdering]=useState(false);
  const [orderErr,setOrderErr]=useState('');
  const [orderDone,setOrderDone]=useState<PurchaseOrder>();

  useEffect(()=>{
    setShowOrder(false); setOrderErr(''); setOrderDone(undefined);
    setQty(Math.max(1, row.suggestedQty || 1));
    setOrderDate(todayIsoVN()); setNote('');
  },[row.skuId, row.location]);

  useEffect(()=>{
    if (!showOrder || row.location !== 'W01') return;
    let live = true;
    Promise.all([getProduct(row.skuId), listSuppliers()]).then(([detail, all])=>{
      if (!live) return;
      const linked: SupplierLink[] = detail.suppliers.filter(s=>s.isActive);
      const allActive: Supplier[] = all.filter(s=>s.isActive);
      const linkedIds = new Set(linked.map(s=>s.supplierId));
      const combined = [
        ...linked.map(s=>({supplierId:s.supplierId,supplierCode:s.supplierCode,supplierName:s.supplierName,leadTimeDays:s.leadTimeDays,isPreferred:s.isPreferred})),
        ...allActive.filter(s=>!linkedIds.has(s.supplierId)).map(s=>({supplierId:s.supplierId,supplierCode:s.supplierCode,supplierName:s.supplierName,leadTimeDays:s.defaultLeadTimeDays ?? undefined,isPreferred:0})),
      ];
      setSupOptions(combined);
      const pref = combined.find(s=>s.isPreferred) ?? combined[0];
      if (pref) setSupplierId(pref.supplierId);
    }, ()=>{});
    return ()=>{ live = false; };
  },[showOrder, row.skuId, row.location]);

  async function submitOrder(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (ordering || !supplierId) return;
    setOrdering(true); setOrderErr('');
    try {
      const created = await createPurchaseOrder({
        skuId: row.skuId, supplierId: Number(supplierId), quantity: qty, orderDate, note: note.trim(),
      });
      setOrderDone(created); setShowOrder(false); onOrderCreated();
    } catch {
      setOrderErr(common.saveError);
    } finally { setOrdering(false); }
  }

  const format=(value:number|null|undefined)=>value==null?'—':number.format(value);
  const history=row.historyStart && row.historyEnd ? `${date.format(new Date(row.historyStart))} – ${date.format(new Date(row.historyEnd))}` : '—';
  const posLabel = `${nav.position} (${row.location})`;
  const sugLabel = row.location === 'W01' ? nav.suggestedReceipt : nav.suggested;
  const fields: [string,string][]=[
    [nav.history,history],[nav.historyDays,format(row.historyDays)],[nav.average,format(row.averageDemand)],
    [nav.deviation,format(row.demandStdDev)],[nav.lead,format(row.leadTimeDays)],
    [common.suppliers,row.supplierName?`${row.supplierName}${row.leadSource==='assumed'?` · ${common.assumed}`:''}`:'—'],
    [nav.available,format(row.storeAvailable)],[posLabel,format(row.inventoryPosition)],
    [nav.safety,format(row.safetyStock)],[nav.point,format(row.reorderPoint)],
    [nav.daysOfCover,format(row.daysOfCover)],
    [nav.pending,format(row.pendingQty)],[nav.need,format(row.netNeed)],[sugLabel,format(row.suggestedQty)],
    [nav.nextOrderDate,row.nextOrderDate?date.format(new Date(row.nextOrderDate)):'—'],
    [nav.nextReceivingDate,row.nextReceivingDate?date.format(new Date(row.nextReceivingDate)):'—'],
  ];
  if (row.warehouseAvailable!==undefined) {
    fields.push([nav.warehouse,format(row.warehouseAvailable)],
      ['Service Level',row.serviceLevel==null?'—':percent.format(row.serviceLevel/100)],['Z-score',format(row.zScore)]);
  }
  return <section className={`${card} space-y-3`}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold">{row.skuCode} · {row.skuName} · {row.location}</h2>
      <div className="flex flex-wrap gap-2">
        {isManager && row.location==='W01' && (
          <button type="button" className={primary} onClick={()=>{setShowOrder(v=>!v); setOrderDone(undefined);}}>
            {nav.orderToW01}
          </button>
        )}
        <button type="button" className={secondary} onClick={onClose}>{nav.cancel}</button>
      </div>
    </div>
    {orderDone && (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900 flex flex-wrap items-center justify-between gap-2">
        <span>{nav.orderCreated} (#{orderDone.poId} · {nav.expectedDate}: <strong>{date.format(new Date(orderDone.expectedDate))}</strong>)</span>
        <Link className="font-semibold text-blue-700 underline" to="/replenishment/transfers" state={{ tab: 'po' }}>{nav.viewOrders}</Link>
      </div>
    )}
    {showOrder && (
      <form className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 space-y-3" onSubmit={submitOrder}>
        <p className="text-sm font-semibold text-slate-900">{nav.orderToW01} · {row.skuCode}</p>
        <div className="flex flex-wrap gap-3">
          <Field label={common.suppliers}>
            <select className={control} value={supplierId} required disabled={ordering}
              onChange={(e)=>setSupplierId(e.target.value ? Number(e.target.value) : '')}>
              <option value="" disabled>{common.suppliers}</option>
              {supOptions.map(s=>(
                <option key={s.supplierId} value={s.supplierId}>
                  {s.supplierCode} · {s.supplierName}{s.leadTimeDays!=null?` (${s.leadTimeDays}d)`:''}{s.isPreferred?` (${common.preferred})`:''}
                </option>
              ))}
            </select>
          </Field>
          <Field label={nav.quantity}>
            <input type="number" min={1} max={1000000} className={`${control} w-28`} value={qty} required disabled={ordering}
              onChange={(e)=>setQty(Math.max(1, Number(e.target.value)||1))} />
          </Field>
          <Field label={nav.orderDate}>
            <input type="date" className={control} value={orderDate} required disabled={ordering}
              onChange={(e)=>setOrderDate(e.target.value)} />
          </Field>
          <Field label={nav.note}>
            <input type="text" className={`${control} w-56`} maxLength={300} value={note} disabled={ordering}
              onChange={(e)=>setNote(e.target.value)} />
          </Field>
        </div>
        <div className="flex items-center gap-2">
          <button className={primary} disabled={ordering || !supplierId}>{ordering ? common.loading : nav.createOrder}</button>
          <button type="button" className={secondary} onClick={()=>setShowOrder(false)}>{nav.cancel}</button>
          {orderErr && <ErrorMessage>{orderErr}</ErrorMessage>}
        </div>
      </form>
    )}
    {row.warning && <ErrorMessage>{nav.warnings[row.warning as keyof typeof nav.warnings] ?? common.error}</ErrorMessage>}
    <dl className="grid gap-2 md:grid-cols-3">{fields.map(([label,value])=>
      <div key={label} className="rounded-xl bg-slate-50 p-3"><dt className="text-xs text-slate-600">{label}</dt>
        <dd className="font-semibold">{value}</dd></div>)}</dl>
  </section>;
}

const poColor: Record<POStatus, string> = {
  ORDERED: 'bg-sky-100 text-sky-900',
  RECEIVED: 'bg-emerald-100 text-emerald-900',
  CANCELLED: 'bg-slate-100 text-slate-700',
};

export function TransfersPage(props:Props) {
  const {nav,common,number,date,businessDate}=useLabels();
  const location = useLocation();
  const canViewPO = props.user.role !== 'STORE_STAFF';
  const isManager = props.user.role === managerRole;
  const initialTab = canViewPO && (location.state as {tab?:string}|null)?.tab === 'po' ? 'po' : 'transfers';
  const [tab,setTab]=useState<'transfers'|'po'>(initialTab);

  // Transfers state
  const [filter,setFilter]=useState<{q:string;status:TransferStatus|'';page:number}>({q:'',status:'',page:1});
  const [data,setData]=useState<Awaited<ReturnType<typeof listTransfers>>>();
  const [failed,setFailed]=useState(false);
  const [rev,setRev]=useState(0);

  // Purchase Orders state
  const [poFilter,setPoFilter]=useState<{q:string;status:POStatus|'';page:number}>({q:'',status:'',page:1});
  const [poData,setPoData]=useState<Awaited<ReturnType<typeof listPurchaseOrders>>>();
  const [poFailed,setPoFailed]=useState(false);
  const [poRev,setPoRev]=useState(0);
  const [receivingPo,setReceivingPo]=useState<PurchaseOrder>();
  const [recDate,setRecDate]=useState(todayIsoVN());
  const [recNote,setRecNote]=useState('');
  const [poBusy,setPoBusy]=useState(false);
  const [poErr,setPoErr]=useState('');
  const [lateBanner,setLateBanner]=useState('');

  useEffect(()=>{
    let live=true;
    setData(undefined);setFailed(false);
    listTransfers(filter.q,filter.status,filter.page).then(
      value=>{if(live)setData(value);},()=>{if(live)setFailed(true);},
    );
    return ()=>{live=false;};
  },[filter,rev]);

  useEffect(()=>{
    if (!canViewPO) return;
    let live=true;
    setPoData(undefined);setPoFailed(false);
    listPurchaseOrders(poFilter.q,poFilter.status,poFilter.page).then(
      value=>{if(live)setPoData(value);},()=>{if(live)setPoFailed(true);},
    );
    return ()=>{live=false;};
  },[canViewPO,poFilter,poRev]);

  async function handleConfirmReceipt(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!receivingPo || poBusy) return;
    setPoBusy(true); setPoErr(''); setLateBanner('');
    try {
      const updated = await receivePurchaseOrder(receivingPo.poId, recDate, recNote.trim());
      if (updated.delayDays > 0) {
        setLateBanner(`${nav.lateReceiptWarning} ${updated.delayDays} ${nav.daysUnit} (${updated.skuCode} · ${updated.supplierName}).`);
      }
      setReceivingPo(undefined); setRecNote('');
      setPoRev(r=>r+1);
    } catch {
      setPoErr(common.saveError);
    } finally { setPoBusy(false); }
  }

  async function handleCancelPo(poId: number) {
    if (poBusy) return;
    setPoBusy(true); setPoErr('');
    try {
      await cancelPurchaseOrder(poId);
      setPoRev(r=>r+1);
    } catch { setPoErr(common.saveError); }
    finally { setPoBusy(false); }
  }

  return <Screen {...props} title={nav.transfers}>
    {canViewPO && (
      <div className="flex flex-wrap gap-2">
        <button type="button" className={tab==='transfers'?primary:secondary} onClick={()=>setTab('transfers')}>
          {nav.tabTransfers}
        </button>
        <button type="button" className={tab==='po'?primary:secondary} onClick={()=>setTab('po')}>
          {nav.tabPurchaseOrders}
          {poData && poData.overdueCount > 0 && (
            <span className="ml-2 inline-flex rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">
              {poData.overdueCount}
            </span>
          )}
        </button>
      </div>
    )}

    {tab==='transfers' ? <>
      <form className={`${card} flex flex-wrap items-end gap-3`} onSubmit={(event)=>{
        event.preventDefault();const form=new FormData(event.currentTarget);
        setFilter({q:String(form.get('q')??''),status:String(form.get('status')??'') as TransferStatus|'',page:1});
      }}>
        <Field label={common.search}><input className={control} name="q" type="search" maxLength={120}/></Field>
        <Field label={nav.status}><select name="status" className={control}><option value="">{nav.anyStatus}</option>
          {statuses.map(status=><option key={status} value={status}>{nav.statuses[status]}</option>)}</select></Field>
        <button className={secondary}>{common.searchAction}</button>
        {props.user.role==='STORE_STAFF' && <Link to="/replenishment/transfers/new" className={primary}>{nav.newRequest}</Link>}
      </form>
      <section className={card}>{!data?<LoadMessage failed={failed} onRetry={()=>setRev(rev+1)}/>:
        !data.items.length?<p>{nav.noRequests}</p>:
        <Table headings={[common.sku,nav.quantity,nav.direction,nav.requested,nav.requester,nav.status,common.details]}>
          {data.items.map(item=><tr key={item.transferId} className="border-t border-slate-100">
            <td className={cell}><span className="font-semibold">{item.skuCode}</span><div>{item.skuName}</div></td>
            <td className={cell}>{number.format(item.quantity)}</td><td className={cell}>W01 → S01</td>
            <td className={cell}>{businessDate.format(new Date(item.requestedAt))}</td><td className={cell}>{item.requestedBy}</td>
            <td className={cell}><Pill label={nav.statuses[item.status]} color={transferColor[item.status]}/></td>
            <td className={cell}><Link to={String(item.transferId)} className="font-semibold text-blue-700 underline"
              aria-label={`${common.details} · ${item.skuCode} · ${item.transferId}`}>{common.details} #{item.transferId}</Link></td>
          </tr>)}
        </Table>}</section>
      {data && <Pager page={filter.page} total={data.total} size={data.pageSize} onPage={page=>setFilter({...filter,page})}/>}
    </> : <>
      {poData && poData.overdueCount > 0 && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800">
          {nav.overdueBanner} ({poData.overdueCount})
        </div>
      )}
      {lateBanner && (
        <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm font-medium text-amber-900">
          {lateBanner}
        </div>
      )}
      <form className={`${card} flex flex-wrap items-end gap-3`} onSubmit={(event)=>{
        event.preventDefault(); const form=new FormData(event.currentTarget);
        setPoFilter({q:String(form.get('q')??''),status:String(form.get('status')??'') as POStatus|'',page:1});
      }}>
        <Field label={common.search}><input className={control} name="q" type="search" maxLength={120}/></Field>
        <Field label={nav.status}><select name="status" className={control}><option value="">{nav.anyStatus}</option>
          {poStatuses.map(s=><option key={s} value={s}>{nav.poStatuses[s]}</option>)}</select></Field>
        <button className={secondary}>{common.searchAction}</button>
      </form>
      {receivingPo && (
        <form className={`${card} border-blue-200 bg-blue-50/50 space-y-3`} onSubmit={handleConfirmReceipt}>
          <p className="text-sm font-semibold text-slate-900">
            {nav.confirmReceipt} · #{receivingPo.poId} · {receivingPo.skuCode} ({number.format(receivingPo.quantity)}) · {receivingPo.supplierName}
          </p>
          <p className="text-xs text-slate-600">
            {nav.expectedDate}: <strong>{date.format(new Date(receivingPo.expectedDate))}</strong> ({nav.lead}: {receivingPo.leadTimeDays})
          </p>
          <div className="flex flex-wrap gap-3">
            <Field label={nav.receivedDate}>
              <input type="date" className={control} value={recDate} required disabled={poBusy}
                onChange={(e)=>setRecDate(e.target.value)} />
            </Field>
            <Field label={nav.note}>
              <input type="text" className={`${control} w-64`} maxLength={300} value={recNote} disabled={poBusy}
                onChange={(e)=>setRecNote(e.target.value)} />
            </Field>
          </div>
          <div className="flex items-center gap-2">
            <button className={primary} disabled={poBusy}>{poBusy ? common.loading : nav.confirmReceipt}</button>
            <button type="button" className={secondary} onClick={()=>setReceivingPo(undefined)}>{nav.cancel}</button>
            {poErr && <ErrorMessage>{poErr}</ErrorMessage>}
          </div>
        </form>
      )}
      <section className={card}>{!poData?<LoadMessage failed={poFailed} onRetry={()=>setPoRev(r=>r+1)}/>:
        !poData.items.length?<p className="text-sm text-slate-600">{nav.noOrders}</p>:
        <Table headings={[common.sku,common.suppliers,nav.quantity,nav.orderDate,nav.expectedDate,nav.status,...(isManager?[common.details]:[])]}>
          {poData.items.map(po=><tr key={po.poId} className="border-t border-slate-100">
            <td className={cell}><span className="font-semibold">{po.skuCode}</span><div className="text-slate-600">{po.skuName}</div></td>
            <td className={cell}>{po.supplierCode} · {po.supplierName}</td>
            <td className={cell}>{number.format(po.quantity)}</td>
            <td className={cell}>{date.format(new Date(po.orderDate))}</td>
            <td className={cell}>
              <div>{date.format(new Date(po.expectedDate))}</div>
              <div className="text-xs text-slate-500">{po.leadTimeDays} {nav.daysUnit}</div>
            </td>
            <td className={`${cell} space-y-1`}>
              <div><Pill label={nav.poStatuses[po.status]} color={poColor[po.status]}/></div>
              {po.status==='ORDERED' && po.isOverdue && (
                <div><Pill label={`${nav.overdueBadge} ${po.overdueDays} ${nav.daysUnit}`} color="bg-red-100 text-red-900"/></div>
              )}
              {po.status==='RECEIVED' && po.delayDays > 0 && (
                <div><Pill label={`${nav.lateReceiptBadge} ${po.delayDays} ${nav.daysUnit}`} color="bg-amber-100 text-amber-900"/></div>
              )}
              {po.status==='RECEIVED' && po.receivedDate && (
                <div className="text-xs text-slate-500">{nav.receivedDate}: {date.format(new Date(po.receivedDate))}</div>
              )}
            </td>
            {isManager && <td className={`${cell} space-y-1`}>
              {po.status==='ORDERED' ? <div className="flex flex-wrap gap-2">
                <button type="button" className={primary} disabled={poBusy}
                  onClick={()=>{setReceivingPo(po); setRecDate(todayIsoVN()); setRecNote(''); setPoErr('');}}>
                  {nav.confirmReceipt}
                </button>
                <button type="button" className={secondary} disabled={poBusy} onClick={()=>void handleCancelPo(po.poId)}>
                  {nav.cancelOrder}
                </button>
              </div> : <span className="text-xs text-slate-400">—</span>}
            </td>}
          </tr>)}
        </Table>}</section>
      {poData && <Pager page={poFilter.page} total={poData.total} size={poData.pageSize} onPage={page=>setPoFilter({...poFilter,page})}/>}
    </>}
  </Screen>;
}

export function NewTransferPage(props:Props) {
  const labels=useLabels();
  const {nav,common,number}=labels;
  const navigate=useNavigate();
  const location=useLocation();
  const initial=(location.state as {sku?:PlanningRow}|null)?.sku;
  const [selected,setSelected]=useState(initial);
  const [quantity,setQuantity]=useState(initial?.suggestedQty||1);
  const [search,setSearch]=useState('');
  const [page,setPage]=useState(1);
  const [data,setData]=useState<Awaited<ReturnType<typeof listPlanning>>>();
  const [failed,setFailed]=useState(false);
  const [rev,setRev]=useState(0);
  const [busy,setBusy]=useState(false);
  const [failure,setFailure]=useState('');
  const request=useRef<{signature:string;id:string}>();

  useEffect(()=>{
    let live=true;
    const timer=window.setTimeout(()=>{
      setData(undefined);setFailed(false);
      listPlanning(search,'',page).then(
        value=>{if(live)setData(value);},()=>{if(live)setFailed(true);},
      );
    },150);
    return ()=>{live=false;window.clearTimeout(timer);};
  },[search,page,rev]);
  const items=data?.items??[];
  const options=selected && !items.some(row=>row.skuId===selected.skuId)?[selected,...items]:items;

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!selected) {setFailure(nav.selectSKU);return;}
    const note=String(new FormData(event.currentTarget).get('note')??'').trim();
    if (!note) {setFailure(nav.noteRequired);return;}
    const values:Omit<TransferInput,'requestId'>={skuId:selected.skuId,quantity,note};
    const signature=JSON.stringify(values);
    if(request.current?.signature!==signature) request.current={signature,id:window.crypto.randomUUID()};
    setBusy(true);setFailure('');
    try {
      const item=await requestTransfer({...values,requestId:request.current.id});
      navigate(`/replenishment/transfers/${item.transferId}`);
    } catch(error) {setFailure(errorText(error,labels,common.saveError));}
    finally {setBusy(false);}
  }
  return <Screen {...props} title={nav.newRequest}>
    <Link to="/replenishment/transfers" className={secondary}>← {nav.transfers}</Link>
    <form onSubmit={submit} className={`${card} space-y-3`}>
      <p className="font-semibold">W01 → S01</p>
      <fieldset disabled={busy} className="flex flex-wrap items-end gap-3">
        <Field label={common.search}><input className={control} type="search" maxLength={120} value={search}
          onChange={event=>{setSearch(event.target.value);setPage(1);}}/></Field>
        <Field label={common.sku}><select className={control} value={selected?.skuId??''}
          onChange={event=>{
            const row=options.find(item=>item.skuId===Number(event.target.value));
            setSelected(row);setQuantity(row?.suggestedQty||1);
          }}>
          <option value="">{nav.selectSKU}</option>
          {options.map(row=><option key={row.skuId} value={row.skuId}>{row.skuCode} · {row.skuName}</option>)}
        </select></Field>
        <Field label={nav.quantity}><input className={`${control} w-28`} type="number" min={1} max={1000000} step={1}
          required value={quantity||''} onChange={event=>setQuantity(Number(event.target.value))}/></Field>
        <Field label={nav.note}><input className={control} name="note" required maxLength={300}/></Field>
      </fieldset>
      {!data && <LoadMessage failed={failed} onRetry={()=>setRev(rev+1)}/>}
      {data && <Pager page={page} size={data.pageSize} total={data.total} onPage={setPage}/>}
      {selected && <p className="text-sm font-medium">{nav.suggested} · {number.format(selected.suggestedQty)}</p>}
      <button className={primary} disabled={busy || !selected}>{busy?common.loading:nav.request}</button>
      {failure && <ErrorMessage>{failure}</ErrorMessage>}
    </form>
  </Screen>;
}

export function TransferDetailPage(props:Props) {
  const labels=useLabels();
  const {nav,common,number,businessDate}=labels;
  const {id}=useParams();
  const [item,setItem]=useState<Transfer>();
  const [failed,setFailed]=useState(false);
  const [rev,setRev]=useState(0);
  const [busy,setBusy]=useState(false);
  const [rejecting,setRejecting]=useState(false);
  const [failure,setFailure]=useState('');
  useEffect(()=>{
    let live=true;
    setItem(undefined);setFailed(false);
    readTransfer(Number(id)).then(value=>{if(live)setItem(value);},()=>{if(live)setFailed(true);});
    return ()=>{live=false;};
  },[id,rev]);
  async function decide(action:Decision,reason?:string) {
    if (busy || !item) return;
    if(action==='REJECT' && !reason) {setFailure(nav.noteRequired);return;}
    setBusy(true);setFailure('');
    try {setItem(await decideTransfer(item.transferId,action,reason));setRejecting(false);}
    catch(error) {setFailure(errorText(error,labels,common.saveError));}
    finally {setBusy(false);}
  }
  const stamp=(actor:string|null,time:string|null)=>time?`${actor??'—'} · ${businessDate.format(new Date(time))}`:'—';
  const review=props.user.role===managerRole && (item?.status==='PENDING' || item?.status==='CONFIRMED');
  return <Screen {...props} title={item?`${nav.transfers} #${item.transferId}`:common.details}>
    <Link to="/replenishment/transfers" className={secondary}>← {nav.transfers}</Link>
    {!item?<section className={card}><LoadMessage failed={failed} onRetry={()=>setRev(rev+1)}/></section>:
      <section className={`${card} space-y-4`}>
        <div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold">{item.skuCode} · {item.skuName}</h2>
          <Pill label={nav.statuses[item.status]} color={transferColor[item.status]}/></div>
        <dl className="grid gap-3 md:grid-cols-2">
          {([[nav.direction,'W01 → S01'],[nav.quantity,number.format(item.quantity)],[nav.note,item.note],
            [nav.requester,stamp(item.requestedBy,item.requestedAt)],[nav.confirmed,stamp(item.confirmedBy,item.confirmedAt)],
            [nav.decided,stamp(item.decidedBy,item.decidedAt)],...(item.rejectionReason?[[nav.rejectReason,item.rejectionReason]]:[])]
          ).map(([label,value])=><div key={label} className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs text-slate-600">{label}</dt><dd className="break-words font-semibold">{value}</dd></div>)}
        </dl>
        {item.movementId && <Link className="font-semibold text-blue-700 underline" to="/inventory/transactions">{nav.posted}</Link>}
        {review && !rejecting && <div className="flex flex-wrap gap-2">
          {item.status==='PENDING' && <button disabled={busy} className={primary} onClick={()=>void decide('CONFIRM')}>{nav.confirm}</button>}
          {item.status==='CONFIRMED' && <button disabled={busy} className={primary} onClick={()=>void decide('APPROVE')}>{nav.approve}</button>}
          <button disabled={busy} className={secondary} onClick={()=>{setFailure('');setRejecting(true);}}>{nav.reject}</button>
          <button disabled={busy} className={secondary} onClick={()=>{setFailure('');setRev(rev+1);}}>{common.retry}</button>
        </div>}
        {review && rejecting && <form className="flex flex-wrap items-end gap-2" onSubmit={event=>{
          event.preventDefault();void decide('REJECT',String(new FormData(event.currentTarget).get('reason')??'').trim());
        }}>
          <Field label={nav.rejectReason}><input disabled={busy} className={control} required maxLength={300} name="reason"/></Field>
          <button disabled={busy} className={primary}>{nav.reject}</button>
          <button disabled={busy} type="button" className={secondary} onClick={()=>{setFailure('');setRejecting(false);}}>{nav.cancel}</button>
        </form>}
        {failure && <ErrorMessage>{failure}</ErrorMessage>}
      </section>}
  </Screen>;
}
