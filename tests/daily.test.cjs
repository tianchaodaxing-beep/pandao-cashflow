const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const D = require("../daily.js");
const root = path.join(__dirname, "..");
const state = (extra = {}) => ({
  opening: 1000, reserve: 300, currency: "人民币", start: "2027-01-01", end: "2027-01-31", delay: 0, defer: {},
  entries: [
    { id: "a", date: "2027-01-05", type: "in", item: "回款甲", amount: 200, note: "" },
    { id: "b", date: "2027-01-10", type: "out", item: "货款", amount: 1100, note: "" },
    { id: "c", date: "2027-01-20", type: "in", item: "回款乙", amount: 900, note: "" }
  ], ...extra
});
const at = (r, series, date) => r[series].balance[r.dates.indexOf(date)];

test("日期明细：逐日余额手算一致", () => {
  const r = D.project(state());
  assert.equal(r.dates.length, 31);
  assert.deepEqual(["2027-01-04", "2027-01-05", "2027-01-10", "2027-01-19", "2027-01-20", "2027-01-31"].map(d => at(r, "base", d)), [1000, 1200, 100, 100, 1000, 1000]);
  r.dates.forEach((_, i) => {
    const before = i ? r.base.balance[i - 1] : 1000;
    assert.equal(r.base.balance[i], before + r.base.inflow[i] - r.base.outflow[i]);
    assert.equal(r.base.gap[i], Math.max(0, 300 - r.base.balance[i]));
  });
});
test("月中缺口：月底为正，但月中跌破预留", () => {
  const b = D.project(state()).base;
  assert.equal(b.closing, 1000);
  assert.equal(b.firstBelow, "2027-01-10");
  assert.ok(!b.firstNegative);
  assert.equal(b.maxGap, 200);
  assert.equal(b.belowDays, 10);
  assert.equal(b.months[0].hidden, true);
  assert.deepEqual(b.windows.map(w => [w.start, w.end, w.days, w.gap]), [["2027-01-10", "2027-01-19", 10, 200]]);
});
test("回款延期 7 天：只移动收入，缺口变深变长", () => {
  const r = D.project(state({ delay: 7 }));
  assert.equal(at(r, "stress", "2027-01-05"), 1000);
  assert.equal(at(r, "stress", "2027-01-10"), -100);
  assert.equal(at(r, "stress", "2027-01-12"), 100);
  assert.equal(at(r, "stress", "2027-01-27"), 1000);
  assert.equal(r.stress.firstNegative, "2027-01-10");
  assert.equal(r.stress.maxGap, 400);
  assert.equal(r.base.maxGap, 200);
});
test("延期超出截止日的回款不计入，并单独列出", () => {
  const r = D.project(state({ delay: 15 }));
  assert.equal(r.stress.late.inCount, 1);
  assert.equal(r.stress.late.in, 900);
  assert.equal(r.stress.closing, 100);
});
test("大额付款延后 10 天：缺口消失", () => {
  const r = D.project(state({ defer: { b: 10 } }));
  assert.equal(at(r, "stress", "2027-01-10"), 1200);
  assert.equal(at(r, "stress", "2027-01-20"), 1000);
  assert.equal(r.stress.maxGap, 0);
  assert.ok(!r.stress.firstBelow);
  assert.equal(r.base.maxGap, 200);
});
test("延后建议给出的天数，照做后缺口与预告一致", () => {
  let checked = 0;
  for (const delay of D.DELAYS) {
    const s = D.example("2027-01"), r = D.project({ ...s, delay });
    for (const x of D.suggestDeferrals(r, 3)) { assert.equal(D.project({ ...s, delay, defer: { [x.id]: x.total } }).stress.maxGap, x.gapAfter); checked++; }
  }
  assert.ok(checked > 0);
});
test("四档延期对比表与单独推演一致", () => {
  const s = D.example("2027-01");
  for (const row of D.compareDelays(s, D.DELAYS)) {
    const r = D.project({ ...s, delay: row.delay }).stress;
    assert.deepEqual([row.maxGap, row.firstBelow, row.closing], [r.maxGap, r.firstBelow, r.closing]);
  }
});
test("示例算例：0、7、15、30 天的最大缺口", () => {
  const s = D.example("2027-01");
  assert.deepEqual([0, 7, 15, 30].map(delay => D.project({ ...s, delay }).stress.maxGap), [32000, 48000, 128000, 219000]);
});
test("小数金额按分累计，没有浮点误差", () => {
  const entries = Array.from({ length: 30 }, (_, i) => ({ id: "x" + i, date: "2027-01-02", type: "in", item: "", amount: 0.1, note: "" }));
  assert.equal(D.project(state({ opening: 0, reserve: 0, entries })).base.closing, 3);
});
test("闰年二月与跨年延期日期正确", () => {
  assert.equal(D.monthEnd("2028-02-03"), "2028-02-29");
  assert.equal(D.addDays("2027-12-25", 15), "2028-01-09");
});
test("起始日前的收支算在期初里，不重复计算", () => {
  const r = D.project(state({ start: "2027-01-08" }));
  assert.equal(r.beforeCount, 1);
  assert.equal(at(r, "base", "2027-01-10"), -100);
});
test("JSON 保存后还原，推演结果完全一致", () => {
  const s = D.normalizeState(state({ delay: 7, defer: { b: 3 } }));
  const monthly = { records: [{ month: "2027-01", income: 5, expense: 3 }], params: { opening: 1, reserve: 2, currency: "人民币" } };
  const back = D.deserialize(D.serialize(s, { monthly }));
  assert.deepEqual(back.daily, s);
  assert.equal(back.monthly.records.length, 1);
  assert.deepEqual(D.project(back.daily).stress.balance, D.project(s).stress.balance);
});
test("损坏或无关的 JSON 会被拒绝", () => {
  for (const text of ["", "{", "{}", '{"app":"other"}']) assert.throws(() => D.deserialize(text));
  const bad = JSON.parse(D.serialize(D.normalizeState(state()), {}));
  bad.schema = 999;
  assert.throws(() => D.deserialize(JSON.stringify(bad)));
});
test("表格导入：两种列式与斜杠日期", () => {
  const one = D.entriesFromTable(["日期", "类型", "项目", "金额"], [{ 日期: "2027/1/5", 类型: "收入", 项目: "甲", 金额: "1200.50" }], "p-");
  assert.deepEqual([one[0].date, one[0].type, one[0].amount], ["2027-01-05", "in", 1200.5]);
  const two = D.entriesFromTable(["日期", "项目", "收入", "支出"], [{ 日期: "2027-01-05", 项目: "乙", 收入: "", 支出: "80" }], "q-");
  assert.deepEqual([two.length, two[0].type, two[0].amount], [1, "out", 80]);
  assert.throws(() => D.entriesFromTable(["日期", "项目"], [{ 日期: "2027-01-05", 项目: "乙" }], "r-"));
});
test("错误输入被拒绝：不存在的日期、负数、延期超限、截止早于起始", () => {
  const one = e => state({ entries: [{ id: "z", date: "2027-01-02", type: "in", item: "", amount: 1, note: "", ...e }] });
  assert.throws(() => D.project(one({ date: "2027-02-30" })));
  assert.throws(() => D.project(one({ amount: -1 })), /大于0/);
  assert.throws(() => D.project(state({ delay: 181 })));
  assert.throws(() => D.project(state({ delay: 1.5 })));
  assert.throws(() => D.project(state({ end: "2026-12-31" })));
});
test("每日余额表与缺口清单可导出，CSV 防公式注入", () => {
  const r = D.project(state({ delay: 7 }));
  assert.equal(D.dailyRows(r).length, 31);
  assert.equal(D.gapRows(r).length, r.base.windows.length + r.stress.windows.length);
  const csv = D.toCsv([{ 项目: '=1+1,"x"', 金额: -5 }]);
  assert.ok(csv.startsWith("\ufeff"));
  assert.ok(!/[\n,"]=1\+1/.test(csv));
  assert.match(csv, /,"?-5/);
});
test("仪表盘文件离线可用，不带示例角标，不含远程地址", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  for (const f of ["daily.js", "chart.js", "dashboard.js", "dashboard.css"]) {
    assert.ok(html.includes(f));
    const text = fs.readFileSync(path.join(root, f), "utf8").replace("http://www.w3.org/2000/svg", "");
    assert.doesNotMatch(text, /https?:\/\/|fetch\(|XMLHttpRequest|演示数据|demo-badge/);
  }
});
