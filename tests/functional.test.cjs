const test=require('node:test');const assert=require('node:assert/strict');const P=require('../planning.js');
const row={month:'2026-10',income:100,expense:30};
test("滚动余额和资金缺口核对",()=>{const r=P.cashflow([{month:'2026-10',income:20000,expense:25000},{month:'2026-11',income:15000,expense:28000},{month:'2026-12',income:40000,expense:22000}],15000,8000);assert.deepEqual(r.details.map(x=>x.closing),[10000,-3000,15000]);assert.equal(r.lowest,-3000);assert.equal(r.firstShortfall,'2026-11');assert.equal(r.income,75000);assert.equal(r.expense,75000);});
test("重复月份合并",()=>{const r=P.cashflow([row,row],0);assert.equal(r.details.length,1);assert.equal(r.closing,140);});
test("遗漏月份补入时间顺序",()=>{const r=P.cashflow([row,{...row,month:'2026-12'}],0);assert.deepEqual(r.details.map(x=>x.month),['2026-10','2026-11','2026-12']);assert.equal(r.details[1].closing,70);});
test("跨年月份排序",()=>{const r=P.cashflow([{...row,month:'2027-01'},{...row,month:'2026-12'}],0);assert.deepEqual(r.details.map(x=>x.month),['2026-12','2027-01']);});
test("负期初余额可表达缺口",()=>{assert.equal(P.cashflow([row],-100).closing,-30);});
test("低于预留但非负余额",()=>{assert.equal(P.cashflow([row],0,80).details[0].status,'低于预留');});
test("恰好满足预留不预警",()=>{assert.equal(P.cashflow([row],0,70).firstShortfall,'');});
test("负收入被拒绝",()=>{assert.throws(()=>P.cashflow([{...row,income:-1}],0));});
test("无效月份被拒绝",()=>{assert.throws(()=>P.cashflow([{...row,month:'2026-13'}],0));});
test("超过36个月被拒绝",()=>{assert.throws(()=>P.cashflow([row,{...row,month:'2029-10'}],0),/36个月/);});
test("小数金额以分合计",()=>{const r=P.cashflow([{...row,income:.1,expense:0},{...row,income:.2,expense:0}],0);assert.equal(r.closing,.3);});
test("缺失预算支出被拒绝",()=>{assert.throws(()=>P.cashflow([{...row,expense:''}],0),/请填写/);});

const sample=[{month:'2026-10',income:20000,expense:25000},{month:'2026-11',income:15000,expense:28000},{month:'2026-12',income:40000,expense:22000}];
test("v1.1.0 区分资金缺口与低于预留",()=>{
  const a=P.cashflowAnalysis(sample,15000,8000);
  assert.deepEqual(a.details.map(x=>x.closing),[10000,-3000,15000]);
  assert.equal(a.firstNegativeMonth,'2026-11');
  assert.equal(a.firstBelowReserveMonth,'2026-11');
  assert.equal(a.cashDeficit,3000);
  assert.equal(a.reserveGap,11000);
  assert.equal(a.tone,'loss');
  assert.equal(a.lowestMonth,'2026-11');
  assert.equal(a.lowest,-3000);
  assert.equal(a.netChange,0);
  assert.deepEqual(a.statusCounts,{healthy:2,thin:0,loss:1});
  assert.equal(a.reserveRatio,66.67);
  assert.equal(a.firstShortfall,'2026-11');
  assert.equal(a.reserve,8000);
});
test("v1.1.0 低于预留但未透支",()=>{
  const a=P.cashflowAnalysis([{month:'2026-10',income:8000,expense:3000}],0,8000);
  assert.deepEqual(a.details.map(x=>x.closing),[5000]);
  assert.equal(a.firstNegativeMonth,'');
  assert.equal(a.firstBelowReserveMonth,'2026-10');
  assert.equal(a.cashDeficit,0);
  assert.equal(a.reserveGap,3000);
  assert.equal(a.tone,'thin');
});
test("v1.1.0 全部达标为健康",()=>{
  const a=P.cashflowAnalysis([{month:'2026-10',income:0,expense:1000}],10000,8000);
  assert.equal(a.cashDeficit,0);
  assert.equal(a.reserveGap,0);
  assert.equal(a.tone,'healthy');
  assert.equal(a.firstNegativeMonth,'');
  assert.equal(a.firstBelowReserveMonth,'');
  assert.equal(a.reserveRatio,100);
});
test("v1.1.0 三套跨市场预设可计算且克隆不污染来源",()=>{
  assert.equal(P.presets.cashflow.length,3);
  const markets=P.presets.cashflow.map(p=>p.market).sort();
  assert.deepEqual(markets,['CNY','KRW','USD']);
  for(const p of P.presets.cashflow){
    const a=P.cashflowAnalysis(p.rows,p.params.opening,p.params.reserve);
    assert.ok(a.details.length>=6);
    assert.ok(Number.isFinite(a.lowest));
    assert.ok(['loss','thin','healthy'].includes(a.tone));
  }
  const before=JSON.stringify(P.presets.cashflow[0]);
  const clone=P.clonePreset(P.presets.cashflow[0]);
  clone.rows[0].income=999999;
  clone.params.opening=1;
  assert.equal(JSON.stringify(P.presets.cashflow[0]),before);
});
test("v1.1.0 财务摘要含最低月份与补足缺口且无 undefined/NaN",()=>{
  const a=P.cashflowAnalysis(sample,15000,8000);
  const zh=P.formatCashflowSummary(a,{currency:'CNY',lang:'zh'});
  const en=P.formatCashflowSummary(a,{currency:'CNY',lang:'en'});
  for(const text of [zh,en]){
    assert.equal(/undefined|NaN/.test(text),false);
    assert.match(text,/2026-11/);
    assert.match(text,/11,000\.00/);
    assert.match(text,/-3,000\.00/);
  }
  assert.match(zh,/现金流预算摘要/);
  assert.match(zh,/最低月底余额/);
  assert.match(en,/Cash flow budget summary/);
  assert.match(en,/Lowest month-end balance/);
  assert.match(en,/Funding gap to reserve/);
});
