import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AppLayout } from '../components/AppLayout';
import { useLanguage } from '../i18n/LanguageContext';
import {
  CATALOG_TRANSLATIONS, FORECAST_TRANSLATIONS, INVENTORY_TRANSLATIONS, REPLENISH_TRANSLATIONS, WORKSPACE_TRANSLATIONS,
} from '../i18n/translations';
import { ApiError, type Account } from '../types/api';
import {
  createAccount, getAccounts, getAudit, getDashboard, getNotifications, getReport, markNotifications, noticesUpdated, reportKinds, updateAccount,
  type AccountPatch, type AuditKind, type Location, type ManagedAccount, type ReportInput, type ReportKind, type ReportResult,
} from '../services/workspaceService';

type Props={user:Account;onLogout:()=>void};
const card='rounded-2xl border border-slate-200 bg-white p-4 md:p-5';
const control='rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';
const primary='rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';
const secondary='rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold disabled:opacity-50';
const cell='px-3 py-2 text-left align-top';

function useLabels(){
  const {lang,t}=useLanguage();
  return {labels:WORKSPACE_TRANSLATIONS[lang],common:CATALOG_TRANSLATIONS[lang],inventory:INVENTORY_TRANSLATIONS[lang],
    replenishment:REPLENISH_TRANSLATIONS[lang],forecast:FORECAST_TRANSLATIONS[lang],t,
    number:new Intl.NumberFormat(lang,{maximumFractionDigits:3}),
    date:new Intl.DateTimeFormat(lang,{dateStyle:'short',timeZone:'UTC'}),
    timestamp:new Intl.DateTimeFormat(lang,{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Ho_Chi_Minh'})};
}
type Labels=ReturnType<typeof useLabels>;
function failureMessage(error:unknown,{labels,common}:Labels,fallback=common.error){
  if(!(error instanceof ApiError))return fallback;
  switch(error.code){
    case 'ACCOUNT_EXISTS':return labels.accountExists;
    case 'INVALID_ACCOUNT':return labels.invalidAccount;
    case 'LOCKOUT':return labels.lockout;
    case 'REPORT_RANGE':return labels.invalidRange;
    default:return fallback;
  }
}

function useResource<T>(load:()=>Promise<T>){
  const [state,setState]=useState<{data?:T;failed?:boolean}>({});
  const [rev,setRev]=useState(0);
  useEffect(()=>{
    let current=true;
    setState({});
    load().then(data=>{if(current)setState({data});},()=>{if(current)setState({failed:true});});
    return ()=>{current=false;};
  },[load,rev]);
  return {...state,retry:()=>setRev(value=>value+1)};
}

function Screen({user,onLogout,title,children}:Props&{title:string;children:ReactNode}){
  return <AppLayout user={user} onLogout={onLogout}><div className="space-y-5">
    <h1 className="text-2xl font-bold text-slate-900">{title}</h1>{children}
  </div></AppLayout>;
}

function Field({label,children}:{label:string;children:ReactNode}){
  return <label className="grid gap-1 text-sm font-medium">{label}{children}</label>;
}

function ErrorMessage({text}:{text:string}){
  return <p role="alert" className="text-sm text-red-700">{text}</p>;
}

function Loading({failed,retry}:{failed?:boolean;retry:()=>void}){
  const {common}=useLabels();
  return failed?<div className="flex items-center gap-2"><ErrorMessage text={common.error}/>
    <button type="button" className={secondary} onClick={retry}>{common.retry}</button></div>
    :<p role="status" className="text-sm text-slate-600">{common.loading}</p>;
}

function Table({headings,children}:{headings:string[];children:ReactNode}){
  return <div className="overflow-x-auto"><table className="w-full text-sm">
    <thead className="bg-slate-100"><tr>{headings.map((text)=><th key={text} scope="col" className={`${cell} whitespace-nowrap`}>{text}</th>)}</tr></thead>
    <tbody>{children}</tbody>
  </table></div>;
}

function Pager({page,total,size,onPage}:{page:number;total:number;size:number;onPage:(value:number)=>void}){
  const {common,number}=useLabels();
  const last=Math.max(1,Math.ceil(total/size));
  return last>1?<div className="flex items-center justify-end gap-3 text-sm">
    <button className={secondary} disabled={page===1} onClick={()=>onPage(page-1)}>{common.prev}</button>
    <span>{number.format(page)} / {number.format(last)}</span>
    <button className={secondary} disabled={page>=last} onClick={()=>onPage(page+1)}>{common.next}</button>
  </div>:null;
}

export function DashboardPage(props:Props){
  const {labels,inventory,replenishment,forecast,common,number,date}=useLabels();
  const data=useResource(getDashboard);
  const planner=props.user.role==='DEMAND_PLANNER';
  const owner=props.user.role==='STORE_OWNER';
  const showSales=planner||owner;
  return <Screen {...props} title={labels.dashboard}>
    <section className={card}>{!data.data?<Loading {...data}/>:<>
      {showSales && <p className="mb-3 text-sm text-slate-600">
        {data.data.firstSalesDate&&data.data.lastSalesDate
          ? `S01 · ${date.format(new Date(data.data.firstSalesDate))} – ${date.format(new Date(data.data.lastSalesDate))}`
          : labels.noDates}</p>}
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {data.data.metrics.map(metric=>{
          const tone=metric.key==='lowRiskSkus'&&metric.value>0?'border-amber-200 bg-amber-50/70':
            metric.key==='overstockSkus'&&metric.value>0?'border-violet-200 bg-violet-50/70':'border-slate-100 bg-slate-50';
          return <div key={metric.key} className={`rounded-xl border px-4 py-3 ${tone}`}>
            <dt className="text-sm font-medium text-slate-600">{labels.metrics[metric.key]}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{number.format(metric.value)}</dd>
          </div>;
        })}
      </dl>
    </>}</section>
    <section className={`${card} space-y-3`}>
      <h2 className="font-semibold">{labels.quick}</h2>
      <div className="flex flex-wrap gap-2">
        {planner?<><Link to="/forecast/demand" className={secondary}>{forecast.forecast}</Link>
          <Link to="/forecast/scenarios" className={secondary}>{forecast.scenarios}</Link></>:<>
          <Link to="/inventory/stock" className={secondary}>{inventory.stock}</Link>
          <Link to="/replenishment/risks" className={secondary}>{replenishment.risks}</Link>
          <Link to="/replenishment/transfers" className={secondary}>{replenishment.transfers}</Link></>}
        <Link to="/catalog/products" className={secondary}>{common.products}</Link>
        <Link to="/reports" className={secondary}>{labels.reports}</Link>
        {owner&&<Link to="/administration/accounts" className={secondary}>{labels.accounts}</Link>}
      </div>
    </section>
  </Screen>;
}

function downloadCSV(headers:string[],rows:(string|number)[][],kind:ReportKind){
  const encode=(value:string|number)=>{
    const text=String(value);
    const safe=typeof value==='string'&&/^[\s]*[=+\-@\t\r\n]/.test(text)?`'${text}`:text;
    return '"'+safe.replace(/"/g,'""')+'"';
  };
  const contents='\uFEFF'+[headers,...rows].map(row=>row.map(encode).join(',')).join('\r\n');
  const url=window.URL.createObjectURL(new Blob([contents],{type:'text/csv;charset=utf-8;'}));
  const anchor=document.createElement('a');
  anchor.href=url;anchor.download=`inventory-${kind.toLowerCase()}.csv`;
  document.body.append(anchor);anchor.click();anchor.remove();
  window.setTimeout(()=>window.URL.revokeObjectURL(url),1000);
}

function reportColumns(kind:ReportKind,{labels,common,inventory,replenishment}:Labels):[string,string][]{
  switch(kind){
    case 'SALES':return [['skuCode',common.sku],['skuName',common.name],['category',common.category],
      ['activeDays',labels.activeDays],['quantity',labels.units],['avgDailyQty',labels.avgDaily]];
    case 'STOCK':return [['location',inventory.location],['skuCode',common.sku],['skuName',common.name],
      ['onHandQty',inventory.onHand],['availableQty',inventory.available],['reservedQty',inventory.reserved],
      ['incomingQty',inventory.incoming],['safetyStock',replenishment.safety],['reorderPoint',replenishment.point],['risk',replenishment.risk]];
    case 'MOVEMENTS':return [['day',labels.day],['kind',inventory.kind],['skuCode',common.sku],['skuName',common.name],
      ['fromLocation',labels.fromLocation],['toLocation',labels.toLocation],['supplierName',labels.supplier],
      ['quantity',labels.units],['postedBy',labels.postedBy],['note',labels.note]];
    case 'TRANSFERS':return [['day',labels.day],['skuCode',common.sku],['skuName',common.name],
      ['quantity',labels.units],['status',replenishment.status],['requestedBy',labels.requestedBy],
      ['decidedBy',labels.decidedBy],['note',labels.note]];
  }
}

export function ReportsPage(props:Props){
  const l=useLabels();
  const {labels,common,inventory,replenishment,date,number}=l;
  const permitted=reportKinds(props.user.role);
  const [kind,setKind]=useState<ReportKind>(permitted[0]);
  const [result,setResult]=useState<{input:ReportInput;data:ReportResult}>();
  const [busy,setBusy]=useState(false);
  const [failure,setFailure]=useState('');
  const scoped=props.user.role==='STORE_STAFF';
  async function run(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy)return;
    const values=new FormData(event.currentTarget);
    const input:ReportInput={
      kind,
      location:kind==='SALES'?'S01':scoped?'S01':String(values.get('location')??'') as Location|'',
      start:String(values.get('start')??''),
      end:String(values.get('end')??''),
      q:String(values.get('q')??'').trim(),
      risk:kind==='STOCK'?String(values.get('risk')??''):'',
    };
    setBusy(true);setFailure('');setResult(undefined);
    try{setResult({input,data:await getReport(input)});}
    catch(error){setFailure(failureMessage(error,l));}
    finally{setBusy(false);}
  }
  const columns=result?reportColumns(result.input.kind,l):[];
  function value(key:string,raw:string|number|null|undefined,formatted:boolean){
    if(raw==null||raw==='')return formatted?'—':'';
    if(key==='status')return replenishment.statuses[raw as keyof typeof replenishment.statuses]??String(raw);
    if(key==='kind')return inventory.kinds[raw as keyof typeof inventory.kinds]??String(raw);
    if(key==='risk')return replenishment.modes[raw as keyof typeof replenishment.modes]??String(raw);
    if(!formatted)return raw;
    return key==='day'?date.format(new Date(String(raw))):typeof raw==='number'?number.format(raw):String(raw);
  }
  const totalQty=result?result.data.items.reduce((sum,row)=>sum+Number(result.input.kind==='STOCK'?row.availableQty??0:row.quantity??0),0):0;
  return <Screen {...props} title={labels.reports}>
    <form className={`${card} flex flex-wrap items-end gap-3`} onSubmit={run}>
      <Field label={labels.report}><select className={control} value={kind} disabled={busy}
        onChange={event=>{setKind(event.target.value as ReportKind);setResult(undefined);setFailure('');}}>
        {permitted.map(item=><option key={item} value={item}>{labels.reportKinds[item]}</option>)}</select></Field>
      <Field label={common.search}><input name="q" type="search" className={control} maxLength={120} disabled={busy}/></Field>
      {(kind==='STOCK'||kind==='MOVEMENTS')&&!scoped&&<Field label={inventory.location}>
        <select name="location" className={control} disabled={busy}><option value="">{inventory.allLocations}</option><option>S01</option><option>W01</option></select>
      </Field>}
      {kind==='STOCK'&&<Field label={replenishment.risk}>
        <select name="risk" className={control} disabled={busy}>
          <option value="">{replenishment.anyRisk}</option>
          {(['LOW','NORMAL','OVERSTOCK','UNAVAILABLE'] as const).map(r=><option key={r} value={r}>{replenishment.modes[r]}</option>)}
        </select>
      </Field>}
      {kind!=='STOCK'&&<><Field label={labels.from}><input name="start" type="date" className={control} disabled={busy}/></Field>
        <Field label={labels.to}><input name="end" type="date" className={control} disabled={busy}/></Field></>}
      <button className={primary} disabled={busy}>{busy?common.loading:labels.run}</button>
      {failure&&<ErrorMessage text={failure}/>}
    </form>
    {result&&<section className={`${card} space-y-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="font-semibold">{labels.reportKinds[result.input.kind]}</h2>
          {result.data.start&&result.data.end&&<p className="text-sm text-slate-500">
            {date.format(new Date(result.data.start))} – {date.format(new Date(result.data.end))}</p>}</div>
        {result.data.items.length>0&&<button className={secondary} onClick={()=>downloadCSV(columns.map(([,text])=>text),
          result.data.items.map(row=>columns.map(([key])=>value(key,row[key],false))),result.input.kind)}>{labels.export}</button>}
      </div>
      {result.data.items.length>0&&<dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-xl bg-slate-50 px-4 py-2.5"><dt className="text-xs text-slate-600">{labels.records}</dt>
          <dd className="text-lg font-semibold tabular-nums">{number.format(result.data.items.length)}</dd></div>
        <div className="rounded-xl bg-slate-50 px-4 py-2.5"><dt className="text-xs text-slate-600">{result.input.kind==='STOCK'?inventory.available:labels.totalUnits}</dt>
          <dd className="text-lg font-semibold tabular-nums">{number.format(totalQty)}</dd></div>
      </dl>}
      {result.data.items.length?<div className="max-h-[34rem] overflow-auto"><Table headings={columns.map(([,text])=>text)}>{result.data.items.map((row,index)=>
        <tr key={index} className="border-t border-slate-100">{columns.map(([key])=>
          <td key={key} className={cell}>{value(key,row[key],true)}</td>)}</tr>)}</Table></div>:<p className="text-sm">{common.empty}</p>}
    </section>}
  </Screen>;
}

export function NotificationsPage(props:Props){
  const l=useLabels();
  const {labels,common,number,timestamp}=l;
  const [unread,setUnread]=useState(false);
  const [page,setPage]=useState(1);
  const [busy,setBusy]=useState(false);
  const [failure,setFailure]=useState('');
  const load=useCallback(()=>getNotifications(page,unread),[page,unread]);
  const result=useResource(load);
  async function mark(key?:string){
    if(busy)return;
    setBusy(true);setFailure('');
    try{
      await markNotifications(key);
      if(unread) setPage(1);
      result.retry();
      window.dispatchEvent(new Event(noticesUpdated));
    }catch(error){setFailure(failureMessage(error,l,common.saveError));}
    finally{setBusy(false);}
  }
  return <Screen {...props} title={labels.notifications}>
    <div className="flex flex-wrap items-center gap-2">
      <button className={unread?secondary:primary} aria-pressed={!unread} onClick={()=>{setUnread(false);setPage(1);}}>{labels.all}</button>
      <button className={unread?primary:secondary} aria-pressed={unread}
        onClick={()=>{setUnread(true);setPage(1);}}>{labels.unread}{result.data?` · ${number.format(result.data.unread)}`:''}</button>
      <button className={secondary} disabled={busy||!result.data?.unread} onClick={()=>void mark()}>{labels.markAll}</button>
    </div>
    {failure&&<ErrorMessage text={failure}/>}
    <section className={card}>{!result.data?<Loading {...result}/>:!result.data.items.length?<p>{labels.emptyNotifications}</p>:
      <ul className="divide-y divide-slate-100">{result.data.items.map(item=>
        <li key={item.notificationKey} className={`flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-3 ${item.readAt?'':'bg-blue-50/60'}`}>
          <div><Link className="font-semibold text-blue-800 hover:underline"
            to={item.kind==='SCENARIO_SAVED'?`/forecast/scenarios/${item.transferId}`:`/replenishment/transfers/${item.transferId}`}>
            {labels.events[item.kind]} · {item.skuCode}</Link>
            <p className="text-xs text-slate-600">{timestamp.format(new Date(item.occurredAt))} · {item.readAt?labels.read:labels.unread}</p></div>
          {!item.readAt&&<button className={secondary} disabled={busy} onClick={()=>void mark(item.notificationKey)}>{labels.mark}</button>}
        </li>)}</ul>}
    </section>
    {result.data&&<Pager page={page} total={result.data.total} size={result.data.pageSize} onPage={setPage}/>}
  </Screen>;
}

export function AccountsPage(props:Props){
  const {labels,common,t}=useLabels();
  const [q,setQ]=useState('');
  const [page,setPage]=useState(1);
  const [editing,setEditing]=useState<ManagedAccount|'new'>();
  const [saved,setSaved]=useState(false);
  const load=useCallback(()=>getAccounts(q,page),[q,page]);
  const result=useResource(load);
  return <Screen {...props} title={labels.accounts}>
    <form className={`${card} flex flex-wrap items-end gap-2`} onSubmit={event=>{
      event.preventDefault();setQ(String(new FormData(event.currentTarget).get('q')??''));setPage(1);
    }}>
      <Field label={labels.username+' / '+labels.email}><input className={control} type="search" name="q" maxLength={120}/></Field>
      <button className={secondary}>{common.searchAction}</button>
      <button type="button" className={primary} onClick={()=>{setSaved(false);setEditing('new');}}>{labels.accountAdd}</button>
    </form>
    {editing&&<AccountForm key={editing==='new'?'new':editing.userId} item={editing==='new'?undefined:editing} user={props.user}
      cancel={()=>setEditing(undefined)} done={(signedOut)=>{
        setEditing(undefined);setSaved(true);
        if(signedOut)props.onLogout();else result.retry();
      }}/>}
    {saved&&<p role="status" className="text-sm text-emerald-700">{common.saved}</p>}
    <section className={card}>{!result.data?<Loading {...result}/>:!result.data.items.length?<p>{common.empty}</p>:
      <Table headings={[labels.username,labels.email,labels.role,common.status,labels.accountEdit]}>
        {result.data.items.map(account=><tr key={account.userId} className="border-t border-slate-100">
          <td className={cell}><span className="font-semibold">{account.username}</span>
            {account.userId===props.user.userId&&<div className="text-xs text-slate-600">{labels.ownAccount}</div>}</td>
          <td className={cell}>{account.email}</td><td className={cell}>{t.roleLabels[account.role].title}</td>
          <td className={cell}>{account.isActive?common.active:common.inactive}</td>
          <td className={cell}><button type="button" className={secondary} aria-label={`${labels.accountEdit} · ${account.username}`}
            onClick={()=>{setSaved(false);setEditing(account);}}>{labels.accountEdit}</button></td>
        </tr>)}
      </Table>}</section>
    {result.data&&<Pager page={page} total={result.data.total} size={result.data.pageSize} onPage={setPage}/>}
  </Screen>;
}

function AccountForm({item,user,cancel,done}:{item?:ManagedAccount;user:Account;cancel:()=>void;done:(signedOut:boolean)=>void}){
  const l=useLabels();
  const {labels,common,t,replenishment}=l;
  const [busy,setBusy]=useState(false);
  const [failure,setFailure]=useState('');
  const self=item?.userId===user.userId;
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy)return;
    const fields=new FormData(event.currentTarget);
    const password=String(fields.get('password')??'');
    const role=(self?item.role:String(fields.get('role'))) as Account['role'];
    setBusy(true);setFailure('');
    try{
      if(!item){
        await createAccount({username:String(fields.get('username')),email:String(fields.get('email')),role,password});
      }else{
        const patch:AccountPatch=self?{}:{role,isActive:fields.get('active')==='1'};
        if(password)patch.password=password;
        if(Object.keys(patch).length)await updateAccount(item.userId,patch);
      }
      done(Boolean(self&&password));
    }catch(error){setFailure(failureMessage(error,l,common.saveError));}
    finally{setBusy(false);}
  }
  return <form className={`${card} space-y-4`} onSubmit={submit} autoComplete="off">
    <h2 className="font-semibold">{item?`${labels.accountEdit} · ${item.username}`:labels.accountAdd}</h2>
    <fieldset className="flex flex-wrap gap-3" disabled={busy}>
      {!item&&<>
        <Field label={labels.username}><input className={control} name="username" required maxLength={64}
          pattern="[a-zA-Z0-9_.\\-]+" autoComplete="off"/></Field>
        <Field label={labels.email}><input className={control} name="email" type="email" required maxLength={254} autoComplete="off"/></Field>
      </>}
      <Field label={labels.role}><select className={control} name="role" disabled={self} defaultValue={item?.role??'STORE_STAFF'}>
        {Object.entries(t.roleLabels).map(([value,role])=><option key={value} value={value}>{role.title}</option>)}
      </select></Field>
      {item&&<Field label={common.status}><select className={control} name="active" disabled={self} defaultValue={item.isActive}>
        <option value="1">{common.active}</option><option value="0">{common.inactive}</option>
      </select></Field>}
      <Field label={item?labels.newPassword:labels.password}><input className={control} name="password" type="password"
        autoComplete="new-password" required={!item} minLength={12} maxLength={1024}/></Field>
    </fieldset>
    {failure&&<ErrorMessage text={failure}/>}
    <div className="flex gap-2"><button className={primary} disabled={busy}>{busy?common.loading:common.save}</button>
      <button type="button" className={secondary} disabled={busy} onClick={cancel}>{replenishment.cancel}</button></div>
  </form>;
}

export function AuditPage(props:Props){
  const {labels,common,t,number,timestamp}=useLabels();
  const [filter,setFilter]=useState<{q:string;kind:AuditKind|'';page:number}>({q:'',kind:'',page:1});
  const kinds:AuditKind[]=props.user.role==='STORE_OWNER'?['SETTINGS','ACCOUNT','MOVEMENT','TRANSFER']:['MOVEMENT','TRANSFER'];
  const load=useCallback(()=>getAudit(filter.q,filter.kind,filter.page),[filter]);
  const result=useResource(load);
  function format(raw:string|null){
    if(raw===null)return '—';
    try{
      const value:unknown=JSON.parse(raw);
      if(value==null)return '—';
      if(typeof value==='number')return number.format(value);
      if(typeof value==='boolean')return value?common.active:common.inactive;
      if(typeof value==='string'&&Object.prototype.hasOwnProperty.call(t.roleLabels,value))return t.roleLabels[value as Account['role']].title;
    }catch{/* Old entries may be plain text. */}
    return raw;
  }
  return <Screen {...props} title={labels.audit}>
    <form className={`${card} flex flex-wrap items-end gap-2`} onSubmit={event=>{
      event.preventDefault();const values=new FormData(event.currentTarget);
      setFilter({q:String(values.get('q')??''),kind:String(values.get('kind')??'') as AuditKind|'',page:1});
    }}>
      <Field label={labels.actor+' / '+labels.subject}><input name="q" type="search" className={control} maxLength={120}/></Field>
      <Field label={labels.group}><select name="kind" className={control}><option value="">{labels.all}</option>
        {kinds.map(kind=><option key={kind} value={kind}>{labels.auditKinds[kind]}</option>)}</select></Field>
      <button className={primary}>{common.searchAction}</button>
    </form>
    <section className={card}>{!result.data?<Loading {...result}/>:!result.data.items.length?<p>{common.empty}</p>:
      <Table headings={[labels.day,labels.group,labels.event,labels.actor,labels.subject,labels.old,labels.after]}>
        {result.data.items.map(item=><tr key={item.eventKey} className="border-t border-slate-100">
          <td className={cell}>{timestamp.format(new Date(item.occurredAt))}</td><td className={cell}>{labels.auditKinds[item.kind]}</td>
          <td className={cell}>{labels.actions[item.action as keyof typeof labels.actions]??labels.event}</td>
          <td className={cell}>{item.actor}</td><td className={cell}>{item.subject??'—'}</td>
          <td className={cell}>{format(item.oldValue)}</td><td className={cell}>{format(item.newValue)}</td>
        </tr>)}
      </Table>}</section>
    {result.data&&<Pager page={filter.page} total={result.data.total} size={result.data.pageSize}
      onPage={page=>setFilter({...filter,page})}/>}
  </Screen>;
}
