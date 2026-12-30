# BIZINTEL AI 2.0 validation

## Homepage/navigation follow-up

- Production build and TypeScript compilation passed for all five pages.
- Six local-server tests passed, including direct route requests and separation of homepage content from dashboard metrics. Analytics suites passed.
- Desktop layout inspected at 1440 x 900; mobile layout inspected at 390 x 844 with no horizontal page overflow.
- Dashboard filters survive navigation to Home and back. Direct Dashboard reload works.
- The left profile icon opens the existing account/sign-in dialog.
- Importing Practice.csv from Home opens /dashboard/ with five rows and total 2,075. The dataset remains active across Data Studio, Forecasts and Reports.

Verified on 30 December 2026, Windows, Python 3.11.9, Next.js 16.5.1.

## Visual Forecasts checks

- Production build and TypeScript checks passed for all routes. All four JavaScript test suites passed, including the new forecast-view suite. Six local-server tests and six improvements tests passed.
- Calculation tests cover equivalent-period comparisons, gaps, zero and negative values, fixed scenario adjustments, cumulative targets, original forecast values, historical no-look-ahead checks, category cutoff alignment, and HTML escaping.
- Browser checks covered all six sections, scenario presets and slider, line/bar switching, table toggles, target input and shortfall calculation, category selection, model selection and horizon changes.
- Desktop layout inspected at 1440px and mobile at 390px. The final mobile document width matched the 375px available content width; navigation remains above the selected section, and charts/tables scroll internally.
- A 12,000-row / 72,000-cell CSV was imported through the full import flow. Its three-period forecast total was 337,500; the +20% scenario was 405,000. Scenario updates did not block the historical analysis, while changing the date range correctly recalculated from 24 to six training months.
- Keyboard Right Arrow selected the next chart period and updated the Inspect menu. Empty series cannot strand the chart in a hidden state. Browser console contained no errors during the final checks.
- The full HTML report and SVG chart downloaded successfully. The live PDF endpoint rendered all five sections. API tests verify optional sections are validated and rendered, and backup settings retain the scenario adjustment and target.
- Limits: scenarios are explicit assumptions, category totals are independent estimates, models do not explicitly fit seasonal effects, and only a qualifying one-step empirical error range is displayed. Saved forecast versions use the existing local Reports account.

## Advanced Data Studio checks

- Production build and TypeScript passed for all routes. Analytics, forecasting and expanded Studio tests passed; local HTTP/API tests passed (six tests).
- Unit checks cover stable original-row references after duplicate removal, cell/format/name diffs, saved-step validation, schema-reordered appends, left/inner joins, blank and repeated keys, currency conflicts and dataset size limits.
- Unit checks cover negative amounts, future/invalid/out-of-period dates, IQR flags, bounded finding lists, and readiness with missing mappings or empty filters.
- Browser: all three guide headings open their tools. The empty-state tool prompt imports real files successfully.
- Ten-row CSV: unusual-value reasons identified a future date, a negative sale and an outlier; cleaning preview listed the original duplicate row and changed City values before reducing to nine rows.
- A saved cleanup reproduced the same result after undo. Saved presets survived a page reload. A column preset previewed a header/format change and applied it successfully.
- Joining a three-row lookup kept nine left records, matched three and preserved six unmatched records with blanks; both sources remained available.
- Reporting-period notes saved correctly and changed date flags to out-of-period. Readiness explained available analyses.
- Mobile 390px layout inspected; page width matched available content width and wide tables remained internally scrollable. Final browser console checked for errors.
- Presets are browser/account scoped and are separate from workspace backups. Unusual-value flags are review suggestions, not automatic corrections. Join lookup keys must be unique.

## Data Studio update checks

- Production build and TypeScript: passed for all five page routes.
- Analytics, forecast and new Data Studio tests: passed. New coverage includes empty tables, non-mutating preparation, invalid dates/numbers, duplicate names, leading-zero text, currency formats and cleaning copies.
- Local HTTP/API suite: six tests passed, including routes, empty initial workspace and bundled assets.
- Browser: explicit sample opt-in; real six-row CSV import through Review, Prepare and Ready; selected mapping preserved without an extra Apply click.
- Quality correctly reported one missing cell and one duplicate. Cleaning preview reduced six rows to five and both issue counts to zero.
- Restore returned the six-row version; undo restored the five-row version. Column rename and INR formatting applied; City-to-Number conversion was rejected without altering records.
- Dashboard retained the prepared dataset and showed revenue 38,400 and gross profit 14,300. Forecast navigation and report export controls used the same dataset.
- Desktop and mobile layouts inspected. At a 390px viewport, document content width matched the available width; record tables scroll within their container.
- No live external connector or optional AI model was required for these changes.

## Earlier automated checks

- Production build and TypeScript compilation: passed.
- `npm test`: passed; totals, filters, cleaning, date comparisons, imports, forecast settings and held-out error ranges.
- Python unittest discovery: 18 tests passed, including local accounts, account isolation, report backups, atomic restore, worksheet/header selection, partial success, cancellation and PDF export.
- `pip check`: no broken requirements.

## Browser and report checks

- Excel import: inspected worksheets, reviewed mapping and opened 100 sales rows.
- Filtering City to Bhopal: 21 rows, total 38,833.60.
- Draft recovery after reload: restored the imported dataset and its City filter.
- Downloaded Excel report: four sheets; 21 filtered records with matching total, six-period forecast setting and latest-period exclusion.
- PDF: rendered and visually inspected summary, forecast and quality pages; text and currency symbol display correctly.
- Quick answers: sample total matches dashboard; supporting data and calculation details are visible.
- Mobile viewport at 390 px: no horizontal page overflow.
- Final browser import: 12,000 rows / 72,000 cells used the background worker and produced sales 1,200,000 and gross profit 480,000; no browser console errors.
- Direct PDF download from the final local server: successful, with matching large-dataset totals.
- Large-table benchmark: 100,000 rows / 900,000 cells; initial configuration 559 ms, analysis 444 ms, profiling 541 ms in one local run. These are observations, not performance guarantees.

## Limits

- Tally, Marg, SQL and Ollama need the user's configured services. No live vendor connection or optional model download was performed.
- OCR accuracy depends on scan quality; reviewed imports remain necessary.
- Recovery is optional and browser/account/origin scoped. Exported backups are the portable recovery method.
- Forecast intervals are empirical one-step estimates and are withheld when validation is insufficient. They do not guarantee future outcomes.
- The optional printable window can be affected by browser popup handling; direct PDF download is available.
- Test tooling emits non-blocking Starlette/httpx and Node module-type warnings. Production build and dependency consistency checks pass.

The original target source was backed up to `C:\Users\ACER\Documents\Codex\codex data\bizintel-ai\backups\before-improvements-20261230` before updates.
