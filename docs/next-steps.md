# قدم‌های بعدی — وضعیت تحویل بین سشن‌ها

> این فایل **حافظهٔ کاری** پروژه است، نه گزارش. سشن تازه از همین‌جا شروع می‌کند.
> آخرین به‌روزرسانی: ۲۰۲۶-۱۲-۱۵ — دروازهٔ `selftest` نصب و اثبات شد؛ درخت تمیز.
> یادگیری کامل گام ۱ در حافظهٔ LifeOS هم ثبت شد:
> `~/.claude/LIFEOS/MEMORY/LEARNING/SYSTEM/2026-12/2026-12-14-opencode-permissions-append-not-replace.md`

## کجا هستیم

```
آخرین کامیت   git log -1 --oneline   (هش را در این فایل ننویس: با هر کامیت کهنه می‌شود)
درخت کاری     تمیز
پوش‌نشده       هست — `git log origin/main..HEAD --oneline` تعدادش را می‌گوید
دروازه         نصب است (core.hooksPath = .githooks) — کلون تازه: bun scripts/install-gate.ts
```

سنجه‌های سبز، همین حالا قابل بازتولید:

```bash
bun scripts/install-gate.ts --check # installed: true، هر دو قلاب اجراپذیر
bun scripts/selftest.ts         # PASS 43/43
bun scripts/permissions-audit.ts # OK 21 resolved rules, all 11 effect probes hold
bun probes/step-1.1/run.ts       # ALL PASS (چهار حالت)
bun probes/step-1.2/run.ts       # ALL PASS 6/6  (دیوار sandbox)
```

## گام ۲ — دروازهٔ `selftest` نصب شد

`selftest` یک فاز کامل بدون قلاب و بدون CI بود: «اگر یادت باشد اجرا کن» گارد نیست. الان `pre-commit` و `pre-push` هر دو `selftest` را اجرا می‌کنند.

```
با selftest شکسته   pre-commit → رد، کامیت ساخته نشد (شاهد: HEAD همان کامیت قبل ماند)
با selftest شکسته   pre-push   → exit 1
با selftest سالم    هر دو     → exit 0
```

`--no-verify` از `pre-commit` رد می‌شود — این طراحی git است، نه باگ. جوابش `pre-push` است: کامیت دور‌زده می‌تواند محلی بماند ولی هرگز بیرون نمی‌رود. پنج چک در `selftest` نصب دروازه را می‌سنجد (`gate: …`)؛ با برداشتن `core.hooksPath` قرمز شد، با نصب دوباره سبز.


## گام ۱.۲ — sandbox وارد مسیر اجرا شد

ادعای گزارش فاز ۲ (§۷.۲) — «یک probe بیست دقیقه در مخزن خصوصی پروژهٔ دیگری گشت» — **بسته شد**. جزئیات و شواهد: `probes/step-1.2/README.md`.

```
sandboxed  = پیش‌فرض است، نه opt-in     (--no-sandbox برای استثنا، و در خروجی می‌گوید)
_           ایجنت واقعی تلاش کرد بیرون بنویسد → لایهٔ مجوز رد کرد → فایل ساخته نشد
```

سه باگی که فقط اجرای واقعی پیدا کرد:

- probe سندباکس‌شده هرگز ایجنت `harness` را اجرا نمی‌کرد (`Agent not found`، که «NOT RUN» گزارش می‌شد).
- فایل‌های `instructions` گلوبال بی‌صدا می‌افتادند، چون `~/.claude/LIFEOS/USER` سیم‌لینک است و bind روی مسیر واقعی می‌رفت.
- **`bun` داخل namespace نبود** (`PATH=/usr/bin:/bin`)، پس ایجنت هفت قدم دنبال runtime گشت و سقف L2 را شکست. دیوار امن بود و workspace بی‌استفاده.

## صف کار — به همین ترتیب

| # | کار | اندازه | چرا این‌جاست |
|---|---|---|---|
| ۱ | `scripts/blueprint.ts` (گام ۳.۰ فاز ۳) | متوسط | `/blueprint` قانونی است، پشتش خالی |
| ۲ | `state.schema.json` → اعتبارسنج واقعی (۳.۲) | کوچک | سند نامعتبر الان رد نمی‌شود |
| ۳ | مجموعهٔ قفل‌شده (گام ۶) | متوسط | `sealed.ts status` → `NOT RUN` |
| ۴ | پاک‌سازی نام پروژه‌های شخصی (گام ۸) | متوسط | برگشت‌ناپذیر |

## تله‌ها — این‌ها را دوباره کشف نکن

- **نسخهٔ موتور یک منبع دارد: `core/engine.json`.** قبلش سه جا سه چیز می‌گفت و `core/budget.json` روی `0.0.0-dev-1428` اندازه‌گیری شده بود که **نصب نیست**. الان `sandbox.ts` و `probe.ts` از manifest می‌خوانند، و سه چک در `selftest` جلوی برگشتنش را می‌گیرد (`engine: no script hardcodes a version`).

- **`workdir` دیگر سوراخ نیست، ولی مرز متنی است نه sandbox.** `opencode.jsonc` هنوز `*Opencode Projects*` و `*../*` را به‌صورت متن می‌گیرد — این خط اول است. خط واقعی `bwrap` است که حالا پیش‌فرض اجرا است.

- **`input` تنها معیار توکن نیست.** یک اجرا ۱۸٬۱۳۰ با ۶٬۷۷۲ کش داد، اجرای دیگر ۳۰٬۱۰۹ بدون کش. پرامپت یکی بود. **فقط `input + cache.read` قابل مقایسه است** — سه اندازه‌گیری اول این پروژه با معیار غلط انجام شد.

- **در namespace، `HOME` عوض می‌شود.** هر فایلی که موتور نسبت به HOME پیدا می‌کند (`~/.claude/CLAUDE.md`) و هر ابزاری که در `PATH` نیست (`~/.bun/bin`) باید صریح bind شود، وگرنه **بی‌صدا** غایب است. هیچ خطایی نمی‌دهد؛ فقط context و ابزار کم می‌شود.

- **`--ro-bind-try` بی‌صدا شکست می‌خورد** اگر پوشهٔ والد در namespace نباشد. و اگر مسیر مبدأ را با `realpathSync` حل کنی، روی مسیری bind می‌شود که config نمی‌خواند (`~/.claude/LIFEOS/USER` سیم‌لینک است).

- **سؤال باز: ۲٬۰۶۰ توکن.** با معیار درست، هاست ۳۰٬۱۰۹ و namespace ۲۸٬۰۴۹ می‌دهد. mount کامل `~/.claude`، `--standalone`، و workspace بیرون مخزن هیچ‌کدام نبستند. سقف روی عدد بزرگ‌تر تنظیم شد؛ خود تفاوت بسته نشده. جزئیات: `probes/step-1.2/README.md`.

- **`selftest` الان دروازه دارد.** `core.hooksPath = .githooks`؛ `pre-commit` و `pre-push` هر دو `selftest` را اجرا می‌کنند. کلون تازه تا `bun scripts/install-gate.ts` را اجرا نکند، چک `gate: git is pointed at the project hooks` قرمز است — که حالت درست است، نه «مشکلی نیست». `--no-verify` از `pre-commit` می‌گذرد ولی `pre-push` جلویش را می‌گیرد.

- **`templates/state.schema.json` یک JSON Schema نیست.** کلیدهایش `$comment, version, fields, isolation` است — نه `properties`، نه `required`.

- **`scripts/blueprint.ts` وجود ندارد** ولی `.opencode/commands/blueprint.md` هست.

- **`core/projects.json` هفت نام پروژهٔ شخصی دارد و مخزن به GitHub عمومی وصل است** — و `origin/main` از قبل همین نام‌ها را دارد. حذف در کامیت بعدی کافی نیست؛ باید دربارهٔ تاریخ تصمیم گرفته شود.

- **مجموعهٔ قفل‌شده:** `~/.secrets/harness/sealed-40.json` هست (۴۰ مورد، **۴۰ تای‌شان `expect` خالی**) ولی `sealed.ts status` → `NOT RUN`.

## سؤال باز

مخزن عمومی است و نام پروژه‌های شخصی از قبل در تاریخ `origin/main` هست (بند ۴ صف). تصمیم دربارهٔ تاریخ با کاربر است.


## قواعدی که در این پروژه لغو نمی‌شوند

- تا کاربر تأیید نکند هیچ فایلی حذف، جابه‌جا یا اضافه نمی‌شود؛ یک گام در هر نوبت.
- `~/.config/opencode/` دست نمی‌خورد.
- ادعای بدون شاهد، ادعای بی‌ارزش است: فایل هست، موتور می‌خواند، probe رفتار را نشان می‌دهد.
- اگر گارد قرمز شد، قرمز گزارش می‌شود؛ برای سبز شدن قاعده‌ای نرم نمی‌شود.
