// BallLash 어드민. 2026-12-28에 회사 화면을 걷어내고 이 게임의 어드민으로 바꿨다.
// 로그인과 2차 인증은 회사 때와 같다. 같은 계정으로 들어온다. 막는 것은 DB의 is_owner()다.
import * as api from "./api.js";
import { h, when, empty, tabs, toast, act, sheet, confirmSheet, field, panel } from "./ui.js";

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
const MENU = [["overview", "개요"], ["players", "플레이어"], ["ranking", "랭킹"], ["missions", "미션"], ["mail", "우편"], ["rewards", "주간 보상"], ["ads", "광고"]];
const VIEWS = { overview, players, ranking, missions, mail, rewards, ads };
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
  catch (e) { box.replaceChildren(empty("화면을 열지 못했습니다", `새로 고침해 주세요. ${e.message}`)); }
}
window.addEventListener("hashchange", route);

const head = (title, ...right) => h("div.row.between.head", null, h("h1", null, title), h("div.row", null, right));
const num = (n) => Number(n || 0).toLocaleString("ko-KR");
const KIND = { play_stages: "스테이지 시작", clear_stages: "스테이지 깨기", kill_enemies: "도형 부수기", clear_bosses: "보스 스테이지 깨기" };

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
      head("개요", act("새로 고침", "ghost", draw)),
      h("div.figs", null,
        fig(num(o.players), "플레이어"), fig(num(o.named), "닉네임 정함"), fig(num(o.new_today), "오늘 새로"),
        fig(num(o.active_today), "오늘 접속"), fig(num(o.active_7d), "7일 접속"), fig(num(o.top_stage), "최고 스테이지"),
        fig(num(o.claims_today), "오늘 미션 수령"), fig(num(o.gems_today), "오늘 미션 보석"), fig(`${num(o.hidden)} / ${num(o.banned)}`, "숨김 / 정지")),
      panel("날마다", tabs([[7, "7일"], [30, "30일"], [90, "90일"]], days, (d) => { days = d; draw(); }),
        chart(daily, "active", "접속"), chart(daily, "new", "새 플레이어"), chart(daily, "claims", "미션 수령")),
      h("p.notes", null, "날은 UTC로 끊습니다. 한국 시각 오전 9시에 바뀝니다."));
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
  const input = h("input", { type: "search", placeholder: "닉네임 일부나 id 앞부분", "aria-label": "플레이어 찾기", onkeydown: (e) => { if (e.key === "Enter") { q = input.value.trim(); offset = 0; draw(); } } });
  const list = h("div");
  const draw = () => load(list, async () => {
    const rows = await api.rpc("adm_players", { p_query: q, p_limit: PAGE, p_offset: offset, p_sort: sort });
    list.replaceChildren(rows.length ? h("div.stack.panel", null, rows.map((p) => playerRow(p, draw))) : empty("플레이어가 없습니다"),
      h("div.row.end", null, offset > 0 && act("앞", "ghost", () => { offset -= PAGE; draw(); }), rows.length === PAGE && act("뒤", "ghost", () => { offset += PAGE; draw(); })));
  });
  const SORTS = [["stage", "기록 순"], ["recent", "최근 접속 순"]];
  const sortTabs = () => tabs(SORTS, sort, (s) => { sort = s; offset = 0; seg.replaceWith(seg = sortTabs()); draw(); });
  let seg = sortTabs();
  box.replaceChildren(head("플레이어"),
    h("div.row", null, h("div.grow", null, input), act("찾기", "", () => { q = input.value.trim(); offset = 0; draw(); })),
    seg, list);
  draw();
}

function playerRow(p, redraw) {
  const flags = [p.hidden && h("span.chip.wait", null, "랭킹 숨김"), p.banned && h("span.chip.alert", null, "정지")];
  return h("button.line", { type: "button", onclick: () => editPlayer(p, redraw) },
    h("span.grow", null, h("b", null, p.nickname || "이름 없음", " ", flags),
      h("small.one", null, `스테이지 ${num(p.best_stage)} · 깬 판 ${num(p.clears)} · 미션 ${num(p.claims)} · ${p.platform || ""} · 최근 ${when(p.last_seen)} · ${p.id.slice(0, 8)}`)));
}

function editPlayer(p, redraw) {
  sheet(p.nickname || "이름 없음", (close) => {
    const nick = h("input", { value: p.nickname || "", maxLength: 12 });
    const best = h("input", { type: "number", min: 0, value: p.best_stage });
    const hidden = h("input", { type: "checkbox", checked: p.hidden }), banned = h("input", { type: "checkbox", checked: p.banned });
    const note = h("textarea", { rows: 2, value: p.note || "" });
    return h("div.form", null,
      h("p.soft.wrap", null, `id ${p.id}`), h("p.soft", null, `가입 ${when(p.created_at)} · 최근 ${when(p.last_seen)} · ${p.app_version || "판 모름"}`),
      field("닉네임", nick, "비우면 지웁니다. 겹치는지는 여기서 보지 않습니다."),
      field("최고 스테이지", best, "기록이 이상할 때만 고칩니다."),
      h("label.check", null, hidden, "랭킹에서 숨기기"),
      h("label.check", null, banned, "정지. 기록과 미션 보상을 받지 않습니다."),
      field("메모", note),
      h("div.row.between", null, h("div.row", null, act("우편 보내기", "ghost", () => { close(); sendMail(p, null); }),
        // 이메일로 삭제 요청을 받았을 때 쓴다. 방침에 적은 절차다.
        act("계정 삭제", "danger", () => confirmSheet("계정 삭제", `${p.nickname || "이름 없음"}의 익명 계정과 서버 기록, 받지 않은 우편이 모두 지워집니다. 되돌릴 수 없습니다. 기기의 게임 진행은 그대로입니다.`, "삭제", "danger", async () => {
          await api.rpc("adm_player_delete", { p_id: p.id });
          toast("지웠습니다."); close(); redraw();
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
    const top = [head("랭킹", act("새로 고침", "ghost", draw)), tabs([["week", "주간"], ["all", "전체"]], scope, (v) => { scope = v; week = null; draw(); })];
    if (scope === "all") {
      const rows = await api.rpc("adm_ranking", { p_limit: 200 });
      let rank = 0;
      box.replaceChildren(...top,
        h("p.notes", null, "숨김과 정지도 표시를 달아 보입니다. 앱에는 둘 다 안 보이고 순위에서 빠집니다. 같은 스테이지면 먼저 닿은 사람이 위입니다."),
        rows.length ? h("div.stack.panel", null, rows.map((p) => {
          const shown = !p.hidden && !p.banned;
          if (shown) rank++;
          return rankLine(p.id, shown ? rank : 0, p.nickname, [p.hidden && "숨김", p.banned && "정지"], `깬 판 ${num(p.clears)} · 최근 ${when(p.last_seen)}`, `스테이지 ${num(p.best_stage)}`, draw);
        })) : empty("아직 기록이 없습니다"));
      return;
    }
    const w = await api.rpc("adm_weekly", { p_week: week, p_limit: 200 }), cfg = await api.rpc("adm_rank_config");
    const pick = h("select", { "aria-label": "주 고르기", onchange: () => { week = pick.value; draw(); } },
      [...new Set([w.week, ...w.weeks])].map((d) => h("option", { value: d, selected: d === w.week }, `${d} 시작`)));
    const state = w.settled ? `나눠 줌 ${when(w.settled.settled_at)}, ${num(w.settled.winners)}명` : "아직 안 나눔. 마감 5분 뒤 처음 켜는 사람이 있을 때 나눕니다.";
    box.replaceChildren(...top, h("div.row", null, h("div", { style: { minWidth: "220px" } }, pick), h("small", null, state)),
      w.rows.length ? h("div.stack.panel", null, w.rows.map((r) => {
        const g = cfg.weekly_rewards[r.rank - 1] || 0;
        return rankLine(r.id, r.rank, r.nickname, [], g ? `보석 ${num(g)}` : "", `깬 판 ${num(r.clears)}`, draw);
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
      h("p.notes", null, "보석 우편은 앱의 우편함에서 받습니다. 기한이 지나면 사라집니다. 보낸 것은 되돌릴 수 없습니다."),
      rows.length ? h("div.stack.panel", null, rows.map((m) => h("div.line", null,
        h("span.grow", null, h("b", null, m.title, " ", h("span.chip", null, KIND[m.kind] || m.kind)),
          h("small", null, `${when(m.sent)} · ${num(m.sent_to)}명에게 · 받은 사람 ${num(m.claimed)} · 기한 ${when(m.expires_at)}`)),
        h("b.mid", null, `보석 ${num(m.gems)}`)))) : empty("보낸 우편이 없습니다"));
  });
  draw();
}

/** 우편 보내기. player가 있으면 그 사람에게, 없으면 정지되지 않은 모든 플레이어에게. */
function sendMail(player, redraw) {
  sheet(player ? `${player.nickname || "이름 없음"}에게 우편` : "모두에게 우편", (close) => {
    const title = h("input", { maxLength: 60 }), body = h("textarea", { rows: 3, maxLength: 500 });
    const gems = h("input", { type: "number", min: 0, max: 100000, value: 0 }), days = h("input", { type: "number", min: 1, max: 60, value: 7 });
    return h("div.form", null,
      field("제목", title, "앱에 그대로 보입니다. 앱은 언어를 바꾸지 않으니 받는 사람에 맞는 말로 씁니다."),
      field("내용", body), field("보석", gems, "0이면 글만 보냅니다."), field("받을 수 있는 날", days),
      h("div.row.end", null, act("닫기", "ghost", close), act("보내기", "", async () => {
        const t = title.value.trim(), g = Number(gems.value), d = Number(days.value);
        if (!t) throw new Error("제목을 넣어 주세요.");
        if (!(g >= 0 && g <= 100000)) throw new Error("보석은 0에서 100000입니다.");
        if (!(d >= 1 && d <= 60)) throw new Error("날 수는 1에서 60입니다.");
        const who = player ? (player.nickname || "이 플레이어") : "정지되지 않은 모든 플레이어";
        confirmSheet("우편 보내기", `${who}에게 「${t}」, 보석 ${num(g)}을 보냅니다. 보낸 뒤에는 되돌릴 수 없습니다.`, "보내기", "", async () => {
          const n = await api.rpc("adm_mail_send", { p_player: player?.id ?? null, p_title: t, p_body: body.value, p_gems: g, p_days: d });
          toast(`${num(n)}명에게 보냈습니다.`); close(); redraw?.();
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
      h("p.notes", null, "주는 월요일 0시 UTC, 한국 시각 오전 9시에 끊습니다. 마감 5분 뒤 처음 켜는 사람이 있을 때 나눠 주고 우편함으로 보냅니다. 앱은 이 표를 읽어 등수 옆에 보상을 보입니다."),
      panel(null, h("div.form", null,
        field("등수마다 보석", list, "쉼표로 끊어 1등부터. 칸 수가 상 받는 등수입니다. 비우면 보상이 없습니다."),
        field("우편 기한 날 수", days),
        field("판 수를 다시 세기까지 초", gap, "같은 판이 겹쳐 오는 것을 막습니다. 판 하나가 이보다 빨리 끝나면 덜 셉니다."),
        h("div.row.end", null, act("저장", "", async () => {
          const parts = list.value.split(/[\s,]+/).filter(Boolean).map(Number);
          if (parts.some((n) => !Number.isInteger(n) || n < 0 || n > 100000)) throw new Error("보석은 0에서 100000 사이 정수만 씁니다.");
          await api.rpc("adm_rank_config_save", { p: { weekly_rewards: parts, mail_days: Number(days.value), clear_gap_sec: Number(gap.value) } });
          toast("저장했습니다."); draw();
        })))));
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
      h("p.notes", null, "앱이 켜질 때 이 값을 받습니다. 이미 켜져 있는 앱은 다음에 켤 때부터 따릅니다. 서버에 못 붙은 앱은 마지막으로 받은 값을 따릅니다."),
      panel(null, h("div.form", null,
        h("label.check", null, banner, "띠 광고 켜기. 끄면 화면 위의 띠가 사라집니다."),
        h("label.check", null, rewarded, "보상형 광고 켜기. 끄면 다시 뽑기, 되살리기, 코어 두 배를 광고 없이 바로 줍니다."),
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
    box.replaceChildren(head("미션", act("새 미션", "", () => editMission(null, draw))),
      h("p.notes", null, "켜 둔 미션이 날마다 모두 나옵니다. 앱이 진행을 세고 보상은 서버가 하루 한 번만 줍니다. 보상은 보석입니다."),
      rows.length ? h("div.stack.panel", null, rows.map((m) => h("button.line", { type: "button", onclick: () => editMission(m, draw) },
        h("span.grow", null, h("b", null, `${KIND[m.kind] || m.kind} ${num(m.target)}`, " ", !m.active && h("span.chip", null, "꺼짐")),
          h("small", null, `보석 ${num(m.reward_gems)} · 순서 ${m.sort} · 오늘 수령 ${num(m.claims_today)} · 전체 ${num(m.claims_total)}`))))) : empty("미션이 없습니다"));
  });
  draw();
}

function editMission(m, redraw) {
  sheet(m ? "미션 고치기" : "새 미션", (close) => {
    const kind = h("select", null, Object.entries(KIND).map(([k, t]) => h("option", { value: k, selected: m?.kind === k }, t)));
    const target = h("input", { type: "number", min: 1, value: m?.target ?? 5 });
    const reward = h("input", { type: "number", min: 0, max: 1000, value: m?.reward_gems ?? 10 });
    const sort = h("input", { type: "number", value: m?.sort ?? 0 });
    const active = h("input", { type: "checkbox", checked: m ? m.active : true });
    return h("div.form", null,
      field("종류", kind), field("목표 수", target), field("보상 보석", reward, "0에서 1000"), field("순서", sort, "작은 수가 위에 나옵니다."),
      h("label.check", null, active, "켜기"),
      h("div.row.between", null,
        m ? act("지우기", "danger", () => confirmSheet("미션 지우기", "이 미션과 수령 기록이 함께 지워집니다. 되돌릴 수 없습니다. 잠시 빼려면 「켜기」를 끄세요.", "지우기", "danger", async () => {
          await api.rpc("adm_mission_delete", { p_id: m.id }); toast("지웠습니다."); close(); redraw();
        })) : h("span"),
        h("div.row", null, act("닫기", "ghost", close), act("저장", "", async () => {
          const t = Number(target.value), r = Number(reward.value);
          if (!(t >= 1)) throw new Error("목표 수는 1 이상입니다.");
          if (!(r >= 0 && r <= 1000)) throw new Error("보상은 0에서 1000입니다.");
          await api.rpc("adm_mission_save", { p: { id: m?.id ?? null, kind: kind.value, target: t, reward_gems: r, sort: Number(sort.value) || 0, active: active.checked } });
          toast("저장했습니다."); close(); redraw();
        }))));
  });
}

// ---- 시작 ----
if (location.protocol === "http:" && !["localhost", "127.0.0.1"].includes(location.hostname)) location.replace(`https://${location.host}${location.pathname}${location.hash}`);
else if (window.top !== window.self) document.body.textContent = "다른 사이트 안에서는 열 수 없습니다.";
else if (api.hasLogin()) enter().catch((e) => login(e.code === 0 ? e.message : ""));
else login();
