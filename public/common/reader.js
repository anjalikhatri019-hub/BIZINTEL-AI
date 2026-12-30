// Run workbook parsing outside the UI thread. No SQL supplied in a file is executed.
function cell(v) {
  if (v == null || (typeof v === "string" && !v.trim())) return null;
  if (v instanceof Date) return isNaN(v) ? null : v.toISOString().slice(0, 10);
  return typeof v === "object" ? JSON.stringify(v) : v;
}
function cleanTable(grid, tab) {
  const content = grid.filter((r) => r.some((v) => cell(v) !== null));
  if (content.length < 2)
    throw Error("Include a header and at least one data row.");
  const max = content
    .slice(0, 30)
    .reduce((n, r) => Math.max(n, r.filter((v) => cell(v) !== null).length), 1);
  const first = content
    .slice(0, 30)
    .findIndex(
      (r) =>
        r.filter((v) => cell(v) !== null).length >=
          Math.max(1, Math.ceil(max * 0.68)) &&
        r.some((v) => typeof v === "string" && v.trim()),
    );
  const start = first < 0 ? 0 : first;
  const raw = content[start];
  const length = content
    .slice(start)
    .reduce((n, r) => Math.max(r.length, n), 0);
  if (
    length > 200 ||
    content.length > 100001 ||
    length * content.length > 2000200
  )
    throw Error(
      "Split this file into smaller tables (100,000 rows, 200 columns, 2 million cells).",
    );
  const used = new Set();
  const headers = Array.from({ length }, (_, i) => {
    const base =
      String(raw[i] ?? "")
        .trim()
        .slice(0, 160) || "Column " + (i + 1);
    let key = base,
      j = 1;
    while (used.has(key.toLowerCase())) key = base + " " + ++j;
    used.add(key.toLowerCase());
    return key;
  });
  const rows = content
    .slice(start + 1)
    .map((r) => headers.map((_, i) => cell(r[i])));
  if (!rows.length) throw Error("There are no records below the headings.");
  return {
    headers,
    rows,
    tab,
    note: start
      ? "Skipped " + start + " title row(s). Check the detected headings."
      : undefined,
  };
}
function jsonData(bytes) {
  const data = JSON.parse(new TextDecoder("utf-8").decode(bytes));
  const arrays = [];
  function find(v, k, depth) {
    if (Array.isArray(v) && v.length) arrays.push([k, v]);
    else if (v && typeof v === "object" && depth < 5)
      for (const [a, b] of Object.entries(v)) find(b, a, depth + 1);
  }
  find(data, "", 0);
  if (!arrays.length) throw Error("Choose JSON with an array of records.");
  return arrays.slice(0, 12).map(([tab, list]) => {
    if (Array.isArray(list[0])) return cleanTable(list, tab);
    if (list.length > 100000) throw Error("Choose fewer than 100,001 records.");
    const keys = new Set(),
      objects = list.map((item) => {
        const record = Object.create(null);
        function flatten(v, k, d) {
          if (v && typeof v === "object" && !Array.isArray(v) && d < 4)
            for (const [name, val] of Object.entries(v))
              flatten(val, k ? k + "." + name : name, d + 1);
          else {
            keys.add(k || "Value");
            record[k || "Value"] = v;
          }
        }
        flatten(item, "", 0);
        return record;
      });
    const h = [...keys];
    if (h.length > 200 || h.length * list.length > 2000000)
      throw Error("Too many fields. Choose a smaller JSON export.");
    return cleanTable([h, ...objects.map((o) => h.map((k) => o[k]))], tab);
  });
}
async function sqlite(bytes) {
  importScripts("/common/sql-wasm.js");
  const SQL = await self.initSqlJs({ locateFile: (f) => "/common/" + f });
  const db = new SQL.Database(new Uint8Array(bytes));
  try {
    db.run("PRAGMA query_only = ON");
    const tables =
      db.exec(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND sql NOT LIKE 'CREATE VIRTUAL TABLE%' ORDER BY name LIMIT 10",
      )[0]?.values || [];
    const out = [];
    for (const [name] of tables) {
      const query = db.prepare(
        'SELECT * FROM "' + name.replace(/"/g, '""') + '" LIMIT 100001',
      );
      const labels = query.getColumnNames(),
        grid = [labels];
      while (query.step()) {
        grid.push(
          query.get().map((v) => (v instanceof Uint8Array ? "(Binary)" : v)),
        );
        if (grid.length * labels.length > 2000200)
          throw Error("Select fewer records in your database export.");
      }
      query.free();
      if (grid.length > 1) out.push(cleanTable(grid, name));
    }
    if (!out.length)
      throw Error("No readable rows in the first ten SQLite tables.");
    return out;
  } finally {
    db.close();
  }
}
self.onmessage = async (e) => {
  try {
    const { bytes, ext } = e.data;
    let output = [];
    if (ext === "json") output = jsonData(bytes);
    else if (["db", "sqlite", "sqlite3"].includes(ext))
      output = await sqlite(bytes);
    else {
      importScripts("/common/xlsx.js");
      const a = new Uint8Array(bytes);
      const csv = ["csv", "tsv", "txt"].includes(ext);
      if (ext === "xlsx" && (a[0] !== 80 || a[1] !== 75))
        throw Error("Invalid XLSX. Re-export the workbook or save it as CSV.");
      if (
        ext === "xls" &&
        !((a[0] === 208 && a[1] === 207) || a[0] === 9 || a[0] === 80)
      )
        throw Error("Invalid XLS workbook. Export a CSV or XLSX copy.");
      if (ext === "xlsx") {
        const view = new DataView(bytes);
        let unzipped = 0;
        for (let j = 0; j < bytes.byteLength - 46; j++)
          if (a[j] === 80 && view.getUint32(j, true) === 0x02014b50) {
            unzipped += view.getUint32(j + 24, true);
            if (unzipped > 100 * 1024 * 1024)
              throw Error(
                "The expanded workbook is too large. Export a smaller CSV.",
              );
          }
      }
      const input = csv
        ? new TextDecoder(a[0] === 255 && a[1] === 254 ? "utf-16le" : "utf-8", {
            fatal: true,
          }).decode(a)
        : a;
      if (csv && input.includes("\u0000"))
        throw Error("Save the file as UTF-8 CSV.");
      const book = XLSX.read(input, {
        type: csv ? "string" : "array",
        raw: csv,
        cellDates: true,
        UTC: true,
        dense: true,
        sheetRows: 100002,
        cellFormula: false,
      });
      for (const name of book.SheetNames.slice(0, 12)) {
        const ws = book.Sheets[name];
        if (!ws?.["!ref"]) continue;
        const range = XLSX.utils.decode_range(ws["!fullref"] || ws["!ref"]);
        if (
          range.e.c > 199 ||
          range.e.r > 100000 ||
          (range.e.r + 1) * (range.e.c + 1) > 2000200
        )
          throw Error("This sheet is too large. Try a smaller export.");
        const grid = XLSX.utils.sheet_to_json(ws, {
          header: 1,
          defval: null,
          raw: true,
          blankrows: false,
        });
        if (grid.length < 2) continue;
        output.push(cleanTable(grid, book.SheetNames.length > 1 ? name : ""));
      }
    }
    if (!output.length)
      throw Error("No data found. Include a header and at least one row.");
    self.postMessage({ output });
  } catch (err) {
    self.postMessage({
      error: String(
        err?.message || "Cannot read the file. Check its format.",
      ).slice(0, 190),
    });
  }
};
