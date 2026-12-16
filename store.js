// 회사 상태 하나. 처음에 통째로 받고 그 뒤로는 바뀐 줄만 받는다. 앱 HQStore.swift와 같은 흐름이다.
import * as api from "./api.js";
import { dayKey } from "./ui.js";

/**
 * 고르는 칸에 보일 앱 목록. iOS와 Android 저장소가 따로인 앱은 늘 같이 고치므로 한 칸으로 묶는다. 앱 Repo.apps와 같다.
 * 두 플랫폼에 같은 이름의 폴더로 있으면 한 앱이다. 묶은 칸의 id는 저장소id를 쉼표로 이은 것이고 서버도 그렇게 읽는다.
 */
export const apps = () => {
  const by = new Map();
  for (const r of S.repos) { const k = r.path?.split("/").pop() || r.id; by.set(k, [...(by.get(k) || []), r]); }
  return [...by].map(([name, rs]) => (rs.length > 1 ? { ...rs[0], id: rs.map((r) => r.id).join(","), name } : rs[0]));
};
export const S = { employees: [], tasks: [], meetings: [], approvals: [], projects: [], requests: [], usage: [], settings: null, beat: null, repos: [], error: "", ready: false, loginNeeded: false };
const seen = {}, LIMIT = { tasks: 80, meetings: 40, approvals: 60, projects: 40, requests: 60 };
const listeners = new Set();
export const onChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const tell = () => { for (const fn of listeners) fn(); };

function merge(name, rows) {
  if (!rows?.length) return;
  const by = new Map(S[name].map((r) => [r.id, r]));
  for (const r of rows) { by.set(r.id, r); if (!seen[name] || r.updated_at > seen[name]) seen[name] = r.updated_at; }
  S[name] = [...by.values()].sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).slice(0, LIMIT[name]);
}

let running = null, timer = null;
export function reload() {
  running ??= load().finally(() => { running = null; });
  return running;
}
async function load() {
  const args = { today: dayKey() };
  for (const [k, n] of [["t_since", "tasks"], ["m_since", "meetings"], ["a_since", "approvals"], ["p_since", "projects"], ["r_since", "requests"]]) if (seen[n]) args[k] = seen[n];
  try {
    const p = await api.rpc("hq_poll", args);
    S.employees = p.employees; S.beat = p.heartbeat; S.usage = p.usage; S.settings = p.settings;
    for (const n of Object.keys(LIMIT)) merge(n, p[n]);
    if (!S.repos.length) S.repos = await api.select("repos", "select=id,name,path,testflight_only&order=sort.asc");
    S.loginNeeded = paused() && ((await api.select("settings", "select=pause_reason&id=eq.1"))[0]?.pause_reason || "").startsWith("login: ");
    S.error = ""; S.ready = true;
  } catch (e) { S.error = e.message; }
  tell();
}
// 누가 일하면 6초, 모두 쉬면 20초. 창이 가려지면 쉰다.
export function start() {
  stop();
  const go = async () => {
    if (!document.hidden) await reload();
    timer = setTimeout(go, S.employees.some((e) => e.status === "working" || e.status === "meeting") ? 6000 : 20000);
  };
  go();
}
export function stop() { clearTimeout(timer); timer = null; }
document.addEventListener("visibilitychange", () => { if (!document.hidden && timer) start(); });
export function reset() {
  stop();
  for (const k of Object.keys(seen)) delete seen[k];
  Object.assign(S, { employees: [], tasks: [], meetings: [], approvals: [], projects: [], requests: [], usage: [], settings: null, beat: null, repos: [], error: "", ready: false });
}

export const alive = () => !!S.beat && Date.now() - new Date(S.beat) < 90000;
export const paused = () => !!S.settings?.paused_until && new Date(S.settings.paused_until) > new Date();
export const person = (id) => S.employees.find((e) => e.id === id)?.name || id;
export const pendingApprovals = () => S.approvals.filter((a) => a.status === "pending");
export const pendingRequests = () => S.requests.filter((r) => r.status === "pending");
export const project = (id) => S.projects.find((p) => p.id === id);
export const isDone = (x) => ["done", "failed", "cancelled"].includes(x.status);

export const STAGE = { 1: "기획과 정책", 2: "개발", 3: "검수", 4: "통합 확인", 5: "굽고 올리기", 6: "심사 준비" };
const P = { new: ["접수", "queued"], planning: ["배분 중", "queued"], in_progress: ["진행 중", "meeting"], wrapping: ["요약 중", "meeting"], uploading: ["업로드 중", "meeting"],
  stalled: ["멈춤", "failed"], resume: ["다시 시작 중", "meeting"], done: ["완료", "done"], failed: ["실패", "failed"], cancelled: ["취소", "cancelled"] };
export const projectState = (p) => P[p.status] || [p.status, ""];
export const taskState = (t) => ({ queued: "대기", held: "차례 대기", running: "진행 중", done: "완료", failed: "실패", cancelled: "취소" }[t.status] || t.status);
export const meetingState = (m) => ({ queued: "대기", running: "회의 중", done: "완료", failed: "실패", cancelled: "취소" }[m.status] || m.status);
export const staffState = (e) => ({ working: "업무 중", meeting: "회의 중", waiting: "결재 대기" }[e.status] || "대기");
export const actionName = (a) => ({ push: "푸시", prod_db: "운영 DB 쓰기", upload: "앱 업로드", config: "설정 변경", dependency: "새 의존성", question: "질문", store: "스토어 변경" }[a] || "기타");
export const requestName = (r) => ({ tool: "도구", skill: "스킬", finding: "발견" }[r.kind] || "사장님 할 일");

/** 일감이 지금 어디 있고 다음이 무엇인지. 앱 ProjectNow.make와 같은 말이다. */
export function projectNow(p) {
  const all = S.tasks.filter((t) => t.project_id === p.id), of = (s) => all.filter((t) => t.status === s);
  const on = of("running"), q = of("queued"), held = of("held"), ids = new Set(all.map((t) => t.id));
  const tfNames = S.repos.filter((r) => r.testflight_only).map((r) => r.name), rels = p.releases || [];
  const tf = rels.length > 0 && rels.every((r) => tfNames.includes(r.name));
  const ap = pendingApprovals().find((a) => a.project_id === p.id), rq = pendingRequests().find((r) => ids.has(r.task_id));
  if (!["stalled", "failed", "cancelled"].includes(p.status)) {
    if (ap) return [`사장님 결재를 기다립니다: ${actionName(ap.action)}`, "결재에서 정하시면 이어집니다.", true];
    if (rq) return [`사장님 요청을 기다립니다: ${requestName(rq)}`, "결재에서 정하시면 이어집니다.", true];
  }
  const next = () => {
    if (q.length) return `그다음 대기 ${q.length}건.`;
    const s = Math.min(...held.map((t) => t.stage).filter(Boolean));
    if (STAGE[s]) return `그다음 ${s}단계 ${STAGE[s]}.`;
    if (p.status === "uploading") return tf ? "다 올리면 서버가 App Store Connect를 다시 읽어 확인합니다." : "다 올리면 서버가 두 스토어를 다시 읽어 빠진 플랫폼이 없는지 확인합니다.";
    return "업무가 다 끝나면 비서가 정리합니다.";
  };
  switch (p.status) {
    case "new": return ["비서가 일감을 받기를 기다립니다.", "비서가 직원에게 업무를 나눕니다."];
    case "planning": return ["비서가 업무를 나누고 있습니다.", "1단계 기획과 정책이 시작됩니다."];
    case "stalled": return [`멈춤. ${p.note || "움직임이 없습니다."}`, "아래에서 이어서 진행하거나, 끝난 것으로 닫거나, 취소해 주세요.", true];
    case "failed": { const l = of("failed").sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1))[0];
      return [`실패. ${p.note || (l ? `「${l.title}」 업무가 실패했습니다.` : "")}`, "아래 「다시 시도」로 실패한 업무를 다시 돌릴 수 있습니다.", true]; }
    case "resume": return ["다시 시작하는 중입니다.", p.note];
    case "cancelled": return ["취소된 일감입니다."];
    case "done": return [p.note || (rels.length ? "올리기까지 끝났습니다." : "끝났습니다."), rels.length ? (tf ? "TestFlight에서 받아 쓰시면 됩니다." : "심사 제출은 사장님이 App Store Connect와 Play Console에서 합니다.") : null];
  }
  const t = on[0] || q[0];
  if (on[0]) return [`${person(t.employee_id)} 업무 중: 「${t.title}」${on.length > 1 ? ` 외 ${on.length - 1}건` : ""}`, next()];
  if (t) return [`${person(t.employee_id)}의 「${t.title}」 업무가 차례를 기다립니다.`, null];
  if (p.status === "wrapping") return ["비서가 결과를 정리하고 있습니다.", "고친 것이 있으면 마무리 결재가 올라옵니다."];
  if (held.length) return [`다음 단계 업무 ${held.length}건이 앞 단계가 끝나기를 기다립니다.`];
  return ["다음 업무를 넣는 중입니다. 10분 넘게 이대로면 서버가 멈춤으로 바꿉니다."];
}
