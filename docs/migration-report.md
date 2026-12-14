# گزارش مهاجرت معماری — از Harness مهندسی نرم‌افزار به Universal Project Harness

**تاریخ:** 2026-12-13
**فاز:** 0.5 — Architecture Migration
**وضعیت:** تحویل‌شده — منتظر تأیید. هیچ فایل پیاده‌سازی تغییر نکرد.
**مرجع:** \`PROJECT_SPEC.md\` نسخهٔ 2.0 (۲۳۹۲ خط) · \`docs/research-report.md\` · \`docs/decisions/ADR-0001\`

---

## ۱. خلاصهٔ اجرایی

spec از ۱۲۷۸ به ۲۳۹۲ خط رسیده و دامنه از «مهندسی نرم‌افزار» به «هر نوع پروژه» گسترش یافته. بیشتر تحقیق فاز ۰ معتبر می‌ماند، چون دربارهٔ **موتور OpenCode** بود نه دربارهٔ دامنهٔ پروژه. اما سه تصمیم معماری این جلسه با اندازه‌گیری رد شدند و سه محدودیت تازه پیدا شد که مستقیماً شکل معماری را تعیین می‌کنند.

**سه تصمیم باطل‌شده:**

| # | تصمیم قبلی | یافتهٔ این جلسه |
|---|---|---|
| C3 | delegation ناهمگام است؛ باید نوبت را رها کرد | **غلط.** \`opencode run\` گزارش subagent را در همان نوبت برمی‌گرداند |
| A5 | probe درستی برای command ها \`api get /api/command\` است | **غلط.** آن endpoint دستورهای پروژه را نشان نمی‌دهد؛ فراخوانی با \`/\` نشان می‌دهد |
| — | فایل‌های \`instructions\` همیشه هزینه دارند | **ناقص.** فایل زیر \`~/.claude\` هزینهٔ صفر دارد چون از قبل بارگذاری شده |

**سه محدودیت تازه:**

1. **عمق subagent یک است.** \`Orchestrator → Planner → Builder\` ممکن نیست. زنجیرهٔ سطح ۳ باید **مسطح** باشد: Orchestrator خودش هر متخصص را صدا بزند.
2. **سیاست پروژه همیشه بعد از گلوبال می‌آید و آخرین تطابق برنده است.** ‏یک `allow` دیرهنگام در پروژه، هر `deny` قبلی را باطل می‌کند — ضعف واقعی، ولی با مکانیزمی غیر از آن‌چه اول نوشته شده بود. اندازه‌گیری ۲۰۲۶-۱۲-۱۴: آرایهٔ پروژه **جمع** می‌شود، حذف نمی‌کند (۳ قاعدهٔ گلوبال + ۱ قاعدهٔ پروژه → ۱۱ قاعدهٔ resolve‌شده).
3. **بار پایه ۴۴٬۸۹۰ توکن است و ~۲۱٬۰۰۰ آن فقط از فهرست skill ها می‌آید.** با ۸ دستهٔ پروژه و ۸ agent، طراحی همیشه‌فعال کشنده است.

---

## ۲. چه چیزی معتبر مانده — قابل استفادهٔ مجدد

### ۲.۱ حقایق محیطی (بدون تغییر)

| یافته | وضعیت | چرا هنوز معتبر است |
|---|---|---|
| موتور هدف Rune \`0.0.0-dev-1428\` | ✅ | دربارهٔ runtime است، نه دامنه |
| \`--version\` گمراه‌کننده؛ مرجع \`api get /api/info\` | ✅ | تأییدشده در همین جلسه |
| \`cost: 0\` برای همهٔ provider ها → معیار توکن | ✅ | spec §14.4 هنوز هزینه می‌خواهد؛ باید با توکن سنجیده شود |
| \`request.body\` به مدل فرستاده نمی‌شود | ✅ | محدودیت موتور |
| \`external_directory\` پیش‌فرض allow | ✅ | ریسک امنیتی، مستقل از دامنه |
| shell block در command از permission عبور می‌کند | ✅ | ریسک امنیتی |
| LSP در V2 تأییدنشده | ✅ | مستنداتش بنر V1 دارد |
| ۹ ابزار گلوبال غایب (tsc, pytest, ruff, phpstan…) | ✅ | برای ماژول مهندسی نرم‌افزار همچنان بحرانی |

### ۲.۲ تصمیم‌های معتبر (D1–D7)

| # | تصمیم | وضعیت |
|---|---|---|
| D1 | موتور Rune پین‌شده | ✅ معتبر |
| D2 | CLI \`2.5.1\` دست‌نخورده | ✅ معتبر |
| D3 | توسعه فقط \`--project\` | ✅ معتبر — و **حیاتی‌تر از قبل** (بند ۸.۲) |
| D4 | ریشه: \`~/Opencode Projects/Universal Harness\` | ✅ معتبر |
| D5 | \`update: "disable"\` | ✅ معتبر |
| D6 | کلیدها در \`{file:}\` | ✅ معتبر |
| D7 | اصلاحات معماری ADR-0001 | ⚠️ دو موردش تغییر می‌کند |

### ۲.۳ اصلاحات ADR-0001 — کدام می‌ماند

| # | اصلاح | وضعیت جدید |
|---|---|---|
| C1 | \`workflows/\` → \`commands/\` | ✅ معتبر، ولی **گسترده‌تر**: command ها حالا ورودی هر ۸ دسته‌اند |
| C2 | \`scripts/*.sh\` → \`.ts\` | ✅ معتبر |
| C3 | delegation ناهمگام | ❌ **باطل** — بند ۳.۱ |
| C4 | \`module.json\` declarative | ✅ معتبر، ولی مسیر عوض می‌شود (بند ۶) |
| C5 | \`install.ts\` سه‌حالته | ✅ معتبر |
| C6 | routing با \`{env:VAR}\` | ✅ معتبر |
| C7 | skill تکراری نساز | ✅ معتبر، ولی دامنهٔ skill ها عوض می‌شود |

### ۲.۴ کارهای قابل حفظ

- \`PROJECT_SPEC.md\` — دست‌نخورده
- \`docs/research-report.md\` (۵۱۳ خط) — ۹۰٪ معتبر
- \`docs/decisions/ADR-0001\` — معتبر با اصلاحیهٔ C3
- \`probes/step-1.0/\` (~۳۰ فایل) — **گنجینهٔ واقعی**: ۹ پیکربندی آزمون‌شدهٔ permission
- حافظهٔ پروژه در \`memory/projects/universal-harness/\`

⚠️ پوشهٔ \`probes/\` هنوز commit نشده و در \`git status\` به‌صورت \`?? probes/\` است. پیشنهاد: commit شود، چون شاهدهای امنیتی این گزارش از آن آمده.

---

## ۳. چه چیزی باید تغییر کند

### ۳.۱ اصلاح C3 — delegation همگام است

آزمون زنجیره (Orchestrator → subagent) نتیجه داد:

\`\`\`
tool_use events: 1 ['subagent']
event types: step_start 3, step_finish 3, background_wait 1
final text: SUB-REPLIED-7f2
\`\`\`

هر سه step در **همان اجرا** تمام شدند. رویداد \`background_wait\` نشان می‌دهد موتور منتظر ماند. یعنی:

| فرض قبلی | واقعیت |
|---|---|
| «پس از dispatch نوبت را رها کن» | \`opencode run\` منتظر می‌ماند و گزارش را برمی‌گرداند |
| نیاز به الگوی wait-for-report | الگوی ساده‌تر: dispatch → دریافت → ادامه |

⚠️ این در \`opencode run\` (headless) تأیید شده. رفتار TUI تعاملی اندازه‌گیری نشده و ممکن است متفاوت باشد. اما اتصال \`run\` برای آزمون‌ها و workflow ها کافی است.

**پیامد برای spec §11:** پروتکل handoff ساده‌تر می‌شود. لازم نیست state machine ناهمگام بسازیم. فقط باید خروجی subagent را ساختاریافته بخواهیم.

### ۳.۲ اصلاح C7 — دامنهٔ skill ها عوض شد

قبلاً: «۵ از ۶ skill مهندسی نرم‌افزار از قبل هست، پس فقط ۲ بسازیم.»

حالا با ۸ دستهٔ پروژه، skill های تازه لازم‌اند — ولی نه آن‌هایی که spec فکر می‌کند:

| skill خواسته‌شده | از قبل موجود؟ |
|---|---|
| code-review | ✅ \`requesting-code-review\` |
| debugging | ✅ \`systematic-debugging\` |
| testing | ✅ \`test-driven-development\` |
| performance | ✅ \`simplify-code\` |
| **project intake** | ❌ باید ساخته شود |
| **classification** | ❌ باید ساخته شود |
| **blueprint** | ❌ باید ساخته شود |
| **project state** | ❌ باید ساخته شود |
| **stack detection** | ❌ باید ساخته شود |

یعنی تمرکز از «skill مهندسی نرم‌افزار» به «skill چرخهٔ عمر پروژه» منتقل می‌شود. این تغییر درست است و با spec §4 هم‌خوان.

### ۳.۳ اصلاح A5 — probe درست برای command

آزمون:

\`\`\`
/api/command  → 43 commands, هیچ‌کدام از دستورهای پروژه نبود
/plural-cmd hello  → PLURAL-OK for hello   ← کار کرد
/singular-cmd hello → SINGULAR-OK for hello ← کار کرد
\`\`\`

**نتیجهٔ دوگانه:**

1. \`api get /api/command\` probe معتبری برای کشف command پروژه نیست. باید با فراخوانی \`/\` آزمود.
2. هم \`commands/\` (جمع) و هم \`command/\` (مفرد) کشف می‌شوند. پس شکل legacy هم کار می‌کند.

### ۳.۴ اصلاح نقش agent ها

spec §9.2 هشت نقش می‌خواهد. لیست قبلی شش‌تایی بود. تغییر:

| نقش | تغییر |
|---|---|
| Orchestrator | ✅ می‌ماند، حالا مسئول classification و discovery هم هست |
| Planner | ✅ می‌ماند |
| **Researcher** | 🆕 تازه — برای دستهٔ Research و Business |
| Builder | ✅ می‌ماند |
| **Teacher** | 🆕 تازه — برای دستهٔ Learning |
| Reviewer | ✅ می‌ماند |
| Tester | ✅ می‌ماند |
| Optimizer | ✅ می‌ماند |

⚠️ اما ۸ agent یعنی ۸ بار تکرار سیاست زبان در \`system\` هر کدام. با بار پایهٔ ۴۴٬۸۹۰ این هزینه واقعی است. راه‌حل در بند ۶.

---

## ۴. فرض‌های منسوخ

| # | فرض منسوخ | چرا منسوخ شد |
|---|---|---|
| 1 | «Harness یک چیز مهندسی نرم‌افزار است» | spec §1.1 صریح می‌گوید محدود به نرم‌افزار نیست |
| 2 | 「Core فقط stack detection و quality است» | Core حالا intake, classification, discovery, blueprint, state هم دارد |
| 3 | 「ماژول = زبان برنامه‌نویسی» | ماژول حالا **دستهٔ پروژه** است؛ زبان زیرمجموعهٔ مهندسی نرم‌افزار شد |
| 4 | 「\`modules/rust/\` در ریشهٔ modules» | spec §20 می‌گوید \`modules/software-engineering/rust/\` |
| 5 | 「\`scripts/detect-stack.ts\` تنها اسکریپت لازم است» | حالا حداقل ۵ اسکریپت لازم است (بند ۵) |
| 6 | 「پروژه فقط یک نوع workflow دارد» | سه سطح + هشت دسته = ماتریس، نه خط |
| 7 | 「حافظهٔ پروژه = فایل STATE.md» | spec §12 یک رکورد ساختاریافته با ۱۷ فیلد می‌خواهد |
| 8 | 「برنامهٔ ۸ گامی فاز ۱» | فاز ۱ باید بازنویسی شود (بند ۷) |
| 9 | 「\`instructions\` همیشه هزینه دارد» | فایل زیر \`~/.claude\` هزینهٔ صفر دارد — بند ۸.۴ |

---

## ۵. مؤلفه‌های تازهٔ لازم

### ۵.۱ نگاشت صادقانه: Core در OpenCode چه شکلی است؟

این مهم‌ترین بخش این گزارش است. spec یک «Universal Core» با ۱۲ مسئولیت می‌خواهد. اما OpenCode فقط ۵ نقطهٔ گسترش دارد: **agents, commands, skills, permissions, plugins/MCP**. هیچ primitive به نام module، workflow، blueprint-engine یا state-store وجود ندارد.

پس Core باید به این شکل واقعی شود:

| مفهوم spec | تحقق واقعی در OpenCode | نوع |
|---|---|---|
| Universal Core | یک agent \`primary\` به نام \`harness\` + system prompt آن | agent |
| Project intake | command \`/project\` + prompt orchestrator | command |
| Classification | درون prompt orchestrator (تصمیم، نه موتور) | prompt |
| Adaptive Discovery | درون prompt orchestrator | prompt |
| Blueprint Generator | command \`/blueprint\` + \`templates/blueprint.md\` + اسکریپت نویسنده | command + script |
| Project State | فایل‌های \`.harness/projects/<slug>/\` + skill \`project-state\` | فایل + skill |
| Task Management | فیلدهای \`tasks[]\` در \`state.json\` | داده |
| Orchestration / Routing L1-L3 | تصمیم خود orchestrator + fan-out مسطح | prompt |
| Handoff Protocol | خروجی متنی struktur‌یافتهٔ subagent | قالب |
| Verification Policy | skill \`quality-gate\` + اسکریپت‌های ماژول | skill + script |
| Cost Optimization | \`core/routing.json\` + بودجهٔ توکن در prompt | config + prompt |
| Security Policy | آرایهٔ \`permissions\` در **هر دو** scope | config |

**نتیجه:** حدود نیمی از «Core» کد نیست، prompt است. این نه ضعف است نه تقلب — ساده‌ترین راه قابل اتکا است و spec §26 بند ۵ دقیقاً همین را می‌خواهد: «فرض نکن همهٔ اجزا باید agent یا script جدا باشند. ساده‌ترین راه قابل اتکا را انتخاب کن.»

### ۵.۲ اجزای تازه

| # | مؤلفه | چرا لازم است | تأییدش |
|---|---|---|---|
| N1 | skill \`project-intake\` | تشخیص دسته از زبان طبیعی | prompt + آزمون روی ۶ سناریوی spec §24 |
| N2 | skill \`discovery\` | پرسش تطبیقی، یک‌به‌یک | آزمون: تعداد پرسش تا کافی شدن |
| N3 | skill \`blueprint\` | تولید ۱۶ فیلد spec §6 | وجود ۱۶ فیلد در خروجی |
| N4 | skill \`project-state\` | خواندن/نوشتن \`.harness/projects/\` | فایل واقعی روی دیسک |
| N5 | \`templates/blueprint.md\` | قالب ثابت تا خروجی تکرارپذیر باشد | بازبینی انسانی |
| N6 | \`scripts/state.ts\` | init / read / update / list پروژه | خروجی JSON معتبر |
| N7 | \`scripts/permissions-audit.ts\` | **مهم**: تشخیص تضعیف سیاست با قاعدهٔ دیرهنگام (نه حذف) | باید روی یک کانفیگ دستکاری‌شده fail بدهد |
| N8 | command های دسته‌ای | \`/learn\`, \`/research\`, \`/business\`, \`/write\`, \`/analyze\`, \`/plan\` | فراخوانی \`/\` کار کند |
| N9 | \`AGENTS.md\` با بودجهٔ توکن | سیاست زبان + کنوانسیون | شمارش توکن قبل/بعد |
| N10 | \`core/routing.json\` | نگاشت سطح کار به مدل، بدون هاردکد | جایگزینی \`{env:}\` کار کند |

### ۵.۳ چرا N7 (permissions-audit) حیاتی است

**اصلاح ۲۰۲۶-۱۲-۱۴ — این بخش با اندازه‌گیری رد شد.** کد آمده در این بند (سه قاعدهٔ گلوبال + یک `edit: allow` پروژه) اصلاً ۴ قاعده تولید نمی‌کرد. آزمون تازه در `probes/step-1.1/README.md` و با XDG جدا انجام شد:

```
GLOBAL:  *:allow, edit:*:deny, skill:*:deny
PROJECT: edit:*:allow                      (فقط همین یک قاعده)
RESOLVED: 11 قاعده  ← هر سه قاعدهٔ گلوبال سر جایشان
```

یعنی آرایهٔ پروژه **جمع** می‌شود، حذف نمی‌کند. ضعف واقعی سر جای خودش هست، ولی مکانیزمش این است:

```
GLOBAL:  *:allow, skill:*:deny
PROJECT: *:allow                          (یک allow ساده، بعد از deny گلوبال)
RESOLVED: skill:any-random-skill → allow  ← deny گلوبال باطل شد
```

پروژه قاعده را پاک نکرد؛ یک `allow` نوشت که **بعد** از آن آمد و چون آخرین تطابق برنده است، هر `deny` قبلی را باطل کرد. spec §21.2 هنوز نقض می‌شود، ولی علتش ترتیب است، نه حذف.

**BLE:** دو کار، و دومی الان هست:
1. سیاست کامل و به ترتیب درست در هر scope نوشته شود — که `opencode.jsonc` همین کار را می‌کند.
2. یک **check** که **اثر نهایی** را بسنجد، نه وجود قاعده را: `scripts/permissions-audit.ts` روی ۱۱ مسیر نمونه اثر resolve‌شده را می‌خواهد. نسخهٔ اول این فایل الگوها را با هم مقایسه می‌کرد و `read *.env` را با خودش تطبیق می‌داد؛ تصادفاً سبز بود. حالا اگر قاعده‌ای را جابه‌جا کنی، قرمز می‌شود (آزمون جهش در همان probe).

---

## ۶. ساختار پروژهٔ به‌روزشده

\`\`\`
Universal Harness/
├── PROJECT_SPEC.md                    (دست‌نخورده)
├── AGENTS.md                          ← سیاست زبان + کنوانسیون + بودجه (≤ ۹۰ خط)
├── README.md
├── CHANGELOG.md
├── opencode.jsonc                     ← کانفیگ پروژه (تأییدشده که jsonc کار می‌کند)
│
├── .opencode/
│   ├── agents/
│   │   ├── harness.md                 mode: primary   ← Orchestrator + Intake + Discovery
│   │   ├── planner.md                 mode: subagent
│   │   ├── researcher.md              mode: subagent
│   │   ├── builder.md                 mode: subagent
│   │   ├── teacher.md                 mode: subagent
│   │   ├── reviewer.md                mode: subagent + read-only
│   │   ├── tester.md                  mode: subagent
│   │   └── optimizer.md               mode: subagent
│   ├── commands/
│   │   ├── project.md                 /project  ← ورودی عمومی
│   │   ├── blueprint.md               /blueprint
│   │   ├── continue.md                /continue ← از سرگیری پروژه
│   │   ├── learn.md                   /learn
│   │   ├── research.md                /research
│   │   ├── business.md                /business
│   │   ├── write.md                   /write
│   │   ├── analyze.md                 /analyze
│   │   └── close.md                   /close    ← دکمهٔ فرار (بستن/توقف)
│   └── skills/
│       ├── project-intake/SKILL.md
│       ├── discovery/SKILL.md
│       ├── blueprint/SKILL.md
│       ├── project-state/SKILL.md
│       ├── stack-detection/SKILL.md
│       └── quality-gate/SKILL.md
│
├── modules/
│   ├── software-engineering/
│   │   ├── module.json                detect/build/test/format/lint/security
│   │   ├── rust/module.json
│   │   ├── typescript/module.json
│   │   ├── python/module.json
│   │   └── php/module.json
│   ├── learning/module.json
│   ├── research/module.json
│   ├── business/module.json
│   ├── data-analysis/module.json
│   ├── writing/module.json
│   └── shared/standards.md
│
├── core/
│   ├── routing.json                   ← سطح ۱/۲/۳ → مدل (با {env:})
│   ├── budget.json                    ← سقف توکن هر سطح کار
│   └── README.md                      ← توضیح اینکه Core عمدتاً prompt است
│
├── scripts/
│   ├── state.ts                       init|read|update|list
│   ├── detect-stack.ts
│   ├── quality.ts
│   ├── permissions-audit.ts           ← N7
│   └── install.ts                     --dry-run|--project|--global
│
├── templates/
│   ├── blueprint.md
│   ├── handoff.md
│   └── state.schema.json
│
├── probes/                            ← حفظ شود (شاهدهای امنیتی)
├── benchmarks/
│   ├── scenarios/                     ۶ سناریوی spec §24
│   └── results/
│
└── docs/
    ├── research-report.md
    ├── migration-report.md            ← همین فایل
    └── decisions/
        ├── ADR-0001-architecture-corrections.md
        └── ADR-0002-universal-pivot.md
\`\`\`

**تفاوت‌های کلیدی با spec §20:**

| spec §20 | این طرح | دلیل |
|---|---|---|
| \`workflows/simple\|medium\|complex\` | حذف | primitive وجود ندارد → \`core/routing.json\` + prompt |
| \`core/\` با ۱۱ پوشه | ۳ فایل | Core کد نیست؛ پوشهٔ خالی برای ۱۱ مفهوم = توهم ساختار |
| \`agents/\` در ریشه | \`.opencode/agents/\` فقط | OpenCode فقط آنجا را کشف می‌کند |
| \`modules/<دسته>\` + \`rust/\` هم‌سطح | \`software-engineering/rust/\` تودرتو | زبان زیرمجموعهٔ مهندسی نرم‌افزار است |
| \`.opencode/opencode.json\` | \`opencode.jsonc\` در ریشه | تأییدشده که هر دو کار می‌کنند؛ ریشه مطمئن‌تر |
| — | \`scripts/permissions-audit.ts\` | N7: نقص واقعی امنیتی |

---

## ۷. نقشهٔ راه به‌روزشده

فاز ۰ تمام است. فاز ۰.۵ (همین گزارش) فاز تازه‌ای است که spec نداشت اما لازم بود.

| فاز | عنوان | محتوا | معیار پذیرش |
|---|---|---|---|
| 0 | ✅ Discovery | research-report | — |
| **0.5** | **Migration** | همین گزارش + ADR-0002 | تأیید کاربر |
| 1 | Universal Foundation | ساختار + AGENTS.md + \`opencode.jsonc\` + یک agent آزمایشی + بودجهٔ توکن | \`debug agents\` + \`debug config\` + عدد توکن |
| 2 | Intake & Discovery | ۲ skill + command \`/project\` | ۶ سناریوی spec §24 دسته‌بندی شوند |
| 3 | Blueprint & State | \`scripts/state.ts\` + skill + template | پروژه بسازد و در session بعد از سر بگیرد |
| 4 | Orchestration | ۸ agent + routing + handoff | زنجیرهٔ مسطح کار کند |
| 5 | Software Eng Module | ۴ زبان + quality engine | روی پروژهٔ واقعی Rust/TS/PHP/Python |
| 6 | Universal Modules | learning, research, business, writing, data | هر کدام یک چرخهٔ کامل |
| 7 | Optimization | بودجه، lazy loading، routing | بهبود اندازه‌گیری‌شده |
| 8 | Benchmark & Hardening | baseline/lite/full + امنیت | جدول واقعی، نه تخمین |
| 9 | Global Release | \`install.ts\` | نصب بی‌آسیب |

### فاز ۱ بازنویسی‌شده (۹ گام)

| گام | کار | تأیید |
|---|---|---|
| 1.0 | \`opencode.jsonc\` پروژه با \`permissions\` + \`agents\` بومی | \`debug config\` فایل ما را بیاورد |
| 1.1 | \`AGENTS.md\` کوتاه (≤۹۰ خط) | شمارش توکن: افزایش < ۱۵۰۰ |
| 1.2 | agent \`harness\` تنهای آزمایشی | \`debug agents\` → \`mode: primary\` + پاسخ فارسی |
| 1.3 | **\`scripts/permissions-audit.ts\`** | روی کانفیگ دستکاری‌شده fail بدهد |
| 1.4 | \`core/routing.json\` + \`budget.json\` | \`{env:}\` resolve شود |
| 1.5 | command \`/project\` آزمایشی | با \`/\` اجرا شود |
| 1.6 | skill \`project-intake\` | در فهرست skill دیده شود |
| 1.7 | ۷ agent دیگر | \`debug agents\` هر ۸ را با mode درست |
| 1.8 | سنجش: پایه vs +هارنس | جدول توکن در \`benchmarks/results/\` |

⚠️ گام ۱.۳ قبل از بقیه اجرا می‌شود، نه بعد. اگر audit کار نکند، هر چیز بعدی روی پایهٔ ناامن ساخته می‌شود.

---

## ۸. ریسک‌ها و مسائل سازگاری

### ۸.۱ ریسک‌های تازه (این جلسه)

| # | ریسک | شدت | شاهد | مهار |
|---|---|---|---|---|
| **R14** | پروژه می‌تواند سیاست گلوبال را حذف کند | 🔴 بحرانی | گلوبال \`skill:deny\`+\`edit:deny\` → پروژه \`edit:allow\` → هر دو ناپدید | N7 + نوشتن قواعد در هر دو scope |
| **R15** | عمق subagent = ۱؛ زنجیرهٔ سه‌سطحی ناممکن | 🔴 بحرانی | «Subagent depth limit reached» در آزمون تودرتو | orchestrator مسطح؛ فراخوانی ترتیبی خودش |
| **R16** | ۲۱٬۰۰۰ توکن فقط برای فهرست skill | 🔴 بحرانی | 44,890 با skill vs 23,890 بدون (۳ اندازه‌گیری) | \`skill:*:deny\` + allow باریک (تأییدشده: 24,141) |
| **R17** | deny یک ابزار، سندباکس نیست | 🟠 بالا | \`edit:deny\` دور زده شد با \`shell\`؛ \`read:deny\` با \`cat\` | deny گروهی همهٔ مسیرها؛ reviewer بدون shell |
| **R18** | معناشناسی glob در \`shell\` تأییدنشده | 🟠 بالا | \`git *\` کار کرد، \`git diff*\` رد شد | الگوی پهن؛ آزمون هر الگو قبل از اتکا |
| **R19** | لایهٔ Claude Code پرامپت LifeOS را به هر session تزریق می‌کند | 🟠 بالا | با \`instructions:[]\` مدل M0 را می‌دانست | \`--standalone\` + \`OPENCODE_DISABLE_CLAUDE_CODE*=1\` |
| **R20** | نام agent پروژه، agent گلوبال را بازنویسی می‌کند | 🟡 متوسط | \`.opencode/agents/build.md\` جای \`build\` گلوبال نشست | نام‌های یکتا: \`harness-*\` |

### ۸.۲ چند نکتهٔ حساس روی R14 و R19

**R14** خطرناک‌ترین یافتهٔ این جلسه است. یعنی هر پیکربندی پروژه‌ای که \`permissions\` بنویسد، مسئول بازنویسی کل سیاست است. طراحی ما باید **همیشه** آرایهٔ کامل را بنویسد، نه فقط تفاوت را.

**R19** یعنی Harness در آگاهی خودش کنترل کامل ندارد. اندازه‌گیری:

\`\`\`
سرور پیش‌فرض            : 23,890 توکن ، پاسخ به «آیا پرامپت قانونی داری؟» = YES
--standalone + غیرفعال  : 19,857 توکن ، پاسخ = NO
\`\`\`

اختلاف ~۴٬۰۰۰ توکن = پرامپت LifeOS. برای بنچمارک منصفانه، هر دو حالت باید ثبت شوند. و اگر Harness بخواهد هویت مستقل داشته باشد، به launcher نیاز دارد نه فقط config.

### ۸.۳ ریسک‌های منتقل‌شده از فاز ۰ (همچنان باز)

| # | ریسک | وضعیت |
|---|---|---|
| R1 | تداخل کانفیگ گلوبال | باز — حالا شدیدتر (R14) |
| R2 | ۴۵k توکن baseline | باز — عدد دقیق‌تر شد |
| R3 | کلیدهای API plaintext | ✅ حل‌شده (D6) |

### ۸.۴ نکتهٔ فنی: هزینهٔ فایل \`instructions\`

اندازه‌گیری روی همان محتوا در مکان‌های مختلف:

| مکان | بایت | توکن اضافه |
|---|---|---|
| \`/home/.../.claude/LIFEOS/LIFEOS_SYSTEM_PROMPT.md\` | ۴۸٬۲۳۸ | **≈ ۰** |
| همان محتوا در \`/tmp\` | ۴۸٬۲۳۸ | **+۱۱٬۲۴۱** |
| \`~/.claude/.../PRINCIPAL_TELOS.md\` | ۲٬۰۴۳ | ≈ ۰ |
| همان در \`/tmp\` | ۲٬۰۴۳ | +۵۹۲ |

علت: \`~/.claude/CLAUDE.md\` و @-import هایش از قبل توسط لایهٔ سازگاری Claude Code بارگذاری شده‌اند، پس ارجاع دوباره no-op است.

⚠️ **روی این اثر طراحی نکنید.** یک quirk است، نه یک قرارداد. بودجه‌بندی باید بر پایهٔ حالت عادی (~۱ توکن به ازای هر ۴ بایت) باشد.

---

## ۹. شاهدهای اجرایی این جلسه

### ۹.۱ شکل بومی V2 پذیرفته شد

\`\`\`
probe-native | mode= primary | desc= Step 1.0 probe: native V2 keys | sys= yes
  rules: [{"action":"*","resource":"*","effect":"allow"},
          {"action":"read","resource":"secret-probe.txt","effect":"deny"}, ...]

.opencode/agents/md-orch.md  →  mode=primary, sys=yes, پاسخ MD-ORCH-OK
jsonc-probe (از .jsonc)      →  کشف شد
\`\`\`

### ۹.۲ بار پایه (۳ اندازه‌گیری تکراری)

| پیکربندی | توکن ورودی |
|---|---|
| skill مجاز (کانفیگ گلوبال واقعی) | 44,881 · 44,885 · 44,891 |
| \`skill:*:deny\` | 23,888 · 23,892 · 23,892 |
| \`skill:*:deny\` + \`skill harness-*:allow\` | 24,141 |
| \`--standalone\` + claude-code خاموش | 19,857 |
| هزینهٔ هر skill تازه (توضیح ۴۰۰ بایتی) | ~۹۲ توکن |

### ۹.۳ محدودیت‌ها

\`\`\`
عمق ۲:  "Subagent depth limit reached"  → فقط یک سطح
زنجیرهٔ ۱ سطحی: tool_use=1, background_wait=1, پاسخ در همان run
deny read  → با cat دور زده شد
deny read+shell+glob+grep → Bun.file: "Permission denied: read" ✅
deny edit  → با write via shell دور زده شد (فایل ساخته شد)
\`\`\`

### ۹.۴ منابع

- \`PROJECT_SPEC.md\` v2.0 — ۲۳۹۲ خط، خوانده‌شدهٔ کامل
- \`probes/step-1.0/\` — ۹ پیکربندی، ~۳۰ فایل
- ۱۵ صفحهٔ مستندات رسمی + \`https://opencode.ai/config.json\`
- \`opencode debug agents\` / \`debug config\` / \`api get\` / \`run --format json\`

---

## ۱۰. محدودیت‌های این گزارش

- رفتار **TUI تعاملی** اندازه‌گیری نشد؛ همهٔ آزمون‌ها با \`opencode run\` بود.
- معناشناسی دقیق glob در \`shell\` نامشخص ماند (R18).
- \`plugins/\` و MCP بررسی نشد؛ spec §15.4 می‌خواهد ولی فاز ۱ نیست.
- دسته‌بندی ۸گانه **هیچ آزمونی** ندارد؛ فقط طرح است. فاز ۲ آن را می‌سنجد.
- اعداد \`cost\` هنوز صفرند؛ همهٔ معیارها توکن‌بنیان‌اند.

---

## ۱۱. تصمیم‌های باز

1. **\`probes/\` commit شود؟** شاهدهای امنیتی این گزارش از آن است.
2. **ADR-0002 نوشته شود؟** پیشنهاد: بله — ثبت باطل‌شدن C3 و محوریت R14.
3. **شروع فاز ۱ از گام ۱.۰؟** هنوز منتظر دستور.
4. **بررسی \`plugins\` به فاز ۱ اضافه شود؟** پیشنهاد: نه، فاز ۵.

---

## ۱۲. جمع‌بندی در یک جمله

معماری قبلی **باطل نشد**؛ محدود شد. سه اصلاحش لازم است (C3، C7، probe دستورها) و سه محدودیت تازه شکلش را تعیین می‌کند (عمق ۱، merge تخریبی permission، ۲۱k توکن skill). بخش دشوارِ Universal شدن **کد** نیست — **مهار توکن و مسطح نگه‌داشتن زنجیره** است.
