import { ApiError, type Account } from '../types/api';
import { getCurrentUser, MOCK_ACCOUNTS, realFetch, USE_MOCK } from './apiService';
import { getDemoStatus } from './catalogService';
import { listScenarios } from './forecastService';
import { listMovements, listStock } from './inventoryService';
import { listTransfers } from './replenishmentService';

export const noticesUpdated='idp-notifications-updated';
export type MetricKey='salesSkus'|'salesUnits'|'scenarios'|'stockS01'|'stockW01'|'inventorySkus'|'lowRiskSkus'|'overstockSkus'|'openTransfers'|'approvedTransfers';
export type Dashboard={metrics:{key:MetricKey;value:number}[];firstSalesDate:string|null;lastSalesDate:string|null};
export type ReportKind='SALES'|'STOCK'|'MOVEMENTS'|'TRANSFERS';
export type Location='S01'|'W01';
export type ReportInput={kind:ReportKind;location:Location|'';start:string;end:string;q?:string;risk?:string};
export type ReportResult={items:Record<string,string|number|null>[];start:string|null;end:string|null};
export type NoticeKind='TRANSFER_CREATED'|'TRANSFER_CONFIRMED'|'TRANSFER_APPROVED'|'TRANSFER_REJECTED'|'SCENARIO_SAVED';
export type Notice={notificationKey:string;transferId:number;skuCode:string;quantity:number;occurredAt:string;kind:NoticeKind;readAt:string|null};
export type Page<T>={items:T[];total:number;pageSize:number};
export type NoticePage=Page<Notice>&{unread:number};
export type ManagedAccount=Account&{isActive:number};
export type NewAccount={username:string;email:string;role:Account['role'];password:string};
export type AccountPatch={role?:Account['role'];isActive?:boolean;password?:string};
export type AuditKind='SETTINGS'|'ACCOUNT'|'MOVEMENT'|'TRANSFER';
export type AuditItem={eventKey:string;recordId:number;kind:AuditKind;occurredAt:string;actor:string;action:string;
  oldValue:string|null;newValue:string|null;subject:string|null};

export const reportKinds=(role:Account['role']):ReportKind[]=>role==='DEMAND_PLANNER'?['SALES']:
  role==='STORE_OWNER'?['SALES','STOCK','MOVEMENTS','TRANSFERS']:['STOCK','MOVEMENTS','TRANSFERS'];

const mockRead=new Map<string,string>();
const mockAudit:AuditItem[]=[];
const stockFilter={location:'' as const,q:'',page:1,kind:'' as const,start:'',end:''};
const localDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh',dateStyle:'short'});

function fail(status:number,code:string):never {throw new ApiError(status,code,'');}

async function mockAccess(roles?:Account['role'][]) {
  const user=await getCurrentUser();
  if(!user) fail(401,'AUTH_REQUIRED');
  if(roles && !roles.includes(user.role)) fail(403,'FORBIDDEN');
  return user;
}

function endpoint(path:string,params:Record<string,string|number|boolean|undefined>) {
  const query=new URLSearchParams();
  for(const [key,value] of Object.entries(params)) if(value!==undefined && value!=='' && value!==false) query.set(key,String(value));
  return `${path}?${query}`;
}

function json(body:object,method='POST'):RequestInit {
  return {method,body:JSON.stringify(body)};
}

function page<T>(rows:T[],current:number):Page<T> {
  return {items:rows.slice((current-1)*20,current*20),total:rows.length,pageSize:20};
}

function publicAccount(record:typeof MOCK_ACCOUNTS[number]):ManagedAccount {
  const {mockPassword:_ignored,isActive,...user}=record;
  return {...user,isActive:Number(isActive)};
}

export async function getDashboard():Promise<Dashboard> {
  if(!USE_MOCK) return realFetch('/workspace/dashboard');
  const user=await mockAccess();
  const metrics:Dashboard['metrics']=[];
  let firstSalesDate:string|null=null,lastSalesDate:string|null=null;
  if(reportKinds(user.role).includes('SALES')){
    const status=await getDemoStatus();
    firstSalesDate=status.firstDate;lastSalesDate=status.lastDate;
    metrics.push({key:'salesSkus',value:status.products},{key:'salesUnits',value:status.demandRows*4},
      {key:'scenarios',value:user.role==='DEMAND_PLANNER'?(await listScenarios(1)).total:0});
  }
  if(user.role!=='DEMAND_PLANNER'){
    const items=(await listStock(stockFilter)).items;
    const store=items.filter(row=>row.location==='S01');
    metrics.push({key:'stockS01',value:store.reduce((sum,row)=>sum+row.availableQty,0)},{key:'inventorySkus',value:store.length});
    if(user.role!=='STORE_STAFF')metrics.push({key:'stockW01',value:items.filter(row=>row.location==='W01').reduce((sum,row)=>sum+row.availableQty,0)});
    const [waiting,confirmed,approved]=await Promise.all([listTransfers('','PENDING',1),listTransfers('','CONFIRMED',1),listTransfers('','APPROVED',1)]);
    metrics.push({key:'openTransfers',value:waiting.total+confirmed.total},{key:'approvedTransfers',value:approved.total});
  }
  return {metrics,firstSalesDate,lastSalesDate};
}

export async function getReport(input:ReportInput):Promise<ReportResult> {
  if(!USE_MOCK) return realFetch(endpoint('/workspace/reports',input));
  const user=await mockAccess();
  if(!reportKinds(user.role).includes(input.kind)||(user.role==='STORE_STAFF'&&input.location==='W01')) fail(403,'FORBIDDEN');
  const items:ReportResult['items']=[];
  if(input.kind==='STOCK'){
    const stock=(await listStock({...stockFilter,location:input.location})).items;
    for(const code of ['S01','W01']){
      const rows=stock.filter(row=>row.location===code);
      if(rows.length)items.push({location:code,skus:rows.length,onHandQty:rows.reduce((sum,row)=>sum+row.onHandQty,0),
        availableQty:rows.reduce((sum,row)=>sum+row.availableQty,0),reservedQty:0,incomingQty:0});
    }
    return {items,start:null,end:null};
  }
  const day=localDay.format(new Date());
  const end=input.end||(input.kind==='SALES'?'2022-12-31':day);
  const start=input.start||end;
  if(start>end||(Date.parse(end)-Date.parse(start))/86400000>365)fail(422,'REPORT_RANGE');
  if(input.kind==='SALES'){
    if(input.location==='W01')fail(422,'REPORT_LOCATION');
    if((await getDemoStatus()).importedAt&&start<='2022-12-31'&&end>='2022-12-31')
      items.push({day:'2022-12-31',skus:1,quantity:4});
  } else {
    const source=input.kind==='MOVEMENTS'
      ? (await listMovements({...stockFilter,location:input.location})).items.map(row=>({day:localDay.format(new Date(row.postedAt)),kind:row.kind,quantity:row.quantity}))
      : (await listTransfers('','',1)).items.map(row=>({day:localDay.format(new Date(row.requestedAt)),status:row.status,quantity:row.quantity}));
    const groups=new Map<string,ReportResult['items'][number]>();
    for(const row of source){
      if(row.day<start||row.day>end)continue;
      const key=JSON.stringify([row.day,'kind' in row?row.kind:row.status]);
      const previous=groups.get(key);
      groups.set(key,{...row,records:Number(previous?.records??0)+1,quantity:Number(previous?.quantity??0)+row.quantity});
    }
    items.push(...groups.values());
  }
  return {items,start,end};
}

async function mockNotices(user:Account):Promise<Notice[]>{
  const result:Notice[]=[];
  function add(key:string,id:number,skuCode:string,quantity:number,occurredAt:string,kind:NoticeKind){
    result.push({notificationKey:key,transferId:id,skuCode,quantity,occurredAt,kind,readAt:mockRead.get(`${user.userId}:${key}`)??null});
  }
  if(user.role==='DEMAND_PLANNER'){
    for(const row of (await listScenarios(1)).items) add(`scenario:${row.scenarioId}`,row.scenarioId,row.skuCode,row.horizonDays,row.createdAt,'SCENARIO_SAVED');
  } else {
    for(const row of (await listTransfers('','',1)).items){
      const addTransfer=(key:string,time:string,kind:NoticeKind)=>add(`${key}:${row.transferId}`,row.transferId,row.skuCode,row.quantity,time,kind);
      if(user.role!=='STORE_STAFF')addTransfer('request',row.requestedAt,'TRANSFER_CREATED');
      if(row.confirmedAt)addTransfer('confirm',row.confirmedAt,'TRANSFER_CONFIRMED');
      if(row.decidedAt)addTransfer('decision',row.decidedAt,row.status==='APPROVED'?'TRANSFER_APPROVED':'TRANSFER_REJECTED');
    }
  }
  return result.sort((a,b)=>b.occurredAt.localeCompare(a.occurredAt));
}

export async function getNotifications(current:number,unread:boolean):Promise<NoticePage>{
  if(!USE_MOCK)return realFetch(endpoint('/workspace/notifications',{page:current,unread}));
  const rows=await mockNotices(await mockAccess());
  const fresh=rows.filter(row=>!row.readAt);
  return {...page(unread?fresh:rows,current),unread:fresh.length};
}

export async function markNotifications(notificationKey?:string){
  if(!USE_MOCK)return realFetch<void>('/workspace/notifications/read',json({notificationKey}));
  const user=await mockAccess();
  const rows=await mockNotices(user);
  if(notificationKey&&!rows.some(row=>row.notificationKey===notificationKey))fail(404,'NOT_FOUND');
  for(const row of rows)if(!row.readAt&&(!notificationKey||row.notificationKey===notificationKey)){
    mockRead.set(`${user.userId}:${row.notificationKey}`,new Date().toISOString());
  }
}

function logMock(actor:string,account:ManagedAccount,action:string,oldValue:unknown,newValue:unknown){
  mockAudit.unshift({eventKey:`change:${mockAudit.length+1}`,recordId:account.userId,kind:'ACCOUNT',occurredAt:new Date().toISOString(),
    actor,action,oldValue:JSON.stringify(oldValue),newValue:JSON.stringify(newValue),subject:account.username});
}

export async function getAccounts(q:string,current:number):Promise<Page<ManagedAccount>>{
  if(!USE_MOCK)return realFetch(endpoint('/administration/accounts',{q,page:current}));
  await mockAccess(['STORE_OWNER']);
  const query=q.trim().toLowerCase();
  return page(MOCK_ACCOUNTS.filter(user=>user.username.includes(query)||user.email.includes(query)).map(publicAccount),current);
}

export async function createAccount(input:NewAccount):Promise<ManagedAccount>{
  if(!USE_MOCK)return realFetch('/administration/accounts',json(input));
  const actor=await mockAccess(['STORE_OWNER']);
  const username=input.username.trim().toLowerCase(),email=input.email.trim().toLowerCase();
  if(!/^[a-z0-9_.-]{1,64}$/.test(username)||!/^\S+@\S+\.\S+$/.test(email))fail(422,'INVALID_ACCOUNT');
  if(MOCK_ACCOUNTS.some(user=>user.username===username||user.email===email))fail(409,'ACCOUNT_EXISTS');
  const record={userId:Math.max(...MOCK_ACCOUNTS.map(user=>user.userId))+1,username,email,role:input.role,isActive:true,mockPassword:input.password};
  MOCK_ACCOUNTS.push(record);
  const result=publicAccount(record);
  logMock(actor.username,result,'CREATED',null,input.role);
  return result;
}

export async function updateAccount(userId:number,input:AccountPatch):Promise<ManagedAccount>{
  if(!USE_MOCK)return realFetch(`/administration/accounts/${userId}`,json(input,'PATCH'));
  const actor=await mockAccess(['STORE_OWNER']);
  const user=MOCK_ACCOUNTS.find(candidate=>candidate.userId===userId);
  if(!user)fail(404,'NOT_FOUND');
  if(userId===actor.userId&&(input.isActive===false||(input.role&&input.role!=='STORE_OWNER')))fail(409,'LOCKOUT');
  const before=publicAccount(user);
  if(input.role&&input.role!==user.role){user.role=input.role;logMock(actor.username,before,'ROLE',before.role,input.role);}
  if(input.isActive!==undefined&&input.isActive!==user.isActive){
    user.isActive=input.isActive;logMock(actor.username,before,'ACTIVE',Boolean(before.isActive),input.isActive);
  }
  if(input.password){user.mockPassword=input.password;logMock(actor.username,before,'PASSWORD_RESET',null,null);}
  return publicAccount(user);
}

export async function getAudit(q:string,kind:AuditKind|'',current:number):Promise<Page<AuditItem>>{
  if(!USE_MOCK)return realFetch(endpoint('/administration/audit',{q,kind,page:current}));
  const user=await mockAccess(['STORE_OWNER','INVENTORY_AND_WAREHOUSE_MANAGER']);
  if(user.role!=='STORE_OWNER'&&(kind==='ACCOUNT'||kind==='SETTINGS'))fail(403,'FORBIDDEN');
  const rows:AuditItem[]=user.role==='STORE_OWNER'?[...mockAudit]:[];
  for(const movement of (await listMovements(stockFilter)).items){
    rows.push({eventKey:`movement:${movement.movementId}`,recordId:movement.movementId,kind:'MOVEMENT',occurredAt:movement.postedAt,
      actor:movement.postedBy,action:movement.kind,oldValue:null,newValue:String(movement.quantity),subject:movement.skuCode});
  }
  for(const transfer of (await listTransfers('','',1)).items){
    rows.push({eventKey:`transfer:${transfer.transferId}`,recordId:transfer.transferId,kind:'TRANSFER',
      occurredAt:transfer.decidedAt??transfer.confirmedAt??transfer.requestedAt,actor:transfer.decidedBy??transfer.confirmedBy??transfer.requestedBy,
      action:transfer.status==='PENDING'?'REQUESTED':transfer.status,oldValue:null,newValue:null,subject:transfer.skuCode});
  }
  const query=q.trim().toLowerCase();
  return page(rows.filter(row=>(!kind||row.kind===kind)&&(row.actor.toLowerCase().includes(query)||row.subject?.toLowerCase().includes(query)))
    .sort((a,b)=>b.occurredAt.localeCompare(a.occurredAt)),current);
}
