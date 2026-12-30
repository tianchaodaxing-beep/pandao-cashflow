(function (root) {
  "use strict";
  const U = root.Pandao, D = root.Daily, C = root.BalanceChart, h = U.h, L = C.L;
  const amt = C.amount, short = C.short, day = C.day;
  const PAGE = 12, HISTORY = 30;
  const VIEWS = [
    ["dashboard", "资金仪表盘", "Cash dashboard", "每日余额、月中缺口和付款安排", "Daily balance, mid-month gaps and payment timing"],
    ["entries", "日期明细", "Dated entries", "按精确日期登记每一笔收入和支出", "Record each receipt and payment on its exact date"],
    ["scenario", "情景推演", "Scenarios", "试一试回款晚到、付款延后会怎样", "Test late receipts and postponed payments"],
    ["ledger", "每日余额", "Daily balances", "逐日余额与缺口时段", "Day-by-day balances and shortfall periods"],
    ["files", "导入与导出", "Import and export", "表格、决策单和本地存档", "Spreadsheets, decision sheet and local backup"],
    ["monthly", "月度预算", "Monthly budget", "只有月度数字时先做粗算", "Rough budget when only monthly figures exist"]
  ];
  const TONE = { loss: ["账户透支", "Overdrawn"], thin: ["低于预留", "Below reserve"], healthy: ["安全", "Safe"] };
  const tone = t => L(TONE[t][0], TONE[t][1]);
  const raw = (tag, cls, text) => h(tag, { class: cls, raw: true, text });
  const pill = t => raw("span", "badge tone-" + t, tone(t));

  const SAMPLE_EN = { "人民币": "CNY", "办公室与仓库租金": "Office and warehouse rent", "平台店铺回款": "Marketplace payout", "员工工资": "Staff wages", "旺季备货尾款": "Peak-season stock balance", "广告充值": "Ad top-up", "经销商月结回款": "Distributor monthly payment", "物流费": "Shipping", "新品打样与订金": "New product samples and deposit", "税费与软件服务": "Tax and software", "春季采购货款": "Spring purchase payment" };

  function start(workbench) {
    const { app } = workbench;
    const today = new Date(), later = today.getDate() > 10 ? 1 : 0;
    const first = new Date(today.getFullYear(), today.getMonth() + later, 1);
    const month0 = first.getFullYear() + "-" + String(first.getMonth() + 1).padStart(2, "0");
    const sample = english => {
      const d = D.example(month0), t = s => english && SAMPLE_EN[s] || s;
      return D.normalizeState({ ...d, currency: t(d.currency), entries: d.entries.map(e => ({ ...e, item: t(e.item) })) });
    };
    let state = sample(C.en()), result = D.project(state);
    let view = "dashboard", page = 0, ledgerPage = 0, typeFilter = "", keyword = "", ledgerOnly = false, history = [], seq = 0;
    const nextId = () => "n" + Date.now().toString(36) + (++seq);

    // ---------- 骨架 ----------
    const content = document.querySelector(".content"), notice = document.querySelector("#notice");
    const title = app.topbar.querySelector("h1"), subtitle = app.topbar.querySelector(".subtitle"), eyebrow = app.topbar.querySelector(".eyebrow");
    const monthlyParts = [...app.tools.children].filter(n => n.id !== "pandao-language");
    const tools = h("div", { class: "main-tools" });
    app.tools.prepend(tools);
    const panes = Object.fromEntries(VIEWS.map(v => [v[0], h("section", { class: "view", id: "view-" + v[0], role: "tabpanel", "aria-labelledby": "tab-" + v[0] })]));
    const bridge = h("section", { class: "panel bridge" });
    panes.monthly.append(h("div", { class: "monthly-tools" }, monthlyParts), bridge, document.querySelector(".source-bar"), document.querySelector(".workspace"));
    content.append(...Object.values(panes));
    const nav = document.querySelector(".nav");
    nav.setAttribute("role", "tablist");
    U.clear(nav);
    const tabs = Object.fromEntries(VIEWS.map(v => {
      const b = h("button", { type: "button", role: "tab", id: "tab-" + v[0], class: "nav-item", "aria-controls": "view-" + v[0], onclick: () => go(v[0]) });
      nav.append(b);
      return [v[0], b];
    }));
    nav.addEventListener("keydown", e => {
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      const i = VIEWS.findIndex(v => v[0] === view), n = VIEWS[(i + step + VIEWS.length) % VIEWS.length][0];
      go(n); tabs[n].focus();
    });
    const printSheet = h("div", { class: "print-sheet" });
    document.body.append(printSheet);
    const pickTable = h("input", { type: "file", accept: ".xlsx,.xls,.csv,.tsv", hidden: true, id: "pick-table", "aria-label": "选择表格" });
    const pickJson = h("input", { type: "file", accept: ".json,application/json", hidden: true, id: "pick-json", "aria-label": "选择存档" });
    let importMode = "replace";
    pickTable.addEventListener("change", U.run(async () => { const f = pickTable.files[0]; pickTable.value = ""; if (f) await importTable(f); }));
    pickJson.addEventListener("change", U.run(async () => { const f = pickJson.files[0]; pickJson.value = ""; if (f) await restore(f); }));
    document.body.append(pickTable, pickJson);

    // ---------- 状态 ----------
    function commit(change, options = {}) {
      const draft = JSON.parse(JSON.stringify(state));
      try {
        change(draft);
        // 删除或改类型后，去掉已失效的延后设置
        const outs = new Set(draft.entries.filter(e => e.type === "out" || e.type === "支出").map(e => e.id));
        for (const id of Object.keys(draft.defer)) if (!outs.has(id)) delete draft.defer[id];
        const next = D.project(draft);
        history.push(state);
        if (history.length > HISTORY) history.shift();
        state = next.state; result = next;
      } catch (e) {
        U.notice(e.message.replace(/^第\d+行/, ""), true);
        if (!options.keep) render();
        return false;
      }
      notice.className = "notice";
      if (options.keep) renderHead(); else render();
      return true;
    }
    function undo() {
      if (!history.length) return;
      state = history.pop(); result = D.project(state);
      render();
      U.notice(L("已撤销上一步", "Last change undone"));
    }
    function go(name) { view = name; notice.className = "notice"; render(); window.scrollTo(0, 0); }
    const setDelay = n => commit(d => { d.delay = n; });
    const setDefer = (id, n) => commit(d => { if (String(n).trim() === "" || Number(n) === 0) delete d.defer[id]; else d.defer[id] = n; });

    const labels = () => {
      const parts = [], brief = [];
      if (state.delay) { parts.push(L("回款延期 " + state.delay + " 天", "Receipts " + state.delay + " days late")); brief.push(L("延期 " + state.delay + " 天", state.delay + "d late")); }
      if (result.deferCount) { parts.push(L("延后付款 " + result.deferCount + " 笔", result.deferCount + " payments postponed")); if (!brief.length) brief.push(L("付款延后", "Postponed")); }
      return {
        base: L("按时回款", "On time"),
        stress: parts.join(L("、", ", ")) || L("延期 0 天", "0 days late"),
        short: (brief.join("") || L("延期 0 天", "0d late")) + (state.delay && result.deferCount ? L("＋延付", " + moved") : "")
      };
    };
    const button = (zh, english, fn, cls = "") => { const b = U.button(L(zh, english), fn); b.className = "btn " + cls; return b; };
    const field = (label, control, cls = "") => h("label", { class: "field " + cls }, [raw("span", "", label), control]);
    function control(type, value, label, onchange, extra = {}) {
      const n = h("input", { type, "aria-label": label, step: type === "number" ? "any" : null, ...extra });
      n.value = value;
      if (onchange) n.addEventListener("change", () => onchange(n.value, n));
      return n;
    }
    function select(options, value, label, onchange) {
      const n = h("select", { "aria-label": label }, options.map(o => { const p = raw("option", "", o[1]); p.value = o[0]; return p; }));
      n.value = value;
      n.addEventListener("change", () => onchange(n.value, n));
      return n;
    }
    function delaySwitch() {
      const box = h("div", { class: "segmented", role: "group", "aria-label": L("回款整体延期天数", "Days all receipts arrive late") });
      for (const n of D.DELAYS) {
        const b = h("button", { type: "button", class: n === state.delay ? "is-on" : "", "aria-pressed": n === state.delay, "data-delay": n, onclick: () => { setDelay(n); document.querySelector("#view-" + view + ' [data-delay="' + n + '"]')?.focus(); } });
        b.append(raw("span", "", L(n + " 天", n + "d")));
        box.append(b);
      }
      return h("div", { class: "delay-control" }, [raw("span", "delay-label", L("回款延期", "Receipts late by")), box]);
    }
    function table(columns, rows, cls = "") {
      return h("div", { class: "table-wrap " + cls }, h("table", {}, [
        h("thead", {}, h("tr", {}, columns.map(c => raw("th", c.num ? "numeric" : "", c.label)))),
        h("tbody", {}, rows.map(r => h("tr", { class: r.rowClass || "" }, columns.map(c => {
          const v = c.value(r);
          return v instanceof Node ? h("td", { class: c.num ? "numeric" : "" }, v) : raw("td", (c.num ? "numeric " : "") + (c.tone && c.tone(r) ? "tone-" + c.tone(r) : ""), v ?? "");
        }))))
      ]));
    }
    const card = (heading, kids, cls = "") => h("section", { class: "card " + cls }, [raw("h3", "", heading)].concat(kids));

    // ---------- 仪表盘 ----------
    const chartHost = h("div", { class: "chart-host" }), chart = C.mount(chartHost, labels);
    const kpiRow = h("div", { class: "kpi-row" }), chartHead = h("div", { class: "chart-head" }), chartFoot = h("div", { class: "chart-foot" }), lower = h("div", { class: "lower-row" });
    panes.dashboard.append(kpiRow, h("section", { class: "card chart-card" }, [chartHead, chartHost, chartFoot]), lower);

    function kpi(name, value, unit, badge, second, cls = "") {
      return h("article", { class: "kpi-card " + cls }, [
        h("div", { class: "kpi-top" }, [raw("span", "kpi-name", name), badge]),
        h("div", { class: "kpi-main" }, [raw("strong", "", value), unit ? raw("span", "kpi-unit", unit) : null]),
        h("div", { class: "kpi-second" }, second)
      ]);
    }
    const second = (text, cls) => [h("i", { class: "key is-stress" }), raw("span", cls || "", text)];
    function drawKpis() {
      const { base: b, stress: s } = result, lab = labels().short + L("：", ": "), unit = state.currency;
      // 徽章说明大字（按时回款），第二行颜色说明推演结果
      const level = n => n < 0 ? "loss" : n < state.reserve ? "thin" : "healthy";
      const midMonth = b.maxGap ? b.lowestDate : s.lowestDate;
      const isMid = midMonth !== D.monthEnd(midMonth);
      const span = result.start.slice(0, 4) === result.end.slice(0, 4) ? day(result.start) + L("至", " – ") + day(result.end) : result.start + L(" 至 ", " – ") + result.end;
      const sign = s.closing - b.closing;
      U.clear(kpiRow).append(
        kpi(L("期初可用余额", "Opening balance"), amt(state.opening), unit, pill(level(state.opening)),
          raw("span", "", span)),
        kpi(L("预测期末余额", "Closing balance"), amt(b.closing), unit, pill(level(b.closing)),
          second(lab + amt(s.closing) + (sign ? L("，差 ", ", ") + (sign > 0 ? "+" : "−") + amt(Math.abs(sign)) : ""), "t-" + level(s.closing))),
        kpi(L("首次低于安全预留日", "First day below reserve"), b.firstBelow ? day(b.firstBelow) : L("全程安全", "Always safe"), b.firstBelow ? C.weekday(b.firstBelow) : "", pill(b.tone),
          second(lab + (!s.firstBelow ? L("全程安全", "always safe") : s.firstBelow === s.firstNegative ? L(day(s.firstBelow) + "直接透支", "overdrawn " + day(s.firstBelow)) : day(s.firstBelow) + (s.firstNegative ? L("，" + day(s.firstNegative) + "透支", ", overdrawn " + day(s.firstNegative)) : "")), "t-" + s.tone)),
        kpi(isMid || !(b.maxGap || s.maxGap) ? L("月中最大资金缺口", "Largest mid-month gap") : L("最大资金缺口", "Largest gap"), amt(b.maxGap), unit, pill(b.tone),
          second(lab + amt(s.maxGap) + (s.maxGap ? L("（", " (") + day(s.lowestDate) + L("）", ")") : ""), "t-" + s.tone), b.maxGap ? "tone-" + b.tone : "")
      );
    }
    function drawChartCard() {
      const { base: b, stress: s } = result, lab = labels();
      let line;
      if (!s.maxGap && !b.maxGap) line = L("两种情况下，每天的余额都不低于预留线。", "The balance stays above the reserve every day in both cases.");
      else if (!s.maxGap) line = L("按当前安排，余额全程不低于预留线。", "With this plan the balance never drops below the reserve.");
      else line = L(day(s.firstBelow) + "前备好 " + amt(s.maxGap) + " " + state.currency + "，全程都能守住预留线。", "Have " + amt(s.maxGap) + " " + state.currency + " ready before " + day(s.firstBelow) + " to stay above the reserve throughout.");
      U.clear(chartHead).append(h("div", { class: "chart-title" }, [raw("h2", "", L("每日现金余额趋势", "Daily cash balance")), raw("p", "", line)]), delaySwitch());
      const legend = h("div", { class: "legend" }, [
        h("span", {}, [h("i", { class: "key is-base" }), raw("span", "", L("按时回款余额", "On-time balance"))]),
        h("span", {}, [h("i", { class: "key is-stress" }), raw("span", "", L("推演余额：", "Scenario: ") + lab.stress + (result.same ? L("（与按时重合）", " (same as on time)") : ""))]),
        h("span", {}, [h("i", { class: "key is-reserve" }), raw("span", "", L("最低安全预留", "Safety reserve"))]),
        h("span", {}, [h("i", { class: "key is-gap" }), raw("span", "", L("低于预留的缺口", "Below-reserve gap"))])
      ]);
      const remarks = coverage();
      U.clear(chartFoot).append(legend, remarks.length ? raw("p", "coverage", remarks.join(L("；", "; "))) : "");
      chart.update(result);
    }
    function coverage() {
      const out = [], l = result.stress.late, b = result.base.late;
      if (result.beforeCount) out.push(L("起始日前 " + result.beforeCount + " 笔已算在期初余额里", result.beforeCount + " entries before the start date are treated as part of the opening balance"));
      if (l.inCount) out.push(L(l.inCount + " 笔回款共 " + amt(l.in) + " 在" + day(result.end) + "之后才到账", l.inCount + (l.inCount === 1 ? " receipt totalling " : " receipts totalling ") + amt(l.in) + " due after " + day(result.end)));
      if (l.outCount) out.push(L(l.outCount + " 笔付款共 " + amt(l.out) + " 在" + day(result.end) + "之后支付", l.outCount + (l.outCount === 1 ? " payment totalling " : " payments totalling ") + amt(l.out) + " due after " + day(result.end)));
      if (b.inCount + b.outCount) out.push(L("其中有些收支的原定日期就晚于截止日", "Some of these were already dated after the end date"));
      return out;
    }
    function monthTable(series, cls) {
      return table([
        { label: L("月份", "Month"), value: r => C.monthName(r.month) },
        { label: L("月底余额", "Month end"), num: true, value: r => amt(r.closing), tone: r => r.closing < 0 ? "loss" : r.closing < state.reserve ? "thin" : "" },
        { label: L("当月最低", "Month low"), num: true, value: r => amt(r.lowest), tone: r => r.tone === "healthy" ? "" : r.tone },
        { label: L("最低日", "Low day"), value: r => day(r.lowestDate) },
        { label: L("状态", "Status"), value: r => r.hidden ? raw("span", "badge tone-" + r.tone, L("月底够、月中缺", "Hidden mid-month")) : pill(r.tone) }
      ], series.months, cls);
    }
    // 工资、社保、税费有法定期限，不建议延后
    const FIXED = /工资|薪|社保|公积金|税|salar|wage|payroll|\btax/i;
    const movable = limit => D.suggestDeferrals(result, Infinity).filter(x => !FIXED.test(x.item)).slice(0, limit);
    function suggestions(limit) {
      const list = movable(limit);
      if (!result.stress.maxGap) return raw("p", "calm", L("当前没有缺口，付款不需要延后。", "No gap now, so no payment needs to move."));
      if (!list.length) return raw("p", "calm", L("只延后一笔付款补不上最大的缺口，需要提前筹款或催回款。", "Moving a single payment cannot reduce the largest gap. Arrange funds or collect earlier."));
      return h("div", { class: "suggest-list" }, list.map(x => h("div", { class: "suggest" }, [
        h("div", { class: "suggest-text" }, [
          raw("strong", "", (x.item || L("支出", "Payment")) + " " + amt(x.amount)),
          raw("span", "", day(x.from) + " → " + day(x.to) + L("，缺口降到 ", ", gap falls to ") + amt(x.gapAfter))
        ]),
        button("延后 " + x.days + " 天", "Move " + x.days + "d", () => setDefer(x.id, x.total), "small")
      ])));
    }
    function drawLower() {
      const lab = labels();
      const reset = result.deferCount ? button("恢复原定付款日", "Restore payment dates", () => commit(d => { d.defer = {}; }), "small ghost") : null;
      U.clear(lower).append(
        h("section", { class: "card" }, [h("div", { class: "card-head" }, [raw("h3", "", L("月底与月中对照", "Month end vs month low")), raw("span", "scope", lab.stress)]), monthTable(result.stress, "compact")]),
        h("section", { class: "card" }, [h("div", { class: "card-head" }, [raw("h3", "", L("哪笔付款延后最有用", "Which payment helps most if moved")), reset || raw("span", "scope", L("工资、税费不列入", "Wages and tax excluded"))]), suggestions(3)])
      );
    }

    // ---------- 日期明细 ----------
    function sorted() { return [...state.entries].sort((a, b) => a.date.localeCompare(b.date) || (a.type === b.type ? 0 : a.type === "in" ? -1 : 1)); }
    const TYPES = () => [["in", L("收入", "Income")], ["out", L("支出", "Expense")]];
    function drawEntries() {
      const pane = U.clear(panes.entries);
      const setter = key => v => commit(d => { d[key] = v; });
      pane.append(card(L("资金设置", "Cash settings"), h("div", { class: "param-grid" }, [
        field(L("期初可用余额", "Opening balance"), control("number", state.opening, L("期初可用余额", "Opening balance"), setter("opening"), { id: "d-opening" })),
        field(L("最低安全预留", "Safety reserve"), control("number", state.reserve, L("最低安全预留", "Safety reserve"), setter("reserve"), { id: "d-reserve", min: 0 })),
        field(L("币种", "Currency"), control("text", state.currency, L("币种", "Currency"), setter("currency"), { id: "d-currency", maxlength: 20 })),
        field(L("起始日期", "Start date"), control("date", result.start, L("起始日期", "Start date"), setter("start"), { id: "d-start" })),
        field(L("截止日期", "End date"), control("date", result.end, L("截止日期", "End date"), setter("end"), { id: "d-end" }))
      ])));

      const date = control("date", sorted().at(-1).date, L("日期", "Date"), null, { id: "new-date" });
      const type = select(TYPES(), "out", L("类型", "Type"), () => {});
      const item = control("text", "", L("项目", "Item"), null, { id: "new-item", maxlength: 200, placeholder: L("例如：采购货款", "For example: purchase payment") });
      const amount = control("number", "", L("金额", "Amount"), null, { id: "new-amount", min: 0 });
      type.id = "new-type";
      const form = h("form", { class: "add-form" }, [
        field(L("日期", "Date"), date), field(L("类型", "Type"), type), field(L("项目", "Item"), item, "grow"), field(L("金额", "Amount"), amount),
        h("button", { type: "submit", class: "btn primary" }, raw("span", "", L("添加一笔", "Add entry")))
      ]);
      form.addEventListener("submit", e => {
        e.preventDefault();
        if (String(amount.value).trim() === "") return U.notice(L("请填写金额", "Enter an amount"), true);
        if (commit(d => { d.entries.push({ id: nextId(), date: date.value, type: type.value, item: item.value, amount: amount.value, note: "" }); })) U.notice(L("已添加一笔", "Entry added"));
      });

      const listed = h("div", {});
      const search = control("search", keyword, L("查找项目", "Find an item"), null, { placeholder: L("查找项目或备注", "Find an item or note") });
      search.addEventListener("input", () => { keyword = search.value; page = 0; list(); });
      const filter = select([["", L("全部收支", "All entries")], ...TYPES()], typeFilter, L("按类型筛选", "Filter by type"), v => { typeFilter = v; page = 0; list(); });
      function list() {
        const key = keyword.trim().toLowerCase();
        const rows = sorted().filter(e => (!typeFilter || e.type === typeFilter) && (!key || (e.item + " " + e.note).toLowerCase().includes(key)));
        page = Math.min(page, Math.max(0, Math.ceil(rows.length / PAGE) - 1));
        const edit = (e, k) => (v, node) => {
          const ok = commit(d => { d.entries.find(x => x.id === e.id)[k] = v; }, { keep: true });
          if (!ok) node.value = state.entries.find(x => x.id === e.id)[k];
        };
        U.clear(listed).append(
          rows.length ? h("div", { class: "table-wrap entry-table" }, h("table", {}, [
            h("thead", {}, h("tr", {}, [L("日期", "Date"), L("类型", "Type"), L("项目", "Item"), L("金额", "Amount"), L("备注", "Note"), L("操作", "Action")].map(t => raw("th", "", t)))),
            h("tbody", {}, rows.slice(page * PAGE, (page + 1) * PAGE).map(e => h("tr", { "data-id": e.id }, [
              h("td", {}, control("date", e.date, L("日期", "Date"), edit(e, "date"))),
              h("td", {}, select(TYPES(), e.type, L("类型", "Type"), edit(e, "type"))),
              h("td", { class: "wide-cell" }, control("text", e.item, L("项目", "Item"), edit(e, "item"), { maxlength: 200 })),
              h("td", {}, control("number", e.amount, L("金额", "Amount"), edit(e, "amount"), { min: 0 })),
              h("td", {}, control("text", e.note, L("备注", "Note"), edit(e, "note"), { maxlength: 200 })),
              h("td", {}, button("删除", "Delete", () => commit(d => { d.entries = d.entries.filter(x => x.id !== e.id); }), "small"))
            ])))
          ])) : raw("p", "empty", L("没有符合条件的收支", "No matching entries")),
          pager(rows.length, page, PAGE, n => { page = n; list(); })
        );
      }
      list();
      pane.append(h("section", { class: "card" }, [
        h("div", { class: "card-head" }, [raw("h3", "", L("收支明细", "Entries")), h("div", { class: "head-tools" }, [search, filter, button("导入表格", "Import", () => go("files"), "small")])]),
        form, listed
      ]));
    }
    function pager(total, current, size, to) {
      const pages = Math.max(1, Math.ceil(total / size));
      const prev = button("上一页", "Previous", () => to(current - 1), "small"), next = button("下一页", "Next", () => to(current + 1), "small");
      prev.disabled = current <= 0; next.disabled = current >= pages - 1;
      return h("div", { class: "actions pager" }, [prev, raw("span", "page-state", L("第 " + (current + 1) + " / " + pages + " 页，共 " + total + " 行", "Page " + (current + 1) + " / " + pages + ", " + total + " rows")), next]);
    }

    // ---------- 情景推演 ----------
    function drawScenario() {
      const pane = U.clear(panes.scenario);
      const custom = control("number", state.delay, L("自定义延期天数", "Custom days late"), v => commit(d => { d.delay = v; }), { min: 0, max: D.MAX_DELAY, step: 1, id: "custom-delay" });
      const days = [...new Set([...D.DELAYS, state.delay])].sort((a, b) => a - b), rows = D.compareDelays(state, days);
      for (const r of rows) if (r.delay === state.delay) r.rowClass = "is-current";
      pane.append(h("section", { class: "card" }, [
        h("div", { class: "card-head" }, [raw("h3", "", L("回款延期", "Late receipts")), h("div", { class: "head-tools" }, [delaySwitch(), h("label", { class: "inline-field" }, [raw("span", "", L("自定义", "Custom")), custom])])]),
        table([
          { label: L("回款延期", "Days late"), value: r => L(r.delay + " 天", r.delay + " days") },
          { label: L("首次低于预留", "First below reserve"), value: r => r.firstBelow || L("全程安全", "Always safe") },
          { label: L("最低余额", "Lowest balance"), num: true, value: r => amt(r.lowest), tone: r => r.tone === "healthy" ? "" : r.tone },
          { label: L("最低日", "Lowest day"), value: r => r.lowestDate },
          { label: L("最大缺口", "Largest gap"), num: true, value: r => amt(r.maxGap) },
          { label: L("低于预留天数", "Days below"), num: true, value: r => String(r.belowDays) },
          { label: L("期末余额", "Closing"), num: true, value: r => amt(r.closing) },
          { label: L("状态", "Status"), value: r => pill(r.tone) }
        ], rows)
      ]));
      const effective = new Map(movable(Infinity).map(x => [x.id, x]));
      const outs = state.entries.filter(e => e.type === "out" && e.date >= result.start && e.date <= result.end).sort((a, b) => b.amount - a.amount || a.date.localeCompare(b.date));
      const shown = outs.filter((e, i) => i < 20 || state.defer[e.id]);
      pane.append(h("section", { class: "card" }, [
        h("div", { class: "card-head" }, [raw("h3", "", L("大额付款延后", "Postpone large payments")), h("div", { class: "head-tools" }, [
          raw("span", "scope", outs.length > shown.length ? L("金额最大的 " + shown.length + " 笔", "Largest " + shown.length) : L("按金额从大到小", "Largest first")),
          button("清除付款延后", "Clear postponements", () => commit(d => { d.defer = {}; }), "small")
        ])]),
        shown.length ? table([
          { label: L("付款项目", "Payment"), value: e => e.item || L("支出", "Expense") },
          { label: L("金额", "Amount"), num: true, value: e => amt(e.amount) },
          { label: L("原定日期", "Planned"), value: e => e.date },
          { label: L("延后天数", "Days later"), value: e => control("number", state.defer[e.id] || 0, L("延后天数：", "Days later: ") + e.item, v => setDefer(e.id, v), { min: 0, max: D.MAX_DEFER, step: 1, class: "days-input", "data-defer": e.id }) },
          { label: L("推演付款日", "New date"), value: e => D.addDays(e.date, state.defer[e.id] || 0) },
          { label: L("再延后的效果", "If moved further"), value: e => { const x = effective.get(e.id); return x ? L("再延 " + x.days + " 天，缺口降到 " + amt(x.gapAfter), x.days + " more days, gap " + amt(x.gapAfter)) : FIXED.test(e.item) ? L("有法定期限，不建议延后", "Legal deadline, do not move") : "—"; } }
        ], shown) : raw("p", "empty", L("期间内没有付款", "No payments in this period"))
      ]));
    }

    // ---------- 每日余额 ----------
    function gapTable() {
      const rows = [...result.base.windows.map(w => ({ ...w, who: L("按时回款", "On time") })), ...(result.same ? [] : result.stress.windows.map(w => ({ ...w, who: labels().stress })))];
      if (!rows.length) return raw("p", "calm", L("全程没有低于预留的日子。", "No day falls below the reserve."));
      return table([
        { label: L("情景", "Case"), value: r => r.who }, { label: L("开始日", "From"), value: r => r.start }, { label: L("结束日", "To"), value: r => r.end },
        { label: L("天数", "Days"), num: true, value: r => String(r.days) }, { label: L("最低余额", "Lowest"), num: true, value: r => amt(r.lowest), tone: r => r.tone },
        { label: L("最低日", "Lowest day"), value: r => r.lowestDate }, { label: L("最大缺口", "Largest gap"), num: true, value: r => amt(r.gap) }, { label: L("状态", "Status"), value: r => pill(r.tone) }
      ], rows);
    }
    function drawLedger() {
      const pane = U.clear(panes.ledger), { base: b, stress: s } = result, size = 31;
      let rows = result.dates.map((date, i) => ({ date, i }));
      if (ledgerOnly) rows = rows.filter(r => b.gap[r.i] || s.gap[r.i]);
      ledgerPage = Math.min(ledgerPage, Math.max(0, Math.ceil(rows.length / size) - 1));
      const only = h("input", { type: "checkbox", id: "only-gap" });
      only.checked = ledgerOnly;
      only.addEventListener("change", () => { ledgerOnly = only.checked; ledgerPage = 0; drawLedger(); });
      const names = i => [...new Set([...(b.events.get(i) || []), ...(s.events.get(i) || [])].map(e => e.item).filter(Boolean))].join("、");
      const t = arr => r => arr.tones[r.i] === "healthy" ? "" : arr.tones[r.i];
      pane.append(
        card(L("缺口预警", "Shortfall periods"), gapTable()),
        h("section", { class: "card" }, [
          h("div", { class: "card-head" }, [raw("h3", "", L("每日资金余额", "Daily balances")), h("label", { class: "check" }, [only, raw("span", "", L("只看有缺口的日子", "Only days with a gap"))])]),
          table([
            { label: L("日期", "Date"), value: r => r.date + " " + C.weekday(r.date) },
            { label: L("按时流入", "In, on time"), num: true, value: r => amt(b.inflow[r.i]) }, { label: L("按时流出", "Out, on time"), num: true, value: r => amt(b.outflow[r.i]) },
            { label: L("按时余额", "Balance, on time"), num: true, value: r => amt(b.balance[r.i]), tone: t(b) },
            { label: L("推演流入", "In, scenario"), num: true, value: r => amt(s.inflow[r.i]) }, { label: L("推演流出", "Out, scenario"), num: true, value: r => amt(s.outflow[r.i]) },
            { label: L("推演余额", "Balance, scenario"), num: true, value: r => amt(s.balance[r.i]), tone: t(s) },
            { label: L("推演缺口", "Gap, scenario"), num: true, value: r => amt(s.gap[r.i]) }, { label: L("当日收支", "Entries"), value: r => names(r.i) }
          ], rows.slice(ledgerPage * size, (ledgerPage + 1) * size), "ledger-table"),
          pager(rows.length, ledgerPage, size, n => { ledgerPage = n; drawLedger(); })
        ])
      );
    }

    // ---------- 导入导出 ----------
    const translated = rows => {
      if (!C.en()) return rows;
      const t = root.PandaoLang.t;
      return rows.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [t(k), typeof v === "string" && ["状态", "按时状态", "推演状态", "类型"].includes(k) ? t(v) : v])));
    };
    function exportBook() {
      const book = XLSX.utils.book_new(), gaps = D.gapRows(result);
      const add = (name, rows) => {
        const safe = translated(rows).map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, U.safeCell(v)])));
        const sheet = XLSX.utils.json_to_sheet(safe);
        sheet["!cols"] = Object.keys(safe[0]).map(k => ({ wch: Math.max(12, k.length * 2 + 2) }));
        XLSX.utils.book_append_sheet(book, sheet, name);
      };
      add(L("每日资金余额", "Daily balances"), D.dailyRows(result));
      add(L("缺口预警清单", "Shortfall periods"), gaps.length ? gaps : [{ "状态": L("全程没有低于预留的日子", "No day falls below the reserve") }]);
      add(L("推演条件", "Assumptions"), [
        ["期初可用余额", state.opening], ["最低安全预留", state.reserve], ["币种", state.currency], ["起始日期", result.start], ["截止日期", result.end], ["回款延期天数", state.delay], ["延后付款笔数", result.deferCount]
      ].map(([k, v]) => ({ "条件": C.en() ? root.PandaoLang.t(k) : k, "数值": v })));
      XLSX.writeFile(book, L("每日资金余额与缺口清单", "daily-cash-balance") + ".xlsx");
      U.notice(L("已导出表格，含每日余额、缺口清单和推演条件", "Exported daily balances, shortfall periods and assumptions"));
    }
    const csv = (name, rows) => { U.download(name + ".csv", D.toCsv(translated(rows)), "text/csv;charset=utf-8"); U.notice(L("已导出 CSV", "CSV exported")); };
    function save() {
      let monthly = null;
      try { const p = workbench.params(); root.Planning.cashflow(workbench.records(), p.opening, p.reserve); monthly = { records: workbench.records(), params: p }; }
      catch (e) { throw Error(L("月度预算里有没填好的内容，请先改好再保存：", "Fix the monthly budget before saving: ") + e.message); }
      U.download(L("现金流存档", "cashflow-backup") + "-" + result.start + ".json", D.serialize(state, { monthly }), "application/json");
      U.notice(L("已保存到本机文件", "Saved to a local file"));
    }
    async function restore(file) {
      if (file.size > 10 * 1024 * 1024) throw Error("请选择小于10 MB的存档");
      const data = D.deserialize(await file.text());
      if (!commit(d => { Object.assign(d, data.daily); })) return;
      if (data.monthly) workbench.load(data.monthly);
      go("dashboard");
      U.notice(L("已读取存档，共 " + state.entries.length + " 笔收支", "Backup restored with " + state.entries.length + " entries"));
    }
    async function importTable(file) {
      const data = await U.readRows(file, D.DATE_HEADERS, ["日期", "类型", "项目", "金额", "备注", "收入", "支出"]);
      const list = D.entriesFromTable(data.headers, data.rows, nextId() + "-"), append = importMode === "append";
      const ok = commit(d => {
        if (append) d.entries = d.entries.concat(list);
        else { d.entries = list; d.defer = {}; }
        // 换成新资料后，日期范围跟着明细走
        const range = d.entries.map(e => e.date).sort();
        if (!append || range[0] < result.start) d.start = append ? result.start : range[0];
        d.end = "";
      });
      if (!ok) return;
      page = ledgerPage = 0;
      go("dashboard");
      U.notice(L("已读取 " + list.length + " 笔收支，请核对期初余额和起始日期", "Read " + list.length + " entries. Check the opening balance and start date."));
    }
    function template() {
      U.exportRows("日期明细模板.xlsx", sample(C.en()).entries.slice(0, 7).map(e => ({ "日期": e.date, "类型": e.type === "in" ? L("收入", "Income") : L("支出", "Expense"), "项目": e.item, "金额": e.amount, "备注": "" })));
    }
    function printPage() { buildPrint(); window.print(); }
    function drawFiles() {
      const pane = U.clear(panes.files);
      const mode = select([["replace", L("替换现有明细", "Replace current entries")], ["append", L("追加到现有明细", "Add to current entries")]], importMode, L("导入方式", "Import mode"), v => { importMode = v; });
      const block = (heading, text, buttons) => h("section", { class: "card file-card" }, [raw("h3", "", heading), raw("p", "", text), h("div", { class: "actions" }, buttons)]);
      pane.append(h("div", { class: "file-grid" }, [
        block(L("导入日期明细", "Import dated entries"), L("支持 Excel、CSV、TSV。列名用「日期、类型、项目、金额」，或「日期、项目、收入、支出」。", "Excel, CSV or TSV. Use Date, Type, Item, Amount, or Date, Item, Income, Expense."), [mode, button("选择表格", "Choose file", () => pickTable.click(), "primary"), button("下载模板", "Template", template)]),
        block(L("导出表格", "Export spreadsheets"), L("Excel 文件含每日余额、缺口清单和推演条件三张表。", "The Excel file holds daily balances, shortfall periods and assumptions."), [
          button("导出 Excel", "Excel", exportBook, "primary"),
          button("每日余额 CSV", "Daily CSV", () => csv(L("每日资金余额", "daily-balances"), D.dailyRows(result))),
          button("缺口清单 CSV", "Gaps CSV", () => { const g = D.gapRows(result); if (!g.length) throw Error(L("全程没有低于预留的日子，没有缺口可导出", "No shortfall to export")); csv(L("缺口预警清单", "shortfall-periods"), g); })]),
        block(L("资金安排决策单", "Cash decision sheet"), L("A4 白底，含余额图、缺口时段和付款安排，可打印或存成 PDF。", "White A4 page with the balance chart, shortfall periods and payment plan."), [button("打印决策单", "Print", printPage, "primary")]),
        block(L("本地存档", "Local backup"), L("保存全部收支、推演设置和月度预算，下次读回接着用。", "Save all entries, scenario settings and the monthly budget, then restore them later."), [button("保存存档", "Save backup", save, "primary"), button("读取存档", "Restore", () => pickJson.click())])
      ]), h("div", { class: "actions" }, [button("恢复示例", "Load sample", () => { if (commit(d => { Object.assign(d, sample(C.en())); })) go("dashboard"); }, "small ghost")]));
    }

    // ---------- 月度预算带入 ----------
    function drawBridge() {
      const a = control("number", 25, L("每月收款日", "Receipt day"), null, { min: 1, max: 31, step: 1, id: "bridge-in" }), b = control("number", 10, L("每月付款日", "Payment day"), null, { min: 1, max: 31, step: 1, id: "bridge-out" });
      U.clear(bridge).append(raw("h2", "", L("把月度预算带到日期明细", "Turn the monthly budget into dated entries")), h("div", { class: "bridge-row" }, [
        field(L("每月收款日", "Receipt day"), a), field(L("每月付款日", "Payment day"), b),
        button("带入日期明细", "Create dated entries", () => {
          const p = workbench.params(), list = D.entriesFromMonths(workbench.records(), a.value, b.value);
          const months = workbench.records().map(r => String(r.month)).sort();
          if (commit(d => { Object.assign(d, { entries: list, defer: {}, opening: p.opening, reserve: p.reserve, currency: p.currency, start: months[0] + "-01", end: "" }); })) { go("dashboard"); U.notice(L("已用月度预算生成 " + list.length + " 笔日期明细，可撤销", "Created " + list.length + " dated entries. You can undo this.")); }
        }, "primary")
      ]));
    }

    // ---------- 打印 ----------
    function buildPrint() {
      const { base: b, stress: s } = result, lab = labels(), next = movable(3), moved = state.entries.filter(e => state.defer[e.id]);
      const compare = [
        [L("期末余额", "Closing balance"), r => amt(r.closing)], [L("首次低于预留日", "First day below reserve"), r => r.firstBelow || L("全程安全", "Always safe")],
        [L("首次透支日", "First overdrawn day"), r => r.firstNegative || L("没有透支", "None")], [L("最低余额", "Lowest balance"), r => amt(r.lowest) + L("（", " (") + r.lowestDate + L("）", ")")],
        [L("最大资金缺口", "Largest gap"), r => amt(r.maxGap)], [L("低于预留天数", "Days below reserve"), r => String(r.belowDays)]
      ];
      const payments = [...moved.map(e => ({ item: e.item, amount: e.amount, from: e.date, to: D.addDays(e.date, state.defer[e.id]), effect: L("已列入推演", "In scenario") })),
        ...next.map(x => ({ item: x.item, amount: x.amount, from: x.from, to: x.to, effect: L("缺口降到 ", "Gap falls to ") + amt(x.gapAfter) }))];
      U.clear(printSheet).append(
        h("header", {}, [raw("h1", "", L("资金安排决策单", "Cash decision sheet")), raw("p", "", result.start + L(" 至 ", " to ") + result.end + L("　币种：", "  Currency: ") + state.currency + L("　期初余额：", "  Opening: ") + amt(state.opening) + L("　最低预留：", "  Reserve: ") + amt(state.reserve))]),
        table([{ label: L("对比项", "Measure"), value: r => r[0] }, { label: L("按时回款", "On time"), num: true, value: r => r[1](b) }, { label: lab.stress, num: true, value: r => r[1](s) }], compare),
        h("div", { class: "print-chart" }, C.draw(result, 680, 230, lab).svg),
        h("div", { class: "legend" }, [h("span", {}, [h("i", { class: "key is-base" }), raw("span", "", lab.base)]), h("span", {}, [h("i", { class: "key is-stress" }), raw("span", "", lab.stress)])]),
        raw("h2", "", L("缺口时段", "Shortfall periods")), gapTable(),
        raw("h2", "", L("付款安排", "Payment plan")),
        payments.length ? table([
          { label: L("付款项目", "Payment"), value: r => r.item }, { label: L("金额", "Amount"), num: true, value: r => amt(r.amount) }, { label: L("原定日", "Planned"), value: r => r.from }, { label: L("可延后至", "Move to"), value: r => r.to },
          { label: L("效果", "Effect"), value: r => r.effect }, { label: L("决定", "Decision"), value: () => L("□ 照付　□ 延后", "□ Pay  □ Move") }
        ], payments) : raw("p", "calm", L("没有需要延后的付款。", "No payment needs to move.")),
        coverage().length ? raw("p", "coverage", coverage().join(L("；", "; "))) : "",
        h("div", { class: "sign" }, [raw("span", "", L("决定人：", "Decided by:")), raw("span", "", L("日期：", "Date:"))])
      );
    }
    window.addEventListener("beforeprint", () => { if (view !== "monthly") buildPrint(); });

    // ---------- 总渲染 ----------
    function renderHead() {
      const v = VIEWS.find(x => x[0] === view);
      for (const x of VIEWS) {
        const on = x[0] === view;
        tabs[x[0]].className = "nav-item" + (on ? " is-active" : "");
        tabs[x[0]].setAttribute("aria-selected", on);
        tabs[x[0]].tabIndex = on ? 0 : -1;
        U.clear(tabs[x[0]]).append(raw("span", "", L(x[1], x[2])));
        panes[x[0]].hidden = !on;
      }
      const set = (n, text) => { n.setAttribute("data-user-content", ""); n.textContent = text; };
      set(eyebrow, L("现金流预测工具", "Cash flow forecast"));
      set(title, L(v[1], v[2]));
      set(subtitle, L(v[3], v[4]));
      document.body.dataset.view = view;
      const back = button("撤销", "Undo", undo, "undo");
      back.disabled = !history.length;
      U.clear(tools).append(...(view === "monthly" ? [] : [back, button("导入明细", "Import", () => go("files"), "wide-only"), button("打印决策单", "Print", printPage, "wide-only"), button("导出 Excel", "Export", exportBook, "primary")]));
    }
    function render() {
      renderHead();
      if (view === "dashboard") { drawKpis(); drawChartCard(); drawLower(); }
      else if (view === "entries") drawEntries();
      else if (view === "scenario") drawScenario();
      else if (view === "ledger") drawLedger();
      else if (view === "files") drawFiles();
      else if (view === "monthly") drawBridge();
    }
    document.addEventListener("pandao-language", () => {
      // 还是原样的示例才换成对应语言，用户自己的内容不翻译
      const other = sample(!C.en()), mine = sample(C.en());
      if (JSON.stringify(state.entries) === JSON.stringify(other.entries)) {
        state = { ...state, entries: mine.entries, currency: state.currency === other.currency ? mine.currency : state.currency };
        result = D.project(state);
      }
      workbench.recalc();
      render();
    });
    render();
    // 语言按钮由翻译层稍后插入，初次加载完成后按所选语言再画一次
    document.addEventListener("DOMContentLoaded", render, { once: true });
    return { get state() { return JSON.parse(JSON.stringify(state)); }, get result() { return result; }, go };
  }
  root.CashDashboard = { start };
})(globalThis);
