interface Env {
  DB: D1Database;
  AUTH_BASE_URL: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  SESSION_SECRET: string;
  CHATGPT_SIWC_ENABLED?: string;
}

interface OAuthTransaction {
  id: string;
  state_hash: string;
  nonce: string;
  code_verifier: string;
  return_path: string;
  expires_at: number;
  consumed_at: number | null;
  browser_binding_hash: string;
}

interface SessionRow {
  email: string;
  role: string;
  csrf_hash: string;
  expires_at: number;
}

const GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";
const GOOGLE_JWKS = "https://www.googleapis.com/oauth2/v3/certs";
const SESSION_COOKIE = "__Host-admin_session";
const OAUTH_BINDING_COOKIE = "__Host-oauth_binding";
const TX_TTL_SECONDS = 10 * 60;
const SESSION_TTL_SECONDS = 8 * 60 * 60;
const RATE_WINDOW_SECONDS = 15 * 60;
const RATE_LIMIT = 10;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await route(request, env);
    } catch (error) {
      console.error("auth_center_error", error instanceof Error ? error.message : "unknown");
      return html("خطای داخلی سرویس احراز هویت. لطفاً بعداً تلاش کنید.", 500);
    }
  },
};

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  if (url.origin !== new URL(env.AUTH_BASE_URL).origin) return html("مبدأ درخواست معتبر نیست.", 400);

  if (url.pathname === "/health" && request.method === "GET") {
    const db = await env.DB.prepare("SELECT 1 AS ok").first<{ok:number}>();
    return json({ status: db?.ok === 1 ? "ok" : "degraded", service: "central-admin-auth" }, db?.ok === 1 ? 200 : 503);
  }
  if (url.pathname === "/" && request.method === "GET") return loginPage();
  if (url.pathname === "/login/google" && request.method === "GET") return startGoogleLogin(request, env);
  if (url.pathname === "/auth/google/callback" && request.method === "GET") return finishGoogleLogin(request, env);
  if (url.pathname === "/login/chatgpt" && request.method === "GET") {
    return html("ورود با ChatGPT هنوز فعال نیست؛ این قابلیت به OAuth Client رسمی و مجوز دسترسی OpenAI نیاز دارد. ورود با گوگل در دسترس است.", 501);
  }
  if (url.pathname === "/admin" && request.method === "GET") return adminPage(request, env);
  if (url.pathname === "/logout" && request.method === "POST") return logout(request, env);
  return html("صفحه موردنظر پیدا نشد.", 404);
}

async function startGoogleLogin(request: Request, env: Env): Promise<Response> {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const ipHash = await sha256Hex(env.SESSION_SECRET + ":" + ip);
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare(
    `INSERT INTO login_rate_limits (ip_hash, window_start, attempts)
     VALUES (?, ?, 1)
     ON CONFLICT(ip_hash) DO UPDATE SET
       attempts = CASE WHEN window_start < ? THEN 1 ELSE attempts + 1 END,
       window_start = CASE WHEN window_start < ? THEN excluded.window_start ELSE window_start END`
  ).bind(ipHash, now, now - RATE_WINDOW_SECONDS, now - RATE_WINDOW_SECONDS).run();
  const rate = await env.DB.prepare("SELECT attempts, window_start FROM login_rate_limits WHERE ip_hash = ?")
    .bind(ipHash).first<{attempts:number;window_start:number}>();
  if (!rate || rate.attempts > RATE_LIMIT) return html("تعداد تلاش‌های ورود بیش از حد مجاز است. کمی بعد دوباره تلاش کنید.", 429);

  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.SESSION_SECRET) {
    return html("تنظیمات Google OAuth هنوز کامل نشده است.", 503);
  }

  const state = randomToken(32);
  const nonce = randomToken(32);
  const verifier = randomToken(48);
  const challenge = await sha256Base64Url(verifier);
  const id = crypto.randomUUID();
  const browserBinding = randomToken(32);
  const browserBindingHash = await sha256Hex(browserBinding);
  const stateHash = await sha256Hex(state);
  const returnPath = safeReturnPath(new URL(request.url).searchParams.get("next"));

  await env.DB.prepare(
    `INSERT INTO oauth_transactions (id, state_hash, nonce, code_verifier, return_path, expires_at, consumed_at, browser_binding_hash)
     VALUES (?, ?, ?, ?, ?, ?, NULL, ?)`
  ).bind(id, stateHash, nonce, verifier, returnPath, now + TX_TTL_SECONDS, browserBindingHash).run();

  const callback = new URL("/auth/google/callback", env.AUTH_BASE_URL).toString();
  const auth = new URL(GOOGLE_AUTH);
  auth.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
  auth.searchParams.set("redirect_uri", callback);
  auth.searchParams.set("response_type", "code");
  auth.searchParams.set("scope", "openid email profile");
  auth.searchParams.set("state", state);
  auth.searchParams.set("nonce", nonce);
  auth.searchParams.set("code_challenge", challenge);
  auth.searchParams.set("code_challenge_method", "S256");
  auth.searchParams.set("prompt", "select_account");

  return new Response(null, {
    status: 302,
    headers: {
      Location: auth.toString(),
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "Set-Cookie": `${OAUTH_BINDING_COOKIE}=${browserBinding}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${TX_TTL_SECONDS}`,
    },
  });
}

async function finishGoogleLogin(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) return html("پاسخ ورود گوگل ناقص است.", 400);

  const stateHash = await sha256Hex(state);
  const browserBinding = readCookie(request, OAUTH_BINDING_COOKIE);
  if (!browserBinding) return html("نشست مرورگر برای تکمیل ورود معتبر نیست؛ از ابتدا تلاش کنید.", 400);
  const browserBindingHash = await sha256Hex(browserBinding);
  const tx = await env.DB.prepare(
    "SELECT * FROM oauth_transactions WHERE state_hash = ? AND expires_at > ? AND consumed_at IS NULL"
  ).bind(stateHash, Math.floor(Date.now() / 1000)).first<OAuthTransaction>();
  if (!tx || tx.browser_binding_hash !== browserBindingHash) return html("درخواست ورود به این مرورگر تعلق ندارد یا منقضی شده است. از ابتدا وارد شوید.", 400);

  const consumed = await env.DB.prepare(
    "UPDATE oauth_transactions SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL AND expires_at > ?"
  ).bind(Math.floor(Date.now() / 1000), tx.id, Math.floor(Date.now() / 1000)).run();
  if ((consumed.meta.changes || 0) !== 1) return html("درخواست ورود قبلاً مصرف شده است.", 400);

  const callback = new URL("/auth/google/callback", env.AUTH_BASE_URL).toString();
  const tokenResponse = await fetch(GOOGLE_TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: callback,
      grant_type: "authorization_code",
      code_verifier: tx.code_verifier,
    }),
  });
  if (!tokenResponse.ok) return html("تأیید هویت توسط گوگل ناموفق بود.", 401);
  const tokenBody = await tokenResponse.json() as { id_token?: string };
  if (!tokenBody.id_token) return html("گوگل شناسه هویتی معتبر برنگرداند.", 401);

  const claims = await verifyGoogleIdToken(tokenBody.id_token, env.GOOGLE_CLIENT_ID, tx.nonce);
  if (!claims) return html("اعتبارسنجی توکن گوگل ناموفق بود.", 401);

  const email = claims.email.toLowerCase();
  const admin = await env.DB.prepare(
    "SELECT email, role FROM admin_users WHERE lower(email) = ? AND active = 1"
  ).bind(email).first<{email:string;role:string}>();
  if (!admin) {
    await audit(env, email, "login_denied", "not_allowlisted");
    return html("ورود انجام شد، اما این حساب در فهرست مدیران مجاز نیست.", 403);
  }

  const sessionToken = randomToken(32);
  const csrfToken = randomToken(32);
  const sessionHash = await sha256Hex(sessionToken);
  const csrfHash = await sha256Hex(csrfToken);
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare(
    "INSERT INTO admin_sessions (token_hash, email, role, csrf_hash, created_at, expires_at, revoked_at) VALUES (?, ?, ?, ?, ?, ?, NULL)"
  ).bind(sessionHash, admin.email, admin.role, csrfHash, now, now + SESSION_TTL_SECONDS).run();
  await audit(env, admin.email, "login_success", "google_oidc");

  const headers = new Headers({
    Location: new URL(tx.return_path, env.AUTH_BASE_URL).toString(),
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "Set-Cookie": `${SESSION_COOKIE}=${sessionToken}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}`,
  });
  headers.append("Set-Cookie", `${OAUTH_BINDING_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
  return new Response(null, { status: 302, headers });
}

async function verifyGoogleIdToken(token: string, clientId: string, expectedNonce: string): Promise<{email:string;sub:string}|null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  let header: {kid?:string;alg?:string};
  let claims: Record<string, unknown>;
  try {
    header = JSON.parse(decodeBase64Url(parts[0]));
    claims = JSON.parse(decodeBase64Url(parts[1]));
  } catch { return null; }
  if (header.alg !== "RS256" || !header.kid) return null;

  const jwksResponse = await fetch(GOOGLE_JWKS, { headers: { "Cache-Control": "no-cache" } });
  if (!jwksResponse.ok) return null;
  const jwks = await jwksResponse.json() as {keys:Array<JsonWebKey & {kid?:string;alg?:string;use?:string}>};
  const jwk = jwks.keys.find(key => key.kid === header.kid && key.alg === "RS256" && key.use === "sig");
  if (!jwk) return null;

  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const signature = decodeBase64UrlBytes(parts[2]);
  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signature, new TextEncoder().encode(parts[0] + "." + parts[1]));
  if (!valid) return null;

  const now = Math.floor(Date.now() / 1000);
  const issuer = claims.iss;
  const aud = claims.aud;
  const audienceValid = aud === clientId || (Array.isArray(aud) && aud.includes(clientId));
  if (!(issuer === "https://accounts.google.com" || issuer === "accounts.google.com")) return null;
  if (!audienceValid || claims.nonce !== expectedNonce) return null;
  if (typeof claims.exp !== "number" || claims.exp <= now) return null;
  if (typeof claims.iat !== "number" || claims.iat > now + 60) return null;
  if (claims.email_verified !== true || typeof claims.email !== "string" || typeof claims.sub !== "string") return null;
  if (Array.isArray(aud) && claims.azp !== clientId) return null;
  return { email: claims.email, sub: claims.sub };
}

async function adminPage(request: Request, env: Env): Promise<Response> {
  const session = await readSession(request, env);
  if (!session) return new Response(null, { status: 302, headers: { Location: new URL("/", env.AUTH_BASE_URL).toString(), "Cache-Control": "no-store" } });
  const projects = await env.DB.prepare(
    "SELECT slug, name, public_url, repository_url, status_note FROM projects ORDER BY name"
  ).all<{slug:string;name:string;public_url:string|null;repository_url:string|null;status_note:string}>();
  const rows = (projects.results || []).map(p => {
    const publicHref = safeHttpsUrl(p.public_url);
    const repositoryHref = safeHttpsUrl(p.repository_url);
    return `<tr><td>${escapeHtml(p.name)}</td><td>${publicHref ? `<a href="${escapeHtml(publicHref)}" rel="noopener noreferrer" target="_blank">${escapeHtml(p.public_url || "")}</a>` : "تأیید نشده"}</td><td>${repositoryHref ? `<a href="${escapeHtml(repositoryHref)}" rel="noopener noreferrer" target="_blank">مخزن</a>` : "ثبت نشده"}</td><td>${escapeHtml(p.status_note)}</td></tr>`;
  }).join("");
  const sessionToken = readCookie(request, SESSION_COOKIE);
  if (!sessionToken) return html("نشست معتبر نیست.", 401);
  const csrfToken = randomToken(32);
  await env.DB.prepare("UPDATE admin_sessions SET csrf_hash = ? WHERE token_hash = ? AND revoked_at IS NULL")
    .bind(await sha256Hex(csrfToken), await sha256Hex(sessionToken)).run();
  const body = `<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>مرکز مدیریت پروژه‌ها</title><style>body{font-family:system-ui;background:#f5f7fb;color:#172033;margin:0;padding:28px}main{max-width:1100px;margin:auto;background:white;padding:24px;border-radius:18px;box-shadow:0 8px 32px #14213d12}h1{margin-top:0}table{width:100%;border-collapse:collapse}th,td{text-align:right;padding:12px;border-bottom:1px solid #e6eaf0}th{background:#f8fafc}a{color:#1457a6}small{color:#64748b}.top{display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap}button{border:0;border-radius:9px;padding:10px 16px;background:#172033;color:white;cursor:pointer}</style><main><div class="top"><div><h1>مرکز مدیریت پروژه‌ها</h1><p>حساب مدیر: <b>${escapeHtml(session.email)}</b> · نقش: ${escapeHtml(session.role)}</p></div><form method="post" action="/logout"><input type="hidden" name="csrf" value="${csrfToken}"><button type="submit">خروج امن</button></form></div><h2>فهرست پروژه‌ها</h2><p><small>وضعیت استقرار و سلامت سرویس‌ها در این جدول هنوز به‌صورت زنده پایش نمی‌شود.</small></p><table><thead><tr><th>پروژه</th><th>نشانی عمومی</th><th>مخزن</th><th>یادداشت وضعیت</th></tr></thead><tbody>${rows}</tbody></table></main></html>`;
  return new Response(body, { headers: securityHeaders("text/html; charset=utf-8") });
}

async function readSession(request: Request, env: Env): Promise<SessionRow|null> {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const row = await env.DB.prepare(
    `SELECT s.email, u.role, s.csrf_hash, s.expires_at
     FROM admin_sessions s
     INNER JOIN admin_users u ON lower(u.email) = lower(s.email)
     WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ? AND u.active = 1`
  ).bind(await sha256Hex(token), Math.floor(Date.now() / 1000)).first<SessionRow>();
  return row || null;
}

async function logout(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (origin !== new URL(env.AUTH_BASE_URL).origin) return html("درخواست خروج معتبر نیست.", 403);
  const token = readCookie(request, SESSION_COOKIE);
  if (!token) return new Response(null, { status: 303, headers: { Location: "/" } });
  const form = await request.formData();
  const csrf = String(form.get("csrf") || "");
  const tokenHash = await sha256Hex(token);
  const row = await env.DB.prepare("SELECT email, csrf_hash FROM admin_sessions WHERE token_hash = ? AND revoked_at IS NULL")
    .bind(tokenHash).first<{email:string;csrf_hash:string}>();
  if (!row || !csrf || await sha256Hex(csrf) !== row.csrf_hash) return html("اعتبارسنجی درخواست خروج ناموفق بود.", 403);
  await env.DB.prepare("UPDATE admin_sessions SET revoked_at = ? WHERE token_hash = ?")
    .bind(Math.floor(Date.now() / 1000), tokenHash).run();
  await audit(env, row.email, "logout", "user_initiated");
  return new Response(null, { status: 303, headers: {
    Location: "/",
    "Set-Cookie": `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`,
    "Cache-Control": "no-store",
  }});
}

async function audit(env: Env, actor: string, action: string, detail: string): Promise<void> {
  await env.DB.prepare("INSERT INTO audit_events (actor, action, detail, created_at) VALUES (?, ?, ?, ?)")
    .bind(actor, action, detail, Math.floor(Date.now() / 1000)).run();
}

function loginPage(): Response {
  const body = `<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ورود مدیر</title><style>body{font-family:system-ui;background:linear-gradient(135deg,#edf2fa,#f8fafc);min-height:100vh;display:grid;place-items:center;margin:0;color:#182235}.card{background:white;padding:32px;border-radius:20px;max-width:390px;width:calc(100% - 48px);box-shadow:0 12px 44px #17203318;text-align:center}.mark{font-size:38px}a{display:block;text-decoration:none;padding:13px;margin-top:14px;border-radius:10px;font-weight:650}.google{background:#172033;color:white}.chatgpt{background:#eef1f5;color:#526071;pointer-events:none;opacity:.65}.muted{font-size:13px;color:#68758a;line-height:1.8}</style><main class="card"><div class="mark">🔐</div><h1>مرکز مدیریت پروژه‌ها</h1><p class="muted">برای ورود، از حساب مدیر مجاز استفاده کنید.</p><a class="google" href="/login/google">ادامه با حساب Google</a><a class="chatgpt" aria-disabled="true" href="/login/chatgpt">ورود با ChatGPT · فعلاً غیرفعال</a><p class="muted">ورود موفق به‌تنهایی دسترسی مدیر ایجاد نمی‌کند؛ حساب باید از قبل مجاز شده باشد.</p></main></html>`;
  return new Response(body, { headers: securityHeaders("text/html; charset=utf-8") });
}

function safeReturnPath(value: string|null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/admin";
  return value;
}
function safeHttpsUrl(value: string|null): string|null {
  if (!value) return null;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch { return null; }
}
function readCookie(request: Request, name: string): string|null {
  const cookie = request.headers.get("Cookie") || "";
  for (const part of cookie.split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return value.join("=") || null;
  }
  return null;
}
function randomToken(bytes: number): string {
  const data = crypto.getRandomValues(new Uint8Array(bytes));
  return base64Url(data);
}
function base64Url(data: Uint8Array): string {
  let binary = "";
  for (const byte of data) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function decodeBase64Url(value: string): string {
  return new TextDecoder().decode(decodeBase64UrlBytes(value));
}
function decodeBase64UrlBytes(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}
async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}
async function sha256Base64Url(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return base64Url(new Uint8Array(digest));
}
function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[char] || char));
}
function securityHeaders(contentType: string): Headers {
  return new Headers({
    "Content-Type": contentType,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  });
}
function html(message: string, status = 200): Response {
  return new Response(`<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>مرکز ورود</title><body style="font-family:system-ui;padding:2rem;max-width:680px;margin:auto"><h2>${escapeHtml(message)}</h2><p><a href="/">بازگشت به صفحه ورود</a></p></body></html>`, {
    status, headers: securityHeaders("text/html; charset=utf-8"),
  });
}
function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status, headers: securityHeaders("application/json; charset=utf-8") });
}

