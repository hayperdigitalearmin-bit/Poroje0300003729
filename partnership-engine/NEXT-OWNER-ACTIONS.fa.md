# اقدام‌های لازم از مالک برای تکمیل سامانه — 2026-12-26

این سند فقط مواردی را فهرست می‌کند که به حساب یا تأیید مالک نیاز دارند. هیچ رمز، Client Secret یا توکن را در GitHub، این سند یا چت قرار ندهید.

## 1) Google OAuth برای ورود مدیر
1. یک دامنه HTTPS نهایی برای مرکز ورود انتخاب/تأیید کنید (مثلاً زیر دامنه اختصاصی روی Cloudflare؛ تا تعیین و اتصال دامنه، آدرس callback نهایی نیست).
2. در Google Cloud Console یک OAuth Client از نوع Web application بسازید.
3. پس از تعیین دامنه، دقیقاً این callback را ثبت کنید: `https://<AUTH_DOMAIN>/auth/google/callback`.
4. `GOOGLE_CLIENT_ID` و `GOOGLE_CLIENT_SECRET` را فقط در Cloudflare Worker Secrets قرار دهید؛ هرگز در چت یا مخزن قرار ندهید.
5. `SESSION_SECRET` تصادفی و قوی را نیز فقط به‌صورت Worker Secret ذخیره کنید.
6. ایمیل دقیق حساب Google که باید نقش `owner` داشته باشد را برای ثبت در allowlist اعلام کنید. ایمیل حدس زده یا از پروفایل استخراج نمی‌شود.

## 2) Cloudflare
- باید Worker و D1 binding با نام `DB` در محیط درست تنظیم شوند.
- `AUTH_BASE_URL` باید دقیقاً با origin دامنه HTTPS نهایی یکسان باشد.
- برای دیتابیس موجود، migration شماره 0002 را فقط پس از تهیه backup و تأیید نام/محیط DB اجرا کنید:
  `auth-center/migrations/0002-oauth-browser-binding.sql`.
- migration را روی دیتابیس اشتباه یا Production بدون backup اجرا نکنید.

## 3) DocuSign
- افزونه DocuSign قبلاً برای این کار پیشنهاد شده و هنوز اتصالش از سمت کاربر لازم است.
- از کارت پیشنهاد قبلی یا فهرست افزونه‌ها آن را متصل کنید.
- پس از اتصال، ابتدا فقط قالب قرارداد و وضعیت envelopeها را بررسی می‌کنیم؛ ارسال و امضا همچنان نیازمند تأیید موردی نسخه نهایی است.

## 4) HubSpot
- دسترسی خواندن/نوشتن CONTACT، COMPANY و DEAL بررسی شده است.
- هیچ رکورد یا pipeline جدیدی در این مرحله ساخته نشده است.
- برای هر ایجاد/ویرایش CRM، پیش از نوشتن جدول تغییرات دقیق برای تأیید ارائه می‌شود.

## 5) وضعیت امنیتی فعلی
- اصلاح Login CSRF با اتصال OAuth transaction به کوکی تصادفی HttpOnly/Secure/SameSite=Lax در کد ثبت شده است.
- schema تازه شامل `browser_binding_hash` است.
- برای D1 موجود migration آماده شده، اما هنوز اجرا نشده است.
- اجرای GitHub Actions برای TypeScript Check در حال اجرا/انتظار نتیجه است؛ تا مشاهده نتیجه سبز، کد تأییدشده تلقی نمی‌شود.
- Worker منتشر نشده و Google OAuth credentials/دامنه هنوز تنظیم نشده‌اند.

## اطلاعاتی که باید از مالک دریافت شود
- ایمیل دقیق Google برای نقش owner.
- دامنه HTTPS نهایی مرکز ورود.
- تأیید اینکه کدام D1 database محیط هدف است (پس از ارائه شناسه/نام از پنل Cloudflare؛ Secret یا توکن لازم نیست).
