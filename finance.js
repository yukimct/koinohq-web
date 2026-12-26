// 재무. 손익표, 기간별 수입, 광고 상세, 고정비. 앱 FinanceView, FinanceDetailView, FixedCostsView와 같은 셈이다.
import * as api from "./api.js";
import { h, when, dayKey, dayText, panel, empty, tabs, act, sheet, confirmSheet, field, toast } from "./ui.js";

// 원 금액은 DB가 번 날과 결제일의 환율로 세어 krw로 준다. 여기서는 바꾸지 않고 받은 값을 보인다.
const won = (k) => { const n = Math.round(k); return `${n < 0 ? "-" : ""}${Math.abs(n).toLocaleString("en-US")}원`; };
const usd = (u, d) => `${u < 0 ? "-" : ""}$${Math.abs(u).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
const sign = (v, s) => (v < 0 ? "-" : "+") + s;
const income = (r) => h("span.money", null, h("b", null, won(r.krw)), h("small", null, usd(r.usd, 6)));
const cost = (f) => h("span.money", null, h("b", null, won(f.krw_month)), h("small", null, usd(f.usd_month, 2)));
const ZERO = { usd: 0, krw: 0 };
const SOURCE = { admob: "AdMob 광고", admob_detail: "광고 상세", appstore: "App Store 판매", play: "Google Play 판매", fx: "환율" };
const src = (s) => SOURCE[s] || s;

// 재무는 서버가 하루 한 번 모은다. 이 창을 연 동안은 받은 것을 다시 쓴다.
const cache = new Map();
async function get(name, args, force) {
  const k = name + JSON.stringify(args);
  if (!force && cache.has(k)) return cache.get(k);
  const d = await api.rpc(name, args);
  cache.set(k, d);
  return d;
}
export const clear = () => cache.clear();

const first = (d = new Date(), n = 0) => new Date(d.getFullYear(), d.getMonth() + n, 1);
const back = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d; };

const line = (title, sub, value, onclick) => h(onclick ? "button.line" : "div.line", onclick ? { type: "button", onclick } : null,
  h("span.grow", null, h("b", null, title), sub && h("small", null, sub)), value);

/** 막대 그림. 올리거나 누르면 값이 보인다. rows: [이름, 짧은 이름, { usd, krw }] */
function bars(rows, step, pick) {
  const max = Math.max(...rows.map((r) => r[2].krw), 1), tip = h("div.tip", null, "막대를 누르면 그 기간의 수입이 보입니다.");
  return h("div", null, h("div.axis", null, `가장 높은 값 ${won(max)}`),
    h("div.bars", null, rows.map(([name, short, v], i) => {
      const show = () => { tip.textContent = `${name} ${won(v.krw)} · ${usd(v.usd, 6)}`; };
      return h("button.bar", { type: "button", "aria-label": `${name} ${won(v.krw)}`, onmouseenter: show, onfocus: show, onclick: () => { show(); pick?.(i); } },
        h("i", { style: { height: `${Math.max(v.krw > 0 ? 2 : 0, v.krw / max * 100)}%` } }), h("span", null, i % step === 0 ? short : ""));
    })), tip);
}

export function mount(root, nav) {
  let mode = "month", month = first(), period = "30", pick = null;
  const box = h("div.stack"), bar = h("div");
  root.append(bar, box);
  let turn = 0;
  const draw = async (force) => {
    const mine = ++turn;
    bar.replaceChildren(tabs([["month", "손익표"], ["day", "일"], ["week", "주"], ["months", "월"], ["ads", "수익 상세"]], mode, (m) => { mode = m; pick = null; draw(); }),
      act("새로 받기", "ghost", () => draw(true)));
    bar.className = "row between";
    if (!force) box.replaceChildren(h("p.soft", null, "불러오는 중입니다."));
    try {
      const out = mode === "month" ? await pnl(force) : mode === "ads" ? await ads(force) : await series(force);
      if (mine === turn) box.replaceChildren(...out.filter(Boolean));
    } catch (e) {
      if (mine === turn) box.replaceChildren(empty("재무 데이터를 불러오지 못했습니다", e.message));
    }
  };

  async function pnl(force) {
    const d = await get("finance_month", { month: dayKey(month) }, force);
    const add = (rows, k) => rows.reduce((a, r) => a + r[k], 0), fixed = d.fixed?.fixed || [], rev = add(d.by_source, "usd"), out = add(fixed, "usd_month");
    // 원으로 반올림한 뒤 뺀다. 그래야 화면의 세 숫자가 1원도 어긋나지 않는다.
    const r = Math.round(add(d.by_source, "krw")), c = Math.round(add(fixed, "krw_month")), left = r - c;
    const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate(), by = new Map(d.by_day.map((x) => [Number(x.day.slice(8)), x]));
    const isNow = dayKey(month) === dayKey(first()), m = month.getMonth() + 1;
    return [
      h("div.row.between.panel", null, h("button.btn.ghost", { type: "button", "aria-label": "지난달", onclick: () => { month = first(month, -1); draw(); } }, "‹"),
        h("b", null, `${month.getFullYear()}년 ${m}월`),
        h("button.btn.ghost", { type: "button", "aria-label": "다음 달", disabled: isNow, onclick: () => { month = first(month, 1); draw(); } }, "›")),
      h("div.cols", null,
        panel("남는 돈", h(`div.big.${left < 0 ? "alert" : "work"}`, null, sign(left, won(Math.abs(left)))), h("small", null, sign(rev - out, usd(Math.abs(rev - out), 2))),
          h("div.cols.tight", null, h("div", null, h("small", null, "수입"), h("div.mid.work", null, sign(r, won(r))), h("small", null, `+${usd(rev, 6)}`)),
            h("div", null, h("small", null, "고정 비용"), h("div.mid.alert", null, `-${won(c)}`), h("small", null, `-${usd(out, 2)}`))),
          h("small", null, "Claude 구독 안에서 쓴 양은 비용에 넣지 않았습니다")),
        panel("일별 수익", bars(Array.from({ length: days }, (_, i) => [`${m}월 ${i + 1}일`, String(i + 1), by.get(i + 1) || ZERO]), 5))),
      h("div.cols", null,
        panel("수익원별", ["admob", "appstore", "play"].map((s) => {
          const v = d.by_source.find((x) => x.source === s) || ZERO;
          return h("div", null, line(src(s), null, income(v)), h("div.meter", null, h("i", { style: { width: `${rev > 0 ? v.usd / rev * 100 : 0}%` } })));
        })),
        panel("앱별 수익", d.by_app.length ? d.by_app.map((a) => line(a.app, [src(a.source), a.platform].filter(Boolean).join(" · "), income(a))) : h("p.soft", null, "해당 월 수익 없음"))),
      panel(null, h("div.row.between", null, h("h3", null, "이번 달 비용"), h("button.btn.ghost", { type: "button", onclick: () => costs(d.fixed?.all || fixed, () => { cache.clear(); draw(true); }) }, "편집")),
        fixed.map((f) => line(f.name, [original(f), f.bill_day && `${f.bill_day}일 결제`, spanText(f), f.note].filter(Boolean).join(" · "), cost(f)))),
      h("div.notes", null, h("p", null, `이번 달 직원 Claude 사용량은 추정 ${won(d.usage_krw)} · ${usd(d.usage_usd, 2)}입니다. 구독료에 포함되어 고정비에 합산하지 않았습니다.`),
        h("p", null, "AdMob은 추정 수익, 스토어 판매는 공개 환율로 바꾼 추정치입니다. 실제 지급액과 다릅니다."),
        h("p", null, "수입은 번 날, 고정 비용은 결제일의 환율로 계산해 지난 금액은 바뀌지 않습니다.", d.fx?.low ? ` 이 달 환율은 1달러에 ${won(d.fx.low)}에서 ${won(d.fx.high)} 사이입니다.` : ""),
        d.synced_at && h("p", null, `마지막으로 받은 때 ${when(d.synced_at)}`),
        Object.entries(d.fixed?.errors || {}).map(([k, v]) => h("p.alert", null, `${src(k)} 받기 실패: ${v}`)))];
  }

  async function series(force) {
    const grain = mode === "months" ? "month" : mode, n = { day: 30, week: 12, month: 12 }[grain];
    const rows = await get("finance_series", { grain, n, today: dayKey() }, force);
    const name = (s) => { const [y, m, d] = s.split("-").map(Number); return grain === "day" ? `${m}월 ${d}일` : grain === "week" ? `${m}월 ${d}일 주` : `${y}년 ${m}월`; };
    const short = (s) => { const [, m, d] = s.split("-").map(Number); return grain === "day" ? String(d) : grain === "week" ? `${m}/${d}` : `${m}월`; };
    const both = (r) => ({ usd: r.total, krw: r.total_krw }), total = rows.map(both).reduce((a, r) => ({ usd: a.usd + r.usd, krw: a.krw + r.krw }), ZERO);
    const list = h("div");
    const show = (i) => {
      const r = rows[i];
      list.replaceChildren(panel(name(r.start), r.apps.length ? r.apps.map((a) => line(a.app, [src(a.source), a.platform].filter(Boolean).join(" · "), income(a))) : h("p.soft", null, "이 기간에는 수입이 없습니다."),
        grain === "month" && act("이 달 손익표 보기", "ghost", () => { const [y, m] = r.start.split("-").map(Number); month = new Date(y, m - 1, 1); mode = "month"; return draw(); })));
    };
    if (rows.length) show(rows.length - 1);
    return [panel({ day: "최근 30일", week: "최근 12주", month: "최근 12달" }[grain], h("div.big.work", null, won(total.krw)), h("small", null, usd(total.usd, 6)),
      bars(rows.map((r) => [name(r.start), short(r.start), both(r)]), grain === "day" ? 5 : grain === "week" ? 2 : 1, show)), list,
      panel("기간별", [...rows].reverse().map((r) => line(name(r.start), null, income(both(r)), () => show(rows.indexOf(r)))))];
  }

  // ---- 광고 상세 ----
  const region = new Intl.DisplayNames(["ko"], { type: "region" });
  const country = (c) => { if (c === "ZZ") return "알 수 없는 나라"; try { return region.of(c); } catch { return c; } };
  const FORMAT = { banner: "배너", rewarded: "보상형", rewarded_interstitial: "보상형 전면", interstitial: "전면", app_open: "앱 열기", native: "네이티브" };
  const sum = (rows) => rows.reduce((a, r) => { for (const k of ["usd", "krw", "requests", "matched", "impressions", "clicks"]) a[k] += r[k]; return a; }, { ...ZERO, requests: 0, matched: 0, impressions: 0, clicks: 0 });
  const match = (t) => {
    // 요청이 10번보다 적으면 한두 번에 크게 흔들려 낮다고 짚지 않는다.
    const r = t.requests ? t.matched / t.requests : null;
    return h(`span${t.requests >= 10 && r < 0.8 ? ".alert" : ""}`, null, r == null ? "없음" : `${(r * 100).toFixed(1)}%`);
  };
  const group = (rows, key) => {
    const g = new Map();
    for (const r of rows) { const k = key(r); g.set(k, [...(g.get(k) || []), r]); }
    return [...g].map(([id, rs]) => ({ id, rows: rs, t: sum(rs) })).sort((a, b) => b.t.usd - a.t.usd || b.t.requests - a.t.requests);
  };
  const total = (title, t) => panel(title, h("div.big.work", null, won(t.krw)), h("small", null, usd(t.usd, 6)),
    h("div.figs", null, [["요청", t.requests.toLocaleString()], ["일치율", match(t)], ["노출", t.impressions.toLocaleString()], ["클릭", t.clicks.toLocaleString()]].map(([a, b]) => h("div", null, h("small", null, a), h("b", null, b)))),
    t.impressions > 0 && h("small", null, `노출 1,000회당 ${won(t.krw / t.impressions * 1000)} · ${usd(t.usd / t.impressions * 1000, 2)}`));
  const groups = (title, gs, name, sub, go) => panel(title, gs.map((g) => line(name(g), [sub(g), ", 일치율 ", match(g.t)], income(g.t), go && (() => { pick = go(g); draw(); }))));

  async function ads(force) {
    const now = new Date(), [a, b] = { 1: [back(1), back(1)], 7: [back(6), now], 30: [back(29), now], this: [first(), now], last: [first(now, -1), new Date(now.getFullYear(), now.getMonth(), 0)] }[period];
    const range = { a: dayKey(a), b: dayKey(b) };
    // 결제를 못 받아도 광고는 보인다. 결제 칸에 못 받았다고 적는다.
    let [rows, sold] = await Promise.all([get("finance_ads_detail", range, force), get("finance_sales_detail", range, force).catch(() => null)]);
    const top = tabs([["1", "어제"], ["7", "7일"], ["30", "30일"], ["this", "이번 달"], ["last", "지난달"]], period, (p) => { period = p; draw(); });
    const foot = h("p.notes", null, "광고는 AdMob 추정 수익이며 실제 지급액과 다릅니다. 한 시간마다 새로 받습니다.");
    const unit = (g) => `${FORMAT[g.rows[0].format] || g.rows[0].format} · ${g.rows[0].unit_name}`;
    if (pick?.sale) {
      const rs = (sold || []).filter((r) => pick.test(r));
      const backBtn = h("button.btn.ghost", { type: "button", onclick: () => { pick = null; draw(); } }, "‹ 전체로");
      return [top, backBtn, saleTotal(pick.title, saleSum(rs)),
        pick.kind === "app" && saleGroups("상품별", saleGroup(rs, (r) => r.sku), (g) => g.rows[0].product, (g) => g.rows[0].sku),
        saleGroups("나라별", saleGroup(rs, (r) => r.country), (g) => country(g.id), () => ""), h("p.notes", null, SALE_NOTE)];
    }
    if (pick) {
      rows = rows.filter((r) => pick.test(r));
      const backBtn = h("button.btn.ghost", { type: "button", onclick: () => { pick = null; draw(); } }, "‹ 전체로");
      return [top, backBtn, total(pick.title, sum(rows)),
        pick.kind === "app" && groups("나라별", group(rows, (r) => r.country), (g) => country(g.id), (g) => `요청 ${g.t.requests.toLocaleString()}`),
        groups("광고별", group(rows, (r) => r.app + r.platform + r.ad_unit), (g) => (pick.kind === "app" ? unit(g) : `${g.rows[0].app} ${g.rows[0].platform}`), (g) => (pick.kind === "app" ? `요청 ${g.t.requests.toLocaleString()}` : unit(g))), foot];
    }
    const adPart = !rows.length ? [empty("이 기간에는 광고 기록이 없습니다"), foot] : [total("광고 수익 합계", sum(rows)), h("div.cols", null,
      groups("나라별", group(rows, (r) => r.country), (g) => country(g.id), (g) => [...new Set(g.rows.map((r) => r.app))].sort().join(", "), (g) => ({ title: country(g.id), kind: "country", test: (r) => r.country === g.id })),
      groups("앱별", group(rows, (r) => `${r.app}\n${r.platform}`), (g) => g.rows[0].app, (g) => g.rows[0].platform, (g) => ({ title: g.id.replace("\n", " "), kind: "app", test: (r) => `${r.app}\n${r.platform}` === g.id }))), foot];
    return [top, ...adPart, ...salePart(sold)];
  }

  // ---- 결제 상세 ----
  const SALE_NOTE = "App Store는 애플 수수료를 뗀 몫이고, Google Play는 구글 수수료를 떼기 전 판매가입니다. 하루 한 번 아침에 새로 받습니다.";
  const STORE = { appstore: "App Store", play: "Google Play" };
  const saleSum = (rows) => rows.reduce((a, r) => { for (const k of ["usd", "krw", "units", "refunds"]) a[k] += r[k]; return a; }, { ...ZERO, units: 0, refunds: 0 });
  const saleGroup = (rows, key) => {
    const g = new Map();
    for (const r of rows) { const k = key(r); g.set(k, [...(g.get(k) || []), r]); }
    return [...g].map(([id, rs]) => ({ id, rows: rs, t: saleSum(rs) })).sort((a, b) => b.t.usd - a.t.usd || b.t.units - a.t.units);
  };
  const count = (t) => h(`span${t.refunds > 0 ? ".alert" : ""}`, null, t.refunds > 0 ? `${t.units.toLocaleString()}건 · 환불 ${t.refunds.toLocaleString()}건` : `${t.units.toLocaleString()}건`);
  const saleTotal = (title, t) => panel(title, h("div.big.work", null, won(t.krw)), h("small", null, usd(t.usd, 6)),
    h("div.figs", null, [["판 수", t.units.toLocaleString()], ["환불", h(`span${t.refunds > 0 ? ".alert" : ""}`, null, t.refunds.toLocaleString())]].map(([a, b]) => h("div", null, h("small", null, a), h("b", null, b)))));
  const saleGroups = (title, gs, name, sub, go) => panel(title, gs.map((g) => line(name(g), [sub(g), sub(g) ? ", " : "", count(g.t)], income(g.t), go && (() => { pick = go(g); draw(); }))));
  const appOf = (r) => `${r.app} ${r.platform}`;

  function salePart(sold) {
    if (!sold) return [empty("결제를 불러오지 못했습니다")];
    if (!sold.length) return [panel("결제 수익 합계", h("p.soft", null, "이 기간에는 결제가 없습니다.")), h("p.notes", null, SALE_NOTE)];
    return [saleTotal("결제 수익 합계", saleSum(sold)), h("div.cols", null,
      saleGroups("앱별 결제", saleGroup(sold, appOf), (g) => g.id, (g) => STORE[g.rows[0].source] || g.rows[0].source, (g) => ({ sale: true, title: g.id, kind: "app", test: (r) => appOf(r) === g.id })),
      saleGroups("상품별 결제", saleGroup(sold, (r) => `${appOf(r)}\n${r.sku}`), (g) => g.rows[0].product, (g) => appOf(g.rows[0]), (g) => ({ sale: true, title: g.rows[0].product, kind: "product", test: (r) => `${appOf(r)}\n${r.sku}` === g.id }))),
      saleGroups("나라별 결제", saleGroup(sold, (r) => r.country), (g) => country(g.id), (g) => [...new Set(g.rows.map((r) => r.app))].sort().join(", ")),
      h("p.notes", null, SALE_NOTE)];
  }

  draw();
  return () => {};
}

// ---- 고정비 ----
const original = (f) => {
  if (f.amount == null) return "";
  const m = f.currency === "KRW" ? won(f.amount) : usd(f.amount, 2);
  return f.period === "once" ? `일회성 ${m}${f.paid_on ? `, ${f.paid_on} 결제` : ""}` : `${f.period === "year" ? "매년" : "매달"} ${m}`;
};
export const costState = (f, today = dayKey()) => (f.period === "once" ? "once" : f.ended_on ? (f.ended_on <= today ? "stopped" : "stopping") : f.started_on > today ? "upcoming" : "active");
const spanText = (f) => {
  const s = costState(f), a = f.started_on && dayText(f.started_on), b = f.ended_on && dayText(f.ended_on);
  return { upcoming: `${a} 시작 예정`, active: a ? `${a} 시작` : "", stopping: `${b} 중지 예정`, stopped: `${b} 중지` }[s] || "";
};
const one = async (id, v) => { if (!(await api.update("fixed_costs", `id=eq.${id}`, v))) throw new Error("바뀐 줄이 없습니다. 새로 받은 뒤 다시 해 주세요."); };

function costs(rows, saved) {
  sheet("고정비", (close) => {
    const done = (t) => { close(); saved(); toast(t); };
    const isOn = (f) => ["active", "stopping", "upcoming"].includes(costState(f));
    const row = (f) => {
      const s = costState(f);
      return h("div.panel", null, line(f.name, [original(f), f.bill_day && `${f.bill_day}일 결제`, spanText(f)].filter(Boolean).join(" · "), cost(f), () => costForm(f, done)),
        h("div.row.between", null, h("div.row", null,
          s === "active" && act("중지", "ghost", () => dateForm(f, true, done)),
          s === "stopping" && act("중지 취소", "ghost", async () => { await one(f.id, { ended_on: null }); done("중지를 취소했습니다."); }),
          s === "stopped" && !rows.some((x) => x.name === f.name && isOn(x)) && act("다시 시작", "ghost", () => dateForm(f, false, done))),
        act("삭제", "ghost", () => confirmSheet(`「${f.name}」 고정비를 삭제할까요?`, "지난달 손익에서도 빠지고 되돌릴 수 없습니다. 그만 내는 것이면 삭제 대신 중지를 써 주세요.", "삭제", "danger",
          async () => { await api.remove("fixed_costs", `id=eq.${f.id}`); done("삭제했습니다."); }))));
    };
    const part = (t, f) => { const r = rows.filter(f); return r.length > 0 && [h("h3", null, t), r.map(row)]; };
    return h("div.form", null, act("고정비 추가", "", () => costForm(null, done)), part("내고 있는 비용", isOn), part("중지한 비용", (f) => costState(f) === "stopped"), part("일회성 비용", (f) => costState(f) === "once"),
      h("small", null, "중지해도 이미 낸 달의 손익은 그대로 남습니다. 삭제는 잘못 넣은 줄에만 써 주세요."));
  });
}

function dateForm(f, stopping, done) {
  sheet(stopping ? "구독 중지" : "구독 다시 시작", (close) => {
    const day = h("input", { type: "date", value: dayKey() }), note = h("p.soft");
    const limit = stopping ? f.started_on : f.ended_on, same = () => !stopping && f.ended_on?.slice(0, 7) === day.value.slice(0, 7), early = () => !!limit && day.value < limit;
    const save = act("저장", "", async () => {
      if (!day.value || early()) throw new Error("날짜를 다시 골라 주세요.");
      if (stopping) await one(f.id, { ended_on: day.value });
      // 중지한 그 달에 다시 시작하면 중지를 거둔다. 새 줄을 만들면 그 달 비용이 두 번 들어간다.
      else if (same()) await one(f.id, { ended_on: null });
      else await api.insert("fixed_costs", { name: f.name, amount: f.amount, currency: f.currency, period: f.period, bill_day: f.bill_day ?? null, note: f.note ?? null, started_on: day.value });
      close(); done("저장했습니다.");
    });
    const say = () => {
      const d = day.value && dayText(day.value);
      note.textContent = !d ? "날짜를 골라 주세요." : early() ? `${stopping ? "시작일" : "중지일"}인 ${dayText(limit)} 이전 날짜는 고를 수 없습니다.`
        : !stopping ? (same() ? "중지한 달과 같은 달이라 쉬지 않은 것으로 이어집니다." : `${d}부터 다시 비용에 들어갑니다.`)
          : f.period === "month" && f.bill_day ? `${d}부터 내지 않는 것으로 적습니다. 그 달 결제일인 ${f.bill_day}일이 중지일보다 앞이면 그 달까지 비용에 들어갑니다.`
            : `${d}부터 내지 않는 것으로 적습니다. 중지한 달까지 비용에 들어갑니다. 1일에 중지하면 그 달은 빠집니다.`;
    };
    day.addEventListener("input", say); say();
    return h("div.form", null, h("b", null, f.name), field(stopping ? "중지일" : "새 시작일", day), note,
      h("small", null, `이 장부에만 적습니다. 실제 구독은 그 서비스에서 직접 ${stopping ? "해지" : "시작"}하셔야 합니다.`), save);
  });
}

function costForm(f, done) {
  sheet(f ? "고정비 수정" : "고정비 추가", (close) => {
    const opt = (v, items) => h("select", null, items.map(([k, t]) => h("option", { value: k, selected: k === v }, t)));
    const name = h("input", { value: f?.name || "" }), amount = h("input", { inputMode: "decimal", value: f?.amount ?? "" });
    const cur = opt(f?.currency || "USD", [["USD", "달러"], ["KRW", "원"]]), per = opt(f?.period || "month", [["month", "매달"], ["year", "매년"], ["once", "일회성"]]);
    const bill = h("input", { inputMode: "numeric", value: f?.bill_day ?? "" }), note = h("input", { value: f?.note || "" });
    const paid = h("input", { type: "date", value: f?.paid_on || dayKey() }), start = h("input", { type: "date", value: f ? f.started_on || "" : dayKey() }), end = h("input", { type: "date", value: f?.ended_on || "" });
    const sub = h("div.form", null, field("결제일", bill, "1에서 31 사이, 비워도 됩니다."), field("구독 시작일", start, "비우면 지난 모든 달의 비용에 들어갑니다."), f?.ended_on && field("중지일", end));
    const once = field("결제한 날", paid), flip = () => { sub.hidden = per.value === "once"; once.hidden = !sub.hidden; };
    per.addEventListener("change", flip); flip();
    return h("div.form", null, field("이름", name), field("금액", amount), field("통화", cur), field("주기", per), once, sub, field("메모", note), act("저장", "", async () => {
      const a = Number(String(amount.value).replaceAll(",", "")), o = per.value === "once", b = bill.value.trim() ? Number(bill.value) : null;
      if (!name.value.trim()) throw new Error("이름을 적어 주세요.");
      if (!amount.value.trim() || !(a >= 0)) throw new Error("금액을 숫자로 적어 주세요.");
      if (!o && b != null && !(Number.isInteger(b) && b >= 1 && b <= 31)) throw new Error("결제일은 1에서 31 사이 숫자입니다.");
      if (!o && start.value && end.value && end.value < start.value) throw new Error("중지일이 시작일보다 빠릅니다.");
      const v = { name: name.value.trim(), amount: a, currency: cur.value, period: per.value, bill_day: o ? null : b, note: note.value.trim() || null,
        paid_on: o ? paid.value || null : null, started_on: o ? null : start.value || null, ended_on: o ? null : end.value || null };
      if (f) await one(f.id, v); else await api.insert("fixed_costs", v);
      close(); done("저장했습니다.");
    }));
  });
}
