(function (root, factory) {
  const planning = typeof module === "object" && module.exports ? require("./planning.js") : root.Planning;
  const api = factory(planning);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Daily = api;
})(globalThis, function (P) {
  "use strict";
  // 金额在引擎内一律用「分」的整数计算；余额口径为当日日终余额。
  const DAY = 86400000, MAX_ROWS = 20000, MAX_DAYS = 1100, MAX_DELAY = 180, MAX_DEFER = 180;
  const DELAYS = [0, 7, 15, 30], APP = "pandao-cashflow", SCHEMA = 2;
  const money = n => n / 100;
  const pad = n => String(n).padStart(2, "0");

  function safe(n) {
    if (!Number.isSafeInteger(n)) throw Error("合计数值超出可计算范围");
    return n;
  }
  function normalizeDate(value, label = "日期") {
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      value = value.getFullYear() + "-" + pad(value.getMonth() + 1) + "-" + pad(value.getDate());
    }
    let s = String(value ?? "").trim();
    if (!s) throw Error("请填写" + label);
    // Excel 日期单元格被存成序列号时还原
    if (/^\d{5}(\.\d+)?$/.test(s)) s = P.iso(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * DAY);
    const m = s.match(/^(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*日?(?:[ T]\d{1,2}:\d{2}(?::\d{2})?)?$/);
    if (m) s = m[1] + "-" + pad(m[2]) + "-" + pad(m[3]);
    return P.iso(P.date(s, label));
  }
  const IN = ["in", "收入", "回款", "流入", "收款", "income", "inflow", "receipt"];
  const OUT = ["out", "支出", "付款", "流出", "expense", "outflow", "payment"];
  function normalizeType(value, label = "类型") {
    const s = String(value ?? "").trim().toLowerCase();
    if (IN.includes(s)) return "in";
    if (OUT.includes(s)) return "out";
    throw Error(label + "请填写「收入」或「支出」");
  }
  function normalizeEntry(r, index) {
    const at = "第" + (index + 1) + "行";
    if (Number(r.amount) < 0) throw Error(at + "金额须大于0");
    const amount = P.cents(r.amount, at + "金额");
    if (amount <= 0) throw Error(at + "金额须大于0");
    const item = String(r.item ?? "").trim(), note = String(r.note ?? "").trim();
    if (item.length > 200 || note.length > 200) throw Error(at + "文字最多200个字符");
    return {
      id: String(r.id || "e" + (index + 1)),
      date: normalizeDate(r.date, at + "日期"),
      type: normalizeType(r.type, at + "类型"),
      item, amount: money(amount), note
    };
  }
  function wholeDays(value, label, max) {
    const s = String(value ?? "").trim(), n = Number(s);
    if (!/^\d+$/.test(s) || n > max) throw Error(label + "须为0至" + max + "之间的整数");
    return n;
  }
  function normalizeState(input) {
    if (!input || typeof input !== "object") throw Error("资料格式不正确");
    if (!Array.isArray(input.entries) || !input.entries.length) throw Error("请至少保留一笔收支");
    if (input.entries.length > MAX_ROWS) throw Error("单次最多处理" + MAX_ROWS + "行，请拆分资料");
    const entries = input.entries.map(normalizeEntry), byId = new Map();
    for (const e of entries) {
      if (byId.has(e.id)) throw Error("收支编号重复：" + e.id);
      byId.set(e.id, e);
    }
    const defer = {};
    for (const [id, days] of Object.entries(input.defer || {})) {
      const n = wholeDays(days, "付款延后天数", MAX_DEFER);
      if (!byId.has(id) || byId.get(id).type !== "out") throw Error("延后付款找不到对应的支出：" + id);
      if (n) defer[id] = n;
    }
    const currency = String(input.currency ?? "").trim();
    if (!currency) throw Error("请填写币种");
    if (currency.length > 20) throw Error("币种最多20个字符");
    return {
      opening: money(P.cents(input.opening, "期初余额", -Number.MAX_SAFE_INTEGER / 100)),
      reserve: money(P.cents(input.reserve, "最低预留金额")),
      currency,
      start: input.start ? normalizeDate(input.start, "起始日期") : "",
      end: input.end ? normalizeDate(input.end, "截止日期") : "",
      delay: wholeDays(input.delay ?? 0, "回款延期天数", MAX_DELAY),
      defer, entries
    };
  }

  const num = s => Date.parse(s + "T00:00:00Z");
  const monthEnd = s => P.iso(Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)), 0));
  const addDays = (s, n) => P.iso(num(s) + n * DAY);
  const toneOf = (balance, limit) => balance < 0 ? "loss" : balance < limit ? "thin" : "healthy";
  const STATUS = { loss: "资金缺口", thin: "低于预留", healthy: "充足" };

  function run(entries, ctx, delay, defer) {
    const { first, count, opening, limit, dates } = ctx;
    const inflow = new Array(count).fill(0), outflow = new Array(count).fill(0);
    const events = new Map(), late = { inCount: 0, in: 0, outCount: 0, out: 0 };
    for (const e of entries) {
      if (num(e.date) < first) continue; // 起始日之前的收支视为已含在期初余额里
      const shift = e.type === "in" ? delay : (defer[e.id] || 0);
      const i = Math.round((num(e.date) - first) / DAY) + shift, c = Math.round(e.amount * 100);
      if (i >= count) {
        if (e.type === "in") { late.inCount++; late.in = safe(late.in + c); }
        else { late.outCount++; late.out = safe(late.out + c); }
        continue;
      }
      if (e.type === "in") inflow[i] = safe(inflow[i] + c); else outflow[i] = safe(outflow[i] + c);
      if (!events.has(i)) events.set(i, []);
      events.get(i).push({ id: e.id, item: e.item, type: e.type, amount: e.amount, shift });
    }
    const balance = [];
    let b = opening;
    for (let i = 0; i < count; i++) { b = safe(b + inflow[i] - outflow[i]); balance.push(b); }
    let low = 0, firstBelow = -1, firstNegative = -1, belowDays = 0;
    const windows = [];
    let open = null;
    for (let i = 0; i < count; i++) {
      const v = balance[i];
      if (v < balance[low]) low = i;
      if (v < 0 && firstNegative < 0) firstNegative = i;
      if (v < limit) {
        if (firstBelow < 0) firstBelow = i;
        belowDays++;
        if (!open) windows.push(open = { a: i, z: i, low: i });
        open.z = i;
        if (v < balance[open.low]) open.low = i;
      } else open = null;
    }
    return {
      raw: balance,
      inflow: inflow.map(money), outflow: outflow.map(money), balance: balance.map(money),
      gap: balance.map(v => money(Math.max(0, limit - v))),
      tones: balance.map(v => toneOf(v, limit)),
      events,
      totalIn: money(inflow.reduce((s, n) => safe(s + n), 0)),
      totalOut: money(outflow.reduce((s, n) => safe(s + n), 0)),
      closing: money(balance[count - 1]),
      lowest: money(balance[low]), lowestDate: dates[low], lowestIndex: low,
      firstBelow: firstBelow < 0 ? "" : dates[firstBelow],
      firstNegative: firstNegative < 0 ? "" : dates[firstNegative],
      maxGap: money(Math.max(0, limit - balance[low])),
      belowDays, tone: toneOf(balance[low], limit),
      windows: windows.map(w => ({
        start: dates[w.a], end: dates[w.z], days: w.z - w.a + 1,
        lowest: money(balance[w.low]), lowestDate: dates[w.low],
        gap: money(limit - balance[w.low]), tone: toneOf(balance[w.low], limit),
        status: STATUS[toneOf(balance[w.low], limit)]
      })),
      late: { inCount: late.inCount, in: money(late.in), outCount: late.outCount, out: money(late.out) }
    };
  }
  function monthsOf(series, dates, limit) {
    const map = new Map();
    dates.forEach((d, i) => {
      const k = d.slice(0, 7), m = map.get(k);
      if (!m) map.set(k, { month: k, low: i, last: i });
      else { m.last = i; if (series.raw[i] < series.raw[m.low]) m.low = i; }
    });
    return [...map.values()].map(m => ({
      month: m.month,
      closing: money(series.raw[m.last]),
      lowest: money(series.raw[m.low]), lowestDate: dates[m.low],
      gap: money(Math.max(0, limit - series.raw[m.low])),
      tone: toneOf(series.raw[m.low], limit),
      // 月底不低于预留、当月却有某天跌破预留：只看月底会漏掉的缺口
      hidden: series.raw[m.last] >= limit && series.raw[m.low] < limit
    }));
  }
  function context(state) {
    let min = state.entries[0].date, max = min;
    for (const e of state.entries) { if (e.date < min) min = e.date; if (e.date > max) max = e.date; }
    const start = state.start || min, end = state.end || monthEnd(max > start ? max : start);
    if (end < start) throw Error("截止日期不能早于起始日期");
    const first = num(start), count = Math.round((num(end) - first) / DAY) + 1;
    if (count > MAX_DAYS) throw Error("推演跨度最多" + MAX_DAYS + "天，请缩短日期范围");
    const dates = Array.from({ length: count }, (_, i) => P.iso(first + i * DAY));
    return { start, end, first, count, dates, opening: Math.round(state.opening * 100), limit: Math.round(state.reserve * 100) };
  }
  function project(input) {
    const state = normalizeState(input), ctx = context(state);
    const base = run(state.entries, ctx, 0, {});
    const stress = run(state.entries, ctx, state.delay, state.defer);
    base.months = monthsOf(base, ctx.dates, ctx.limit);
    stress.months = monthsOf(stress, ctx.dates, ctx.limit);
    return {
      state, start: ctx.start, end: ctx.end, dates: ctx.dates, opening: state.opening, reserve: state.reserve,
      currency: state.currency, delay: state.delay, deferCount: Object.keys(state.defer).length,
      base, stress, beforeCount: state.entries.filter(e => e.date < ctx.start).length,
      same: base.raw.every((v, i) => v === stress.raw[i])
    };
  }
  function compareDelays(input, days = DELAYS) {
    const state = normalizeState(input), ctx = context(state);
    return days.map(d => {
      const s = run(state.entries, ctx, d, state.defer);
      return { delay: d, closing: s.closing, firstBelow: s.firstBelow, lowest: s.lowest, lowestDate: s.lowestDate, maxGap: s.maxGap, belowDays: s.belowDays, tone: s.tone, late: s.late };
    });
  }
  // 逐笔试算：只把这一笔付款再往后挪 1 至 30 天，最大缺口最多能降多少，取最少天数。
  function suggestDeferrals(result, limitCount = 3, maxDays = 30) {
    const s = result.stress, B = s.raw, n = B.length;
    if (!s.maxGap) return [];
    const limit = Math.round(result.reserve * 100), pre = new Array(n + 1).fill(Infinity), suf = new Array(n + 1).fill(Infinity);
    for (let i = 0; i < n; i++) pre[i + 1] = Math.min(pre[i], B[i]);
    for (let i = n - 1; i >= 0; i--) suf[i] = Math.min(suf[i + 1], B[i]);
    const now = Math.max(0, limit - pre[n]), out = [];
    const by = new Map(result.state.entries.map(e => [e.id, e]));
    for (const [i, list] of s.events) for (const ev of list) {
      if (ev.type !== "out") continue;
      const a = Math.round(ev.amount * 100);
      let best = now, days = 0, mid = Infinity;
      for (let k = 1; k <= maxDays && i + k < n && ev.shift + k <= MAX_DEFER; k++) {
        mid = Math.min(mid, B[i + k - 1] + a);
        const gap = Math.max(0, limit - Math.min(pre[i], mid, suf[i + k]));
        if (gap < best) { best = gap; days = k; }
      }
      if (days) out.push({
        id: ev.id, item: ev.item, amount: ev.amount, planned: by.get(ev.id).date,
        from: result.dates[i], to: result.dates[i + days], days, total: ev.shift + days,
        gapBefore: money(now), gapAfter: money(best), saved: money(now - best)
      });
    }
    return out.sort((x, y) => y.saved - x.saved || x.days - y.days || y.amount - x.amount).slice(0, limitCount);
  }

  const HEADERS = {
    date: ["日期", "收支日期", "收付日期", "预计日期", "date"],
    type: ["类型", "收支类型", "收支", "type"],
    item: ["项目", "摘要", "名称", "收支项目", "item", "description", "project", "name"],
    amount: ["金额", "amount"],
    income: ["收入", "预计收入", "流入", "income", "expected income", "inflow"],
    expense: ["支出", "预计支出", "流出", "expense", "expected expense", "expenses", "outflow"],
    note: ["备注", "note", "notes"]
  };
  const DATE_HEADERS = ["日期", "收支日期", "收付日期", "预计日期", "Date", "date"];
  function entriesFromTable(headers, rows, prefix = "f") {
    const find = key => headers.find(h => HEADERS[key].includes(String(h).trim().toLowerCase()));
    const c = Object.fromEntries(Object.keys(HEADERS).map(k => [k, find(k)]));
    const single = c.type !== undefined && c.amount !== undefined, split = c.income !== undefined || c.expense !== undefined;
    if (c.date === undefined || (!single && !split)) throw Error("表格需要「日期、类型、项目、金额」四列，或「日期、项目、收入、支出」四列。可先下载模板。");
    const out = [];
    rows.forEach((r, i) => {
      const line = "第" + (i + 2) + "行";
      const date = normalizeDate(r[c.date], line + "日期");
      const push = (type, amount) => {
        if (P.cents(amount, line + "金额") <= 0) throw Error(line + "金额须大于0");
        out.push(normalizeEntry({ id: prefix + (out.length + 1), date, type, amount, item: c.item === undefined ? "" : r[c.item], note: c.note === undefined ? "" : r[c.note] }, out.length));
      };
      if (single) return push(normalizeType(r[c.type], line + "类型"), r[c.amount]);
      const has = v => v !== undefined && String(v).trim() !== "" && Number(String(v).replace(/,/g, "")) !== 0;
      const inc = c.income === undefined ? "" : r[c.income], exp = c.expense === undefined ? "" : r[c.expense];
      if (!has(inc) && !has(exp)) throw Error(line + "收入和支出都没有金额");
      if (has(inc)) push("in", inc);
      if (has(exp)) push("out", exp);
    });
    return out;
  }
  function entriesFromMonths(rows, incomeDay, expenseDay) {
    const a = wholeDays(incomeDay, "收款日", 31), b = wholeDays(expenseDay, "付款日", 31);
    if (!a || !b) throw Error("收款日和付款日须为1至31");
    const out = [];
    for (const r of P.cashflow(rows, 0, 0).details) {
      const last = Number(monthEnd(r.month + "-01").slice(8)), at = d => r.month + "-" + pad(Math.min(d, last));
      if (r.income) out.push({ id: "m" + (out.length + 1), date: at(a), type: "in", item: "月度收入", amount: r.income, note: "" });
      if (r.expense) out.push({ id: "m" + (out.length + 1), date: at(b), type: "out", item: "月度支出", amount: r.expense, note: "" });
    }
    if (!out.length) throw Error("月度预算没有可带入的金额");
    return out;
  }

  function serialize(state, extra = {}) {
    const daily = normalizeState(state);
    return JSON.stringify({ app: APP, schema: SCHEMA, savedAt: extra.savedAt || new Date().toISOString(), daily, monthly: extra.monthly || null }, null, 2);
  }
  function deserialize(text) {
    let data;
    try { data = JSON.parse(String(text).replace(/^\uFEFF/, "")); } catch (e) { throw Error("文件不是有效的 JSON"); }
    if (!data || data.app !== APP) throw Error("这不是本工具保存的文件");
    if (data.schema !== SCHEMA) throw Error("文件版本不受支持");
    const daily = normalizeState(data.daily);
    context(daily);
    let monthly = null;
    if (data.monthly) {
      const m = data.monthly, p = m.params || {};
      P.cashflow(m.records, p.opening, p.reserve);
      if (!String(p.currency ?? "").trim()) throw Error("请填写币种");
      monthly = {
        records: m.records.map(r => ({ month: String(r.month), income: r.income, expense: r.expense })),
        params: { opening: p.opening, reserve: p.reserve, currency: String(p.currency) }
      };
    }
    return { daily, monthly };
  }

  function dailyRows(result) {
    const { base: b, stress: s } = result;
    const names = list => (list || []).map(e => e.item || (e.type === "in" ? "收入" : "支出")).join("；");
    return result.dates.map((d, i) => ({
      "日期": d,
      "按时流入": b.inflow[i], "按时流出": b.outflow[i], "按时余额": b.balance[i], "按时缺口": b.gap[i], "按时状态": STATUS[b.tones[i]],
      "推演流入": s.inflow[i], "推演流出": s.outflow[i], "推演余额": s.balance[i], "推演缺口": s.gap[i], "推演状态": STATUS[s.tones[i]],
      "按时当日收支": names(b.events.get(i)), "推演当日收支": names(s.events.get(i))
    }));
  }
  function gapRows(result) {
    const make = (label, s) => s.windows.map(w => ({ "情景": label, "开始日": w.start, "结束日": w.end, "天数": w.days, "最低余额": w.lowest, "最低日": w.lowestDate, "最大缺口": w.gap, "状态": w.status }));
    const label = "回款延期" + result.delay + "天" + (result.deferCount ? "、延后付款" + result.deferCount + "笔" : "");
    return [...make("按时回款", result.base), ...make(label, result.stress)];
  }
  function toCsv(rows) {
    if (!rows.length) throw Error("没有可导出的结果");
    const guard = v => typeof v === "string" && /^\s*[=+@-]/.test(v) ? "'" + v : v;
    const cell = v => { const s = String(guard(v ?? "")); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const keys = Object.keys(rows[0]);
    return "\uFEFF" + [keys.map(cell).join(","), ...rows.map(r => keys.map(k => cell(r[k])).join(","))].join("\r\n") + "\r\n";
  }

  // 虚构示例：每个月底都够用，但第 1 个月的月中会跌破预留线。
  function example(firstMonth) {
    const base = P.month(firstMonth);
    const m = k => { const n = base + k; return Math.floor(n / 12) + "-" + pad(n % 12 + 1); };
    const plan = [
      [0, 5, "out", "办公室与仓库租金", 18000], [0, 8, "in", "平台店铺回款", 96000], [0, 10, "out", "员工工资", 68000],
      [0, 15, "out", "旺季备货尾款", 120000], [0, 20, "out", "广告充值", 22000], [0, 26, "in", "经销商月结回款", 135000], [0, 28, "out", "物流费", 16000],
      [1, 5, "out", "办公室与仓库租金", 18000], [1, 8, "in", "平台店铺回款", 88000], [1, 10, "out", "员工工资", 68000],
      [1, 12, "out", "新品打样与订金", 45000], [1, 18, "out", "税费与软件服务", 24000], [1, 22, "in", "经销商月结回款", 128000], [1, 26, "out", "物流费", 15000],
      [2, 5, "out", "办公室与仓库租金", 18000], [2, 8, "in", "平台店铺回款", 92000], [2, 10, "out", "员工工资", 68000],
      [2, 15, "out", "春季采购货款", 120000], [2, 20, "out", "广告充值", 18000], [2, 25, "in", "经销商月结回款", 142000], [2, 28, "out", "物流费", 17000]
    ];
    return {
      opening: 180000, reserve: 80000, currency: "人民币", start: m(0) + "-01", end: "", delay: 15, defer: {},
      entries: plan.map(([k, d, type, item, amount], i) => ({ id: "e" + (i + 1), date: m(k) + "-" + pad(d), type, item, amount, note: "" }))
    };
  }
  return { DELAYS, MAX_DELAY, MAX_DEFER, DATE_HEADERS, STATUS, normalizeDate, normalizeState, project, compareDelays, suggestDeferrals, entriesFromTable, entriesFromMonths, serialize, deserialize, dailyRows, gapRows, toCsv, example, addDays, monthEnd };
});
