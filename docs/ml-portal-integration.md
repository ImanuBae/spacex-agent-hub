# Existing Portal learning guidance integration

Branch: codex/ml-portal-integration-20261225
Base: bdbaa088a1e5fe007e6621afe343d20574f5febc (verified local origin/main).
UI/client only; no push or deployment.

## Exact design provenance

Read-only local exports from private Stitch project 12718895329736457763:
D:\Imanu\Study\spacex-stitch-v5-design-only-20261224\portals-v5-ml-readiness

| Screen | File | SHA256 |
|---|---|---|
| 22 Student V5 desktop | student-desktop.html | 5941bcedb19f01754631e99a6b62d7377498660836fd38a6b28e0901c8b3155a |
| 23 Student V5 mobile | student-mobile.html | 86cc785dcf5d182940201da6aaabc98a6091e5d93b151cd779985519fa94ad12 |
| 24 Admin V5 desktop | admin-desktop.html | 2b7f989334f8fddcf7e9c1fc08d159e19689ff4b4aebfdf20c6c7d1adef69621 |
| 25 Admin V5 mobile | admin-mobile.html | d736ab0ff442e4ac72e7bae42c4083495461175d70a0fb3f71cb60ffba9afc4c |

All four hashes matched root's supplied values. The parent BRIEF.md and exported editable HTML were read locally; no upload, internet retrieval or original design edits.
Adapted exact V5 component structures: Student skill-item/skill-top/skill-reason, insufficient-evidence dashed state, paired applied/estimated plan-box, consent-box; Admin governance-strip/cohort-grid/cohort-card/stat-line/drilldown-box. Navy glass, yellow action hierarchy, semantic badges and stacked mobile spacing follow those blocks.
The existing role navigation and main next-lesson/task flows remain. This is an adaptation of those secondary blocks into current React entry points, not a claim of pixel-identical replacement of entire V5 shells.

## Actual entry points and data contract

- /student: secondary shared skill/planner panels after main learning/task content.
- /student/tien-do: same panels after existing activity/progress.
- /dashboard/study-progress: aggregate read-only governance panels after existing report/task content, using the existing role gate.
- Existing StudyProvider POST /api/student-library?study remains the only Student data source.
- Existing reports/study remains the Admin source; no model-status endpoint is invented.

Optional client response extension mirrors backend commit f8f0e052284ae8a8c0653de0b8b9a5922d5df117, read directly in the separate owner worktree. lib/study-insight-view.ts preserves compatibility with bdbaa088 without cherry-picking backend or modifying shared contracts:
guidance.review (mapped course/lesson/skill, source, optional mastery),
guidance.workload (remainingLessons, optional videoMinutes/estimatedMinutes),
guidance.pace (validDays/planned/done/source/optional suggestedLimit),
guidance.suggestedReminder.

Mastery is shown only when provided as a finite model-sourced value within 0..1 and mapped to a current completed lesson/skill. Missing values remain absent. Rule recommendations are not grades or mastery measurements.
Published video minutes, predicted minutes and the learner's saved lessons/day remain separately labeled. No activity duration is reclassified as actual time. validDays means eligible study days, not consecutive calendar days.
Suggested reminder remains a read-only proposal alongside the saved reminder. Changing it uses existing settings. Existing preview/save, decide approval/decline and notification commands are untouched; no ML input, client live flag, weights or automatic mutation is introduced.
Admin displays only existing aggregate report totals/denominators. Model version, deployment status and validation quality stay explicitly unreported until an actual service contract supplies them. Operational completion rate is not model accuracy or causal impact.

## Validation and receipts

Ignored local artifacts: .local/ml-portal-receipts/
- unit-tests.json: complete Portal suite plus unchanged study-rules and study-schedule tests.
- browser-receipt.json and browser.mjs: actual Next entry routes, intercepted synthetic response fixtures, no real learner/service data.
- student/admin screenshots at 1440, 390 and 320.
- source-design-hashes.json and SHA256SUMS.txt.

Browser checks: optional owner guidance, missing-plan and revoked/error states; no automatic decide; explicit existing /student approval emits exact strict decide body; teacher role cannot render/request study reports; no horizontal overflow at all widths; zero page errors.
These browser fixtures test visible actual routes/client behavior, not an authenticated owner/backend database end-to-end integration. No fake fixture values are bundled in production components.

Full Portal TypeScript and changed-file ESLint are checked. Dependencies/contracts were built only in ignored worktree-local outputs; shared dependency builds were not modified. The local Next server used webpack because isolated worktree dependency resolution prevented Turbopack finding Next. No Turbopack configuration was changed.
Backend authority/DB integration and PostgreSQL suites remain the backend owner's verification responsibility; no database, consent, machine-purpose or runtime model authority was created here.


## Takeover final check (2026-12-25)

The initially completed UI patch had 83/83 unit tests and a browser fixture receipt at three widths per portal. A scoped Antigravity Neon code attempt was blocked by headless command permission (no output or changes; no permission bypass). A separate text-only Orchestrator Neon review completed successfully and identified a fallback mismatch between an optional model-sourced review and an actual pending rule review. The optional response is now validated before rendering; malformed extensions fall back to the existing study view, and pending mapped owner review takes precedence over unrelated/foreign guidance with no foreign mastery displayed. The valid guidance path retains native permissions and action links.

Final unit receipt: .local/ml-portal-receipts/unit-tests-final-v2.json (SHA256 66d1dc740580dc809d150d58d803418cad15cdb21e7c14b366c58539add4459f), 24 suites/86 tests passing; changed-file ESLint and complete portal TypeScript exit 0. The earlier browser fixture receipt was captured before these validation-only guards; it is not a fresh browser claim for the modified code. No model invocation on real learners, no new authority, automatic schedule/reminder mutation or production enablement.

## Frontend V5 parity & M1–M4 audit (2026-12-25)

Branch: `feat/ml-frontend-v5-20261225` (worktree `.worktrees/ml-frontend-v5-20261225`, base `0841d3d9d980a0a9c55dd4a828e03503165962f8`).
No `/ml-preview` or demo route added; no checkout, payment, auth, RBAC, or live model flag changes.

### UI completions against Stitch V5 (screens 22–25)
- Student Portal (`/student`, `/student/tien-do` via `LearningInsights.tsx` + `learning-insights.css`):
  - Semantic icon+text badges (`.is-ok`, `.is-warn`, `.is-info`, `.is-gold`, `.is-neutral`), navy–yellow dark & light theme overrides, `tabular-nums`, and pill-styled disclosure button (`Xem lý do tín hiệu`).
  - M2 mastery progressbar (`role="progressbar"`) rendered **only** when `source === "model"` and finite `0..1` mastery is returned; practiced skills without signals render in a dashed `Chưa đủ dữ liệu` card with `—` (never `0%`).
  - M3 wires `guidance.pace.suggestedLimit` as read-only text (`Chưa tự áp dụng vào lịch`), separates applied pace / published video / predicted minutes, and links reminder consent to `/student/cai-dat#student-notice-settings`.
- Admin Portal (`/dashboard/overview`, `/dashboard/study-progress`):
  - Added role-scoped, read-only `AdminWorkQueue` on `/dashboard/overview` before KPI reports (visible only to `center_director` and `branch_director`). Sources strictly reuse existing endpoints (`payment-reviews`, `conversations`, `class-changes`, and `automation/incidents` **only** for `center_director`).
  - Upgraded `LearningModelGovernance` to show period (`ICT`), scope label, missing-evidence (`unscheduled`) count, read-only M1–M4 operational status, and aggregate-only group drilldown (`groups`), with zero checkboxes or model-control toggles.

### M1–M4 live wiring vs fallback audit
- **M1 (Chatbot NLU)**: `services/conversation/src/index.ts` constructs `createLocalAdvisor(...)` **without** passing `nlu`; `advisor-nlu.ts` also hard-gates `NODE_ENV === "test"` and `dataset === "synthetic"`. Live web chat runs rule-based `local-advisor.ts` / catalog lookup + staff handoff.
- **M2 (Skill knowledge tracing)**: `services/catalog/src/study-guidance.ts` returns rule-based review guidance when present; ML scoring is gated by `NODE_ENV === "test"`, `dataset === "synthetic"`, and injected `StudyModels`. No live artifact or `ML_TRAINING`/`ML_SHADOW` consent issuer is installed.
- **M3 (Duration & pace/reminder bandit)**: `study-guidance.ts` computes rule-based remaining lessons, published video minutes, and 7-day pace; M3a duration prediction and M3b reminder bandit are gated behind `NODE_ENV === "test"` + synthetic `StudyModels`.
- **M4 (Course ranking)**: `services/catalog/src/index.ts` calls `registerCatalogRoutes(...)` **without** passing `ranker`; `offer-ranker.ts` also hard-gates `NODE_ENV === "test"` and `dataset === "synthetic"`. Public catalog (`/khoa-hoc`, `DemoCatalog.tsx`) and `/internal/catalog/offer-search` run SQL/keyword/optional-embedding order only.

### Worktree Next.js build fix
- In `.worktrees/ml-combined-reviewed-20261225`, `node_modules` only contained `@spacex/*` junctions without `next`/`react`/`@tailwindcss/turbopack`. Installing worktree-local dependencies via `npm ci` and building `@spacex/contracts` and `@spacex/ml-runtime` fixes Turbopack/Next.js resolution without changing `next.config.ts` or `turbo.json`.
