import * as api from "./api.js";
import * as store from "./store.js";
import { S, person } from "./store.js";
import { h, keyed, when, span, md, inline, plain, chip, tone, face, panel, empty, fold, tabs, toast, act, sheet, confirmSheet, field, dayKey } from "./ui.js";
import { Office } from "./office.js";
import * as finance from "./finance.js";

const app = document.getElementById("app");
const go = (path) => { location.hash = path; };
let leave = () => {};

/** 빈 값은 빼고 채운다. replaceChildren에 바로 넣으면 null이 글자로 찍힌다. */
const fill = (el, ...kids) => el.replaceChildren(...kids.flat(9).filter((k) => k != null && k !== false && k !== ""));

// ---- 로그인 ----
const WHY = { invalid_credentials: "이메일이나 비밀번호가 맞지 않습니다.", over_request_rate_limit: "잠시 뒤에 다시 해 주세요.", mfa_verification_failed: "코드가 맞지 않습니다. 앱에 새로 뜬 숫자를 넣어 주세요.",
  mfa_challenge_expired: "시간이 지났습니다. 새 숫자를 넣어 주세요.", insufficient_aal: "이미 등록한 인증 앱의 코드가 필요합니다. 다시 로그인해 주세요." };
const why = (e) => WHY[e.message] || e.message;

function gate(title, text, ...kids) {
  store.stop(); leave(); leave = () => {};
  app.replaceChildren(h("main.gate", null, h("div.panel", null, h("div.faces", null, ["ops", "finance", "planner", "dev", "designer", "qa"].map((i) => face(i, 40))), h("h1", null, title), h("p.soft", null, text), kids)));
}

function login(message) {
  const email = h("input", { type: "email", autocomplete: "username", required: true }), pass = h("input", { type: "password", autocomplete: "current-password", required: true });
  const stay = h("input", { type: "checkbox" }), err = h("p.alert", { role: "alert" }, message || ""), btn = h("button.btn", null, "로그인");
  gate("KoinoHQ", "회사 앱과 같은 계정으로 로그인합니다.", h("form.form", { onsubmit: async (ev) => {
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
  if (on) return gate("2차 인증", "휴대폰 인증 앱에 뜬 「KoinoHQ」의 6자리 숫자를 넣어 주세요.", codeForm(on.id));
  gate("2차 인증 등록", "비밀번호만으로는 열리지 않게 합니다. 처음 한 번만 등록하면 됩니다.", act("등록 시작", "", async () => {
    const f = await api.enroll(), svg = f.totp.qr_code;
    const src = svg.startsWith("data:") ? svg : `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
    gate("2차 인증 등록", "휴대폰의 Google Authenticator 같은 인증 앱으로 QR을 찍고, 앱에 뜬 6자리 숫자를 넣어 주세요.", codeForm(f.id, h("img.qr", { src, alt: "인증 앱 등록 QR" }),
      h("details", null, h("summary", null, "QR을 못 찍을 때"), h("p.soft.wrap", null, `인증 앱에 이 글자를 직접 넣어 주세요. ${f.totp.secret}`))));
  }), act("로그아웃", "ghost", out));
}

async function out() { await api.signOut(); store.reset(); finance.clear(); login(); }
api.setSignedOut(() => { store.reset(); finance.clear(); login("로그인이 끝났습니다. 다시 로그인해 주세요."); });

// ---- 틀 ----
const MENU = [["office", "사무실"], ["chat", "대화"], ["work", "일감"], ["meetings", "회의"], ["approvals", "결재"], ["finance", "재무"]];
const PARENT = { project: "work", times: "work", task: "work", meeting: "meetings", staff: "office" };
const VIEWS = { office, chat, work, meetings, approvals, finance: (b) => finance.mount(b), project: projectView, task: taskView, meeting: meetingView, staff: staffView, times: timesView };
let main, nav, strip, offStore;

function shell() {
  nav = h("nav", { "aria-label": "메뉴" }, MENU.map(([k, t]) => h("a", { href: `#${k}`, "data-k": k }, t, h("em"))));
  main = h("main"); strip = h("div.strip");
  app.replaceChildren(h("div.shell", null, h("aside", null, h("div.brand", null, face("secretary", 32), h("b", null, "KoinoHQ")), nav, h("button.btn.ghost.out", { type: "button", onclick: out }, "로그아웃")), h("div.body", null, strip, main)));
  offStore?.(); offStore = store.onChange(frame);
  store.start(); frame(); route();
}

function frame() {
  if (!main?.isConnected) return;
  const n = store.pendingApprovals().length + store.pendingRequests().length, count = (s) => S.employees.filter((e) => e.status === s).length;
  nav.querySelector('[data-k="approvals"] em').textContent = n || "";
  document.title = `${n ? `(${n}) ` : ""}KoinoHQ`;
  const today = dayKey(), used = S.usage.filter((u) => u.day === today).reduce((a, u) => a + Number(u.cost_usd), 0);
  const state = store.paused() ? (S.loginNeeded ? ["로그인 필요", "맥의 Claude", "alert"] : ["한도 대기", `${when(S.settings.paused_until)} 재개`, "wait"]) : store.alive() ? ["온라인", "서버", "work"] : ["오프라인", "맥이 꺼져 있거나 쉬는 중", "alert"];
  strip.replaceChildren(...(S.ready ? [state, [String(count("working")), "업무 중", "work"], [String(count("meeting")), "회의 중", "meet"], [`$${used.toFixed(2)}`, "오늘 사용량", "soft"]] : [["", "불러오는 중", "soft"]])
    .map(([v, l, c]) => h("div", null, h(`b.${c}`, null, v), h("small", null, l))), S.error ? h("p.alert", { role: "alert" }, S.error) : "");
}

function route() {
  if (!main?.isConnected) return;
  const [name, id] = location.hash.slice(1).split("/"), key = VIEWS[name] ? name : "office";
  leave(); leave = () => {};
  for (const a of nav.children) a.toggleAttribute("aria-current", a.dataset.k === (PARENT[key] || key));
  const box = h(`div.view.v-${key}`);
  main.replaceChildren(box); main.scrollTop = 0; window.scrollTo(0, 0);
  // 그리다 오류가 나면 빈 화면으로 두지 않는다. http로 열린 창에서 대화가 통째로 비었다(2026-12-16).
  try { leave = VIEWS[key](box, id) || (() => {}); }
  catch (e) { box.replaceChildren(empty("화면을 열지 못했습니다", `새로 고침해 주세요. ${e.message}`)); }
}
window.addEventListener("hashchange", route);

/** 회사 상태가 바뀔 때마다 다시 그리는 화면. */
function live(draw) { draw(); return store.onChange(draw); }
const head = (title, ...right) => h("div.row.between.head", null, h("h1", null, title), h("div.row", null, right));
const back = (href, label) => h("a.back", { href: `#${href}` }, `‹ ${label}`);
/** 몇 초마다 되풀이한다. 창이 가려지면 쉰다. run이 false를 주면 멈춘다. */
function every(wait, run) {
  let t, on = true;
  const loop = async () => {
    let more = true;
    if (!document.hidden) try { more = await run(); } catch (e) { if (on) toast(e.message, true); }
    if (on && more !== false) t = setTimeout(loop, typeof wait === "function" ? wait() : wait);
  };
  loop();
  return Object.assign(() => { on = false; clearTimeout(t); }, { now: () => { clearTimeout(t); return loop(); } });
}

// ---- 사무실 ----
function office(box) {
  const canvas = h("canvas", { role: "img", "aria-label": "사무실. 직원을 누르면 하는 일이 보입니다." }), floor = h("div.floor", null, canvas), list = h("div.staff");
  const size = h("button.btn.ghost", { type: "button", onclick: () => { o.big = !o.big; floor.classList.toggle("big", o.big); size.textContent = o.big ? "전체 보기" : "크게 보기"; } }, "크게 보기");
  box.append(head("사무실", h("a.btn.ghost", { href: "#chat" }, "비서와 대화"), act("업무 지시", "", () => order()), size), h("div.officegrid", null, floor, list));
  const o = new Office(canvas, (id) => go(`staff/${id}`));
  return live(() => {
    o.sync(S.employees);
    keyed(list, S.employees.map((e) => [e.id, `${e.status}${e.current_text}${e.name}`, () => h("a.line", { href: `#staff/${e.id}` }, face(e.id, 36), h("span.grow", null, h("b", null, e.name), h("small.one", null, plain(e.current_text) || e.role)), chip(store.staffState(e), e.status))]));
  });
}

function staffView(box, id) {
  const top = h("div"), feed = h("div.feed"), jobs = h("div");
  const talk = id === "secretary" ? null : staffTalk(id);
  box.append(back("office", "사무실"), top, talk ? talk.el : h("a.btn", { href: "#chat" }, "비서와 대화"), h("div.cols", null, panel("한 일", feed), panel("최근 업무", jobs)));
  const off = live(() => {
    const e = S.employees.find((x) => x.id === id);
    if (!e) { fill(top, S.ready ? empty("없는 직원입니다") : ""); return; }
    fill(top, h("div.panel.row", null, face(id, 56), h("div.grow", null, h("h1", null, e.name), h("small", null, e.role), e.current_text && h("p", null, plain(e.current_text))), chip(store.staffState(e), e.status), act("업무 지시", "", () => order(id))));
    talk?.draw();
    keyed(jobs, S.tasks.filter((t) => t.employee_id === id).slice(0, 15).map(taskRow));
  });
  const stop = every(6000, activity(feed, `employee_id=eq.${encodeURIComponent(id)}`));
  return () => { off(); stop(); talk?.stop(); };
}

/** 활동을 이어 받는다. 처음에는 마지막 60줄, 그 뒤로는 새 줄만. 최근 것이 위다. */
function activity(feed, filter) {
  let last = 0, rows = [];
  return async () => {
    const got = await api.select("activity", `${filter}&id=gt.${last}&order=id.desc&limit=60`);
    if (got.length) last = got[0].id;
    rows = [...got, ...rows].slice(0, 200);
    if (!rows.length) feed.replaceChildren(h("p.soft", null, "기록이 없습니다."));
    else keyed(feed, rows.map((a) => [a.id, "", () => h(`div.act.${a.kind}`, null, h("small", null, when(a.created_at)), h("span", null, plain(a.text).slice(0, 400)))]));
  };
}

// ---- 첨부 고르기 ----
/** 단추, 붙여 넣기, 끌어다 놓기로 받는다. 올리는 것은 보낼 때 한다. */
function attachments() {
  const files = h("div.files"), a = { items: [], files };
  const draw = () => files.replaceChildren(...a.items.map((i) => h("button.chip.soft", { type: "button", "aria-label": `${i.name} 빼기`, onclick: () => { a.items = a.items.filter((x) => x !== i); draw(); } }, `${i.name} ×`)));
  const add = async (fs) => {
    for (const f of fs) {
      if (a.items.length >= api.FILE_COUNT) { toast(`첨부는 한 번에 ${api.FILE_COUNT}개까지 올릴 수 있습니다.`, true); break; }
      try { a.items.push(await api.prepare(f)); } catch (e) { toast(e.message, true); }
    }
    draw();
  };
  const pick = h("input", { type: "file", multiple: true, accept: "image/*,.txt,.pdf", hidden: true, onchange: () => { add([...pick.files]); pick.value = ""; } });
  a.button = h("div", null, h("button.btn.ghost", { type: "button", onclick: () => pick.click() }, "첨부"), pick);
  a.clear = () => { a.items = []; draw(); };
  a.accept = (text, zone) => {
    text.addEventListener("paste", (e) => { const f = [...(e.clipboardData?.files || [])]; if (f.length) { e.preventDefault(); add(f); } });
    zone.addEventListener("dragover", (e) => e.preventDefault());
    zone.addEventListener("drop", (e) => { e.preventDefault(); add([...e.dataTransfer.files]); });
  };
  return a;
}

// ---- 업무 지시 ----
/** 앱 DispatchSheet와 같은 창. 비서에게 맡기면 일감이 되고, 직원을 고르면 그 직원의 업무가 된다. */
function order(to) {
  // 업무 번호를 먼저 정한다. 응답을 못 받아 다시 보내도 같은 업무가 둘 생기지 않는다.
  const ids = {}, idOf = (k) => (ids[k] ??= crypto.randomUUID()), placed = new Set();
  const put = async (table, row) => {
    if (placed.has(row.id)) return;
    try { await api.insert(table, row); } catch (e) { if (e.code !== 409 || !e.message.includes("23505")) throw e; }
    placed.add(row.id);
  };
  sheet("업무 지시", (close) => {
    let direct = !!to;
    const att = attachments(), title = h("input", { placeholder: "업무 제목" }), goal = h("textarea", { rows: 5, placeholder: "상세 내용" });
    const radio = (name, value, label, pic, on) => h("label.pick", null, h("input", { type: "radio", name, value, checked: !!on }), pic, label);
    const val = (el) => el.querySelector(":checked")?.value || "";
    const target = h("div.picks.apps", { role: "radiogroup", "aria-label": "대상" }, store.apps().map((r) => radio("target", `repo:${r.id}`, r.name)), radio("target", "all", "전체"), radio("target", "new", "새 앱"));
    const who = h("div.picks", { role: "radiogroup", "aria-label": "담당 직원", onchange: () => draw() }, radio("who", "*", "전 직원", h("span.face.all", { style: { width: "40px", height: "40px" } }, "모두")), S.employees.map((e) => radio("who", e.id, e.name, face(e.id, 40), e.id === to)));
    const repo = h("select", { onchange: () => draw() }, h("option", { value: "" }, "수정 없음"), store.apps().map((r) => h("option", { value: r.id }, r.name)));
    const up = h("select", null, [["", "올리지 않음"], ["files", "파일만. TestFlight와 Play 번들 보관함까지"], ["draft", "심사 준비. 스토어 초안까지, 제출은 하지 않음"]].map(([v, t]) => h("option", { value: v }, t)));
    const pair = h("small", null, "iOS와 Android에 업무를 하나씩 보냅니다."), repoField = field("코드 수정 대상 저장소", h("div", null, repo, pair)), upField = field("스토어 업로드", up), seg = h("div"), note = h("small");
    const part1 = h("div.field", null, h("span", null, "대상"), target), part2 = h("div.form", null, h("div.field", null, h("span", null, "담당 직원"), who), repoField, upField);
    const draw = () => {
      seg.replaceChildren(tabs([[false, "비서에게 배분 요청"], [true, "직원 직접 지시"]], direct, (v) => { direct = v; draw(); }));
      note.textContent = direct ? "고른 직원에게 바로 시킵니다." : "비서가 일을 나눠 맞는 직원에게 주고, 다 끝나면 정리해 드립니다.";
      part1.hidden = direct; part2.hidden = !direct;
      repoField.hidden = !S.employees.find((e) => e.id === val(who))?.toolsets?.includes("write");
      pair.hidden = !repo.value.includes(",");
      upField.hidden = val(who) !== "director" || repoField.hidden || !repo.value;
    };
    const form = h("div.form", null, seg, note, part1, part2, field("제목", title), field("상세 내용", goal), h("div.row", null, att.button, h("small.grow", null, "그림, 텍스트, PDF. 붙여 넣거나 끌어다 놓아도 됩니다.")), att.files, act("전송", "", async () => {
      const t = title.value.trim(), w = val(who);
      if (!direct && !val(target)) throw new Error("대상을 골라 주세요.");
      if (direct && !w) throw new Error("담당 직원을 골라 주세요.");
      if (!t) throw new Error("제목을 적어 주세요.");
      let next;
      if (!direct) {
        const id = idOf("project");
        await put("projects", { id, title: t, goal: goal.value, upload: "", target: val(target), attachments: await api.upload(id, att.items) });
        next = `project/${id}`;
      } else {
        const list = w === "*" ? S.employees.map((e) => e.id) : [w], files = await api.upload(idOf(list[0]), att.items);
        const rp = repoField.hidden ? null : repo.value || null, mode = !rp ? "general" : upField.hidden || !up.value ? "code" : up.value === "draft" ? "upload_prepare" : "upload";
        // 짝 앱은 저장소마다 업무를 하나씩 준다. 업무 하나는 저장소 하나에서만 일한다. 첫 업무는 첨부 폴더를 만든 번호를 그대로 쓴다.
        const sides = rp?.split(",") || [null], label = (s) => S.repos.find((r) => r.id === s)?.name || s;
        for (const e of list) for (const [i, s] of sides.entries()) await put("tasks", { id: idOf(i ? `${e}#${s}` : e), employee_id: e, title: sides.length > 1 ? `${label(s)}: ${t}` : t,
          body: sides.length > 1 ? `${goal.value}\n\n짝 앱 ${sides.filter((x) => x !== s).map(label).join(", ")}에도 같은 업무가 따로 나갔습니다. 두 앱의 동작을 맞춰 주세요.` : goal.value,
          source: "owner", status: "queued", repo: s, mode, ...(files.length ? { attachments: files } : {}) });
        next = list.length * sides.length > 1 ? "work/solo" : `task/${idOf(w)}`;
      }
      close(); toast("지시했습니다."); await store.reload(); go(next);
    }));
    att.accept(goal, form); draw();
    return form;
  });
}

/** 직원 한 명과의 대화. 일하는 중이면 하던 업무에 추가 지시로 들어가고, 아니면 짧게 답한다. */
function staffTalk(id) {
  let lines = [], loaded = false;
  const list = h("div.talk"), scroll = h("div.talkbox.small", null, list), text = h("textarea", { rows: 1 });
  const busy = () => S.employees.find((e) => e.id === id)?.status === "working";
  const Q = `select=id,role,text,created_at&employee_id=eq.${encodeURIComponent(id)}&approval_id=is.null`;
  const draw = () => {
    text.placeholder = busy() ? "추가 지시" : "질문"; text.setAttribute("aria-label", text.placeholder);
    if (!loaded) return;
    const low = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 120, rows = lines.map((l) => [l.id, "", () => bubble(l, id)]);
    if (!rows.length) rows.push(["none", busy(), () => h("p.soft", null, busy() ? "일하는 중입니다. 보내는 말은 하던 업무에 추가 지시로 들어갑니다." : "묻고 싶은 것을 보내면 짧게 답합니다.")]);
    if (lines.at(-1)?.role === "owner" && !busy()) rows.push(["wait", store.alive(), () => h("p.soft", null, store.alive() ? "확인하는 중입니다." : "맥이 꺼져 있거나 쉬고 있습니다. 맥이 켜지면 답합니다.")]);
    keyed(list, rows);
    if (low) scroll.scrollTop = scroll.scrollHeight;
  };
  const stop = every(5000, async () => {
    const got = loaded ? await api.select("employee_chat", `${Q}&id=gt.${lines.at(-1)?.id || 0}&order=id.asc&limit=100`) : (await api.select("employee_chat", `${Q}&order=id.desc&limit=30`)).reverse();
    loaded = true; lines.push(...got.filter((g) => g.id > (lines.at(-1)?.id || 0))); draw();
  });
  const send = act("전송", "", async () => {
    const t = text.value.trim();
    if (!t) return;
    await api.insert("employee_chat", { employee_id: id, role: "owner", text: t });
    text.value = ""; stop.now(); text.focus();
  });
  enterSends(text, () => send.click());
  return { el: panel("대화", scroll, h("div.composer", null, h("div.row", null, text, send))), draw, stop };
}
/** 컴퓨터에서는 Enter로 보내고 Shift+Enter로 줄을 바꾼다. 한글을 조합하는 중의 Enter는 보내지 않는다. */
const enterSends = (text, send) => text.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing && matchMedia("(hover:hover)").matches) { e.preventDefault(); send(); } });

// ---- 대화 ----
const PAGE = 40;
function chat(box) {
  let lines = [], older = false, loaded = false, folder = crypto.randomUUID(), sending = false;
  const att = attachments(), list = h("div.talk"), more = h("div"), wait = h("div.waiting"), scroll = h("div.talkbox", null, more, list, wait), strip2 = h("a.linkbar", { href: "#approvals" });
  const text = h("textarea", { rows: 1, placeholder: "비서에게 말하기", "aria-label": "비서에게 말하기" });
  const sendBtn = h("button.btn", { type: "button", onclick: () => send() }, "전송");
  box.append(scroll, h("div.composer", null, strip2, att.files, h("div.row", null, att.button, text, sendBtn)));
  const grow = () => { text.style.height = "auto"; text.style.height = `${Math.min(text.scrollHeight + 4, 180)}px`; };
  text.addEventListener("input", grow);
  enterSends(text, send);
  att.accept(text, box);

  async function send() {
    const t = text.value.trim();
    if (sending || (!t && !att.items.length)) return;
    sending = true; sendBtn.disabled = true;
    try {
      const paths = await api.upload(folder, att.items);
      await api.insert("employee_chat", { employee_id: "secretary", role: "owner", text: t || "첨부를 봐 주세요.", attachments: paths });
      text.value = ""; att.clear(); folder = crypto.randomUUID(); grow();
      stop.now();
    } catch (e) { toast(e.message, true); } finally { sending = false; sendBtn.disabled = false; text.focus(); }
  }

  const Q = "select=id,role,text,task_id,created_at,project_id,attachments&employee_id=eq.secretary&approval_id=is.null";
  const waiting = () => lines.filter((l) => l.role !== "system").at(-1)?.role === "owner";
  async function read() {
    if (!loaded) {
      lines = (await api.select("employee_chat", `${Q}&order=id.desc&limit=${PAGE}`)).reverse();
      older = lines.length === PAGE; loaded = true;
    } else {
      const got = await api.select("employee_chat", `${Q}&id=gt.${lines.at(-1)?.id || 0}&order=id.asc&limit=100`);
      lines.push(...got.filter((g) => g.id > (lines.at(-1)?.id || 0)));
    }
    draw();
  }
  function draw() {
    if (!loaded) return;
    const low = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 120, had = list.childNodes.length;
    const ap = store.pendingApprovals(), rq = store.pendingRequests();
    const rows = [...lines.map((l) => [l.created_at, `l${l.id}`, l.project_id && store.project(l.project_id)?.title, () => bubble(l)]),
      ...ap.map((a) => [a.created_at, `a${a.id}`, a.updated_at, () => approvalCard(a)]), ...rq.map((r) => [r.created_at, `r${r.id}`, r.updated_at, () => requestCard(r)])]
      .sort((a, b) => (a[0] < b[0] ? -1 : 1));
    keyed(list, rows.length ? rows.map(([, k, s, f]) => [k, s, f]) : [["none", "", () => empty("비서에게 말씀해 주세요", "앱 이름과 바라는 것을 쓰시면 일감으로 만들어 직원에게 나눕니다. 궁금한 것을 물으셔도 됩니다.")]]);
    more.replaceChildren(...(older ? [act("이전 대화 보기", "ghost", async () => {
      const got = (await api.select("employee_chat", `${Q}&id=lt.${lines[0].id}&order=id.desc&limit=${PAGE}`)).reverse(), tall = scroll.scrollHeight;
      older = got.length === PAGE; lines.unshift(...got); draw(); scroll.scrollTop += scroll.scrollHeight - tall;
    })] : []));
    wait.replaceChildren(...(waiting() ? [face("secretary", 32), store.alive() ? "비서가 확인하는 중입니다." : "맥이 꺼져 있거나 쉬고 있습니다. 맥이 켜지면 답합니다."] : []));
    strip2.hidden = !(ap.length + rq.length); strip2.textContent = `기다리는 결재 ${ap.length + rq.length}건 모아 보기 ›`;
    if (low || !had) scroll.scrollTop = scroll.scrollHeight;
  }
  const off = store.onChange(draw), stop = every(() => (waiting() ? 3000 : 8000), read);
  return () => { off(); stop(); };
}

function bubble(l, who = "secretary") {
  const p = l.project_id && store.project(l.project_id), time = h("small", null, when(l.created_at));
  if (l.role === "system") return h(p ? "a.progress" : "div.progress", p ? { href: `#project/${p.id}` } : null, plain(l.text), p && " ›", time);
  if (l.role === "owner") return h("div.mine", null, h("div.bubble", null, l.text, l.attachments?.length > 0 && h("small", null, `첨부 ${l.attachments.length}개`)), time);
  return h("div.theirs", null, face(who, 34), h("div", null, h("div.bubble", null, md(l.text), p && h("a.more", { href: `#project/${p.id}` }, "일감 보기 ›")), time));
}

// ---- 결재 ----
async function decide(table, id, yes, note, choice) {
  const v = { status: yes ? "approved" : "rejected", note, decided_at: new Date().toISOString() };
  if (choice) v.choice = choice;
  const n = await api.update(table, `id=eq.${id}&status=eq.pending`, v);
  await store.reload();
  toast(n ? "처리했습니다." : "이미 다른 곳에서 처리된 결재입니다.", !n);
}
const area = (label) => h("textarea", { rows: 1, placeholder: label, "aria-label": label });

function cardHead(id, at, ...chips) { return h("div.row", null, face(id, 40), h("div.grow", null, h("b", null, person(id)), h("small", null, when(at))), chips); }

function approvalCard(a) {
  const opts = a.payload?.options || [], q = a.action === "question", up = a.action === "upload", note = area(q ? "답" : "메모"), p = a.project_id && store.project(a.project_id);
  const lag = a.origin_at ? new Date(a.created_at) - new Date(a.origin_at) : 0, late = lag >= 3 * 3600e3;
  const radios = opts.map((o) => h("label.opt", null, h("input", { type: "radio", name: a.id, value: o.id, checked: !!o.recommended }), h("span", null, h("b", null, o.label), o.recommended && chip("추천", "approved"), o.recommended && o.reason && h("small", null, o.reason))));
  const no = act(q ? "넘기기" : up ? "올리지 않음" : "반려", "danger", () => decide("approvals", a.id, false, note.value));
  const yes = opts.length ? [act("승인", "", () => {
    const c = radios.map((r) => r.firstChild).find((i) => i.checked);
    if (!c) throw new Error("선택지를 하나 골라 주세요.");
    return decide("approvals", a.id, true, note.value, c.value);
  })] : q ? [act("답하기", "", () => { if (!note.value.trim()) throw new Error("답을 적어 주세요."); return decide("approvals", a.id, true, note.value); })]
    : up ? [["files", "파일만"], ["prepare", "심사 준비까지"]].map(([k, t]) => act(t, "", () => decide("approvals", a.id, true, note.value, k))) : [act("승인", "", () => decide("approvals", a.id, true, note.value))];
  return h("article.panel", null, cardHead(a.employee_id, a.created_at, late && chip("늦게 온 결재", "failed"), chip(store.actionName(a.action), "pending")),
    a.origin_at && h(`small${late ? ".alert" : ""}`, null, `${when(a.origin_at)}에 시킨 일, ${span(lag)} 뒤에 올라옴`), p && h("a.more", { href: `#project/${p.id}` }, `일감 보기: ${p.title} ›`),
    md(a.detail), !q && thread(a), radios.length > 0 && h("div.opts", null, radios), note, h("div.row.between", null, no, h("div.row", null, yes)));
}

/** 정하기 전에 올린 직원에게 묻는다. 결재는 대기에 그대로 남는다. */
function thread(a) {
  const d = h("details.ask", null, h("summary", null, "정하기 전에 묻기")), log = h("div"), t = area(`${person(a.employee_id)}에게 물을 말`);
  let stop = () => {}, rows = [];
  const read = async () => {
    if (!d.isConnected) return false;
    rows.push(...await api.select("employee_chat", `select=id,role,text,created_at&approval_id=eq.${a.id}&id=gt.${rows.at(-1)?.id || 0}&order=id.asc&limit=100`));
    keyed(log, rows.map((l) => [l.id, "", () => h("div.qa", null, h("small", null, `${l.role === "owner" ? "사장님 질문" : `${person(a.employee_id)} 답`} ${when(l.created_at)}`), md(l.text))]));
  };
  d.append(log, t, act("묻기", "ghost", async () => {
    if (!t.value.trim()) throw new Error("물을 말을 적어 주세요.");
    await api.insert("employee_chat", { employee_id: a.employee_id, role: "owner", text: t.value.trim(), approval_id: a.id });
    t.value = ""; stop(); stop = every(5000, read);
  }));
  d.addEventListener("toggle", () => { stop(); if (d.open) stop = every(5000, read); });
  return d;
}

function requestCard(r) {
  const find = r.kind === "finding", note = area(find ? "시킬 때 덧붙일 말" : "메모"), t = find && S.tasks.find((x) => x.id === r.task_id);
  const [yes, no] = { owner: ["했음", "안 함"], skill: ["넣기", "넣지 않기"], finding: ["시키기", "넘기기"] }[r.kind] || ["허락", "거절"];
  return h("article.panel", null, cardHead(r.employee_id, r.created_at, chip(store.requestName(r), "pending")), md(r.detail), t && h("a.more", { href: `#task/${t.id}` }, `보고서 보기: ${t.title} ›`), note,
    h("div.row.between", null, act(no, "danger", () => decide("requests", r.id, false, note.value)), act(yes, "", () => decide("requests", r.id, true, note.value))));
}

function approvals(box) {
  let done = false;
  const bar = h("div"), list = h("div.stack.narrow");
  box.append(head("결재"), bar, list);
  const draw = () => {
    const ap = store.pendingApprovals(), rq = store.pendingRequests();
    const old = [...S.approvals.map((a) => ["승인", "반려", store.actionName(a.action), a]), ...S.requests.map((r) => { const [y, n] = { owner: ["했음", "안 함"], finding: ["시킴", "넘김"] }[r.kind] || ["허락", "거절"]; return [r.status === "auto" ? "자동 허락" : y, n, r.kind === "finding" ? "직원이 찾은 일" : `요청, ${store.requestName(r)}`, r]; })]
      .filter((x) => x[3].status !== "pending").sort((a, b) => (a[3].updated_at < b[3].updated_at ? 1 : -1));
    bar.replaceChildren(tabs([[false, `대기 ${ap.length + rq.length}`], [true, `처리됨 ${old.length}`]], done, (v) => { done = v; draw(); }));
    const none = (t, s) => [["none", t, () => empty(t, s)]];
    if (!S.ready) return;
    if (!done) keyed(list, ap.length + rq.length ? [...rq.map((r) => [r.id, r.updated_at, () => requestCard(r)]), ...ap.map((a) => [a.id, a.updated_at, () => approvalCard(a)])] : none("대기 중인 결재가 없습니다", "직원이 허락을 구하거나, 사장님 손이 필요하거나, 고칠 것을 찾으면 여기에 올라옵니다."));
    else keyed(list, old.length ? old.map(([y, n, t, a]) => [a.id, a.updated_at, () => h("article.panel.cream", null, cardHead(a.employee_id, a.decided_at || a.created_at, h("small", null, t), chip(a.status === "rejected" ? n : y, a.status)), md(a.detail), a.note && h("small", null, `메모: ${a.note}`))]) : none("처리한 결재가 없습니다", "승인하거나 반려한 결재가 여기에 쌓입니다."));
  };
  return live(draw);
}

// ---- 일감 ----
const taskRow = (t) => [t.id, `${t.status}${t.headline}${t.title}`, () => h("a.line", { href: `#task/${t.id}` }, face(t.employee_id, 32), h("span.grow", null, h("b", null, t.title), h("small.one", null, `${person(t.employee_id)} · ${when(t.finished_at || t.created_at)}${t.headline ? ` · ${plain(t.headline)}` : ""}`)), chip(store.taskState(t), t.status))];
const projectRow = (p) => {
  const [now, , mine] = store.projectNow(p), ts = S.tasks.filter((t) => t.project_id === p.id), [label, st] = store.projectState(p), d = ts.filter((t) => ["done", "failed"].includes(t.status)).length;
  return [p.id, JSON.stringify([p, now, ts.length, d]), () => h(`a.panel.card${mine && !store.isDone(p) ? ".mineturn" : ""}`, { href: `#project/${p.id}` }, h("div.row.between", null, h("b", null, p.title), chip(label, st)),
    h("p", null, now), h("small", null, [p.stage > 0 && !store.isDone(p) && `${p.stage}단계 ${store.STAGE[p.stage]}`, ts.length > 0 && !store.isDone(p) && `업무 ${d}/${ts.length}`, when(p.finished_at || p.updated_at), store.isDone(p) && `${span(new Date(p.finished_at || p.updated_at) - new Date(p.created_at))} 걸림`].filter(Boolean).join(" · ")))];
};
function work(box, sub) {
  let tab = sub === "solo" ? "solo" : "on";
  const bar = h("div"), list = h("div.stack");
  box.append(head("일감", h("a.btn.ghost", { href: "#times" }, "걸린 시간"), act("업무 지시", "", () => order())), bar, list);
  const draw = () => {
    const on = S.projects.filter((p) => !store.isDone(p)), off = S.projects.filter(store.isDone), solo = S.tasks.filter((t) => !t.project_id);
    bar.replaceChildren(tabs([["on", `진행 ${on.length}`], ["off", `끝남 ${off.length}`], ["solo", `단독 업무 ${solo.length}`]], tab, (v) => { tab = v; draw(); }));
    const rows = tab === "on" ? on.map(projectRow) : tab === "off" ? off.map(projectRow) : solo.map(taskRow);
    list.classList.toggle("panel", tab === "solo" && rows.length > 0);
    if (S.ready) keyed(list, rows.length ? rows : [["none", tab, () => empty(tab === "on" ? "진행 중인 일감이 없습니다" : "없습니다", tab === "on" ? "오른쪽 위 「업무 지시」로 시키거나 대화에서 비서에게 말씀해 주세요." : "")]]);
  };
  return live(draw);
}

function projectView(box, id) {
  let full = null, times = null;
  const top = h("div.stack"), mid = h("div.stack"), end = h("div.stack");
  box.append(back("work", "일감"), top, mid, end);
  const ASK = { resume: ["이어서 진행할까요?", "마지막에 실패한 업무를 다시 하거나, 스토어에 빠진 플랫폼만 다시 올립니다."], close: ["끝난 것으로 닫을까요?", "남은 업무를 멈추고 완료로 옮깁니다."], cancel: ["일감을 취소할까요?", "남은 업무를 멈추고 고친 것을 버립니다. 되돌릴 수 없습니다."] };
  const button = (label, action, cls) => act(label, cls, () => confirmSheet(ASK[action][0], ASK[action][1], label, cls, async () => {
    const ok = await api.rpc("project_action", { p_id: id, p_action: action });
    await store.reload(); stop.now();
    toast(ok ? "서버에 전했습니다." : "그사이 상태가 바뀌어 하지 못했습니다.", !ok);
  }));
  const draw = () => {
    const p = store.project(id) ? { ...full, ...store.project(id) } : full;
    if (!p) { fill(top, S.ready && full === undefined ? empty("없는 일감입니다") : h("p.soft", null, "불러오는 중입니다.")); return; }
    const [label, st] = store.projectState(p), [now, next, mine] = store.projectNow(p), here = S.tasks.filter((t) => t.project_id === id), seen = new Set(here.map((t) => t.id)), ts = [...here, ...(times?.tasks || []).filter((t) => !seen.has(t.id))].sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
    fill(top, h("div.row.between", null, h("h1", null, p.title), chip(label, st)), p.goal && h("div.soft", null, md(p.goal)),
      h(`section.panel${mine ? ".mineturn" : ""}`, null, h("h3", null, mine ? "지금, 사장님 차례" : "지금"), h("b", null, now), next && h("p.soft", null, `다음. ${next}`), mine && !["stalled", "failed"].includes(p.status) && h("a.more", { href: "#approvals" }, "결재로 가기 ›")));
    const can = (...s) => s.includes(p.status);
    fill(mid, [p.releases?.length > 0 && panel("올린 것", p.releases.map((r) => h("div.line", null, chip(r.ok ? "확인" : "없음", r.ok ? "done" : "failed"), h("span.grow", null, h("b", null, `${r.name || ""} ${r.platform === "ios" ? "iOS" : "Android"} ${r.version || ""}(${r.build || ""})`), r.store && h("small", null, r.store))))),
      p.summary && panel("결과 요약", md(p.summary)), ts.length > 0 && timeline(p, ts, times), ts.length > 0 && panel("직원별 업무", ts.map((t) => taskRow(t)[2]())),
      h("div.row", null, can("stalled", "failed") && button(p.status === "failed" ? "다시 시도" : "이어서 진행", "resume", ""), can("stalled", "failed", "uploading") && button("끝난 것으로", "close", "ghost"),
        can("new", "planning", "in_progress", "wrapping", "uploading", "stalled") && button("일감 취소", "cancel", "danger"))]);
    if (p.plan && !end.firstChild) end.append(fold("업무 배분 계획", () => md(p.plan)));
  };
  const off = live(draw), stop = every(15000, async () => {
    full = (await api.select("projects", `id=eq.${encodeURIComponent(id)}`))[0];
    // 목록은 최근 업무 80건만 들고 있다. 오래된 일감은 이것으로 채운다. 못 받아도 나머지는 그린다.
    times = await api.rpc("work_times", { p_id: id }).catch(() => times);
    draw();
    return !!full && !store.isDone(full);
  });
  return () => { off(); stop(); };
}

/** 전체 시간을 셋으로 나눈 막대. 값은 DB 함수 work_times가 계산한다. 단위는 초. */
const PARTS = [["work", "일한 시간"], ["owner", "결재 기다림"], ["rest", "그 밖의 기다림"]];
function spanBar(s) {
  const v = { ...s, rest: Math.max(0, s.total - s.work - s.owner) };
  return [h("div.sbar", { "aria-hidden": "true" }, PARTS.map(([k]) => h(`i.${k}`, { style: { width: `${v[k] / Math.max(1, s.total) * 100}%` } }))),
    h("div.sparts", null, PARTS.map(([k, label]) => h("span", null, h("small", null, h(`i.${k}`), label), h("b", null, v[k] ? span(v[k] * 1000) : "없음"))))];
}
function timeline(p, ts, times) {
  const at = (s) => new Date(s).getTime(), end = (t) => at(t.finished_at || (store.isDone(t) ? t.updated_at : new Date()));
  const a = at(p.created_at || ts[0].created_at), closed = store.isDone(p) ? at(p.finished_at || p.updated_at) : Date.now(), b = Math.max(...ts.map(end), closed), w = Math.max(b - a, 1000), pc = (x) => `${Math.max(0, Math.min(100, x / w * 100))}%`;
  const waits = times?.approvals || [];
  return panel(null, h("div.row.between", null, h("h3", null, "진행 시간표"), h("b", null, `걸린 시간 ${span(closed - a)}`)), times?.project && spanBar(times.project),
    h("div.trow", null, h("span"), h("div.row.between", null, h("small", null, when(a)), h("small", null, when(b))), h("span")),
    ts.map((t) => { const m = at(t.created_at), s = t.started_at ? at(t.started_at) : null, e = end(t);
      return h("a.trow", { href: `#task/${t.id}`, title: `${t.title}. ${when(t.created_at)} 지시${s ? `, ${span(s - m)} 기다리고 ${span(e - s)} 일함` : ", 아직 시작 안 함"}` }, h("small.one", null, `${person(t.employee_id)} ${t.title}`),
        h(`div.track.${tone(t.status)}`, null, h("i.wait", { style: { left: pc(m - a), width: pc((s || e) - m) } }), s && h("i", { style: { left: pc(s - a), width: pc(e - s) } })), h("small.num", null, s ? span(e - s) : "")); }),
    waits.length > 0 && h("div.trow", null, h("small.one", null, `사장님 결재 ${waits.length}건`), h("div.track.owner", null, waits.map((x) => { const m = at(x.created_at); return h("i", { style: { left: pc(m - a), width: pc((x.decided_at ? at(x.decided_at) : Date.now()) - m) } }); })), h("span")),
    h("small", null, "옅은 막대는 차례를 기다린 시간, 진한 막대는 일한 시간입니다."));
}

// ---- 걸린 시간 ----
function timesView(box) {
  let d = null, sort = "new";
  const bar = h("div"), list = h("div.stack");
  box.append(back("work", "일감"), head("걸린 시간"), bar, list);
  const draw = () => {
    bar.replaceChildren(tabs([["new", "최근 차례"], ["long", "오래 걸린 차례"]], sort, (v) => { sort = v; draw(); }));
    if (!d) { fill(list, h("p.soft", null, "불러오는 중입니다.")); return; }
    const rows = sort === "new" ? d.projects : [...d.projects].sort((a, b) => b.total - a.total);
    fill(list, rows.length ? rows.map((s) => h("a.panel.card", { href: `#project/${s.id}` }, h("div.row.between", null, h("b", null, s.title), h("b", null, span(s.total * 1000))),
      h("small", null, `${when(s.started)}에 시킴, ${store.isDone(s) ? `${when(s.ended)}에 끝남` : "아직 진행 중"}, 업무 ${s.n}건`), spanBar(s))) : empty("아직 일감이 없습니다"),
    d.staff.length > 0 && panel("직원별 일한 시간", d.staff.map((e) => h("div.line", null, face(e.employee_id, 32), h("span.grow", null, h("b", null, person(e.employee_id)), h("small", null, `한 건 평균 ${span(e.average * 1000)}, 가장 긴 것 ${span(e.longest * 1000)}`)), h("span", null, h("b", null, span(e.total * 1000)), h("small", null, ` ${e.n}건`))))));
  };
  draw();
  api.rpc("work_times", {}).then((r) => { d = r; draw(); }, (e) => fill(list, empty("걸린 시간을 불러오지 못했습니다", e.message)));
  return () => {};
}

function taskView(box, id) {
  let t = null, stopFeed = () => {};
  const top = h("div.stack"), feed = h("div.feed"), log = fold("한 일", () => { stopFeed = every(6000, async () => { await read(); return !store.isDone(t || {}); }); return feed; }), up = h("div");
  const read = activity(feed, `task_id=eq.${encodeURIComponent(id)}`);
  box.append(up, top, log);
  const stop = every(8000, async () => {
    t = (await api.select("tasks", `id=eq.${encodeURIComponent(id)}`))[0];
    fill(up, t?.project_id ? back(`project/${t.project_id}`, "일감") : back("work", "일감"));
    if (!t) { fill(top, empty("없는 업무입니다")); return false; }
    fill(top, h("div.row.between", null, h("h1", null, t.title), chip(store.taskState(t), t.status)),
      h("div.row", null, face(t.employee_id, 32), h("small", null, [person(t.employee_id), `지시 ${when(t.created_at)}`, t.started_at && `시작 ${when(t.started_at)}`, t.finished_at && `끝 ${when(t.finished_at)}`, t.started_at && `${span(new Date(t.started_at) - new Date(t.created_at))} 기다림`, t.started_at && t.finished_at && `${span(new Date(t.finished_at) - new Date(t.started_at))} 일함`, t.cost_usd > 0 && `$${Number(t.cost_usd).toFixed(2)}`].filter(Boolean).join(" · "))),
      t.status === "queued" ? act("업무 취소", "danger", () => confirmSheet("업무를 취소할까요?", "대기 중인 업무만 취소됩니다. 되돌릴 수 없습니다.", "업무 취소", "danger", async () => {
        const n = await api.update("tasks", `id=eq.${id}&status=eq.queued`, { status: "cancelled" });
        await store.reload(); stop.now(); toast(n ? "취소했습니다." : "이미 시작된 업무라 취소하지 못했습니다.", !n);
      })) : "", t.result ? panel("보고서", md(t.result)) : "", t.shots?.length ? panel("찍은 화면", h("div.shots", null, t.shots.map((s) => h("a", { href: api.publicFile("shots", s), target: "_blank", rel: "noreferrer" }, h("img", { src: api.publicFile("shots", s), alt: "작업 화면", loading: "lazy" }))))) : "",
      t.body ? fold("지시 내용", () => md(t.body)) : "");
    return !store.isDone(t);
  });
  return () => { stop(); stopFeed(); };
}

// ---- 회의 ----
function meetings(box) {
  const list = h("div.stack");
  box.append(head("회의", act("회의 소집", "", () => callMeeting())), list);
  return live(() => { if (S.ready) keyed(list, S.meetings.length ? S.meetings.map((m) => [m.id, m.updated_at, () => h("a.panel.card", { href: `#meeting/${m.id}` }, h("div.row.between", null, h("div.faces", null, m.attendees.slice(0, 8).map((i) => face(i, 28))), chip(store.meetingState(m), m.status === "running" ? "meeting" : m.status)),
    h("b", null, m.title), m.summary && h("p.clamp", null, plain(m.summary)), h("small", null, when(m.finished_at || m.created_at)))]) : [["none", "", () => empty("회의가 없습니다", "안건과 참석자를 정해 소집하면 직원들이 의논하고 회의록을 남깁니다.")]]); });
}

function meetingView(box, id) {
  const top = h("div.stack"), talk = h("div.stack");
  let sig = "";
  box.append(back("meetings", "회의"), top, h("h3", null, "발언 기록"), talk);
  const off = live(() => {
    const m = S.meetings.find((x) => x.id === id);
    const now = m && [m.updated_at, ...S.meetings.filter((x) => x.parent_id === id).map((x) => x.id)].join();
    if (!m || sig === now) return;
    sig = now;
    fill(top, h("div.row.between", null, h("h1", null, m.title), chip(store.meetingState(m), m.status === "running" ? "meeting" : m.status)), h("div.faces", null, m.attendees.map((i) => face(i, 32))), m.started_at && m.finished_at && h("small", null, `${when(m.started_at)}에 시작, ${span(new Date(m.finished_at) - new Date(m.started_at))} 걸림`), m.agenda && h("div.soft", null, md(m.agenda)),
      m.summary ? panel("요약", md(m.summary)) : "", h("div", null, [["앞 회의", S.meetings.filter((x) => x.id === m.parent_id)], ["이어진 회의", S.meetings.filter((x) => x.parent_id === id)]].flatMap(([w, l]) => l.map((x) => h("div", null, h("a.more", { href: `#meeting/${x.id}` }, `${w}: ${x.title} ›`))))),
      m.status === "done" ? followPanel(m) : "", ["done", "failed"].includes(m.status) ? fold("회의록 전문", () => { const b = h("div", null, "불러오는 중입니다.");
        api.select("meetings", `select=minutes&id=eq.${id}`).then((r) => b.replaceChildren(md(r[0]?.minutes || "회의록이 없습니다.")), (e) => { b.textContent = e.message; }); return b; }) : "");
  });
  let rows = [];
  const stop = every(6000, async () => {
    rows.push(...await api.select("meeting_turns", `meeting_id=eq.${encodeURIComponent(id)}&id=gt.${rows.at(-1)?.id || 0}&order=id.asc`));
    const m = S.meetings.find((x) => x.id === id);
    keyed(talk, rows.length ? rows.map((t) => [t.id, "", () => h("div.theirs", null, face(t.employee_id, 36), h("div", null, h("small", null, h("b", null, person(t.employee_id)), t.employee_id === m?.chair && " 진행자", ` ${t.round}라운드`), h("div.bubble", null, md(t.text))))]) : [["none", "", () => h("p.soft", null, "아직 발언이 없습니다.")]]);
    return !S.ready || ["queued", "running"].includes(m?.status);
  });
  return () => { off(); stop(); };
}

/** 진행자가 남긴 다음 안건을 고르거나 새 안건을 적어 회의를 잇는다. 앱 followPanel과 같다. */
function followPanel(m) {
  const items = m.next_agenda || [];
  return panel("회의 이어가기", h("div.stack", null, h("p.soft", null, items.length ? "다음 안건을 누르면 앞 회의 내용을 들고 이어서 회의합니다." : "남은 안건이 없습니다. 새 안건을 적어 이어갈 수 있습니다."),
    items.map((n) => h("button.agenda", { type: "button", onclick: () => callMeeting(m, n) }, h("b", null, n.title), h("small", null, n.agenda))),
    h("div", null, act("다른 안건으로 이어가기", "ghost", () => callMeeting(m)))));
}

function callMeeting(from, pick) {
  sheet(from ? "회의 이어가기" : "회의 소집", (close) => {
    const title = h("input", { value: pick?.title || "" }), agenda = h("textarea", { rows: 4 }, pick?.agenda || ""), rounds = h("select", null, [1, 2, 3].map((n) => h("option", { value: n, selected: n === (from?.rounds || 2) }, `${n}라운드`)));
    const target = h("select", null, h("option", { value: "" }, "골라 주세요"), store.apps().map((r) => h("option", { value: `repo:${r.id}` }, r.name)), h("option", { value: "all" }, "모든 앱"), h("option", { value: "new" }, "새 앱"));
    if (from?.target && [...target.options].some((o) => o.value === from.target)) target.value = from.target;
    const boxes = S.employees.map((e) => h("label.pick", null, h("input", { type: "checkbox", value: e.id, checked: !!from?.attendees.includes(e.id) }), face(e.id, 40), e.name)), chair = h("select");
    const picked = () => boxes.map((b) => b.firstChild).filter((i) => i.checked).map((i) => i.value);
    const sync = () => { const p = picked(), keep = p.includes(chair.value) ? chair.value : p.includes("secretary") ? "secretary" : p[0]; chair.replaceChildren(...p.map((i) => h("option", { value: i, selected: i === keep }, person(i)))); };
    const all = h("button.btn.ghost", { type: "button", onclick: () => { const on = picked().length < boxes.length; boxes.forEach((b) => { b.firstChild.checked = on; }); sync(); } }, "모두 고르기, 풀기");
    const who = h("div.picks", { onchange: sync }, boxes);
    if (from) { sync(); if (picked().includes(from.chair)) chair.value = from.chair; }
    return h("div.form", null, from && h("p.soft", null, `「${from.title}」 회의에 이어집니다. 참석자 모두 앞 회의록과 그 뒤에 끝난 업무를 읽고 시작합니다.`), field("안건 제목", title), field("상세 내용", agenda), field("대상", target), h("div.row.between", null, h("b", null, "참석자"), all), who, field("진행자", chair), field("발언", rounds, "발언 1회당 예상 비용은 약 0.1달러입니다."), act("소집", "", async () => {
      const p = picked();
      if (!title.value.trim()) throw new Error("안건 제목을 적어 주세요.");
      if (!target.value) throw new Error("회의 대상을 골라 주세요.");
      if (!p.length) throw new Error("참석자를 골라 주세요.");
      await api.insert("meetings", { title: title.value.trim(), agenda: agenda.value.trim(), attendees: p, chair: chair.value, rounds: Number(rounds.value), target: target.value, ...(from && { parent_id: from.id }) });
      await store.reload(); close(); toast("소집했습니다.");
    }));
  });
}

// ---- 시작 ----
if (location.protocol === "http:" && !["localhost", "127.0.0.1"].includes(location.hostname)) location.replace(`https://${location.host}${location.pathname}${location.hash}`);
else if (window.top !== window.self) document.body.textContent = "다른 사이트 안에서는 열 수 없습니다.";
else if (api.hasLogin()) enter().catch((e) => login(e.code === 0 ? e.message : ""));
else login();
