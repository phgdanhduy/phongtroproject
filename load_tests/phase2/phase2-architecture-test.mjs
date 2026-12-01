// VNU Living, commit 127df76. Run from the local test repository root.
// Node >= 18. No dependencies. Only targets localhost:5000.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
const root = process.cwd();
const require = createRequire(import.meta.url);
const base = 'http://localhost:5000/api';
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const output = path.resolve(root, '..', 'phase2-test-results', stamp);
const rows = [];
const runId = 'ARCH_TEST_' + randomUUID();
const expectedCommit = '127df76';
const commit = execFileSync('git', ['rev-parse', 'HEAD'], {cwd:root, encoding:'utf8'}).trim();
if (!commit.startsWith(expectedCommit) || !fs.existsSync(path.join(root,'backend/src/utils/debtSimplifier.js'))) {
  throw new Error('Run from phongtroproject-phase2-test at commit 127df76; no requests sent.');
}
fs.mkdirSync(output, {recursive:true});
const report = { commit, startedAt:new Date().toISOString(), base, runId, tests:rows };
function save() {
  report.updatedAt = new Date().toISOString();
  report.summary = Object.fromEntries(['PASS','FAIL','BLOCKED'].map(s=>[s,rows.filter(r=>r.status===s).length]));
  fs.writeFileSync(path.join(output,'results.json'),JSON.stringify(report,null,2));
  const q = x => '"'+String(x).replaceAll('"','""')+'"';
  fs.writeFileSync(path.join(output,'results.csv'),'id,status,expected,observed\n'+rows.map(r=>[r.id,r.status,r.expected,JSON.stringify(r.observed)].map(q).join(',')).join('\n')+'\n');
}
function record(id, ok, expected, observed) {
  const status = ok===null?'BLOCKED':ok?'PASS':'FAIL';
  rows.push({id,status,expected,observed});
  console.log(`${status} ${id}: ${JSON.stringify(observed)}`);
  save();
}
async function api(endpoint, {method='GET',token,body}={}) {
  const start = performance.now();
  const res = await fetch(base+endpoint,{method,headers:{'Accept':'application/json',...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000),cache:'no-store',redirect:'error'});
  const text = await res.text(); let json;
  try {json=JSON.parse(text);} catch {json={};}
  return {status:res.status,json,ms:Math.round((performance.now()-start)*100)/100,limit:res.headers.get('ratelimit-limit'),remaining:res.headers.get('ratelimit-remaining'),retryAfter:res.headers.get('retry-after')};
}
const valid = (r,code=200)=>r.status===code && r.json.success===true;
const requireOk = (r, label, code=200) => {if (!valid(r,code)) throw new Error(`${label}: HTTP ${r.status}, ${r.json.error||'unexpected response'}`); return r.json.data;};
const evidence = r=>({status:r.status,success:r.json.success,error:r.json.error,limit:r.limit,remaining:r.remaining,retryAfter:r.retryAfter,ms:r.ms});
function rateOk(arr,limit,n) {
  return arr.length===n && arr.every((r,i)=>i<limit?valid(r)&&Number(r.limit)===limit&&Number(r.remaining)===limit-i-1:r.status===429&&Number(r.retryAfter)>0&&r.remaining==='0');
}
const counts = arr=>arr.reduce((a,r)=>(a[r.status]=(a[r.status]||0)+1,a),{});
const snap = d=>({total:Number(d.totalRoomExpense),members:d.memberBalances.map(x=>({id:Number(x.userId),paid:Number(x.totalPaid),owed:Number(x.totalOwed),net:Number(x.netBalance)})).sort((a,b)=>a.id-b.id),transfers:d.settlementTransactions.map(x=>({from:Number(x.fromUserId),to:Number(x.toUserId),amount:Number(x.amount)})).sort((a,b)=>a.from-b.from||a.to-b.to||a.amount-b.amount)});
const same = (a,b)=>JSON.stringify(a)===JSON.stringify(b);
function expectedMembers(baseline, payerId, amount) {
  const n=baseline.members.length;
  if(amount%n) throw Error('Test amount must divide evenly');
  return baseline.members.map(m=>({...m,paid:m.paid+(m.id===payerId?amount:0),owed:m.owed+amount/n,net:m.net+(m.id===payerId?amount:0)-amount/n}));
}
function checkDelta(d,b,payer,amount){const s=snap(d);return s.total===b.total+amount&&same(s.members,expectedMembers(b,payer,amount));}
async function main(){
  const health=await api('/health'); requireOk(health,'Health');
  console.log(`Commit: ${commit}\nOutput: ${output}\nTesting only local API. Keep browser closed during test.`);
  // Login limits share the local IP. First two successful requests also supply tokens.
  const login=[];
  for(let i=0;i<12;i++) login.push(await api('/auth/login',{method:'POST',body:{email:`student${i===1?2:1}@vnu.edu.vn`,password:'Password123@'}}));
  record('RL01-login',rateOk(login,10,12)&&login.slice(10).every(r=>r.json.error==='AUTH_RATE_LIMIT_EXCEEDED'),'10 HTTP 200, then 2 HTTP 429; limit 10/min, Retry-After present',{counts:counts(login),requests:login.map(evidence)});
  const a=login[0].json.data, b=login[1].json.data;
  if(!a?.token||!b?.token) {record('API-prerequisite',null,'Both seed users authenticate','Tokens unavailable; restart backend and rerun.');return;}
  const token=a.token;
  const matching=[];
  for(let i=0;i<45;i++) matching.push(await api('/roommates',{token}));
  record('RL02-matching',rateOk(matching,40,45)&&matching.slice(40).every(r=>r.json.error==='MATCHING_RATE_LIMIT_EXCEEDED'),'40 HTTP 200, then 5 HTTP 429; limit 40/min, Retry-After present',{counts:counts(matching),requests:matching.map(evidence)});
  // Standalone algorithm test: actual module from the checked-out commit, synthetic inputs.
  const {simplifyDebtsWithVietQR}=require(path.join(root,'backend/src/utils/debtSimplifier.js'));
  const fixture=[{userId:101,fullName:'Test A',netBalance:150000,bankBin:'970422',bankAccount:'0000000000'},{userId:102,fullName:'Test B',netBalance:0},{userId:103,fullName:'Test C',netBalance:-150000}];
  const tx=simplifyDebtsWithVietQR(fixture,'Test room');
  const txOk=tx.length===1&&tx[0].fromUser.userId===103&&tx[0].toUser.userId===101&&tx[0].amount===150000;
  record('DEBT01-synthetic',txOk,'3 members, 4 per-invoice transfers become 1: C -> A 150000',{members:fixture.map(x=>({id:x.userId,net:x.netBalance})),before:4,after:tx.length,transfers:tx.map(t=>({from:t.fromUser.userId,to:t.toUser.userId,amount:t.amount}))});
  let qrOk=false;
  try {const u=new URL(tx[0].vietQrUrl);qrOk=u.hostname==='img.vietqr.io'&&u.pathname==='/image/970422-0000000000-compact2.png'&&u.searchParams.get('amount')==='150000'&&u.searchParams.get('accountName')==='Test A';} catch{}
  record('QR01-url',qrOk,'URL contains expected test recipient and amount; no payment or network call',{urlValid:qrOk});
  // Live integration: both accounts must still be in the same test room.
  let roomId, endpoint, baseline, expenseId, listBefore, amount, payer;
  try {
    const ra=requireOk(await api('/rooms/my-room',{token}),'Student1 room');
    const rb=requireOk(await api('/rooms/my-room',{token:b.token}),'Student2 room');
    if(Number(ra.id)!==Number(rb.id)||Number(ra.id)!==1||!ra.members.some(m=>Number(m.userId)===Number(b.user.id))) throw Error('Seed room 1 must still contain both students.');
    roomId=Number(ra.id);payer=Number(a.user.id);endpoint=`/rooms/${roomId}`;
    listBefore=requireOk(await api(endpoint+'/expenses',{token}),'Initial expenses');
    const initial=requireOk(await api(endpoint+'/balances',{token}),'Initial balances');
    baseline=snap(initial);
    if(baseline.members.length!==ra.members.length||!baseline.members.some(m=>m.id===payer)) throw Error('Cached members differ from current room; no invoice created.');
    amount=baseline.members.length*10000;
    const warm=requireOk(await api(endpoint+'/balances',{token}),'Warm balance');
    record('CACHE01-hit',warm.source==='REDIS_CACHE'&&same(snap(warm),baseline),'Repeated GET reports REDIS_CACHE; values identical',{initialSource:initial.source,secondSource:warm.source,total:baseline.total,members:baseline.members});
    const payload={title:runId,amount,category:'LIVING',payerId:payer,splitStrategy:'EQUAL'};
    const created=requireOk(await api(endpoint+'/expenses',{method:'POST',token,body:payload}),'Create test invoice',201);
    expenseId=Number(created.id);
    if(!Number.isInteger(expenseId)||expenseId<=0)throw Error('Invalid test invoice ID');
    const afterCreate=requireOk(await api(endpoint+'/balances',{token}),'Balances after create');
    const warmCreate=requireOk(await api(endpoint+'/balances',{token}),'Warm after create');
    record('CACHE02-create',afterCreate.source==='POSTGRES_DB'&&warmCreate.source==='REDIS_CACHE'&&checkDelta(afterCreate,baseline,payer,amount)&&same(snap(afterCreate),snap(warmCreate)),'After POST: DB miss -> Redis hit, correct new balances',{expenseId,amount,sources:[afterCreate.source,warmCreate.source],before:baseline.total,after:afterCreate.totalRoomExpense,expected:baseline.total+amount,members:snap(afterCreate).members});
    const version=Number(created.version);
    if(!Number.isInteger(version)||version<1)throw Error('Invalid version from create');
    const jobs=[{token,amount:amount*2,title:runId+'_A'},{token:b.token,amount:amount*3,title:runId+'_B'}];
    const updates=await Promise.allSettled(jobs.map(j=>api(endpoint+'/expenses/'+expenseId,{method:'PUT',token:j.token,body:{title:j.title,amount:j.amount,splitStrategy:'EQUAL',version}})));
    const responses=updates.map(x=>x.status==='fulfilled'?x.value:{status:0,json:{error:'NETWORK_ERROR'}});
    const winner=responses.findIndex(r=>valid(r));
    const current=requireOk(await api(endpoint+'/expenses',{token}),'Read updated invoice').find(e=>Number(e.id)===expenseId);
    const lockOk=responses.filter(r=>valid(r)).length===1&&responses.filter(r=>r.status===409&&r.json.error==='OPTIMISTIC_LOCK_CONFLICT').length===1&&winner>=0&&Number(current?.version)===version+1&&Number(current?.amount)===jobs[winner].amount&&current?.title===jobs[winner].title;
    record('LOCK01-concurrent',lockOk,'Two users send same version; one HTTP 200, one HTTP 409; version +1; winner persisted',{versionBefore:version,versionAfter:current?.version,statuses:responses.map(evidence),amountAfter:current?.amount,winningAmount:winner>=0?jobs[winner].amount:null});
    const afterUpdate=requireOk(await api(endpoint+'/balances',{token}),'Balances after update');
    const warmUpdate=requireOk(await api(endpoint+'/balances',{token}),'Warm after update');
    record('CACHE03-update',winner>=0&&afterUpdate.source==='POSTGRES_DB'&&warmUpdate.source==='REDIS_CACHE'&&checkDelta(afterUpdate,baseline,payer,jobs[winner].amount)&&same(snap(afterUpdate),snap(warmUpdate)),'After PUT: DB miss -> Redis hit, balances equal winning update',{sources:[afterUpdate.source,warmUpdate.source],actual:afterUpdate.totalRoomExpense,expected:winner>=0?baseline.total+jobs[winner].amount:null,members:snap(afterUpdate).members});
  } catch(e) {record('LIVE-step-error',null,'Live test prerequisites and requests complete',e.message);}
  finally {
    if(endpoint&&baseline&&listBefore) {
      try {
        const existing=requireOk(await api(endpoint+'/expenses',{token}),'Find temporary invoice');
        const own=existing.filter(e=>[runId,runId+'_A',runId+'_B'].includes(e.title)&&(!expenseId||Number(e.id)===expenseId));
        if(own.length>1)throw Error('Multiple matching temporary invoices; manual inspection required.');
        if(own.length===1){expenseId=Number(own[0].id); requireOk(await api(endpoint+'/expenses/'+expenseId,{method:'DELETE',token}),'Delete temporary invoice');}
        const afterDelete=requireOk(await api(endpoint+'/balances',{token}),'Balances after cleanup');
        const warmDelete=requireOk(await api(endpoint+'/balances',{token}),'Warm after cleanup');
        const listAfter=requireOk(await api(endpoint+'/expenses',{token}),'Final expense list');
        const originalList=arr=>arr.map(e=>({id:e.id,title:e.title,amount:e.amount,version:e.version})).sort((a,b)=>a.id-b.id);
        const restored=same(snap(afterDelete),baseline)&&same(snap(warmDelete),baseline)&&same(originalList(listAfter),originalList(listBefore));
        record('CACHE04-delete',own.length===1?(afterDelete.source==='POSTGRES_DB'&&warmDelete.source==='REDIS_CACHE'&&restored):null,'After DELETE: DB miss -> Redis hit; original invoices and balances restored',{deleted:own.length===1,expenseId,sources:[afterDelete.source,warmDelete.source],baseline:baseline.total,final:afterDelete.totalRoomExpense,restored});
        record('CLEANUP01',restored,'Original invoice list and balance values restored',{beforeCount:listBefore.length,afterCount:listAfter.length,beforeTotal:baseline.total,afterTotal:afterDelete.totalRoomExpense,restored});
      } catch(e){record('CLEANUP01',false,'Temporary invoice removed and original balances restored',{expenseId,titlePrefix:runId,error:e.message});}
    }
  }
}
try{await main();}catch(e){record('RUN-error',null,'Script completes',e.message);}finally{save();console.log('SUMMARY:',report.summary,'\nReport:',output);if(rows.some(r=>r.status!=='PASS'))process.exitCode=1;}
