# مرکز احراز هویت مدیران پروژه‌ها

این پوشه، نسخه اولیه سرویس مرکزی ورود مدیران است.

## قابلیت‌های پیاده‌سازی‌شده در کد
- صفحه ورود فارسی و راست‌چین.
- ورود Google OpenID Connect با Authorization Code + PKCE.
- کنترل state متصل به کوکی تصادفی و HttpOnly مرورگر، nonce، PKCE، امضای RS256 و JWKS گوگل، issuer، audience، زمان انقضا و email_verified.
- allowlist مدیران و نقش‌های owner/admin/operator/viewer.
- نشست تصادفی سمت سرور با کوکی HttpOnly/Secure/SameSite و انقضای ۸ ساعته.
- ابطال نشست هنگام خروج، ثبت رویداد audit و محدودسازی تلاش ورود با D1.
- نمایش فهرست اولیه پروژه‌ها در پنل مدیر.
- مسیر سلامت `/health`.

## محدودیت مهم این نسخه
این نسخه **مرکز ورود مدیر** است، نه هنوز یک OIDC Identity Provider کامل برای ورود یکپارچه تمام دامنه‌های مستقل. برای اتصال واقعی هر پروژه به یک SSO مشترک باید در گام بعد پروتکل authorization-code داخلی و تبادل ticket یک‌بارمصرف یا OIDC Provider کامل، همراه با ثبت client و redirect URI دقیق، تکمیل شود. فعلاً این کد را روی دامنه تولیدی منتشر نکنید.

ورود با ChatGPT غیرفعال است؛ SIWC برای وب‌سایت‌ها به OAuth client رسمی و دسترسی OpenAI نیاز دارد. هیچ API key جایگزین این دسترسی نیست.

## نیازمندی‌های Cloudflare
- Worker runtime.
- D1 database با اجرای `schema.sql`.
- متغیرهای عادی: `AUTH_BASE_URL`.
- Secrets: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SESSION_SECRET`.
- دامنه HTTPS اختصاصی برای مرکز ورود.

## ثبت Google OAuth
در Google Cloud Console یک OAuth Client از نوع Web application بسازید:
- Authorized redirect URI: `https://<AUTH_DOMAIN>/auth/google/callback`
- Authorized JavaScript origins لازم نیست؛ جریان کاملاً server-side است.
- Scopeهای درخواست‌شده: `openid email profile`.
- Client ID و Client Secret را فقط در Cloudflare Worker Secrets وارد کنید.

## آماده‌سازی D1
1. یک D1 database بسازید.
2. فایل `schema.sql` را برای دیتابیس تازه اجرا کنید.
3. اگر دیتابیس قبلاً ساخته شده، ابتدا migration شماره `0002-oauth-browser-binding.sql` را اجرا کنید؛ این migration برای جدول موجود `oauth_transactions` است.
4. پیش از باز کردن عمومی سرویس، مدیر مالک را با ایمیل دقیق حساب گوگل خود به صورت دستی اضافه کنید:

```sql
INSERT INTO admin_users (email, role, active, created_at)
VALUES ('YOUR_GOOGLE_EMAIL', 'owner', 1, unixepoch());
```

جایگزین کردن YOUR_GOOGLE_EMAIL الزامی است. تا قبل از ثبت مدیر، هیچ کاربری حتی پس از ورود گوگل به پنل راه نمی‌یابد.

## تست‌های لازم پیش از انتشار
- کاربر خارج از allowlist باید 403 بگیرد.
- state اشتباه، تکراری یا متعلق به مرورگر دیگر باید رد شود.
- callback اشتباه باید رد شود.
- نشست منقضی یا revoked باید رد شود.
- کوکی باید HttpOnly و Secure باشد.
- لاگ‌ها نباید token، code، secret یا cookie داشته باشند.
- آزمون CSRF خروج و آزمون concurrency/rate limit باید انجام شود.

## وضعیت اجرا
فایل‌های این پوشه کد و schema اولیه هستند. هنوز deploy، Google OAuth Client، D1 binding، secrets، دامنه یا تست runtime انجام نشده است. این سرویس را آماده تولید تلقی نکنید.
