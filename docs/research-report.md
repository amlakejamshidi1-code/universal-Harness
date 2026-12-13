# گزارش تحقیق فنی — Phase 0

**پروژه:** Universal Modular Engineering Harness for OpenCode
**فاز:** 0 — Discovery and Technical Validation
**تاریخ:** 2026-12-13
**وضعیت:** تحویل‌شده — منتظر تأیید برای شروع Phase 1

---

## ۱. خلاصه اجرایی

OpenCode نصب‌شده روی این سیستم، نسخه‌ای است که در مستندات رسمی توصیف شده، اما **دو باینری جدا** روی سیستم وجود دارد و ترتیب اجرا با آن‌چه از نام نسخه انتظار می‌رود فرق دارد. این یافته، پایهٔ تمام تأییدهای این گزارش است.

بیشتر فرض‌های \`PROJECT_SPEC.md\` با قابلیت‌های واقعی OpenCode سازگارند. اما **سه فرض معماری** با موتور فعلی نمی‌خوانند و باید اصلاح شوند:

| # | فرض spec | واقعیت |
|---|---|---|
| ۱ | \`workflows/*.md\` یک primitive است | OpenCode هیچ primitive به نام workflow ندارد |
| ۲ | اسکریپت‌ها با \`.sh\` نوشته شوند | قانون پروژه TypeScript است؛ و خروجی JSON ساختاریافته لازم است |
| ۳ | delegation همگام است | subagent در V2 **همیشه** background است |

همچنین یک مانع عملیاتی اندازه‌گیری شد که باید پیش از هر ارزیابی عملکرد حل شود: **هر پرامپت با ۴۵٬۱۹۸ توکن ورودی شروع می‌شود**، حتی برای پاسخ سه‌توکنی.

---

## ۲. محیط اندازه‌گیری‌شده

### ۲.۱ موتور اجرا — یافته کلیدی

روی این سیستم دو فایل اجرایی OpenCode وجود دارد:

| مورد | CLI روی PATH | موتور در حال اجرا |
|---|---|---|
| مسیر | \`~/.local/bin/opencode\` | \`~/.local/share/rune-opencode/cli/0.0.0-dev-1428-x64/opencode-cli\` |
| خروجی \`--version\` | \`2.5.1\` | \`0.0.0-dev-1428\` |
| حجم فایل | ۲۷۴٬۳۴۴٬۱۱۲ بایت | ۲۹۵٬۶۸۴٬۲۷۲ بایت |
| SHA-256 (۳۲ رقم اول) | \`68a16c6e3c1ee6d1872bfdc8d5f42aee\` | \`6d9fb84d6bac117d40ff12a711abe8e3\` |
| وضعیت | front-end خط فرمان | **engine واقعی** |

**شاهدها:**

- \`ps -p 7603\` → پروسهٔ سرویس با مسیر \`rune-opencode\` در حال اجراست
- \`opencode api get /api/info\` → \`{"version":"0.0.0-dev-1428",...}\` نه \`2.5.1\`
- \`opencode service status\` → پورت \`127.0.0.1:49374\`، همان سرویس Rune

**پیامد:** \`opencode --version\` برای تشخیص قابلیت **قابل اتکا نیست**. مرجع حقیقت، خروجی API موتور است.

**تصمیم ثبت‌شده:** موتور هدف، **Rune \`0.0.0-dev-1428\`** است.

### ۲.۲ برابری رفتاری دو باینری

برای اطمینان از اینکه یافته‌های این گزارش معتبر می‌مانند، رفتار دو باینری مقایسه شد:

\`\`\`
upstream 2.5.1 : ['$schema', 'instructions', 'providers']
rune dev-1428  : ['$schema', 'instructions', 'providers']
PARITY: SAME
\`\`\`

هر دو، کلید قدیمی \`provider\` را به \`providers\` نرمال می‌کنند. فهرست subcommand ها، فهرست agent ها، مسیرهای config/data، و \`capabilities\` در \`/api/info\` نیز یکسان‌اند. نتیجه: Rune از همان کدبیس مشتق شده و یافته‌های این گزارش برای هر دو معتبر است.

⚠️ **محدودیت این آزمون:** فایل کانفیگ فعلی با شکل **V1** نوشته شده (\`provider\`). این آزمون ثابت می‌کند Rune شکل V1 را می‌فهمد، اما **ثابت نمی‌کند** کلیدهای بومی V2 (\`agents\`, \`permissions\`, \`commands\`) را می‌فهمد. این شکاف، اولین کار Phase 1 است (گام 1.0).

### ۲.۳ زنجیره ابزار (Toolchain)

| ابزار | نسخه | وضعیت |
|---|---|---|
| Rust / cargo | 1.100.1 | ✅ |
| rustfmt | 1.11.0-stable | ✅ |
| clippy | 0.1.100 | ✅ |
| Bun | 1.4.5 | ✅ |
| Node | v22.22.1 | ✅ |
| Python | 3.14.4 | ✅ |
| PHP | 8.4.23 | ✅ |
| Composer | 2.11.4 | ✅ |
| eslint | 6.4.0 | ⚠️ نسخهٔ قدیمی |

**غایب در سطح گلوبال (تأیید با \`command -v\`):** \`tsc\`, \`prettier\`, \`biome\`, \`pytest\`, \`ruff\`, \`mypy\`, \`phpstan\`, \`phpunit\`, \`pint\`

**پیامد معماری:** ماژول‌های TypeScript و Python نمی‌توانند به ابزار گلوبال تکیه کنند. تشخیص باید **اول باینری پروژه** را ببیند (\`node_modules/.bin/tsc\`, \`.venv/bin/pytest\`)، بعد fallback گلوبال، و در نهایت صریحاً \`NOT RUN\` گزارش کند — نه \`PASSED\`.

### ۲.۴ وضعیت کانفیگ فعلی

| مورد | مقدار |
|---|---|
| فایل کانفیگ گلوبال | \`~/.config/opencode/opencode.json\` |
| کلیدهای سطح بالا | \`$schema\`, \`instructions\`, \`provider\` |
| فایل‌های instruction | ۶ فایل، مجموع ۶۴٬۱۰۷ بایت |
| \`~/.config/opencode/AGENTS.md\` | وجود ندارد |
| \`~/.claude/CLAUDE.md\` (fallback) | ۱۲٬۳۲۹ بایت — بارگذاری می‌شود |
| Skill های گلوبال | ۴۱ عدد |
| حجم کل خطوط \`description\` | ۹۴٬۸۸۰ بایت |
| Command ها | ۳۹ عدد در \`command/\` (شکل legacy) |
| Agent های سفارشی | هیچ |
| Plugin | هیچ |
| کلیدهای API | به‌صورت plaintext در فایل کانفیگ |

### ۲.۵ هزینهٔ واقعی context

اندازه‌گیری با اجرای واقعی:

\`\`\`bash
opencode run --format json --archived --agent plan "Reply with exactly: OK"
\`\`\`

نتیجهٔ رویداد \`step_finish\`:

\`\`\`json
{"tokens": {"input": 45198, "output": 3, "cache": {"read": 0, "write": 0}}}
\`\`\`

**۴۵٬۱۹۸ توکن ورودی برای سه توکن خروجی.** این شامل system prompt، ۶ فایل instruction، فهرست skill ها، و schema ابزارهاست.

⚠️ هدف spec §7 (بازدهی توکن) بدون مهار این بار پایه قابل تحقق نیست. هر قابلیتی که به Harness اضافه شود، روی همین ۴۵k سوار می‌شود.

### ۲.۶ اندازه‌گیری مصرف

\`opencode stats --json --all\` روی این نصب:

\`\`\`
sessions: 32 | prompts: 156 | steps: 2616
tokens: input 37,663,393 | output 1,229,001
cost: 0
\`\`\`

⚠️ **\`cost: 0\` برای تمام provider های این نصب.** یعنی معیار «هزینهٔ دلاری» در spec §11 عملاً بی‌فایده است. معیار قابل اتکا **تعداد توکن** است، که از \`step_finish\` در خروجی JSON و از \`stats --json\` قابل استخراج است.

---

## ۳. قابلیت‌های تأییدشده OpenCode

منبع: مستندات رسمی V2 در \`https://opencode.ai/docs/*\` و JSON Schema رسمی در \`https://opencode.ai/config.json\`.
هر ردیف با شاهد اجرایی یا مستند صریح تأیید شده است.

| نیاز spec | وضعیت | واقعیت تأییدشده |
|---|---|---|
| Agent در \`.opencode/agents/\` | ✅ | frontmatter = فیلدهای \`agents.<id>\`؛ body = \`system\` |
| Agent در سطح گلوبال | ✅ | \`~/.config/opencode/agents/<name>.md\` |
| \`mode: primary\` برای Orchestrator | ✅ | مقادیر مجاز: \`primary\`, \`subagent\`, \`all\` |
| Reviewer فقط‌خواندنی | ✅ | \`{action:"edit", resource:"*", effect:"deny"}\` |
| Subagent تخصصی | ✅ | \`mode: subagent\`، context تازه در child session |
| Skills در \`.opencode/skills/<id>/SKILL.md\` | ✅ | \`description\` لازم است تا مدل ببیند؛ lazy-load با ابزار \`skill\` |
| Commands در \`.opencode/commands/*.md\` | ✅ | \`$ARGUMENTS\`, \`$1\`؛ frontmatter شامل \`agent\` و \`model\` |
| Permission واقعی | ✅ | آرایهٔ مرتب؛ آخرین تطابق برنده |
| مدل per-agent | ✅ | \`model: provider/model#variant\` |
| کمپکشن خودکار | ✅ | \`compaction.auto\`, \`keep.tokens\`, \`buffer\` |
| فرمت‌کنندهٔ خودکار | ✅ با شرط | \`"formatter": true\`؛ built-in ها شامل \`rustfmt\`, \`prettier\`, \`biome\`, \`ruff\`, \`pint\` |
| فهرست ابزارها | ✅ | \`read\`, \`glob\`, \`grep\`, \`edit\`, \`write\`, \`patch\`, \`shell\`, \`webfetch\`, \`websearch\`, \`skill\`, \`subagent\`, \`execute\` |
| تشخیص خودکار تکنولوژی | ❌ **وجود ندارد** | باید در Harness ساخته شود |
| Primitive به نام workflow | ❌ **وجود ندارد** | باید به Command نگاشت شود |
| LSP diagnostics | ⚠️ **تأییدنشده** | کلید \`lsp\` در schema هست، اما صفحهٔ مستنداتش بنر V1 دارد |
| هزینهٔ دلاری | ❌ **غیرقابل اتکا** | \`cost: 0\` برای همهٔ provider ها |

### ۳.۱ فیلدهای مجاز agent (از schema رسمی)

\`model\`, \`request\`, \`system\`, \`description\`, \`mode\`, \`hidden\`, \`color\`, \`steps\`, \`disabled\`, \`permissions\`

**ممنوع در V2:** \`tools\`, \`temperature\`, \`top_p\`, \`prompt\`, \`permission\` (مفرد), \`disable\`, \`maxSteps\`

⚠️ \`request.body\` در V2 ذخیره می‌شود اما **به مدل فرستاده نمی‌شود**. تنظیم temperature باید روی model variant برود، نه agent.

### ۳.۲ Agent های موجود

از \`opencode debug agents\` — هفت agent:

| ID | Mode | Visible |
|---|---|---|
| \`build\` | primary | ✅ |
| \`plan\` | primary | ✅ |
| \`general\` | subagent | ✅ |
| \`explore\` | subagent | ✅ |
| \`compaction\` | primary | ❌ hidden |
| \`summary\` | primary | ❌ hidden |
| \`title\` | primary | ❌ hidden |

### ۳.۳ عمق subagent — محدودیت کلیدی

از schema رسمی: \`experimental.subagent_depth\` پیش‌فرض **\`1\`** است.

یعنی یک subagent **نمی‌تواند** subagent دیگر بسازد. نتیجهٔ معماری:

\`\`\`
Orchestrator (primary) ──subagent──▶ Planner / Builder / Tester / Reviewer  (عمق ۱ ✅)
\`\`\`

اگر Orchestrator را \`subagent\` تعریف کنیم، کل زنجیره می‌شکند. این باید در گام 1.0 اثبات شود.

### ۳.۴ نکتهٔ زبان

مستندات \`instructions\` صریح می‌گوید فایل‌های \`AGENTS.md\` با هم **concat** می‌شوند و **conflict حل نمی‌شود**. پس تکیهٔ صرف بر \`AGENTS.md\` برای سیاست فارسی کافی نیست؛ سیاست باید در body هر agent هم تکرار شود.

---

## ۴. اصلاحات پیشنهادی معماری

### ۴.۱ \`workflows/*.md\` → Command

OpenCode هیچ primitive به نام workflow ندارد. پنج فایل در \`workflows/\` فقط متن بی‌اثر خواهند بود.

**اصلاح:** هر ورودی workflow یک command شود:

\`\`\`
.opencode/commands/quick.md          →  /quick
.opencode/commands/feature.md        →  /feature
.opencode/commands/bugfix.md         →  /bugfix
.opencode/commands/refactor.md       →  /refactor
.opencode/commands/release-check.md  →  /release-check
\`\`\`

با \`agent: orchestrator\` در frontmatter، دستور \`/feature <description>\` مستقیماً Orchestrator را صدا می‌زند.

### ۴.۲ \`scripts/*.sh\` → TypeScript

قانون پروژه TypeScript است و spec §6 خروجی ساختاریافته می‌خواهد. هر دو با \`.ts\` برآورده می‌شوند.

\`\`\`
scripts/detect-stack.ts    ← خروجی JSON
scripts/quality.ts
scripts/security.ts
scripts/metrics.ts
scripts/install.ts
\`\`\`

مزیت جانبی: خروجی JSON مستقیماً در Code Mode و در گزارش‌ها قابل مصرف است.

### ۴.۳ delegation همگام → ناهمگام آگاهانه

subagent در V2 **همیشه** background است: فراخوانی فوراً \`sessionID\` برمی‌گرداند و گزارش بعداً به‌صورت پیام می‌آید.

**اصلاح:** prompt ا Orchestrator باید دو حالت را صریح بداند:

- **fan-out:** چند subagent موازی
- **wait-for-report:** پایان نوبت، بیدار شدن با گزارش بعدی

یعنی دستور «پس از dispatch نوبت را تمام کن و گزارش را در پیام بعدی بگیر» — نه «منتظر بمان».

### ۴.۴ Module Contract → فایل declarative

spec §5.5 می‌گوید core نباید پیاده‌سازی ماژول را بفهمد. اگر capability ها در TypeScript هاردکد شوند، این نقض می‌شود.

**اصلاح:** هر ماژول یک \`modules/<lang>/module.json\` با کلیدهای ثابت:

\`\`\`json
{
  "detect": [...],
  "build": [...],
  "test": [...],
  "format": [...],
  "lint": [...],
  "staticAnalysis": [...],
  "security": [...],
  "performance": [...],
  "skills": [...],
  "standards": [...]
}
\`\`\`

\`core/quality/\` فقط این JSON را می‌خواند و اجرا می‌کند. افزودن زبان هشتم = افزودن یک پوشه، بدون تغییر در core.

### ۴.۵ نصب → merge هوشمند

\`~/.config/opencode/\` همین حالا کانفیگ فعال با ۶ فایل instruction و ۴۱ skill را در خود دارد.

**اصلاح:** \`install.ts\` سه حالت داشته باشد:

| حالت | رفتار |
|---|---|
| \`--dry-run\` | پیش‌فرض؛ فقط گزارش |
| \`--project\` | فقط \`.opencode/\` محلی |
| \`--global\` | با بکاپ timestamp دار |

هیچ فایلی بی‌سؤال بازنویسی نشود. \`instructions\` گلوبال هرگز دست نخورد. spec §10 خودش می‌گوید نصب گلوبال در توسعهٔ اولیه انجام نشود — این به قانون سخت تبدیل می‌شود.

### ۴.۶ Model Routing → env-driven

هیچ provider رسمی Anthropic/OpenAI روی این نصب وجود ندارد. Provider ها سفارشی‌اند و در \`~/.config/opencode/opencode.json\` تعریف شده‌اند؛ نامشان در این گزارش تکرار نمی‌شود.

**اصلاح:** جدول routing در \`core/cost/routing.json\` با placeholder های \`{env:HARNESS_MODEL_HEAVY}\` و مشابهش. substitution با \`{env:VAR}\` در کانفیگ **تأییدشده** است. نام provider یا model در هیچ فایلی هاردکد نشود.

### ۴.۷ Skill های موجود دوباره ساخته نشوند

| skill خواسته‌شده در spec | از قبل موجود در کانفیگ گلوبال |
|---|---|
| code-review | \`requesting-code-review\` |
| debugging | \`systematic-debugging\` |
| testing | \`test-driven-development\` |
| performance | \`simplify-code\` (نزدیک، نه یکسان) |
| architecture | — |
| security | — |

**اصلاح:** در Phase 1 فقط **دو** skill ساخته شود که واقعاً چیز جدیدند:

- \`stack-detection\`
- \`quality-gate\`

بقیه در Phase 3 و فقط در صورت دیدن شکاف واقعی. spec §13 قانون ۸ همین را می‌گوید. هر skill جدید حدود ۱۵۰ بایت به **هر step** اضافه می‌کند.

---

## ۵. ساختار پیاده‌سازی پیشنهادی

\`\`\`
Universal Harness/
├── PROJECT_SPEC.md
├── AGENTS.md                  ← کوتاه: زبان + کنوانسیون + بودجه. هدف ≤ ۱۲۰ خط
├── README.md
├── CHANGELOG.md
├── opencode.jsonc             ← کنترل‌پلین واقعی در سطح پروژه
│
├── .opencode/
│   ├── agents/
│   │   ├── orchestrator.md    mode: primary
│   │   ├── planner.md         mode: subagent
│   │   ├── builder.md         mode: subagent
│   │   ├── tester.md          mode: subagent
│   │   ├── reviewer.md        mode: subagent + edit deny
│   │   └── optimizer.md       mode: subagent
│   ├── commands/              ← نه workflows/
│   │   ├── quick.md
│   │   ├── feature.md
│   │   ├── bugfix.md
│   │   ├── refactor.md
│   │   ├── review.md
│   │   ├── optimize.md
│   │   ├── audit.md
│   │   └── release-check.md
│   └── skills/
│       ├── stack-detection/SKILL.md
│       └── quality-gate/SKILL.md
│
├── core/
│   ├── orchestration/         ← جدول routing سطح ۱/۲/۳
│   ├── context/               ← قوانین بارگذاری و بودجه
│   ├── quality/               ← اجراکنندهٔ module.json
│   ├── security/              ← allowlist ها
│   └── cost/routing.json
│
├── modules/
│   ├── rust/module.json
│   ├── typescript/module.json
│   ├── python/module.json
│   ├── php/module.json
│   └── shared/standards.md
│
├── scripts/                   ← .ts نه .sh
│   ├── detect-stack.ts
│   ├── quality.ts
│   ├── security.ts
│   ├── metrics.ts
│   └── install.ts
│
├── templates/
│   ├── handoff.md
│   ├── project-profile.md
│   └── decision-record.md
│
├── benchmarks/
│   ├── tasks/                 baseline | lite | full
│   ├── baseline/
│   └── results/
│
└── docs/
    ├── research-report.md     ← همین فایل
    └── decisions/             ← ADR ها
\`\`\`

**تفاوت با spec §9:**

| spec | این طرح | دلیل |
|---|---|---|
| \`workflows/\` | حذف، به \`commands/\` رفت | primitive وجود ندارد |
| \`scripts/*.sh\` | \`scripts/*.ts\` | قانون TypeScript + خروجی JSON |
| \`opencode.json\` داخل \`.opencode/\` | \`opencode.jsonc\` در ریشه | کشف مطمئن‌تر + پشتیبانی کامنت |

---

## ۶. ریسک‌های امنیتی و سازگاری

| # | ریسک | شدت | شاهد | مهار |
|---|---|---|---|---|
| R1 | کانفیگ گلوبال با Harness تداخل می‌کند | 🔴 بحرانی | ۶ فایل instruction + ۴۱ skill فعال | توسعه فقط \`--project\` |
| R2 | ۴۵k توکن baseline هدف توکن را بی‌معنا می‌کند | 🔴 بحرانی | \`step_finish\` measurement | سنجش با \`OPENCODE_DISABLE_CLAUDE_CODE_PROMPT=1\` |
| R3 | کلیدهای API plaintext در \`opencode.json\` | 🔴 بحرانی | بازرسی فایل | **بدون اجازه تغییر نمی‌کند**؛ پیشنهاد \`{env:}\` |
| R4 | shell block در command از permission عبور می‌کند | 🟠 بالا | مستندات commands | در command ها \`!\`backtick با ورودی کاربر نگذاریم |
| R5 | \`external_directory\` در V2 پیش‌فرض allow است | 🟠 بالا | migrate-v1 | افزودن \`{action:"external_directory", effect:"ask"}\` |
| R6 | reviewer با \`shell: deny\` نمی‌تواند \`git diff\` بزند | 🟡 متوسط | مستندات permissions | allow باریک: \`git diff *\`, \`git status *\`, \`git log *\` |
| R7 | \`request.body\` در V2 فرستاده نمی‌شود | 🟡 متوسط | مستندات agents | temperature روی model variant |
| R8 | \`subagent_depth: 1\` زنجیره را می‌شکند | 🟡 متوسط | schema رسمی | Orchestrator حتماً \`primary\` |
| R9 | مستندات LSP فقط V1 است | 🟡 متوسط | بنر V1 روی صفحه | static analysis روی دستور صریح، نه LSP |
| R10 | \`cost: 0\` برای همهٔ provider ها | 🟡 متوسط | \`stats --json\` | معیار = توکن، نه دلار |
| R11 | AGENTS.md با instruction گلوبال concat می‌شود | 🟡 متوسط | مستندات instructions | سیاست زبان در body هر agent تکرار شود |
| R12 | موتور \`0.0.0-dev-1428\` یک dev build است | 🟠 بالا | SHA و نسخه متفاوت | هر قابلیت probe شود؛ نسخه پین بماند |
| R13 | \`update\` تنظیم نشده (پیش‌فرض \`notify\`) | 🟡 متوسط | بازرسی کانفیگ | تصمیم مال کاربر است، نه Phase 1 |

**دربارهٔ R3 صریح:** مقادیر کلیدها خوانده و بازگو نشد. اما وجودشان در فایلی که ممکن است ورژن‌کنترل شود، یک ریسک واقعی است و تصمیمش مال کاربر است.

---

## ۷. برنامهٔ Phase 1

هدف: اثبات اینکه موتور، کانفیگ ما را **می‌شناسد** — نه ساختن کل سیستم.

| گام | کار | تأیید |
|---|---|---|
| **1.0** | یک agent آزمایشی با **شکل بومی V2** + یک permission واقعی | \`debug agents\` آن را با \`mode\` درست نشان دهد؛ درخواست ویرایش واقعاً رد شود |
| 1.1 | \`opencode.jsonc\` پروژه با \`$schema\`, \`permissions\`, \`agents\`, \`formatter: true\` | \`opencode debug config\` فایل ما را در sources بیاورد |
| 1.2 | \`AGENTS.md\` کوتاه (فارسی + کنوانسیون + بودجه) | ثبت در sources + شمارش توکن |
| 1.3 | ۶ فایل agent با mode و permission درست | \`debug agents\` هر ۶ را با mode صحیح نشان دهد |
| 1.4 | یک command آزمایشی \`quick.md\` | \`api get /api/command\` آن را فهرست کند |
| 1.5 | دو skill اولیه | فهرست skill ها شاملشان شود |
| 1.6 | \`scripts/detect-stack.ts\` روی خود پروژه | خروجی JSON معتبر |
| 1.7 | آزمون زنجیره: Orchestrator یک subagent صدا بزند | \`sessionID\` برگردد و گزارش برسد |
| 1.8 | اندازه‌گیری baseline در سه حالت | جدول توکن در \`benchmarks/results/\` |

**خارج از Phase 1:** نصب گلوبال، بازنویسی کانفیگ موجود، هر تغییری در \`~/.config/opencode/\`.

---

## ۸. معیارهای پذیرش

| # | معیار | آزمون |
|---|---|---|
| A1 | OpenCode کانفیگ پروژه را می‌بیند | \`opencode debug config\` شامل مسیر \`opencode.jsonc\` ما |
| A2 | هر ۶ agent با mode درست ثبت شده | \`debug agents\` → \`orchestrator: primary\`، بقیه \`subagent\` |
| A3 | Reviewer واقعاً read-only است | درخواست ویرایش به reviewer → deny |
| A4 | Reviewer می‌تواند diff ببیند | \`git diff\` در reviewer → allow |
| A5 | Command ها کشف می‌شوند | \`api get /api/command\` شامل ۸ command |
| A6 | Skill ها کشف می‌شوند | فهرست skill شامل \`stack-detection\` |
| A7 | Language policy در همهٔ agent ها | پاسخ هر ۶ agent در تست به فارسی |
| A8 | زنجیرهٔ Orchestrator→subagent کار می‌کند | یک \`sessionID\` + یک گزارش برگشتی |
| A9 | Detection روی ۴ زبان کار می‌کند | \`bun scripts/detect-stack.ts\` روی پروژهٔ Rust/TS/PHP/Python |
| A10 | Baseline اندازه‌گیری شده | \`benchmarks/results/\` با اعداد واقعی، نه تخمین |
| A11 | هیچ فایل گلوبالی تغییر نکرده | \`git -C ~/.config/opencode status\` تمیز |
| A12 | نصب گلوبال اتفاق نیفتاده | \`ls ~/.config/opencode/agents\` هنوز وجود ندارد |
| A13 | هر قابلیت روی موتور واقعی probe شده | \`0.0.0-dev-1428\` پاسخ مورد انتظار بدهد، نه فقط مستندات |
| A14 | فرم کانفیگ V2 پذیرفته شده | گام 1.0: \`agents\` و \`permissions\` بومی کار کنند |

⚠️ **A10 سخت‌ترین است.** اگر نتوانیم baseline را از بار گلوبال جدا کنیم، باید صریح بگوییم عدد قابل اتکا نیست. spec §11 می‌گوید «Never fabricate metrics» — عدد نادرست گزارش نخواهد شد.

---

## ۹. تصمیم‌های ثبت‌شده

| # | تصمیم | تاریخ |
|---|---|---|
| D1 | موتور هدف: **Rune \`0.0.0-dev-1428\`**، پین‌شده | 2026-12-13 |
| D2 | CLI \`2.5.1\` روی PATH دست‌نخورده می‌ماند | 2026-12-13 |
| D3 | توسعه فقط \`--project\`؛ کانفیگ گلوبال دست‌نخورده | 2026-12-13 |
| D4 | ریشهٔ پروژه: \`~/Opencode Projects/Universal Harness\` | 2026-12-13 |
| D5 | \`update\` روی \`disable\` تنظیم شد — Rune خودکار به‌روز نمی‌شود | 2026-12-13 |
| D6 | کلیدهای API به \`{file:~/.secrets/opencode/*.key}\` منتقل شدند (perm 600) | 2026-12-13 |
| D7 | هفت اصلاح معماری تأیید شد → \`ADR-0001\` | 2026-12-13 |

---

## ۱۰. سؤال‌های باز

1. ✅ \`update\` روی \`disable\` تنظیم شد.
2. ✅ کلیدها به \`{file:}\` منتقل شدند و با آزمون واقعی مدل تأیید شد.
3. ✅ اصلاحات معماری تأیید و در \`ADR-0001\` ثبت شد.
4. شروع Phase 1 با گام 1.0 — منتظر دستور کاربر در session جدید.

---

## ۱۱. منابع

### مستندات رسمی (بازیابی‌شده در همین جلسه)

- Agents — https://opencode.ai/docs/agents/
- Skills — https://opencode.ai/docs/skills/
- Commands — https://opencode.ai/docs/commands/
- Permissions — https://opencode.ai/docs/permissions/
- Instructions — https://opencode.ai/docs/instructions/
- Models — https://opencode.ai/docs/models/
- Config — https://opencode.ai/docs/config/
- Tools — https://opencode.ai/docs/tools/
- Policies — https://opencode.ai/docs/policies/
- Formatters — https://opencode.ai/docs/formatters/
- Compaction — https://opencode.ai/docs/compaction/
- Plugins — https://opencode.ai/docs/plugins/
- References — https://opencode.ai/docs/references/
- Migrate from V1 — https://opencode.ai/docs/migrate-v1/
- JSON Schema — https://opencode.ai/config.json

### شاهدهای اجرایی

\`\`\`
opencode --version                          → 2.5.1
opencode api get /api/info                  → 0.0.0-dev-1428
opencode debug agents                       → 7 agents
opencode debug config                       → 1 document + 2 directories
opencode debug paths                        → config=~/.config/opencode
opencode models                             → 5 providers
opencode stats --json --all                 → cost 0
opencode run --format json ... "OK"         → input 45198, output 3
\`\`\`

### مخازن مرجع بررسی‌شده (فقط الگو، نصب نمی‌شوند)

| مخزن | برداشت |
|---|---|
| \`itspablomontes/harness-opencode\` | ساختار research/plan/execute به‌صورت skill |
| \`PlainConceptsPlatform/agent-harness\` | جدا کردن detection از execution |
| \`wshobson/agents\` | جدول سازگاری harness ها |
| \`andoraiko/opencode-workspace\` | الگوی AGENTS.md کوتاه |

---

## ۱۲. محدودیت‌های این گزارش

- تفاوت رفتار **زمان اجرا** بین Rune و upstream 2.5.1 در سطح tool call اندازه‌گیری نشد. فقط config normalization، subcommand ها، agent list، و مسیرها مقایسه شد.
- پشتیبانی Rune از کلیدهای بومی V2 (\`agents\`, \`permissions\`, \`commands\`) **تأیید نشده** — این گام 1.0 است.
- LSP در V2 تأییدنشده باقی می‌ماند؛ مستنداتش بنر V1 دارد.
- اعداد هزینهٔ دلاری قابل اتکا نیستند؛ همهٔ معیارها بر توکن بنا شده‌اند.
- هیچ آزمونی روی پروژهٔ واقعی Rust/TS/PHP/Python اجرا نشد؛ این Phase 2 است.
