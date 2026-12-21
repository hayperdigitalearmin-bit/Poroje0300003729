# الگوی اتصال پروژه‌های فعلی و آینده به ورود مدیر

## قرارداد اجباری پروژه
- مسیر ورود مدیر: `/admin`
- مسیر callback پروژه: `/auth/callback` (در allowlist مرکز ثبت شود)
- صفحه ناشناس: فقط دکمه «ورود با گوگل» و توضیح عدم دسترسی.
- صفحه مدیر: داشبورد همان پروژه، پس از تأیید نقش.
- تمام APIهای مدیریتی باید در backend مجوز را بررسی کنند.

## متغیرهای محیطی (نمونه نام‌ها؛ مقدارها فقط در Secret Manager)
```env
CENTRAL_AUTH_ISSUER=https://auth.example.invalid
CENTRAL_AUTH_CLIENT_ID=<project-client-id>
CENTRAL_AUTH_CLIENT_SECRET=<server-side-secret>
CENTRAL_AUTH_CALLBACK_URL=https://project.example.invalid/auth/callback
SESSION_SECRET=<generated-random-secret>
```

مقادیر بالا placeholder هستند و نباید عیناً در محیط واقعی استفاده شوند. برای کلاینت عمومی از PKCE و بدون client secret استفاده می‌شود؛ برای برنامه server-side تبادل کد فقط سمت سرور انجام شود.

## چک‌لیست هر پروژه
- [ ] دامنه و HTTPS تأیید شد.
- [ ] پروژه در registry مرکزی ثبت شد.
- [ ] callback دقیق در allowlist ثبت شد.
- [ ] کلاینت و secrets در محیط مناسب تنظیم شدند.
- [ ] `/admin` به سرویس مرکزی متصل شد.
- [ ] backend guard روی تمام مسیرهای مدیریتی فعال شد.
- [ ] نقش‌های owner/admin/operator/viewer اعمال شدند.
- [ ] تست دسترسی ناشناس و کاربر غیرمجاز موفق شد (دسترسی رد شود).
- [ ] تست state/nonce، replay، CSRF و نشست منقضی انجام شد.
- [ ] خروج و ابطال نشست تست شد.
- [ ] لاگ فاقد token و secret است.
- [ ] health check و deployment واقعی تأیید شد.

## سیاست پروژه‌های جدید
هیچ پروژه‌ای نباید به عنوان production-ready تحویل شود مگر آنکه چک‌لیست بالا تکمیل شده باشد. ساخت صفحه نمایشی ورود بدون اتصال OIDC و guard سمت سرور، احراز هویت محسوب نمی‌شود.
