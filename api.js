// Supabase를 라이브러리 없이 부른다. 로그인은 Supabase Auth, 읽고 쓰기는 PostgREST다.
// 서버가 둘이다. BallLash DB가 기본이고, 수익 화면은 DogPuzzle DB의 fin_ 함수를 따로 로그인해서 부른다.
// 2026-12-29에 서버 하나만 부르던 것을 서버마다 하나씩 만드는 makeClient로 감쌌다. 본문은 그대로다.
import { HOST, KEY, DP_HOST, DP_KEY } from "./config.js";

export class ApiError extends Error {
  constructor(code, text) { super(text); this.code = code; }
}

function makeClient(HOST, KEY, SLOT) {
  const BASE = `https://${HOST}`;
  let access = null, expiry = 0, refreshing = null;
  let onSignedOut = () => {};
  const setSignedOut = (fn) => { onSignedOut = fn; };

  // 새로 받기 토큰은 이 탭에만 둔다. 「로그인 유지」를 고르면 이 브라우저에 남긴다.
  const readToken = () => sessionStorage.getItem(SLOT) || localStorage.getItem(SLOT);
  let keep = !!localStorage.getItem(SLOT);
  function saveToken(t) {
    (keep ? localStorage : sessionStorage).setItem(SLOT, t);
    (keep ? sessionStorage : localStorage).removeItem(SLOT);
  }
  function dropToken() { access = null; expiry = 0; sessionStorage.removeItem(SLOT); localStorage.removeItem(SLOT); }
  const hasLogin = () => !!readToken();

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

  async function signIn(email, password, stay) {
    keep = !!stay;
    take(await auth("POST", "token?grant_type=password", { email, password }));
  }

  async function signOut() {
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
    return navigator.locks ? navigator.locks.request(SLOT, run) : run();
  }

  async function token() {
    if (access && Date.now() < expiry) return access;
    refreshing ??= refresh().finally(() => { refreshing = null; });
    await refreshing;
    return access;
  }

  // ---- 2차 인증 ----

  /** 이 로그인이 2차 인증까지 했는가. 화면을 고르는 데만 쓴다. 막는 것은 DB가 한다. */
  async function level() {
    const part = (await token()).split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(part)).aal || "aal1";
  }
  async function factors() {
    const u = await auth("GET", "user", null, await token());
    return (u.factors || []).filter((f) => f.factor_type === "totp");
  }
  async function enroll() {
    const t = await token();
    for (const f of await factors()) if (f.status !== "verified") await auth("DELETE", `factors/${f.id}`, null, t);
    return auth("POST", "factors", { factor_type: "totp", friendly_name: "KoinoHQ", issuer: "KoinoHQ" }, t);
  }
  async function verify(factorId, code) {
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

  const select = (table, q) => rest("GET", `${table}?${q}`);
  const rpc = (name, args = {}) => rest("POST", `rpc/${name}`, args);
  const insert = (table, row) => rest("POST", table, row);
  const remove = (table, q) => rest("DELETE", `${table}?${q}`);
  /** 바꾼 줄 수. 조건에 걸려 한 줄도 못 바꿔도 DB는 성공으로 답한다. */
  const update = async (table, q, v) => (await rest("PATCH", `${table}?${q}&select=id`, v, "return=representation")).length;

  return { setSignedOut, hasLogin, signIn, signOut, token, level, factors, enroll, verify, select, rpc, insert, remove, update };
}

const bl = makeClient(HOST, KEY, "hq.refresh");
export const { setSignedOut, hasLogin, signIn, signOut, token, level, factors, enroll, verify, select, rpc, insert, remove, update } = bl;

/** DogPuzzle DB. 회사 재무(fin_ 함수)가 여기 있다. 로그인은 DogPuzzle 관리자 계정과 그 2차 인증이다. */
export const dp = makeClient(DP_HOST, DP_KEY, "hq.dp.refresh");
