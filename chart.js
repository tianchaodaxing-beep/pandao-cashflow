(function (root) {
  "use strict";
  // 每日余额双折线图：按实际像素宽度绘制，逐日取值，不做平滑。
  const U = root.Pandao, NS = "http://www.w3.org/2000/svg", h = U.h;
  let seq = 0;
  const en = () => !!root.PandaoLang && root.PandaoLang.language === "en";
  const L = (zh, english) => en() ? english : zh;
  const WEEK = [["周日", "Sun"], ["周一", "Mon"], ["周二", "Tue"], ["周三", "Wed"], ["周四", "Thu"], ["周五", "Fri"], ["周六", "Sat"]];
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function s(tag, attrs, text) {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, String(v));
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function amount(n) {
    return new Intl.NumberFormat("zh-CN", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 }).format(n);
  }
  function short(n) {
    const a = Math.abs(n), t = x => String(Number(x.toFixed(1)));
    if (en()) return a >= 1e9 ? t(n / 1e9) + "B" : a >= 1e6 ? t(n / 1e6) + "M" : a >= 1e4 ? t(n / 1e3) + "K" : amount(n);
    return a >= 1e8 ? t(n / 1e8) + "亿" : a >= 1e4 ? t(n / 1e4) + "万" : amount(n);
  }
  function day(iso) {
    const m = Number(iso.slice(5, 7)), d = Number(iso.slice(8));
    return L(m + "月" + d + "日", MON[m - 1] + " " + d);
  }
  function monthName(ym) {
    return L(Number(ym.slice(0, 4)) + "年" + Number(ym.slice(5, 7)) + "月", MON[Number(ym.slice(5, 7)) - 1] + " " + ym.slice(0, 4));
  }
  const weekday = iso => { const w = WEEK[new Date(iso + "T00:00:00Z").getUTCDay()]; return L(w[0], w[1]); };

  function ticks(min, max, target) {
    const span = max - min || 1, raw = span / target, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag;
    const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * mag, out = [];
    for (let v = Math.floor(min / step); v <= Math.ceil(max / step); v++) out.push(Math.round(v * step * 100) / 100);
    return out;
  }
  function dateTicks(dates, plotW, narrow) {
    const n = dates.length, maxLabels = Math.max(2, Math.floor(plotW / (narrow ? 62 : 84)));
    let idx;
    if (n <= 16) idx = dates.map((_, i) => i);
    else if (n <= 200) idx = dates.map((d, i) => ["01", "11", "21"].includes(d.slice(8)) ? i : -1).filter(i => i >= 0);
    else idx = dates.map((d, i) => d.slice(8) === "01" ? i : -1).filter(i => i >= 0);
    if (idx.length > maxLabels && n > 16 && n <= 200) {
      const firsts = idx.filter(i => dates[i].slice(8) === "01");
      if (firsts.length >= 2) idx = firsts;
    }
    const step = Math.ceil(idx.length / maxLabels);
    return idx.filter((_, k) => k % step === 0);
  }

  function draw(result, width, height, labels) {
    const { base, stress, dates, reserve } = result, n = dates.length, id = "cf" + (++seq), narrow = width < 560;
    const all = base.balance.concat(stress.balance, [0, reserve]);
    const ys = ticks(Math.min(...all), Math.max(...all), height < 260 ? 4 : 5), lo = ys[0], hi = ys[ys.length - 1];
    const padL = narrow ? 46 : 60, padR = narrow ? 10 : 18, padT = 18, padB = 28, W = width, H = height;
    const x = i => n === 1 ? padL + (W - padL - padR) / 2 : padL + i * (W - padL - padR) / (n - 1);
    const y = v => padT + (hi - v) / (hi - lo) * (H - padT - padB);
    const svg = s("svg", { width: W, height: H, viewBox: "0 0 " + W + " " + H, class: "balance-chart", role: "img", "aria-label": L("每日现金余额趋势", "Daily cash balance trend") });
    const yr = y(reserve), points = a => a.map((v, i) => x(i).toFixed(2) + "," + y(v).toFixed(2)).join(" ");
    const closed = (a, level) => x(0).toFixed(2) + "," + level.toFixed(2) + " " + points(a) + " " + x(n - 1).toFixed(2) + "," + level.toFixed(2);

    const defs = s("defs"), grad = s("linearGradient", { id: id + "g", x1: 0, y1: 0, x2: 0, y2: 1 });
    grad.append(s("stop", { offset: "0%", "stop-color": "#2563eb", "stop-opacity": .2 }), s("stop", { offset: "100%", "stop-color": "#2563eb", "stop-opacity": .02 }));
    const clip = s("clipPath", { id: id + "c" });
    clip.append(s("rect", { x: padL, y: yr, width: Math.max(0, W - padL - padR), height: Math.max(0, H - padB - yr) }));
    defs.append(grad, clip);
    svg.append(defs);

    for (const v of ys) {
      svg.append(s("line", { x1: padL, x2: W - padR, y1: y(v), y2: y(v), class: v === 0 ? "bc-zero" : "bc-grid" }));
      svg.append(s("text", { x: padL - 10, y: y(v) + 4, class: "bc-axis", "text-anchor": "end" }, short(v)));
    }
    for (const i of dateTicks(dates, W - padL - padR, narrow)) {
      svg.append(s("line", { x1: x(i), x2: x(i), y1: H - padB, y2: H - padB + 5, class: "bc-tick" }));
      const edge = x(i) - padL < 20 ? "start" : W - padR - x(i) < 20 ? "end" : "middle";
      svg.append(s("text", { x: x(i), y: H - 7, class: "bc-axis", "text-anchor": edge }, day(dates[i])));
    }
    svg.append(s("polygon", { points: closed(base.balance, y(0)), fill: "url(#" + id + "g)" }));
    // 预留线以下、折线以上的区域就是缺口，面积与缺口金额对应
    if (stress.maxGap) svg.append(s("polygon", { points: closed(stress.balance, yr), class: "bc-gap", "clip-path": "url(#" + id + "c)" }));
    if (base.maxGap) svg.append(s("polygon", { points: closed(base.balance, yr), class: "bc-gap is-base", "clip-path": "url(#" + id + "c)" }));
    svg.append(s("line", { x1: padL, x2: W - padR, y1: yr, y2: yr, class: "bc-reserve" }));
    svg.append(s("polyline", { points: points(base.balance), class: "bc-line is-base" }));
    svg.append(s("polyline", { points: points(stress.balance), class: "bc-line is-stress" }));
    if (n === 1) for (const [a, c] of [[base, "is-base"], [stress, "is-stress"]]) svg.append(s("circle", { cx: x(0), cy: y(a.balance[0]), r: 4, class: "bc-dot " + c }));

    // 预留线标签放在折线少的一端，避免压线
    const span = Math.max(1, Math.ceil(92 / ((W - padL - padR) / Math.max(1, n - 1))));
    const crowd = (from, to) => [base, stress].reduce((sum, a) => sum + a.balance.slice(Math.max(0, from), to).filter(v => Math.abs(y(v) - (yr - 10)) < 16).length, 0);
    const left = crowd(0, span + 1) < crowd(n - span - 1, n);
    svg.append(s("text", { x: left ? padL + 6 : W - padR, y: yr - 6, class: "bc-label is-reserve", "text-anchor": left ? "start" : "end" }, L("最低预留 ", "Reserve ") + short(reserve)));
    const worst = stress.lowest <= base.lowest ? stress : base;
    const mark = (series, cls) => {
      const i = series.lowestIndex, cx = x(i), cy = y(series.balance[i]);
      svg.append(s("circle", { cx, cy, r: 4.5, class: "bc-dot " + cls }));
      if (!series.maxGap || (narrow && series !== worst)) return;
      const right = cx > W - padR - 130, below = cy + 20 < H - padB;
      svg.append(s("text", { x: right ? cx - 9 : cx + 9, y: below ? cy + 17 : cy - 9, class: "bc-label is-gap", "text-anchor": right ? "end" : "start" },
        day(dates[i]) + L(" 缺 ", " short ") + short(series.maxGap)));
    };
    mark(stress, "is-stress");
    if (!result.same) mark(base, "is-base");
    return { svg, x, y, padL, padR, padT, padB, W, H, n };
  }

  function tooltip(result, i, labels) {
    const { base, stress, dates } = result, same = result.same;
    const line = (name, get, cls) => h("tr", { class: cls || "" }, [
      h("th", { scope: "row", text: name }),
      h("td", { raw: true, class: cls === "is-gap" && get(base) > 0 ? "neg" : "", text: amount(get(base)) }),
      h("td", { raw: true, class: cls === "is-gap" && get(stress) > 0 ? "neg" : "", text: amount(get(stress)) })
    ]);
    const list = (stress.events.get(i) || []).concat((base.events.get(i) || []).filter(e => !(stress.events.get(i) || []).some(o => o.id === e.id)));
    const baseIds = new Set((base.events.get(i) || []).map(e => e.id));
    return [
      h("div", { class: "tip-head" }, [h("strong", { raw: true, text: dates[i] }), h("span", { raw: true, text: weekday(dates[i]) })]),
      h("table", { class: "tip-table" }, [
        h("thead", {}, h("tr", {}, [h("th"), h("th", {}, [h("i", { class: "key is-base" }), h("span", { raw: true, text: labels.base })]), h("th", {}, [h("i", { class: "key is-stress" }), h("span", { raw: true, text: labels.short })])])),
        h("tbody", {}, [
          line(L("当日流入", "Inflow"), a => a.inflow[i]),
          line(L("当日流出", "Outflow"), a => a.outflow[i]),
          line(L("当日余额", "Balance"), a => a.balance[i], "is-balance"),
          line(L("缺口额", "Gap"), a => a.gap[i], "is-gap")
        ])
      ]),
      list.length ? h("ul", { class: "tip-list" }, list.slice(0, 4).map(e => h("li", {}, [
        h("i", { class: "key " + (e.shift || !baseIds.has(e.id) ? "is-stress" : "is-base") }),
        h("span", { raw: true, text: (e.item || (e.type === "in" ? L("收入", "Income") : L("支出", "Expense"))) }),
        h("b", { raw: true, text: (e.type === "in" ? "+" : "−") + amount(e.amount) })
      ]))) : null
    ];
  }

  function mount(host, labels) {
    let result = null, geo = null, index = -1;
    const stage = h("div", { class: "chart-stage", tabindex: 0, role: "group", "aria-label": L("每日余额图，左右方向键逐日查看", "Daily balance chart. Use left and right arrow keys to step by day.") });
    const tip = h("div", { class: "chart-tip", role: "status", hidden: true });
    host.append(stage, tip);
    let cross = null;
    function hide() { index = -1; tip.hidden = true; if (cross) { cross.remove(); cross = null; } }
    function show(i) {
      if (!geo) return;
      i = Math.max(0, Math.min(geo.n - 1, i));
      if (i === index) return;
      index = i;
      if (cross) cross.remove();
      const cx = geo.x(i), yb = geo.y(result.base.balance[i]), ys = geo.y(result.stress.balance[i]);
      cross = s("g", { class: "bc-cross" });
      cross.append(
        s("line", { x1: cx, x2: cx, y1: geo.padT, y2: geo.H - geo.padB }),
        s("line", { x1: geo.padL, x2: geo.W - geo.padR, y1: yb, y2: yb, class: "is-h" }),
        s("line", { x1: geo.padL, x2: geo.W - geo.padR, y1: ys, y2: ys, class: "is-h is-stress" }),
        s("circle", { cx, cy: ys, r: 5.5, class: "bc-dot is-stress" }),
        s("circle", { cx, cy: yb, r: 5.5, class: "bc-dot is-base" }));
      geo.svg.append(cross);
      U.clear(tip).append(...tooltip(result, i, labels()).filter(Boolean));
      tip.hidden = false;
      const w = tip.offsetWidth, hh = tip.offsetHeight, gap = 18;
      let left = cx + gap;
      if (left + w > geo.W) left = cx - gap - w;
      left = Math.max(0, Math.min(geo.W - w, left));
      tip.style.left = left + "px";
      tip.style.top = Math.max(0, Math.min(geo.H - hh, Math.min(yb, ys) - hh / 3)) + "px";
    }
    const locate = e => {
      if (!geo) return;
      const px = e.clientX - geo.svg.getBoundingClientRect().left;
      show(geo.n === 1 ? 0 : Math.round((px - geo.padL) / (geo.W - geo.padL - geo.padR) * (geo.n - 1)));
    };
    stage.addEventListener("pointermove", locate);
    stage.addEventListener("pointerdown", locate);
    stage.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") hide(); });
    stage.addEventListener("blur", hide);
    stage.addEventListener("keydown", e => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (step) { e.preventDefault(); show(index < 0 ? (step > 0 ? 0 : geo.n - 1) : index + step); }
      else if (e.key === "Escape") hide();
    });
    function paint() {
      if (!result) return;
      const w = Math.floor(stage.clientWidth), hh = Math.floor(stage.clientHeight);
      if (w < 120 || hh < 100) return;
      hide();
      stage.setAttribute("aria-label", L("每日余额图，左右方向键逐日查看", "Daily balance chart. Use left and right arrow keys to step by day."));
      geo = draw(result, w, hh, labels());
      U.clear(stage).append(geo.svg);
    }
    new ResizeObserver(() => { if (geo && Math.floor(stage.clientWidth) === geo.W && Math.floor(stage.clientHeight) === geo.H) return; paint(); }).observe(stage);
    return { update(r) { result = r; paint(); }, show, hide };
  }
  root.BalanceChart = { mount, draw, amount, short, day, monthName, weekday, L, en };
})(globalThis);
