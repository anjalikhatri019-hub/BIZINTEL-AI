# BIZINTEL AI 2.1

An analytics workspace with separate Home, Data Studio, Dashboard, Forecasts and Reports pages. Import business exports, inspect and prepare data, explore interactive charts, compare forecasts and export reports.

## Run a GitHub download on Windows

Install **64-bit Python 3.11** and **Node.js 24** with npm. Clone the repository, or choose **Code > Download ZIP**, extract it, and open Command Prompt in the extracted project folder.

```bat
git clone https://github.com/anjalikhatri019-hub/BIZINTEL-AI.git
cd BIZINTEL-AI
npm ci
npm run build
Setup-BIZINTEL.cmd
Start-BIZINTEL.cmd
```

If you downloaded the source ZIP, skip the first two commands. Wait for each command to finish successfully. The launcher opens the site, normally at **http://localhost:3000/**. Keep its window open and press **Ctrl+C** when finished. Use the printed address if port 3000 is occupied.

The GitHub repository contains source files; `out/`, `node_modules/` and the Python environment are generated locally and are not committed. **Build the frontend before running setup.** A separately packaged complete Windows ZIP includes `out/` already, so users of that package can skip Node.js and the build step. Read **SETUP-GUIDE.txt** for full Windows instructions and **CHANGELOG.md** for improvements.

This project contains the editable Next.js and TypeScript website, the FastAPI backend, tests, and ten practice files. See **CONNECTIONS.txt** for Tally, Marg, invoice scans and local language models. BIZINTEL AI requires no paid AI subscription. Marg API access depends on the vendor plan.

## Repository and hosting

For a Netlify frontend with the existing Render API and Supabase database, follow
**[DEPLOY-NETLIFY.md](DEPLOY-NETLIFY.md)**. Netlify reads `netlify.toml`; set its
`BIZINTEL_API_ORIGIN` build variable to the public Render service address first.

The project supports the local Windows edition and a cloud pilot with public registration on **Render Free + Supabase Free**. Follow **[DEPLOY-FREE.md](DEPLOY-FREE.md)** for account setup, deployment, limits and custom domains. The included Dockerfile builds the cloud interface and API; `render.yaml` selects a free service. Database credentials stay in Render environment settings.

Publishing to GitHub does not itself deploy a live website. The Windows edition still uses local SQLite. Cloud mode requires persistent PostgreSQL and refuses to fall back to disposable disk storage. Uploading only the static frontend does not provide the Python APIs. Free providers impose idle and usage limits; this configuration is intended for a small pilot.

Personal databases, credentials, browser drafts, logs, installed dependencies and temporary files are excluded. The files in `samples/` are practice datasets. Keep your own business files and backups outside the repository.

The hosted edition uses the same dashboard and browser file readers with a managed site account and account-specific object storage. This standalone edition uses local accounts, a SQLite database and the Python upload service. Pairing lets the hosted dashboard on this computer read the Windows connectors. Accounts and saved reports remain separate.

## Working with business exports

| Source | Input | What appears |
| --- | --- | --- |
| Excel | XLSX or XLS | Choose from the first 12 sheets with header-row previews. Save after formula recalculation to include cached values. |
| Spreadsheets and registers | CSV or TSV | One table. Use UTF-8, a single header row and consistent columns. |
| Tally | Day Book, XML vouchers, Excel or CSV | Connect to a local company by date and register, or read a file. Check signs and reconcile against the register. |
| Marg | Corporate or Mobile API, Excel or CSV | Choose among the tables returned for your plan or use a register export. |
| SQL databases | SQLite, SQLite3 or DB | Up to 10 tables in alphabetical order. Other engines can export query results to CSV. No live connections or SQL script execution. |
| Documents | PDF up to 150 pages, PNG, JPEG or WebP | Original text or English and Hindi OCR, up to 30 scanned pages. Verify one invoice per document before opening it as a table. |
| Structured data | JSON or XML | JSON record lists with simple nested fields, or repeated XML elements. Up to 12 JSON lists. |

Live register imports are read-only. Refresh manually or at intervals while the dashboard is visible. Proprietary backup folders are unsupported. Check detected headings, totals, signs and dates against your source. A footer containing subtotals can double-count sales. Export the detail rows only. Excel and CSV files in this edition go through FastAPI. The import preview lets you select worksheets and the actual header row, including workbooks with a blank first tab.

You can choose up to eight files per import. Each file can be up to 20 MiB. Each table can have at most 100,000 records, 200 columns and 2 million cells. For large inputs, start with one table. Password-protected files are unsupported.

## How to interpret the numbers

1. **Measure and dates.** Column names and cell types suggest an initial configuration. Open Dashboard settings to review it. Dates accept year-month-day or day-month-year. The last 12 months ends in the latest month in that dataset. The comparison uses the immediately preceding 12 months when the source history goes back far enough. A partial final month can affect the result.
2. **Totals.** The main measure is the sum of the selected numeric field. Row count is used when there is no measure. Gross profit equals revenue minus total cost per row. Do not select a per-unit purchase price as total cost. A missing amount contributes zero to totals. Review blanks before interpreting profit. The currency field changes formatting only.
3. **Order counts.** A selected order identifier counts distinct nonblank orders. The average order value divides the total by that count. Without an identifier, the average uses rows with a known measure. Blank identifiers can distort this result.
4. **Cleaning.** Data Studio always works on the full active sheet. It trims strings, removes repeated rows and applies the missing-value choice in that order. Numeric medians use the middle of the sorted known values. The fill option leaves detected dates and identifiers alone. Cleaning keeps up to ten undo steps. Optional draft recovery preserves them on this device. The file on disk stays unchanged.
5. **Insights.** The category view ranks groups by their measured totals. The biggest change compares group totals with the previous full comparison window, where available. A contribution describes what changed and cannot establish what caused it.
6. **Forecasts.** With at least four observed periods, the model uses up to 36 recent totals. It uses weekly totals for short histories spanning up to four calendar months, and monthly totals otherwise. Best fit compares ordinary least squares on the calendar index, a three-observation moving average, and the latest observation. Each backtest trains on earlier periods and predicts one held-out observation. Mean absolute error is the average size of these misses. The chosen moving average and last-value models give constant future estimates. Missing periods are skipped. Forecasts are clipped at zero for histories with no negative totals. Treat limited history and missing months with caution.
7. **Ask Bizintel.** Browser AI and Ollama generate explanations using summaries or relevant document excerpts on this device. Compare every figure with the original. Quick answers uses formulas for totals, rankings, quality, margin and forecasts without any model download. The assistant cannot update the books or research external sources.
8. **Exports.** Dashboard CSV includes rows matching date and group filters. Data Studio CSV includes the whole active table. Table search and paging change the view only. The print dialog can create a PDF of the visible view, including the current table page. Forecast CSV exports predictions separately. Text that could be interpreted as a spreadsheet formula is prefixed with an apostrophe.

## Data and account behavior

The local launcher serves the site on 127.0.0.1. Its account store is backend/private/workspace.sqlite3. User passwords are salted and processed with scrypt. Session cookies last up to seven days. Each account can save up to 150 snapshots of up to 20 MiB of serialized JSON each. A report stores the entire active table and column and filter settings. Saved reports include forecast settings, but not the original file, other tabs, conversation or cleaning history. Workspace backups and optional browser draft recovery include open tables and cleaning history.

The database is a local file. Someone with disk access can read saved tables. Use your operating system's file access controls and keep the database outside shared or public directories. There is no recovery mailbox or production account administration. Keep this launcher on your own machine. Public multi-user hosting needs a separately managed production environment, backups and review of access and privacy requirements.

## Source map

| File | Purpose |
| --- | --- |
| app/connect.tsx and lib/device.ts | Pairing, register preview and read-only connector requests |
| backend/integrations.py | Tally Day Book, Marg API and local Ollama services |
| lib/scan.ts and public/ocr/ | PDF and image recognition, English and Hindi language data |
| app/advisor.tsx, lib/compact.ts and public/model/ | Dashboard evidence and local generative AI |
| app/workspace.tsx | Navigation, upload, account interface, reports and export controls |
| app/panels.tsx | Column mapping, Data Studio, forecasts and question interface |
| app/visuals.tsx | Canvas background, charts and key measures |
| app/globals.css | Layout, fonts, mobile breakpoints and printing |
| lib/analytics.ts | Profiling, dates, grouping, cleaning, regression and forecast testing |
| lib/files.ts | File validation, browser readers, downloads and API requests |
| public/common/reader.js | Web worker for Excel, delimited files, JSON and SQLite |
| backend/main.py | FastAPI routes, local file upload and static website delivery |
| backend/data_processor.py | Python validation, workbook parsing and summaries |
| backend/accounts.py | Local accounts, sessions and saved reports |
| run.py | Select a free port and open the site with one server |
| out/ | Prebuilt Next.js site used by the launcher |

## Editing in VS Code

You only need these instructions to edit the source. For normal use, start the launcher. In development, use Python 3.11 and Node 24 or a compatible recent Node release.

Run the launcher once to install Python dependencies. Close it with Ctrl+C before starting development. In Command Prompt, open the extracted BIZINTEL-AI-Complete directory. In the first window run

```bat
backend\venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Open a second Command Prompt in the same directory and run

```bat
npm ci
npm run dev
```

Open the address printed by Next.js, normally http://localhost:3000. Next.js forwards the upload and account routes to port 8000. Check http://127.0.0.1:8000/health for service status. Stop both processes before rebuilding. Run **npm run build** in the project root after changing the frontend to update the prebuilt out folder. The launcher will then serve the updated version.

## Checks

The JavaScript checks require Node with TypeScript stripping support. Run the following from the project root. The optional Python test client uses httpx.

```bat
npm test
backend\venv\Scripts\python.exe -m pip install httpx
backend\venv\Scripts\python.exe -m unittest discover -s tests -v
```

Tests use a temporary database. They check the two Excel formats, CSV quality, invalid inputs, site assets, accounts, report retention, cross-account isolation, deletes, filters, cleaning, date parsing, CSV quoting and model estimates.

Additional tests use simulated Tally, Marg and Ollama responses and exercise permissions, pagination and error handling. Validate access and amounts with a small real register before relying on a connection.

OCR uses Tesseract.js and Tesseract core. The optional browser model uses wllama. Their notices are in public/ocr and public/model. The model weights are downloaded separately. Third-party browser readers include SheetJS, PDF.js and sql.js. Fonts are DM Sans and Manrope. License files are in public/common. Next.js, React and Lucide packages are listed in package.json.


