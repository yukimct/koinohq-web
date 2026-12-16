import { publicFile } from "./api.js";

// 화면 조각. 글은 모두 textContent로만 넣는다. DB에서 온 글이 태그로 풀리는 길을 두지 않는다.

/** h("div.card", {onclick}, "글", 노드) */
export function h(spec, props, ...kids) {
  const [tag, ...cls] = spec.split(".");
  const el = document.createElement(tag || "div");
  if (cls.length) el.className = cls.join(" ");
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "style") Object.assign(el.style, v);
    else if (k in el && k !== "list") el[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...kids.flat(9).filter((k) => k != null && k !== false));
  return el;
}

/** 목록을 다시 그릴 때 바뀌지 않은 줄은 그대로 둔다. 쓰던 글과 펼친 자리가 살아 있다. */
export function keyed(box, rows) {
  const old = box._rows || new Map(), next = new Map();
  const nodes = rows.map(([key, sig, make]) => {
    const had = old.get(key), node = had && had.sig === sig ? had.node : make();
    next.set(key, { sig, node });
    return node;
  });
  box._rows = next;
  for (const n of [...box.childNodes]) if (!nodes.includes(n)) n.remove();
  nodes.forEach((n, i) => { if (box.childNodes[i] !== n) box.insertBefore(n, box.childNodes[i] || null); });
}

// ---- 시각 ----
const p2 = (n) => String(n).padStart(2, "0");
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export function when(s) {
  if (!s) return "";
  const d = new Date(s), t = `${p2(d.getHours())}:${p2(d.getMinutes())}`;
  return dayKey(d) === dayKey() ? t : `${d.getMonth() + 1}/${d.getDate()} ${t}`;
}
export function span(ms) {
  if (ms < 60000) return `${Math.max(0, Math.floor(ms / 1000))}초`;
  const m = Math.floor(ms / 60000);
  return m < 60 ? `${m}분` : m < 1440 ? `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ""}` : `${Math.floor(m / 1440)}일 ${Math.floor((m % 1440) / 60)}시간`;
}
export function dayText(k) {
  const [y, m, d] = k.split("-").map(Number);
  return `${y === new Date().getFullYear() ? "" : `${y}년 `}${m}월 ${d}일`;
}

// ---- 글 꾸밈. 보고서에 쓰는 것만 안다. 제목, 목록, 표, 굵게, 코드 ----
export function inline(text) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((s) =>
    /^\*\*.+\*\*$/.test(s) ? h("b", null, s.slice(2, -2)) : /^`.+`$/.test(s) ? h("code", null, s.slice(1, -1)) : s);
}
export const plain = (s) => (s || "").replace(/[*`#]/g, "").replace(/\s+/g, " ").trim();
/** 줄바꿈 없이 이어진 긴 글을 번호와 문장 단위로 끊는다. 글자는 바꾸지 않는다. 앱 Reflow와 같은 규칙이다. */
export function reflow(l) {
  if (l.length < 140 || /^\s*([|#>]|[-*•]\s|\d+[.)]\s(?!.*\s2\)\s)|\[)/.test(l)) return [l];
  const pieces = l.replace(/([가-힣][」』)]?[.?!])\s+/g, "$1\n").replace(/\s+(?=\d{1,2}\)\s)/g, "\n").split("\n"), num = /^(\d{1,2})(?:[.)]\s+|\s+(?=\D))(.+)$/;
  // 1과 2가 차례로 있어야 목록이다. 「10 레벨」 같은 수를 번호로 읽지 않는다.
  const heads = pieces.map((p) => +(num.exec(p)?.[1] || 0)).filter(Boolean), one = heads.indexOf(1), list = one >= 0 && heads.indexOf(2, one) > 0;
  const out = [];
  let next = 1;
  for (const p of pieces) {
    const m = list && num.exec(p);
    if (m && +m[1] === next) out.push(`${next++}. ${m[2]}`);
    else if (!out.length || out.at(-1).length + p.length > 160 || /^(확인|짐작|할 일|남은 일|정할 것)[^.]{0,12}:/.test(p)) out.push(p);
    else out[out.length - 1] += ` ${p}`;
  }
  return out;
}
export function md(text) {
  let code = false;
  const out = h("div.md"), lines = (text || "").split("\n").flatMap((l) => { if (l.startsWith("```")) code = !code; return code ? [l] : reflow(l); });
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    let m;
    if (!l.trim()) continue;
    if (/^```/.test(l)) {
      const code = [];
      while (++i < lines.length && !/^```/.test(lines[i])) code.push(lines[i]);
      out.append(h("pre", null, code.join("\n")));
    } else if ((m = /^#{1,6}\s+(.*)/.exec(l))) out.append(h("h4", null, inline(m[1])));
    else if (/^\s*\|/.test(l)) {
      const rows = [];
      for (; i < lines.length && /^\s*\|/.test(lines[i]); i++) if (!/^[\s|:-]+$/.test(lines[i])) rows.push(lines[i].trim().replace(/^\||\|$/g, "").split("|"));
      i--;
      out.append(h("div.scroll", null, h("table", null, rows.map((r, n) => h("tr", null, r.map((c) => h(n ? "td" : "th", null, inline(c.trim()))))))));
    } else if ((m = /^(\s*)([-*•]|\d+[.)])\s+(.*)/.exec(l))) {
      out.append(h("div.li", { style: { paddingLeft: `${Math.min(m[1].length, 6) * 6}px` } },
        h("span.dot", null, /\d/.test(m[2]) ? m[2] : "•"), h("span", null, inline(m[3]))));
    } else if (/^\s*(-{3,}|\*{3,})\s*$/.test(l)) out.append(h("hr"));
    else out.append(h("p", null, inline(l)));
  }
  return out;
}

// ---- 공통 조각 ----
const TONE = { working: "work", running: "work", done: "work", approved: "work", auto: "work", meeting: "meet", failed: "alert", rejected: "alert",
  stalled: "alert", queued: "wait", pending: "wait", waiting: "wait" };
export const tone = (s) => TONE[s] || "soft";
export const chip = (text, s) => h(`span.chip.${tone(s)}`, null, text);
export function face(id, size = 36) {
  // 묶음 그림의 첫 칸에서 머리와 어깨만 보인다.
  const i = h("img", { src: `art/staff_${id}.png`, alt: "", loading: "lazy", onerror: () => {
    // 새로 채용한 직원은 묶음 그림이 없다. 저장소의 한 장짜리를 쓰고 그것도 없으면 비운다.
    if (i.className) i.remove(); else { i.className = "solo"; i.src = publicFile("art", `staff_${id}_idle.png`); }
  } });
  return h("span.face", { style: { width: `${size}px`, height: `${size}px` } }, i);
}
export const panel = (title, ...kids) => h("section.panel", null, title && h("h3", null, title), kids);
export const empty = (title, text) => h("div.empty", null, h("b", null, title), text && h("p", null, text));
export function fold(title, make) {
  const d = h("details.panel", null, h("summary", null, title));
  d.addEventListener("toggle", () => { if (d.open && !d._made) { d._made = true; d.append(make()); } });
  return d;
}
export function tabs(items, value, pick) {
  return h("div.seg", { role: "tablist" }, items.map(([v, label]) =>
    h("button", { type: "button", role: "tab", "aria-selected": String(v === value), onclick: () => pick(v) }, label)));
}

let toastTimer;
export function toast(text, bad) {
  let t = document.querySelector(".toast");
  if (!t) document.body.append(t = h("div.toast", { role: "status", popover: "manual" }));
  t.textContent = text; t.classList.toggle("bad", !!bad); 
  // 열린 창보다 위에 뜨게 맨 위 층에 다시 올린다.
  if (t.hidePopover) { if (t.matches(":popover-open")) t.hidePopover(); t.showPopover(); } else t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { if (t.hidePopover) t.hidePopover(); else t.hidden = true; }, bad ? 7000 : 3000);
}
/** 단추를 누른 동안 다시 못 누르게 하고, 실패하면 까닭을 띄운다. */
export function act(label, cls, run) {
  const b = h(`button.btn${cls ? `.${cls}` : ""}`, { type: "button", onclick: async () => {
    b.disabled = true;
    try { await run(); } catch (e) { toast(e.message, true); } finally { b.disabled = false; }
  } }, label);
  return b;
}
export function sheet(title, build) {
  const d = h("dialog"), close = () => { d.close(); d.remove(); };
  d.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
  d.append(h("header", null, h("h2", null, title), h("button.btn.ghost", { type: "button", onclick: close }, "닫기")), build(close));
  document.body.append(d); d.showModal();
  return close;
}
export const confirmSheet = (title, text, label, cls, run) => sheet(title, (close) => h("div.form", null, h("p", null, text),
  h("div.row.end", null, act("그대로 두기", "ghost", close), act(label, cls, async () => { await run(); close(); }))));
export const field = (label, input, note) => h("label.field", null, h("span", null, label), input, note && h("small", null, note));
