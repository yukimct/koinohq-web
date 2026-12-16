// 회사 DB를 라이브러리 없이 부른다. 로그인은 Supabase Auth, 읽고 쓰기는 PostgREST다.
import { HOST, KEY } from "./config.js";

const BASE = `https://${HOST}`;
const SLOT = "hq.refresh";
let access = null, expiry = 0, refreshing = null;
export let onSignedOut = () => {};
export const setSignedOut = (fn) => { onSignedOut = fn; };

// 새로 받기 토큰은 이 탭에만 둔다. 「로그인 유지」를 고르면 이 브라우저에 남긴다.
const readToken = () => sessionStorage.getItem(SLOT) || localStorage.getItem(SLOT);
let keep = !!localStorage.getItem(SLOT);
function saveToken(t) {
  (keep ? localStorage : sessionStorage).setItem(SLOT, t);
  (keep ? sessionStorage : localStorage).removeItem(SLOT);
}
function dropToken() { access = null; expiry = 0; sessionStorage.removeItem(SLOT); localStorage.removeItem(SLOT); }
export const hasLogin = () => !!readToken();

export class ApiError extends Error {
  constructor(code, text) { super(text); this.code = code; }
}

async function auth(method, path, body, token) {
  let r;
  try {
    r = await fetch(`${BASE}/auth/v1/${path}`, {
      method, cache: "no-store",
      headers: { apikey: KEY, "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch { throw new ApiError(0, "인터넷 연결을 확인해 주세요."); }
  const text = await r.text();
  let d = null;
  try { d = text ? JSON.parse(text) : null; } catch { /* 글로 온 오류 */ }
  if (!r.ok) throw new ApiError(r.status, d?.error_code || d?.error_description || d?.msg || `서버가 ${r.status}을 돌려주었습니다.`);
  return d;
}

function take(d) {
  access = d.access_token;
  expiry = Date.now() + (d.expires_in - 60) * 1000;
  saveToken(d.refresh_token);
}

export async function signIn(email, password, stay) {
  keep = !!stay;
  take(await auth("POST", "token?grant_type=password", { email, password }));
}

export async function signOut() {
  const t = access;
  dropToken();
  if (t) await auth("POST", "logout?scope=local", null, t).catch(() => {});
}

// 새로 받기는 한 번에 하나만 돈다. 토큰이 돌려쓰기라 둘이 겹치면 뒤의 것이 로그아웃된다.
async function refresh() {
  const run = async () => {
    const t = readToken();
    if (!t) throw new ApiError(401, "로그인이 필요합니다.");
    try {
      take(await auth("POST", "token?grant_type=refresh_token", { refresh_token: t }));
    } catch (e) {
      if ((e.code === 400 || e.code === 401) && readToken() === t) { dropToken(); onSignedOut(); }
      throw e;
    }
  };
  // 로그인을 유지하면 여러 탭이 같은 토큰을 쓴다. 브라우저 자물쇠로 탭끼리도 한 번에 하나만.
  return navigator.locks ? navigator.locks.request("hq.refresh", run) : run();
}

export async function token() {
  if (access && Date.now() < expiry) return access;
  refreshing ??= refresh().finally(() => { refreshing = null; });
  await refreshing;
  return access;
}

// ---- 2차 인증 ----

/** 이 로그인이 2차 인증까지 했는가. 화면을 고르는 데만 쓴다. 막는 것은 DB가 한다. */
export async function level() {
  const part = (await token()).split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  return JSON.parse(atob(part)).aal || "aal1";
}
export async function factors() {
  const u = await auth("GET", "user", null, await token());
  return (u.factors || []).filter((f) => f.factor_type === "totp");
}
export async function enroll() {
  const t = await token();
  for (const f of await factors()) if (f.status !== "verified") await auth("DELETE", `factors/${f.id}`, null, t);
  return auth("POST", "factors", { factor_type: "totp", friendly_name: "KoinoHQ", issuer: "KoinoHQ" }, t);
}
export async function verify(factorId, code) {
  const t = await token();
  const c = await auth("POST", `factors/${factorId}/challenge`, {}, t);
  take(await auth("POST", `factors/${factorId}/verify`, { challenge_id: c.id, code }, t));
}

// ---- 표 ----

async function call(root, method, path, body, headers = {}, again = false) {
  const t = await token();
  let r;
  try {
    r = await fetch(`${BASE}/${root}/v1/${path}`, {
      method, cache: "no-store", headers: { apikey: KEY, Authorization: `Bearer ${t}`, ...headers }, body,
    });
  } catch { throw new ApiError(0, "인터넷 연결을 확인해 주세요."); }
  if (r.status === 401 && !again) { expiry = 0; return call(root, method, path, body, headers, true); }
  const text = await r.text();
  if (!r.ok) throw new ApiError(r.status, `서버가 ${r.status}을 돌려주었습니다. ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}
const rest = (m, p, b, prefer = "return=minimal") =>
  call("rest", m, p, b === undefined ? undefined : JSON.stringify(b), { "Content-Type": "application/json", Prefer: prefer });

export const select = (table, q) => rest("GET", `${table}?${q}`);
export const rpc = (name, args = {}) => rest("POST", `rpc/${name}`, args);
export const insert = (table, row) => rest("POST", table, row);
export const remove = (table, q) => rest("DELETE", `${table}?${q}`);
/** 바꾼 줄 수. 조건에 걸려 한 줄도 못 바꿔도 DB는 성공으로 답한다. */
export const update = async (table, q, v) => (await rest("PATCH", `${table}?${q}&select=id`, v, "return=representation")).length;

// ---- 첨부 ----

export const FILE_MAX = 5 * 1024 * 1024, FILE_COUNT = 6;
const LONG = 900, QUALITY = 0.6;   // 앱 AttachmentPolicy와 같은 값

/** 올릴 모양으로 바꾼다. 그림은 긴 변을 줄여 JPEG로, 글과 PDF는 그대로. */
export async function prepare(file) {
  if (file.type.startsWith("image/")) {
    let bmp;
    try { bmp = await createImageBitmap(file); } catch { throw new Error(`${file.name}: 이 브라우저가 읽지 못하는 그림입니다.`); }
    const k = Math.min(1, LONG / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", QUALITY));
    return { id: crypto.randomUUID(), name: file.name || "붙여 넣은 그림", blob, ext: "jpg", mime: "image/jpeg" };
  }
  const kind = { "application/pdf": "pdf", "text/plain": "txt" }[file.type];
  if (!kind) throw new Error(`${file.name}: 그림, 텍스트, PDF만 받습니다.`);
  if (file.size > FILE_MAX) throw new Error(`${file.name}: 5MB를 넘습니다.`);
  if (!file.size) throw new Error(`${file.name}: 빈 파일입니다.`);
  return { id: crypto.randomUUID(), name: file.name, blob: file, ext: kind, mime: file.type };
}

export async function upload(folder, items) {
  const out = [];
  for (const i of items) {
    const path = `${folder}/${i.id}.${i.ext}`;
    try {
      await call("storage", "POST", `object/attachments/${path}`, i.blob, { "Content-Type": i.mime, "x-upsert": "false" });
    } catch (e) {
      // 다시 보낼 때 이미 올라간 것이면 그대로 쓴다.
      if (e.code !== 409 && !/Duplicate/.test(e.message)) throw e;
    }
    out.push(path);
  }
  return out;
}
export const publicFile = (bucket, name) => `${BASE}/storage/v1/object/public/${bucket}/${name.split("/").map(encodeURIComponent).join("/")}`;
