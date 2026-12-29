// BallLash 어드민. 2026-12-28에 회사 화면을 걷어내고 이 게임의 어드민으로 바꿨다.
// 로그인과 2차 인증은 회사 때와 같다. 같은 계정으로 들어온다. 막는 것은 DB의 is_owner()다.
import * as api from "./api.js";
import { h, when, empty, tabs, toast, act, sheet, confirmSheet, field, panel, dayKey } from "./ui.js";

const app = document.getElementById("app");
let leave = () => {};

// ---- 로그인 ----
const WHY = { invalid_credentials: "이메일이나 비밀번호가 맞지 않습니다.", over_request_rate_limit: "잠시 뒤에 다시 해 주세요.", mfa_verification_failed: "코드가 맞지 않습니다. 앱에 새로 뜬 숫자를 넣어 주세요.",
  mfa_challenge_expired: "시간이 지났습니다. 새 숫자를 넣어 주세요.", insufficient_aal: "이미 등록한 인증 앱의 코드가 필요합니다. 다시 로그인해 주세요." };
const why = (e) => WHY[e.message] || e.message;

function gate(title, text, ...kids) {
  leave(); leave = () => {};
  app.replaceChildren(h("main.gate", null, h("div.panel", null, h("div.logo", null, "BallLash"), h("h1", null, title), h("p.soft", null, text), kids)));
}

function login(message) {
  const email = h("input", { type: "email", autocomplete: "username", required: true }), pass = h("input", { type: "password", autocomplete: "current-password", required: true });
  const stay = h("input", { type: "checkbox" }), err = h("p.alert", { role: "alert" }, message || ""), btn = h("button.btn", null, "로그인");
  gate("어드민", "회사 앱 때 쓰던 계정으로 로그인합니다.", h("form.form", { onsubmit: async (ev) => {
    ev.preventDefault(); btn.disabled = true; err.textContent = "";
    try { await api.signIn(email.value.trim(), pass.value, stay.checked); await enter(); } catch (e) { err.textContent = why(e); btn.disabled = false; }
  } }, field("이메일", email), field("비밀번호", pass), h("label.check", null, stay, "이 브라우저에 로그인 유지"), btn, err));
  email.focus();
}

function codeForm(factorId, ...top) {
  const code = h("input.code", { inputMode: "numeric", autocomplete: "one-time-code", maxLength: 6, placeholder: "6자리 숫자", "aria-label": "6자리 숫자" }), err = h("p.alert", { role: "alert" }), btn = h("button.btn", null, "확인");
  queueMicrotask(() => code.focus());
  return [top, h("form.form", { onsubmit: async (ev) => {
    ev.preventDefault();
    const n = code.value.replace(/\D/g, "");
    if (n.length !== 6) { err.textContent = "6자리 숫자를 넣어 주세요."; return; }
    btn.disabled = true; err.textContent = "";
    try { await api.verify(factorId, n); await enter(); } catch (e) { err.textContent = why(e); btn.disabled = false; code.select(); }
  } }, code, btn, h("button.btn.ghost", { type: "button", onclick: out }, "로그아웃"), err)];
}

async function enter() {
  if ((await api.level()) === "aal2") return shell();
  const on = (await api.factors()).find((f) => f.status === "verified");
  if (on) return gate("2차 인증", "휴대폰 인증 앱에 뜬 6자리 숫자를 넣어 주세요. 회사 앱 때 등록한 「KoinoHQ」 항목입니다.", codeForm(on.id));
  gate("2차 인증 등록", "비밀번호만으로는 열리지 않게 합니다. 처음 한 번만 등록하면 됩니다.", act("등록 시작", "", async () => {
    const f = await api.enroll(), svg = f.totp.qr_code;
    const src = svg.startsWith("data:") ? svg : `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
    gate("2차 인증 등록", "휴대폰의 인증 앱으로 QR을 찍고, 앱에 뜬 6자리 숫자를 넣어 주세요.", codeForm(f.id, h("img.qr", { src, alt: "인증 앱 등록 QR" }),
      h("details", null, h("summary", null, "QR을 못 찍을 때"), h("p.soft.wrap", null, `인증 앱에 이 글자를 직접 넣어 주세요. ${f.totp.secret}`))));
  }), act("로그아웃", "ghost", out));
}

async function out() { await api.signOut(); login(); }
api.setSignedOut(() => login("로그인이 끝났습니다. 다시 로그인해 주세요."));

// ---- 틀 ----
const MENU = [["overview", "개요"], ["players", "플레이어"], ["ranking", "랭킹"], ["missions", "미션"], ["mail", "우편"], ["rewards", "주간 보상"], ["ads", "광고"], ["words", "금칙어"], ["revenue", "수익"]];
const VIEWS = { overview, players, ranking, missions, mail, rewards, ads, words, revenue };
let main, nav;

function shell() {
  nav = h("nav", { "aria-label": "메뉴" }, MENU.map(([k, t]) => h("a", { href: `#${k}`, "data-k": k }, t)));
  main = h("main");
  app.replaceChildren(h("div.shell", null,
    h("aside", null, h("div.brand", null, h("b", null, "BallLash"), h("small", null, "어드민")), nav, h("button.btn.ghost.out", { type: "button", onclick: out }, "로그아웃")),
    h("div.body", null, main)));
  route();
}

function route() {
  if (!main?.isConnected) return;
  const [name] = location.hash.slice(1).split("/"), key = VIEWS[name] ? name : "overview";
  leave(); leave = () => {};
  for (const a of nav.children) a.toggleAttribute("aria-current", a.dataset.k === key);
  const box = h(`div.view.v-${key}`);
  main.replaceChildren(box); window.scrollTo(0, 0);
  try { leave = VIEWS[key](box) || (() => {}); }
  catch (e) { box.replaceChildren(empty("화면을 열지 못했습니다", `새로고침해 주세요. ${e.message}`)); }
}
window.addEventListener("hashchange", route);

const head = (title, ...right) => h("div.row.between.head", null, h("h1", null, title), h("div.row", null, right));
const num = (n) => Number(n || 0).toLocaleString("ko-KR");
const KIND = { play_stages: "스테이지 시작", clear_stages: "스테이지 클리어", kill_enemies: "도형 처치", clear_bosses: "보스 스테이지 클리어" };

/** 불러오는 동안과 실패를 같은 모양으로 보인다. */
async function load(box, run) {
  box.replaceChildren(h("p.soft", null, "불러오는 중"));
  try { await run(); } catch (e) { box.replaceChildren(empty("불러오지 못했습니다", e.message), act("다시", "ghost", () => load(box, run))); }
}

// ---- 개요 ----
function overview(box) {
  let days = 30;
  const draw = () => load(box, async () => {
    const [o, daily] = await Promise.all([api.rpc("adm_overview"), api.rpc("adm_daily", { p_days: days })]);
    const fig = (v, l) => h("div.fig", null, h("b", null, v), h("small", null, l));
    box.replaceChildren(
      head("개요", act("새로고침", "ghost", draw)),
      h("div.figs", null,
        fig(num(o.players), "플레이어"), fig(num(o.named), "닉네임 설정"), fig(num(o.new_today), "오늘 신규"),
        fig(num(o.active_today), "오늘 접속"), fig(num(o.active_7d), "7일 접속"), fig(num(o.top_stage), "최고 스테이지"),
        fig(num(o.claims_today), "오늘 미션 수령"), fig(num(o.gems_today), "오늘 미션 보석 지급"), fig(`${num(o.hidden)} / ${num(o.banned)}`, "숨김 / 정지")),
      panel("일별 추이", tabs([[7, "7일"], [30, "30일"], [90, "90일"]], days, (d) => { days = d; draw(); }),
        chart(daily, "active", "접속"), chart(daily, "new", "신규 플레이어"), chart(daily, "claims", "미션 수령")),
      h("p.notes", null, "일자 기준은 UTC입니다. 한국 시각 오전 9시에 초기화됩니다."));
  });
  draw();
}

/** 막대 차트. 막대를 누르거나 올리면 그날 값이 위에 뜬다. */
function chart(rows, key, label) {
  const max = Math.max(1, ...rows.map((r) => r[key])), tip = h("p.tip", null, `${label}  최근 ${num(rows.at(-1)?.[key])}`);
  const step = Math.max(1, Math.ceil(rows.length / 8));
  return h("div.chart", null, h("h3", null, label), tip,
    h("div.bars", null, rows.map((r, i) => {
      const show = () => { tip.textContent = `${label}  ${r.day}  ${num(r[key])}`; };
      return h("button.bar", { type: "button", title: `${r.day} ${r[key]}`, onmouseenter: show, onfocus: show, onclick: show },
        h("i", { style: { height: `${(r[key] / max) * 100}%` } }), (i % step === 0 || i === rows.length - 1) && h("span", null, r.day.slice(5)));
    })));
}

// ---- 플레이어 ----
function players(box) {
  let q = "", sort = "stage", offset = 0;
  const PAGE = 50;
  const input = h("input", { type: "search", placeholder: "닉네임 일부 또는 id 앞자리", "aria-label": "플레이어 검색", onkeydown: (e) => { if (e.key === "Enter") { q = input.value.trim(); offset = 0; draw(); } } });
  const list = h("div");
  const draw = () => load(list, async () => {
    const rows = await api.rpc("adm_players", { p_query: q, p_limit: PAGE, p_offset: offset, p_sort: sort });
    list.replaceChildren(rows.length ? h("div.stack.panel", null, rows.map((p) => playerRow(p, draw))) : empty("플레이어가 없습니다"),
      h("div.row.end", null, offset > 0 && act("이전", "ghost", () => { offset -= PAGE; draw(); }), rows.length === PAGE && act("다음", "ghost", () => { offset += PAGE; draw(); })));
  });
  const SORTS = [["stage", "기록순"], ["recent", "최근 접속순"]];
  const sortTabs = () => tabs(SORTS, sort, (s) => { sort = s; offset = 0; seg.replaceWith(seg = sortTabs()); draw(); });
  let seg = sortTabs();
  box.replaceChildren(head("플레이어"),
    h("div.row", null, h("div.grow", null, input), act("검색", "", () => { q = input.value.trim(); offset = 0; draw(); })),
    seg, list);
  draw();
}

function playerRow(p, redraw) {
  const flags = [p.hidden && h("span.chip.wait", null, "랭킹 숨김"), p.banned && h("span.chip.alert", null, "정지")];
  return h("button.line", { type: "button", onclick: () => editPlayer(p, redraw) },
    h("span.grow", null, h("b", null, p.nickname || "이름 없음", " ", flags),
      h("small.one", null, `최고 스테이지 ${num(p.best_stage)} · 클리어 ${num(p.clears)} · 미션 ${num(p.claims)} · ${p.platform || ""} · 아이콘 ${num((p.avatar ?? 0) + 1)} · 닉네임 변경 ${num(p.renames ?? 0)}회 · 최근 ${when(p.last_seen)} · ${p.id.slice(0, 8)}`)));
}

function editPlayer(p, redraw) {
  sheet(p.nickname || "이름 없음", (close) => {
    const nick = h("input", { value: p.nickname || "", maxLength: 12 });
    const best = h("input", { type: "number", min: 0, value: p.best_stage });
    const hidden = h("input", { type: "checkbox", checked: p.hidden }), banned = h("input", { type: "checkbox", checked: p.banned });
    const note = h("textarea", { rows: 2, value: p.note || "" });
    return h("div.form", null,
      h("p.soft.wrap", null, `id ${p.id}`), h("p.soft", null, `가입 ${when(p.created_at)} · 최근 ${when(p.last_seen)} · ${p.app_version || "버전 미상"}`),
      field("닉네임", nick, "비우면 삭제합니다. 다음 실행 때 기본 닉네임이 새로 붙습니다. 여기서는 중복과 금칙어 검사를 하지 않습니다."),
      h("div.row.between", null, h("p.soft", null, `프로필 아이콘 ${num((p.avatar ?? 0) + 1)} · 닉네임 변경 ${num(p.renames ?? 0)}회. 첫 변경만 무료입니다.`),
        (p.renames ?? 0) > 0 && act("무료 변경 되돌리기", "ghost", () => confirmSheet("무료 변경 되돌리기", `${p.nickname || "이름 없음"}의 닉네임 변경 횟수를 0으로 되돌립니다. 다음 한 번은 보석 없이 바꿀 수 있습니다. 앱은 다음 실행부터 반영합니다.`, "되돌리기", "", async () => {
          await api.rpc("adm_player_reset_renames", { p_id: p.id });
          toast("되돌렸습니다."); close(); redraw();
        }))),
      field("최고 스테이지", best, "비정상 기록일 때만 수정합니다."),
      h("label.check", null, hidden, "랭킹 숨김"),
      h("label.check", null, banned, "계정 정지. 기록 집계와 미션 보상이 막힙니다."),
      field("메모", note),
      h("div.row.between", null, h("div.row", null, act("우편 보내기", "ghost", () => { close(); sendMail(p, null); }),
        // 이메일로 삭제 요청을 받았을 때 쓴다. 방침에 적은 절차다.
        act("계정 삭제", "danger", () => confirmSheet("계정 삭제", `${p.nickname || "이름 없음"}의 익명 계정과 서버 기록, 미수령 우편이 모두 삭제됩니다. 복구할 수 없습니다. 기기에 저장된 게임 진행은 남습니다.`, "삭제", "danger", async () => {
          await api.rpc("adm_player_delete", { p_id: p.id });
          toast("삭제했습니다."); close(); redraw();
        }))), h("div.row", null, act("닫기", "ghost", close), act("저장", "", async () => {
        await api.rpc("adm_player_update", { p_id: p.id, p: { nickname: nick.value, best_stage: Number(best.value) || 0, hidden: hidden.checked, banned: banned.checked, note: note.value } });
        toast("저장했습니다."); close(); redraw();
      }))));
  });
}

// ---- 랭킹 ----
// 앱과 같은 두 판이다. 전체는 최고 스테이지, 주간은 그 주에 깬 판 수. 주간은 지난 주도 고를 수 있다.
function ranking(box) {
  let scope = "week", week = null;
  const draw = () => load(box, async () => {
    const top = [head("랭킹", act("새로고침", "ghost", draw)), tabs([["week", "주간"], ["all", "전체"]], scope, (v) => { scope = v; week = null; draw(); })];
    if (scope === "all") {
      const rows = await api.rpc("adm_ranking", { p_limit: 200 });
      let rank = 0;
      box.replaceChildren(...top,
        h("p.notes", null, "숨김과 정지 계정도 표시를 달아 보입니다. 앱에서는 둘 다 순위에서 빠집니다. 같은 스테이지면 먼저 달성한 순입니다."),
        rows.length ? h("div.stack.panel", null, rows.map((p) => {
          const shown = !p.hidden && !p.banned;
          if (shown) rank++;
          return rankLine(p.id, shown ? rank : 0, p.nickname, [p.hidden && "숨김", p.banned && "정지"], `클리어 ${num(p.clears)} · 최근 ${when(p.last_seen)}`, `스테이지 ${num(p.best_stage)}`, draw);
        })) : empty("아직 기록이 없습니다"));
      return;
    }
    const w = await api.rpc("adm_weekly", { p_week: week, p_limit: 200 }), cfg = await api.rpc("adm_rank_config");
    const pick = h("select", { "aria-label": "주차 선택", onchange: () => { week = pick.value; draw(); } },
      [...new Set([w.week, ...w.weeks])].map((d) => h("option", { value: d, selected: d === w.week }, `${d} 시작`)));
    const state = w.settled ? `정산 완료 ${when(w.settled.settled_at)}, ${num(w.settled.winners)}명` : "미정산. 마감 5분 뒤 첫 접속자가 있을 때 정산합니다.";
    box.replaceChildren(...top, h("div.row", null, h("div", { style: { minWidth: "220px" } }, pick), h("small", null, state)),
      w.rows.length ? h("div.stack.panel", null, w.rows.map((r) => {
        const g = cfg.weekly_rewards[r.rank - 1] || 0;
        return rankLine(r.id, r.rank, r.nickname, [], g ? `보석 ${num(g)}` : "", `클리어 ${num(r.clears)}`, draw);
      })) : empty("이 주에는 기록이 없습니다"));
  });
  draw();
}

/** 랭킹 한 줄. 누르면 그 플레이어를 새로 받아 고치기 창을 연다. 랭킹 줄에는 메모가 없어서 그대로 열면 저장할 때 메모를 지운다. */
function rankLine(id, rank, nickname, flags, sub, value, redraw) {
  return h("button.line", { type: "button", onclick: async () => {
    try {
      const [full] = await api.rpc("adm_players", { p_query: id, p_limit: 1, p_offset: 0, p_sort: "stage" });
      if (full) editPlayer(full, redraw); else toast("플레이어를 찾지 못했습니다.", true);
    } catch (e) { toast(e.message, true); }
  } },
    h("b.rank", null, rank ? String(rank) : "-"),
    h("span.grow", null, h("b", null, nickname || "이름 없음", " ", flags.filter(Boolean).map((f) => h(`span.chip.${f === "정지" ? "alert" : "wait"}`, null, f))), sub && h("small", null, sub)),
    h("b.mid", null, value));
}

// ---- 우편 ----
function mail(box) {
  const draw = () => load(box, async () => {
    const rows = await api.rpc("adm_mail_list", { p_limit: 100 });
    const KIND = { weekly_rank: "주간 보상", admin: "보낸 우편" };
    box.replaceChildren(head("우편", act("우편 보내기", "", () => sendMail(null, draw))),
      h("p.notes", null, "보석 우편은 앱 우편함에서 수령합니다. 기한이 지나면 소멸합니다. 발송은 취소할 수 없습니다."),
      rows.length ? h("div.stack.panel", null, rows.map((m) => h("div.line", null,
        h("span.grow", null, h("b", null, m.title, " ", h("span.chip", null, KIND[m.kind] || m.kind)),
          h("small", null, `${when(m.sent)} · 발송 ${num(m.sent_to)}명 · 수령 ${num(m.claimed)}명 · 기한 ${when(m.expires_at)}`)),
        h("b.mid", null, `보석 ${num(m.gems)}`)))) : empty("보낸 우편이 없습니다"));
  });
  draw();
}

/** 우편 보내기. player가 있으면 그 사람에게, 없으면 정지되지 않은 모든 플레이어에게. */
function sendMail(player, redraw) {
  sheet(player ? `${player.nickname || "이름 없음"}에게 우편` : "전체 우편", (close) => {
    const title = h("input", { maxLength: 60 }), body = h("textarea", { rows: 3, maxLength: 500 });
    const gems = h("input", { type: "number", min: 0, max: 100000, value: 0 }), days = h("input", { type: "number", min: 1, max: 60, value: 7 });
    return h("div.form", null,
      field("제목", title, "앱에 그대로 표시됩니다. 번역되지 않으니 수신자 언어로 씁니다."),
      field("내용", body), field("보석", gems, "0이면 보상 없이 메시지만 보냅니다."), field("수령 기한 일수", days),
      h("div.row.end", null, act("닫기", "ghost", close), act("보내기", "", async () => {
        const t = title.value.trim(), g = Number(gems.value), d = Number(days.value);
        if (!t) throw new Error("제목을 넣어 주세요.");
        if (!(g >= 0 && g <= 100000)) throw new Error("보석은 0에서 100000입니다.");
        if (!(d >= 1 && d <= 60)) throw new Error("수령 기한은 1에서 60일입니다.");
        const who = player ? (player.nickname || "이 플레이어") : "정지되지 않은 전체 플레이어";
        confirmSheet("우편 보내기", `${who}에게 「${t}」, 보석 ${num(g)}을 발송합니다. 발송은 취소할 수 없습니다.`, "보내기", "", async () => {
          const n = await api.rpc("adm_mail_send", { p_player: player?.id ?? null, p_title: t, p_body: body.value, p_gems: g, p_days: d });
          toast(`${num(n)}명에게 발송했습니다.`); close(); redraw?.();
        });
      })));
  });
}

// ---- 주간 보상 ----
function rewards(box) {
  const draw = () => load(box, async () => {
    const c = await api.rpc("adm_rank_config");
    const list = h("textarea", { rows: 3, value: c.weekly_rewards.join(", ") });
    const days = h("input", { type: "number", min: 1, max: 60, value: c.mail_days });
    const gap = h("input", { type: "number", min: 0, max: 600, value: c.clear_gap_sec });
    box.replaceChildren(head("주간 보상"),
      h("p.notes", null, "주간 초기화는 월요일 0시 UTC, 한국 시각 오전 9시입니다. 마감 5분 뒤 첫 접속자가 있을 때 정산해 우편함으로 지급합니다. 앱은 이 표를 읽어 순위 옆에 보상을 표시합니다."),
      panel(null, h("div.form", null,
        field("순위별 보석 보상", list, "1위부터 쉼표로 구분합니다. 항목 수가 보상 순위 수입니다. 비우면 보상이 없습니다."),
        field("우편 수령 기한 일수", days),
        field("클리어 집계 쿨다운 초", gap, "직전 집계 뒤 이 시간 안에 들어온 클리어는 주간 기록에 넣지 않습니다. 중복 전송과 어뷰징을 막습니다."),
        h("div.row.end", null, act("저장", "", async () => {
          const parts = list.value.split(/[\s,]+/).filter(Boolean).map(Number);
          if (parts.some((n) => !Number.isInteger(n) || n < 0 || n > 100000)) throw new Error("보석은 0에서 100000 사이 정수만 씁니다.");
          await api.rpc("adm_rank_config_save", { p: { weekly_rewards: parts, mail_days: Number(days.value), clear_gap_sec: Number(gap.value) } });
          toast("저장했습니다."); draw();
        })))));
  });
  draw();
}

// ---- 금칙어 ----
// 닉네임에 이 낱말이 들어 있으면 서버가 거절한다. 소문자로 바꾸고 빈칸, 밑줄, 하이픈, 숫자를 뺀 뒤에 본다.
function words(box) {
  const draw = () => load(box, async () => {
    const list = await api.rpc("adm_banned_words");
    const input = h("input", { placeholder: "추가할 낱말", maxLength: 20, "aria-label": "추가할 낱말" });
    box.replaceChildren(head("금칙어"),
      h("p.notes", null, "닉네임 변경 시 이 낱말이 들어 있으면 거절합니다. 대소문자와 빈칸, 밑줄, 하이픈, 숫자는 무시합니다. 이미 쓰고 있는 닉네임은 바꾸지 않으니 플레이어 화면에서 지우세요. 두 글자보다 짧은 낱말은 멀쩡한 닉네임까지 막아서 받지 않습니다."),
      panel(null, h("div.row", null, h("div.grow", null, input), act("추가", "", async () => {
        const w = input.value.trim().toLowerCase();
        if (w.length < 2) throw new Error("두 글자 이상 넣어 주세요.");
        await api.rpc("adm_banned_word_save", { p_word: w, p_add: true }); toast("추가했습니다."); draw();
      }))),
      list.length ? h("div.stack.panel", null, list.map(({ word: w }) => h("div.line", null, h("span.grow", null, w),
        act("삭제", "ghost", async () => { await api.rpc("adm_banned_word_save", { p_word: w, p_add: false }); toast("삭제했습니다."); draw(); }))))
        : empty("금칙어가 없습니다"));
  });
  draw();
}

// ---- 광고 ----
// 앱은 켤 때 이 값을 받고 마지막 값을 기기에 남긴다. 이미 켜져 있는 앱은 다음에 켤 때 따른다.
function ads(box) {
  const draw = () => load(box, async () => {
    const c = await api.rpc("adm_rank_config");
    const banner = h("input", { type: "checkbox", checked: c.ads_banner !== false });
    const rewarded = h("input", { type: "checkbox", checked: c.ads_rewarded !== false });
    box.replaceChildren(head("광고"),
      h("p.notes", null, "앱 실행 시 적용됩니다. 실행 중인 앱은 다음 실행부터, 오프라인 앱은 마지막으로 받은 값을 따릅니다."),
      panel(null, h("div.form", null,
        h("label.check", null, banner, "배너 광고 켜기. 끄면 상단 배너가 사라집니다."),
        h("label.check", null, rewarded, "보상형 광고 켜기. 끄면 리롤, 부활, 코어 2배를 광고 시청 없이 바로 지급합니다."),
        h("div.row.end", null, act("저장", "", async () => {
          await api.rpc("adm_rank_config_save", { p: { ads_banner: banner.checked, ads_rewarded: rewarded.checked } });
          toast("저장했습니다."); draw();
        })))));
  });
  draw();
}

// ---- 미션 ----
function missions(box) {
  const draw = () => load(box, async () => {
    const rows = await api.rpc("adm_missions");
    box.replaceChildren(head("미션", act("미션 추가", "", () => editMission(null, draw))),
      h("p.notes", null, "활성 미션이 매일 전부 나옵니다. 진행도는 앱이 집계하고 보석 보상은 서버가 하루 한 번만 지급합니다."),
      rows.length ? h("div.stack.panel", null, rows.map((m) => h("button.line", { type: "button", onclick: () => editMission(m, draw) },
        h("span.grow", null, h("b", null, `${KIND[m.kind] || m.kind} ${num(m.target)}`, " ", !m.active && h("span.chip", null, "비활성")),
          h("small", null, `보석 ${num(m.reward_gems)} · 정렬 ${m.sort} · 오늘 수령 ${num(m.claims_today)} · 전체 ${num(m.claims_total)}`))))) : empty("미션이 없습니다"));
  });
  draw();
}

function editMission(m, redraw) {
  sheet(m ? "미션 수정" : "미션 추가", (close) => {
    const kind = h("select", null, Object.entries(KIND).map(([k, t]) => h("option", { value: k, selected: m?.kind === k }, t)));
    const target = h("input", { type: "number", min: 1, value: m?.target ?? 5 });
    const reward = h("input", { type: "number", min: 0, max: 1000, value: m?.reward_gems ?? 10 });
    const sort = h("input", { type: "number", value: m?.sort ?? 0 });
    const active = h("input", { type: "checkbox", checked: m ? m.active : true });
    return h("div.form", null,
      field("종류", kind), field("목표치", target), field("보상 보석", reward, "0에서 1000"), field("정렬 순서", sort, "작은 수가 위에 나옵니다."),
      h("label.check", null, active, "활성"),
      h("div.row.between", null,
        m ? act("삭제", "danger", () => confirmSheet("미션 삭제", "이 미션과 수령 기록이 함께 삭제됩니다. 복구할 수 없습니다. 잠시 빼려면 「활성」을 끄세요.", "삭제", "danger", async () => {
          await api.rpc("adm_mission_delete", { p_id: m.id }); toast("삭제했습니다."); close(); redraw();
        })) : h("span"),
        h("div.row", null, act("닫기", "ghost", close), act("저장", "", async () => {
          const t = Number(target.value), r = Number(reward.value);
          if (!(t >= 1)) throw new Error("목표치는 1 이상입니다.");
          if (!(r >= 0 && r <= 1000)) throw new Error("보상은 0에서 1000입니다.");
          await api.rpc("adm_mission_save", { p: { id: m?.id ?? null, kind: kind.value, target: t, reward_gems: r, sort: Number(sort.value) || 0, active: active.checked } });
          toast("저장했습니다."); close(); redraw();
        }))));
  });
}

// ---- 수익 ----
// 회사 앱 KoinoHQ 재무 탭의 세 화면(전체, 광고, 결제)을 BallLash 몫으로 걸러 같은 구성과 숫자로 보인다.
// 2026-12-29 사용자 지시 「ballLash 어드민에서는 결제나 광고 소득메뉴가 없네」 「앱에서 보는 페이지 자체를 보게 해줄 수는 없을까」.
// 자료는 BallLash DB에 없다. DogPuzzle DB의 fin_ 함수가 계정 전체의 AdMob과 스토어 판매를 모아 두어서,
// 이 화면만 DogPuzzle 관리자 계정으로 한 번 더 로그인해 그 함수를 부른다(api.dp).
// 앱 고르는 규칙은 KoinoHQ FinanceApp, 서버 fin_app_month와 같다. 영문자와 숫자만 남긴 소문자에 balllash가 들어 있으면 이 앱이다.
const FIN_APP = { key: "balllash", name: "BallLash" };
const finKey = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const isMine = (name) => finKey(name).includes(FIN_APP.key);
const SALES_COLOR = "var(--gem)", ADS_COLOR = "var(--wall)";

// 금액 표기는 KoinoHQ HQMoney와 같다. 원은 반올림, 달러는 두 자리, 수익 달러는 여섯 자리.
const REVENUE_DIGITS = 6;
const won = (n) => { const v = Math.round(Number(n) || 0); return `${v < 0 ? "-" : ""}${Math.abs(v).toLocaleString("en-US")}원`; };
const usd = (n, d = 2) => {
  const v = Math.round((Number(n) || 0) * 10 ** d) / 10 ** d;
  return `${v < 0 ? "-" : ""}$${Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
};
const revUsd = (n) => usd(n, REVENUE_DIGITS);
const signedWon = (v) => (Math.round(v) === 0 ? won(0) : (v < 0 ? "-" : "+") + won(Math.abs(v)));
const signedUsd = (v) => (Math.round(v * 100) === 0 ? usd(0) : (v < 0 ? "-" : "+") + usd(Math.abs(v)));
const pct = (v) => (v == null ? "없음" : `${(v * 100).toFixed(1)}%`);

/** 이름과 금액 한 줄. 원을 크게, 달러를 그 아래에. */
function money(label, w, u, { color, signed, note } = {}) {
  return h("div.money", null,
    h("span.grow", null, h("b", null, label), note && h("small", null, note)),
    h("span.amt", { style: color ? { color } : null }, h("b", null, signed ? signedWon(w) : won(w)),
      u != null && h("small", null, signed ? signedUsd(u) : usd(u))));
}
const big = (label, w, u, color, note, fmt = revUsd) => h("div.big", null, h("small", null, label), h("b", { style: { color } }, won(w)),
  h("span", { style: { color } }, fmt(u)), note && h("small", null, note));
const stat = (label, v) => h("div.fig", null, h("b", null, v), h("small", null, label));
const stats = (t) => h("div.figs.small", null, stat("요청", num(t.requests)), stat("일치율", pct(t.requests > 0 ? t.matched / t.requests : null)),
  stat("노출", num(t.impressions)), stat("클릭", num(t.clicks)));

// 기간. KoinoHQ FinanceRange와 같다. 둘 다 든다.
const RANGES = [["thisMonth", "이번 달"], ["lastMonth", "지난달"], ["days30", "30일"], ["year", "1년"]];
function rangeBounds(r, today = new Date()) {
  const first = new Date(today.getFullYear(), today.getMonth(), 1), addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  if (r === "lastMonth") return [new Date(today.getFullYear(), today.getMonth() - 1, 1), addDays(first, -1)];
  if (r === "days30") return [addDays(today, -29), today];
  if (r === "year") return [addDays(today, -364), today];
  return [first, today];
}

// 일, 주, 월. KoinoHQ FinanceGrain과 같다.
const GRAINS = { day: { label: "일", count: 30, unit: "일" }, week: { label: "주", count: 12, unit: "주" }, month: { label: "월", count: 12, unit: "달" } };
function grainTitle(g, start, short) {
  const [y, m, d] = start.split("-").map(Number);
  if (g === "day") return short ? `${d}` : `${m}월 ${d}일`;
  if (g === "week") return short ? `${m}/${d}` : `${m}월 ${d}일 주`;
  return short ? `${m}월` : `${y}년 ${m}월`;
}

/** 결제와 광고를 쌓은 막대. 막대를 누르거나 올리면 그 칸 값이 위에 뜬다. */
function stackChart(rows, label, lastNote) {
  const max = Math.max(1, ...rows.map((r) => r.sales + r.ads));
  const tip = h("p.tip", null, lastNote);
  const step = Math.max(1, Math.ceil(rows.length / 8));
  return h("div.chart", null, tip,
    h("div.bars", null, rows.map((r, i) => {
      const show = () => { tip.textContent = `${r.title}  결제 ${won(r.sales)} · 광고 ${won(r.ads)}`; };
      return h("button.bar", { type: "button", title: `${r.title} ${won(r.sales + r.ads)}`, onmouseenter: show, onfocus: show, onclick: show },
        h("span.stk", { style: { height: `${((r.sales + r.ads) / max) * 100}%` } },
          h("i", { style: { flex: `${r.sales} 0 0`, background: SALES_COLOR } }), h("i", { style: { flex: `${r.ads} 0 0`, background: ADS_COLOR } })),
        (i % step === 0 || i === rows.length - 1) && h("span", null, r.short));
    })),
    h("div.legend", null, h("span", null, h("i", { style: { background: SALES_COLOR } }), "결제 수익"), h("span", null, h("i", { style: { background: ADS_COLOR } }), "광고 수익")));
}

/** DogPuzzle 로그인. 비밀번호 다음 인증 앱 숫자. 2차 인증까지 끝나면 done을 부른다. */
async function dpReady(box, done) {
  const dp = api.dp;
  const pane = (title, text, ...kids) => box.replaceChildren(panel(null, h("h2", null, title), h("p.soft", null, text), kids));
  if (!dp.hasLogin()) {
    const email = h("input", { type: "email", autocomplete: "username", required: true }), pass = h("input", { type: "password", autocomplete: "current-password", required: true });
    const stay = h("input", { type: "checkbox" }), err = h("p.alert", { role: "alert" }), btn = h("button.btn", null, "로그인");
    pane("DogPuzzle 로그인", "수익 자료는 DogPuzzle 서버에 있습니다. 회사 앱 KoinoHQ와 같은 DogPuzzle 관리자 계정으로 로그인합니다.",
      h("form.form", { onsubmit: async (ev) => {
        ev.preventDefault(); btn.disabled = true; err.textContent = "";
        try { await dp.signIn(email.value.trim(), pass.value, stay.checked); await dpReady(box, done); } catch (e) { err.textContent = why(e); btn.disabled = false; }
      } }, field("이메일", email), field("비밀번호", pass), h("label.check", null, stay, "이 브라우저에 로그인 유지"), btn, err));
    return;
  }
  if ((await dp.level()) === "aal2") return done();
  const on = (await dp.factors()).find((f) => f.status === "verified");
  const leaveDp = act("DogPuzzle 로그아웃", "ghost", async () => { await dp.signOut(); await dpReady(box, done); });
  if (!on) {
    pane("2차 인증이 없습니다", "이 DogPuzzle 계정에는 인증 앱이 등록되어 있지 않습니다. 회사 앱이나 DogPuzzle 어드민에서 먼저 등록해 주세요.", leaveDp);
    return;
  }
  const code = h("input.code", { inputMode: "numeric", autocomplete: "one-time-code", maxLength: 6, placeholder: "6자리 숫자", "aria-label": "6자리 숫자" });
  const err = h("p.alert", { role: "alert" }), btn = h("button.btn", null, "확인");
  pane("DogPuzzle 2차 인증", "인증 앱에 뜬 DogPuzzle 어드민의 6자리 숫자를 넣어 주세요. 회사 앱 로그인 때 넣는 숫자와 같습니다.",
    h("form.form", { onsubmit: async (ev) => {
      ev.preventDefault();
      const n = code.value.replace(/\D/g, "");
      if (n.length !== 6) { err.textContent = "6자리 숫자를 넣어 주세요."; return; }
      btn.disabled = true; err.textContent = "";
      try { await dp.verify(on.id, n); await done(); } catch (e) { err.textContent = why(e); btn.disabled = false; code.select(); }
    } }, code, btn, leaveDp, err));
  queueMicrotask(() => code.focus());
}

let revTab = "overview", revGrain = null, revRange = "thisMonth";
let revMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);

function revenue(box) {
  const page = h("div.stack-v");
  const draw = () => {
    box.replaceChildren(
      head("수익", act("새로고침", "ghost", draw),
        api.dp.hasLogin() && act("DogPuzzle 로그아웃", "ghost", async () => { await api.dp.signOut(); draw(); })),
      h("p.notes", null, "회사 앱 재무 탭의 전체, 광고, 결제를 BallLash 몫으로 걸러 보입니다. 자료가 DogPuzzle 서버에 있어 DogPuzzle 관리자 계정으로 한 번 더 로그인합니다."),
      tabs([["overview", "전체"], ["ads", "광고"], ["sales", "결제"]], revTab, (t) => { revTab = t; draw(); }),
      page);
    load(page, () => dpReady(page, () => ({ overview: revOverview, ads: revAds, sales: revSales })[revTab](page)));
  };
  // 실패한 부르기가 제 자리에 오류를 그린 뒤에 로그인 화면을 그린다. 바로 그리면 오류가 로그인 화면을 덮는다.
  api.dp.setSignedOut(() => setTimeout(() => { if (box.isConnected) draw(); }, 0));
  draw();
}

/** 한 앱 몫 함수는 DogPuzzle sql/migrations/159에 있다. 운영에 아직 없으면 그렇다고 알린다. */
async function finApp(name, args) {
  try { return await api.dp.rpc(name, args); } catch (e) {
    if (e.code === 404 && e.message.includes("PGRST202")) throw new Error(`서버에 ${name} 함수가 아직 없습니다. DogPuzzle sql/migrations/159_finance_by_app.sql을 운영에 넣으면 열립니다. 광고와 결제는 지금도 볼 수 있습니다.`);
    throw e;
  }
}

// 전체. 손익표와 일, 주, 월별 수익.
function revOverview(page) {
  const body = h("div.stack-v");
  const draw = () => {
    page.replaceChildren(tabs([[null, "손익표"], ...Object.entries(GRAINS).map(([g, v]) => [g, v.label])], revGrain, (g) => { revGrain = g; draw(); }), body);
    if (revGrain) {
      const g = revGrain;
      load(body, async () => revSeries(body, g, await finApp("fin_app_series", { p_grain: g, p_n: GRAINS[g].count, p_today: dayKey(), p_app: FIN_APP.key }), (start) => {
        const [y, m] = start.split("-").map(Number);
        revMonth = new Date(y, m - 1, 1); revGrain = null; draw();
      }));
    } else {
      load(body, async () => revMonthView(body, await finApp("fin_app_month", { p_month: dayKey(revMonth), p_app: FIN_APP.key }), draw));
    }
  };
  draw();
}

function revMonthView(body, d, redraw) {
  const now = new Date(), isNow = revMonth.getFullYear() === now.getFullYear() && revMonth.getMonth() === now.getMonth();
  const shift = (n) => { revMonth = new Date(revMonth.getFullYear(), revMonth.getMonth() + n, 1); redraw(); };
  const s = d.sales, total = Math.max(d.revenue_krw, 0);
  const share = (v) => h("div.meter", null, h("i", { style: { width: `${Math.max(1, total > 0 ? (v / total) * 100 : 0)}%` } }));
  const days = d.by_day.map((r) => ({ title: `${Number(r.day.slice(5, 7))}월 ${Number(r.day.slice(8))}일`, short: `${Number(r.day.slice(8))}`, sales: Number(r.proceeds_krw), ads: Number(r.ads_krw) }));
  const appParts = (a) => {
    const p = [];
    if (a.proceeds_krw != 0) p.push(`결제 ${won(a.proceeds_krw)}`);
    if (a.ads_krw != 0) p.push(`광고 ${won(a.ads_krw)}`);
    if (a.refund_krw != 0) p.push(`환불 ${won(a.refund_krw)}`);
    return p.length ? p.join(" · ") : "수익 없음";
  };
  const rate = d.fx?.low != null && d.fx?.high != null ? ` 이 달 환율은 1달러에 ${won(d.fx.low)}에서 ${won(d.fx.high)} 사이입니다.` : "";
  body.replaceChildren(
    h("div.row.between.panel.monthbar", null,
      h("button.btn.ghost", { type: "button", onclick: () => shift(-1), "aria-label": "지난달" }, "이전"),
      h("b", null, `${revMonth.getFullYear()}년 ${revMonth.getMonth() + 1}월`),
      h("button.btn.ghost", { type: "button", onclick: () => shift(1), disabled: isNow, "aria-label": "다음 달" }, "다음")),
    panel(null, big(`${FIN_APP.name} 수익`, d.revenue_krw, d.revenue_usd, "var(--ok)", "결제 수익과 광고 수익을 더한 것")),
    panel("수익 구성",
      money("결제 수익", s.proceeds_krw, s.proceeds_usd, { note: "스토어가 수수료를 떼고 남긴 것" }), share(s.proceeds_krw),
      money("광고 수익", d.ads.krw, d.ads.usd, { note: "AdMob 예상 수익" }), h("div.meter.ads", null, h("i", { style: { width: `${Math.max(1, total > 0 ? (d.ads.krw / total) * 100 : 0)}%` } }))),
    panel(null, h("div.row.between", null, h("h3", null, "결제"), h("small", null, s.refunds > 0 ? `${num(s.units)}건, 환불 ${num(s.refunds)}건` : `${num(s.units)}건`)),
      money("고객이 낸 금액", s.gross_krw, s.gross_usd),
      money("환불", -s.refund_krw, -s.refund_usd, { color: "var(--alert)", signed: true }),
      h("hr"),
      money("매출", s.net_krw, s.net_usd, { note: "고객이 낸 금액에서 환불을 뺀 것" }),
      money("스토어 수수료", -s.fee_krw, -s.fee_usd, { color: "var(--soft)", signed: true }),
      money("결제 수익", s.proceeds_krw, s.proceeds_usd, { color: SALES_COLOR })),
    days.length > 0 && panel("일별 수익", stackChart(days, "일별 수익", `이 달 합계 ${won(d.revenue_krw)}`)),
    panel("앱별 수익", d.by_app.length ? d.by_app.map((a) => h("div", null, money(a.app, a.revenue_krw, a.revenue_usd), h("small", null, appParts(a))))
      : h("p.soft", null, "이 달 수익 없음")),
    h("div.notes.stack-v", null,
      h("b", null, `Google Play 수수료 ${pct(d.play_fee_rate)}로 계산. 바꾸는 것은 회사 앱 재무 탭에서 합니다.`),
      h("p", null, `${FIN_APP.name} 몫만 셉니다. 고정 비용은 회사 전체가 내는 것이라 넣지 않습니다. 순이익은 회사 앱 재무 탭에서 봅니다.`),
      h("p", null, "App Store 결제 수익은 Apple이 보고한 우리 몫입니다. Google Play는 판매 보고서에 우리 몫이 없어 위 수수료율로 셉니다."),
      h("p", null, "광고는 AdMob 예상 수익입니다. 확정 지급액은 계정 전체 금액이라 앱별로 나눌 수 없어 쓰지 않습니다."),
      h("p", null, `결제는 판매일, 광고는 번 날의 유럽중앙은행 고시 환율로 셉니다.${rate}`),
      s.unconverted > 0 && h("p.alert", null, `원으로 못 바꾼 결제가 ${s.unconverted}줄 있어 0으로 셌습니다.`),
      d.synced && h("p", null, `광고 ${when(d.synced.ads)}, 결제 ${when(d.synced.sales)}에 받았습니다.`)));
}

function revSeries(body, g, periods, pick) {
  const sum = periods.reduce((a, p) => a + Number(p.revenue_krw), 0);
  const bars = periods.map((p) => ({ title: grainTitle(g, p.start, false), short: grainTitle(g, p.start, true), sales: Number(p.proceeds_krw), ads: Number(p.ads_krw) }));
  body.replaceChildren(panel(null,
    h("div.row.between", null, h("h3", null, `최근 ${GRAINS[g].count}${GRAINS[g].unit} 수익`), h("b.sum", null, won(sum))),
    stackChart(bars, "", `합계 ${won(sum)}`),
    h("div.stack.periods", null, [...periods].reverse().map((p) => h("details.period", null,
      h("summary", null, h("span.grow", null, grainTitle(g, p.start, false)), h("b", null, won(p.revenue_krw))),
      h("div.stack-v.inner", null,
        money("결제 수익", p.proceeds_krw, p.proceeds_usd, { color: SALES_COLOR }),
        money("광고 수익", p.ads_krw, p.ads_usd, { color: ADS_COLOR }),
        (p.gross_krw != 0 || p.refund_krw != 0) && h("small", null, `고객이 낸 금액 ${won(p.gross_krw)}, 환불 ${won(p.refund_krw)}, 매출 ${won(p.net_krw)}`),
        g === "month" && act("이 달 손익표 보기", "ghost", () => pick(p.start))))))));
}

// 광고. 고른 기간의 AdMob 수익, 요청, 일치율, 노출, 클릭을 앱과 플랫폼별로, 펼치면 광고 단위별로.
const adTotal = (rows) => rows.reduce((t, r) => ({ usd: t.usd + Number(r.usd), krw: t.krw + Number(r.krw), requests: t.requests + Number(r.requests),
  matched: t.matched + Number(r.matched), impressions: t.impressions + Number(r.impressions), clicks: t.clicks + Number(r.clicks) }),
  { usd: 0, krw: 0, requests: 0, matched: 0, impressions: 0, clicks: 0 });
const FORMAT = { BANNER: "배너", REWARDED: "보상형", REWARDED_INTERSTITIAL: "보상형 전면", INTERSTITIAL: "전면", APP_OPEN: "앱 열기", NATIVE: "네이티브" };

function revAds(page) {
  const body = h("div.stack-v");
  const draw = () => {
    page.replaceChildren(tabs(RANGES, revRange, (r) => { revRange = r; draw(); }), body);
    const [a, b] = rangeBounds(revRange);
    load(body, async () => {
      const rows = (await api.dp.rpc("fin_ads_detail", { p_from: dayKey(a), p_to: dayKey(b) })).filter((r) => isMine(r.app));
      const t = adTotal(rows), groups = new Map();
      for (const r of rows) { const k = `${r.app}|${r.platform}`; groups.set(k, [...(groups.get(k) || []), r]); }
      const list = [...groups.values()].map((v) => ({ rows: v.sort((x, y) => y.usd - x.usd || y.requests - x.requests), t: adTotal(v) }))
        .sort((x, y) => y.t.usd - x.t.usd || y.t.requests - x.t.requests);
      body.replaceChildren(
        panel(null, big("광고 수익", t.krw, t.usd, ADS_COLOR), stats(t)),
        !list.length && h("p.soft", null, "이 기간 광고 기록 없음"),
        list.map((g) => h("details.panel", null,
          h("summary", null, h("span.grow", null, h("b", null, g.rows[0].app), h("small", null, ` ${g.rows[0].platform}`)), h("b", null, won(g.t.krw)), h("small", null, ` ${revUsd(g.t.usd)}`)),
          stats(g.t),
          g.rows.map((r) => h("div.unit", null, h("div.row.between", null, h("span", null, h("b", null, r.ad_unit), r.format && h("small", null, ` ${FORMAT[r.format] || r.format}`)),
            h("span", null, h("b", null, won(r.krw)), h("small", null, ` ${revUsd(r.usd)}`))), stats(adTotal([r])))))),
        h("p.notes", null, "AdMob 예상 수익입니다. 확정 지급액은 다음 달 중순에 AdMob이 정합니다. 일치율은 요청 가운데 광고가 채워진 몫입니다."));
    });
  };
  draw();
}

// 결제. 고객이 낸 금액과 환불을 따로, 둘의 차인 매출, 수수료, 수익. 스토어별, 앱별, 상품별, 나라별.
const saleTotal = (rows) => rows.reduce((t, r) => {
  for (const k of ["gross_krw", "refund_krw", "net_krw", "fee_krw", "proceeds_krw", "gross_usd", "refund_usd", "net_usd", "proceeds_usd", "units", "refunds"]) t[k] += Number(r[k]) || 0;
  return t;
}, { gross_krw: 0, refund_krw: 0, net_krw: 0, fee_krw: 0, proceeds_krw: 0, gross_usd: 0, refund_usd: 0, net_usd: 0, proceeds_usd: 0, units: 0, refunds: 0 });
const countText = (t) => (t.refunds > 0 ? `${num(t.units)}건, 환불 ${num(t.refunds)}건` : `${num(t.units)}건`);
const saleLine = (t) => `고객 ${won(t.gross_krw)} · 환불 ${won(t.refund_krw)} · 매출 ${won(t.net_krw)} · ${countText(t)}`;
const STORE = { app_store: "App Store", google_play: "Google Play" };
function groupBy(rows, key) {
  const m = new Map();
  for (const r of rows) m.set(key(r), [...(m.get(key(r)) || []), r]);
  return [...m.entries()].map(([id, v]) => ({ id, rows: v, t: saleTotal(v) })).sort((a, b) => b.t.gross_krw - a.t.gross_krw || (a.id < b.id ? -1 : 1));
}

function revSales(page) {
  const body = h("div.stack-v");
  const draw = () => {
    page.replaceChildren(tabs(RANGES, revRange, (r) => { revRange = r; draw(); }), body);
    const [a, b] = rangeBounds(revRange);
    load(body, async () => {
      const rows = (await api.dp.rpc("fin_sales_detail", { p_from: dayKey(a), p_to: dayKey(b) })).filter((r) => isMine(r.app));
      const t = saleTotal(rows), stores = groupBy(rows, (r) => r.store), apps = groupBy(rows, (r) => r.app);
      const unconverted = rows.filter((r) => r.unconverted).length;
      body.replaceChildren(
        panel(null, big("결제 수익", t.proceeds_krw, t.proceeds_usd, SALES_COLOR, countText(t), usd), h("hr"),
          money("고객이 낸 금액", t.gross_krw, t.gross_usd, { note: "환불 전" }),
          money("환불", -t.refund_krw, -t.refund_usd, { color: "var(--alert)", signed: true, note: t.refunds > 0 ? `${t.refunds}건` : null }),
          h("hr"),
          money("매출", t.net_krw, t.net_usd, { note: "고객이 낸 금액에서 환불을 뺀 것" }),
          money("스토어 수수료", -t.fee_krw, null, { color: "var(--soft)", signed: true }),
          money("결제 수익", t.proceeds_krw, t.proceeds_usd, { color: SALES_COLOR, note: "매출에서 수수료를 뺀 우리 몫" })),
        panel("스토어별", ["app_store", "google_play"].map((s) => {
          const st = stores.find((x) => x.id === s)?.t || saleTotal([]);
          return h("div", null, money(STORE[s], st.proceeds_krw, st.proceeds_usd, { color: SALES_COLOR }), h("small", null, saleLine(st)));
        })),
        !apps.length && h("p.soft", null, "이 기간 결제 없음"),
        apps.map((g) => h("details.panel", null,
          h("summary", null, h("span.grow", null, h("b", null, g.id), h("small.block", null, saleLine(g.t))), h("b", { style: { color: SALES_COLOR } }, won(g.t.proceeds_krw))),
          groupBy(g.rows, (r) => r.product).map((p) => h("div.unit", null,
            h("div.row.between", null, h("span", null, h("b", null, p.id || "앱 구매"), h("small", null, ` ${STORE[p.rows[0].store] || p.rows[0].store}`)), h("b", { style: { color: SALES_COLOR } }, won(p.t.proceeds_krw))),
            groupBy(p.rows, (r) => r.country).map((c) => h("div.row.country", null, h("b", null, c.id), h("small.grow", null, saleLine(c.t)), h("span", null, won(c.t.proceeds_krw)))))))),
        h("div.notes.stack-v", null,
          h("p", null, "금액은 세금을 뺀 상품 가격입니다. 판매일의 환율로 원과 달러로 바꿨습니다."),
          h("p", null, "App Store 수익은 Apple이 보고한 우리 몫, Google Play 수익은 회사 앱 재무 탭에서 정한 수수료율로 뺀 값입니다."),
          h("p", null, "판매 보고서는 6시간마다 받습니다. App Store는 하루, Google Play는 며칠 늦게 들어옵니다."),
          unconverted > 0 && h("p.alert", null, `원으로 못 바꾼 줄이 ${unconverted}개 있어 0으로 셌습니다.`)));
    });
  };
  draw();
}

// ---- 시작 ----
if (location.protocol === "http:" && !["localhost", "127.0.0.1"].includes(location.hostname)) location.replace(`https://${location.host}${location.pathname}${location.hash}`);
else if (window.top !== window.self) document.body.textContent = "다른 사이트 안에서는 열 수 없습니다.";
else if (api.hasLogin()) enter().catch((e) => login(e.code === 0 ? e.message : ""));
else login();
