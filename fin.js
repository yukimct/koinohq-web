// 재무 계산과 표기. 화면 없이 값만 다룬다. node로 따로 돌려 볼 수 있게 app.js에서 떼어 두었다.
// 금액 표기는 회사 앱 KoinoHQ의 HQMoney, FinanceText, 기간은 FinanceRange, FinanceGrain, 고정 비용 규칙은 FixedCostsView와 같다.
import { dayKey, dayText } from "./ui.js";

// ---- 앱 고르기 ----
// KoinoHQ FinanceApp, 서버 fin_app_match와 같다. 영문자와 숫자만 남긴 소문자에 key가 들어 있으면 그 앱이다.
export const finKey = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
/** 범위에 드는 줄인가. app이 없으면 회사 전체라 모두 든다. */
export const inScope = (app, name) => !app || finKey(name).includes(app.key);

// ---- 금액 ----
// 원은 반올림, 달러는 두 자리, 수익 달러는 여섯 자리. 수익 달러는 AdMob의 마이크로 단위 그대로다.
export const COST_DIGITS = 2;
export const REVENUE_DIGITS = 6;
export const won = (n) => { const v = Math.round(Number(n) || 0); return `${v < 0 ? "-" : ""}${Math.abs(v).toLocaleString("en-US")}원`; };
export const usd = (n, d = COST_DIGITS) => {
  const v = Math.round((Number(n) || 0) * 10 ** d) / 10 ** d;
  return `${v < 0 ? "-" : ""}$${Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
};
export const revUsd = (n) => usd(n, REVENUE_DIGITS);
// 반올림해서 0이면 부호 없이 「0원」이다. 환불 0원이 「+0원」으로 보였다(회사 앱 FinanceText).
export const signedWon = (v) => (Math.round(v) === 0 ? won(0) : (v < 0 ? "-" : "+") + won(Math.abs(v)));
export const signedUsd = (v) => (Math.round(v * 100) === 0 ? usd(0) : (v < 0 ? "-" : "+") + usd(Math.abs(v)));
export const pct = (v) => (v == null ? "없음" : `${(v * 100).toFixed(1)}%`);

// ---- 기간 ----
// 광고, 결제의 기간. 처음 날과 마지막 날 둘 다 든다.
export const RANGES = [["thisMonth", "이번 달"], ["lastMonth", "지난달"], ["days30", "30일"], ["year", "1년"]];
export function rangeBounds(r, today = new Date()) {
  const first = new Date(today.getFullYear(), today.getMonth(), 1), addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  if (r === "lastMonth") return [new Date(today.getFullYear(), today.getMonth() - 1, 1), addDays(first, -1)];
  if (r === "days30") return [addDays(today, -29), today];
  if (r === "year") return [addDays(today, -364), today];
  return [first, today];
}

// 일, 주, 월. 몇 칸을 보일지. 일은 30일, 주는 12주, 월은 12달.
export const GRAINS = { day: { label: "일", count: 30, unit: "일" }, week: { label: "주", count: 12, unit: "주" }, month: { label: "월", count: 12, unit: "달" } };
export function grainTitle(g, start, short) {
  const [y, m, d] = start.split("-").map(Number);
  if (g === "day") return short ? `${d}` : `${m}월 ${d}일`;
  if (g === "week") return short ? `${m}/${d}` : `${m}월 ${d}일 주`;
  return short ? `${m}월` : `${y}년 ${m}월`;
}

// ---- 합계 ----
export const adTotal = (rows) => rows.reduce((t, r) => ({ usd: t.usd + Number(r.usd), krw: t.krw + Number(r.krw), requests: t.requests + Number(r.requests),
  matched: t.matched + Number(r.matched), impressions: t.impressions + Number(r.impressions), clicks: t.clicks + Number(r.clicks) }),
  { usd: 0, krw: 0, requests: 0, matched: 0, impressions: 0, clicks: 0 });
const SALE_KEYS = ["gross_krw", "refund_krw", "net_krw", "fee_krw", "proceeds_krw", "gross_usd", "refund_usd", "net_usd", "proceeds_usd", "units", "refunds"];
export const saleTotal = (rows) => rows.reduce((t, r) => {
  for (const k of SALE_KEYS) t[k] += Number(r[k]) || 0;
  return t;
}, Object.fromEntries(SALE_KEYS.map((k) => [k, 0])));

// ---- 고정 비용 ----
// 중지하면 줄이 남아 지난달 손익이 바뀌지 않는다. 날짜는 「yyyy-MM-dd」라 글자 차례가 날짜 차례다.

/** 구독 상태. once 일회성, upcoming 시작 예정, active 내는 중, stopping 중지 예정, stopped 중지. */
export function costState(c, today = dayKey()) {
  if (c.period === "once") return "once";
  if (c.ended_on) return c.ended_on <= today ? "stopped" : "stopping";
  if (c.started_on && c.started_on > today) return "upcoming";
  return "active";
}
/** 「12월 7일 시작」, 「12월 20일 중지 예정」. 적을 것이 없으면 null. */
export function costSpan(c, today = dayKey()) {
  const s = costState(c, today);
  if (s === "upcoming") return c.started_on ? `${dayText(c.started_on)} 시작 예정` : null;
  if (s === "active") return c.started_on ? `${dayText(c.started_on)} 시작` : null;
  if (s === "stopping") return `${dayText(c.ended_on)} 중지 예정`;
  if (s === "stopped") return `${dayText(c.ended_on)} 중지`;
  return null;
}
/** 적은 그대로의 금액. 「매년 40,500원」, 「일회성 $12.00, 2026-12-03 결제」. 달러는 회사 앱처럼 천 단위 구분 없이. */
export function costOriginal(c) {
  if (c.amount == null || !c.currency || !c.period) return "";
  const m = c.currency === "KRW" ? won(c.amount) : `$${Number(c.amount).toFixed(2)}`;
  if (c.period === "once") return `일회성 ${m}${c.paid_on ? `, ${c.paid_on} 결제` : ""}`;
  return `${c.period === "year" ? "매년 " : "매달 "}${m}`;
}
/** fin_fixed_save에 보내는 한 줄. 고칠 때는 id를 넣는다. 빈 칸은 null로. sort를 안 보내면 서버가 그대로 둔다. */
export function costPayload({ id, name, amount, currency, period, bill_day, note, paid_on, started_on, ended_on, sort }) {
  const p = { name, amount, currency, period, bill_day: bill_day ?? null, note: note ? note : null,
    paid_on: paid_on ?? null, started_on: started_on ?? null, ended_on: ended_on ?? null };
  if (id) p.id = id;
  if (sort != null) p.sort = sort;
  return p;
}
/** 중지한 바로 그 달에 다시 시작하면 새 줄을 만들지 않고 중지를 거둔다. 두 줄이면 그 달 비용이 두 번 들어간다. */
export const costSameMonth = (c, key) => !!c.ended_on && c.ended_on.slice(0, 7) === key.slice(0, 7);
/** 중지나 다시 시작 날짜의 안내. bad면 저장을 막는다. 회사 앱 FixedCostDateForm.guide와 같은 글이다. */
export function costDateGuide(c, kind, key) {
  const stop = kind === "stop", bound = stop ? c.started_on : c.ended_on;
  if (bound && key < bound) return { bad: true, text: stop ? `시작일인 ${dayText(bound)} 이전 날짜로는 중지할 수 없습니다.` : `중지일인 ${dayText(bound)} 이전 날짜로는 시작할 수 없습니다.` };
  const d = dayText(key);
  if (!stop) return { bad: false, text: costSameMonth(c, key) ? "중지한 달과 같은 달이라 쉬지 않은 것으로 이어집니다." : `${d}부터 다시 비용에 들어갑니다. 쉬는 동안은 비용에서 빠집니다.` };
  if (c.period === "month" && c.bill_day != null) return { bad: false, text: `${d}부터 내지 않는 것으로 적습니다. 그 달 결제일인 ${c.bill_day}일이 중지일보다 앞이면 그 달까지 비용에 들어갑니다.` };
  return { bad: false, text: `${d}부터 내지 않는 것으로 적습니다. 중지한 달까지 비용에 들어갑니다. 1일에 중지하면 그 달은 빠집니다.` };
}
