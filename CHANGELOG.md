# Registration update, 31 December 2026

- Removed the signup access-code field and server requirement. Visitors can register with their name, email and password.
- Retained account quotas, request limits, secure sessions and private saved reports.

# 2.1 — Free cloud pilot, 31 December 2026

- Added a Render Free Docker blueprint and persistent Supabase/PostgreSQL account storage alongside local SQLite.
- Added HTTPS account cookies, explicit hosted origins, invite-code registration, bounded cloud uploads, account/storage quotas and request admission limits.
- Added cloud-specific signup, connector explanations and wake-up status. Existing local Windows behavior is retained.
- Added deployment instructions and automated Linux/PostgreSQL/container verification.

# BIZINTEL AI 2.0 release notes

## Visual Forecasts workspace

- Replaced the single forecast panel with Overview, Scenarios, Targets, Categories, Accuracy, and Report views. Each view has focused explanations, charts, and relevant table downloads.
- Added a data-to-decisions illustration, summary cards, line/bar switching, series toggles, hover/tap inspection, keyboard point selection, data tables, and downloadable SVG chart pictures.
- Added a fixed-percentage scenario slider, per-period targets with cumulative progress, and independently fitted category forecasts with a common calendar cutoff.
- Added historical actual-versus-predicted charts and model error comparisons using the existing walk-forward calculations. Unvalidated future error ranges remain withheld.
- Added a printable HTML report with graphs and tables. Existing Excel/PDF reports include scenarios and historical prediction errors; saved report configurations retain scenario and target settings.
- Forecast controls reuse historical aggregation, keeping scenario changes responsive for larger datasets. Mobile navigation uses six visible buttons and charts/tables scroll within their sections.

## Advanced Data Studio tools

- Cleaning, Preparing and Inspecting headings and buttons now open the relevant tools. Empty workspaces offer import or explicit sample selection.
- Append datasets by matching column names, or join on a shared key using left or inner joins. Previews show matches and unmatched rows; combinations create a new dataset. Duplicate lookup keys, incompatible schemas/currencies and oversized results are rejected.
- Cleaning and column previews list exact before/after changes with original row numbers. Large lists show the first 200 changes with full counts.
- Save named cleaning or column presets and preview their application to another dataset. Presets persist in this browser, separated by local account, and contain choices rather than records.
- Quality flags negative monetary amounts, unusual numeric values and unexpected dates for review without automatically modifying them.
- Dataset descriptions, source notes and reporting periods travel with saved datasets, workspace recovery, backups and version history.
- Readiness checks use current analysis settings and filters for Dashboard, Forecast and Report availability.

## Data Studio workspace update

- Empty initial workspace, with sample data available only by explicit selection.
- Spacious import area and unnumbered Cleaning, Preparing and Inspecting sections.
- Upload / Review / Prepare / Ready import stages; reviewed imports open Data Studio.
- Recent open datasets show filename, row count and last-opened date. Optional draft recovery preserves them across visits.
- Records, Columns, Quality and History views keep preparation tools out of the initial screen.
- Column renaming and text, number, date and currency formats, with preview and validation before conversion.
- Cleaning previews missing values and duplicates before applying to a copy. Ten earlier versions support undo and restore, including column changes.
- Dataset questions calculate column/quality summaries locally. Next actions open Dashboard, Forecasts and report export options.
- Recovery and backups preserve column formats, history labels and timestamps. Currency formatting does not convert monetary values.

## Homepage and navigation update

- Home now contains the reference-style hero, upload panel and compact footer. Dashboard charts, filters and records appear only on the Dashboard page.
- Navigation links: Home, Data Studio, Dashboard, Forecasts and Reports. Each has its own URL and page title.
- Removed the homepage Explore dashboard button. The left profile icon opens sign-in or the current account.
- Shared workspace state keeps datasets and filters when navigating between pages. Optional draft recovery still handles reloads.
- Spacious desktop layout and a compact five-link navigation row on mobile.

The complete local application now lives in `C:\Users\ACER\BIZINTEL-AI`.

- Worksheet selection, first-20-row previews, configurable header rows, column review, partial import recovery and cancellable parsing processes.
- Optional account-separated browser draft recovery; portable workspace backups; transactional saved-report backup/restore; ten cleaning undo steps.
- Compact imported-data dashboard, custom date ranges, multiple column filters, chart-to-transaction drill-down and keyboard-accessible chart points.
- Quick answers by default, source/calculation details, contextual suggestions, local server and Ollama diagnostics.
- Persisted forecast settings, missing-period policy, optional latest-period exclusion and independently checked one-step empirical error ranges.
- Excel business reports and printable PDF summaries with definitions, filters, forecasts and quality details.
- Background analytics worker for larger tables, responsive controls and reduced-motion support.

The project keeps Next.js 16.5.1 and React 19.3.1 from the existing local installation. Its original files were backed up before replacement. No live vendor credentials or models were downloaded.

## Validation

See `VALIDATION.md` for completed checks and known limits.

## Recovery scope

Browser drafts belong to the current browser origin and local account. They are convenience recovery, not a replacement for exported backups. Closing a page before the saved indicator appears can lose the latest change. The database and exported backups remain local files and should be stored appropriately for the computer's users.
