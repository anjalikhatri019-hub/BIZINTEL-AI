"""Read a local business export and return a JSON-friendly profile."""
import csv
import re
from datetime import date, time
from decimal import Decimal
from io import BytesIO, StringIO
from zipfile import ZipFile

import pandas as pd
from . import settings

TABLE_TYPES = {".csv", ".xlsx", ".xls"}
MAX_ROWS = settings.MAX_ROWS
MAX_COLUMNS = 200
MAX_CELLS = settings.MAX_CELLS
PREVIEW_ROWS = 5
PREVIEW_COLUMNS = 12


class DataError(ValueError):
    """A problem the person uploading a file can correct."""


def check_dimensions(rows, cols):
    if rows > MAX_ROWS or cols > MAX_COLUMNS or rows * cols > MAX_CELLS:
        raise DataError(f"Split the table into smaller files. Limits are {MAX_ROWS:,} rows, "
                        f"200 columns and {MAX_CELLS:,} cells per file.")


def read_csv(contents):
    # Keep codes like 001 and the text NA exactly as the business exported them.
    text = contents.decode("utf-8-sig")
    if "\x00" in text:
        raise DataError("Save this file as UTF-8 CSV and try again.")
    try:
        delimiter = csv.Sniffer().sniff(text[:8192], delimiters=",;\t|").delimiter
    except csv.Error:
        delimiter = ","
    records = csv.reader(StringIO(text, newline=""), delimiter=delimiter, strict=True)
    rows = []
    for record in records:
        if not record:
            continue
        if rows and len(record) != len(rows[0]):
            raise DataError(f"CSV line {records.line_num} has {len(record)} fields. "
                            f"The header has {len(rows[0])}.")
        check_dimensions(len(rows), len(record))
        rows.append(record)
    return pd.DataFrame(rows, dtype=object), None, None


def read_excel(contents, extension, sheet_name=None):
    # XLSX files are compressed. Check their expanded size before reading cells.
    if extension == ".xlsx":
        with ZipFile(BytesIO(contents)) as archive:
            cap = 20 if settings.CLOUD else 80
            if sum(part.file_size for part in archive.infolist()) > cap * 1024 * 1024:
                raise DataError(f"This workbook expands beyond {cap} MiB. Export one sheet as CSV.")
        from openpyxl import load_workbook

        # Stream worksheet rows to avoid building an oversized table in pandas.
        book = load_workbook(BytesIO(contents), read_only=True, data_only=True, keep_links=False)
        try:
            if not book.worksheets:
                raise DataError("This workbook contains no worksheets.")
            sheet = book[sheet_name] if sheet_name else book.worksheets[0]
            check_dimensions(max(0, (sheet.max_row or 1) - 1), sheet.max_column or 0)
            rows = []
            width = 0
            for row in sheet.iter_rows(values_only=True):
                width = max(width, len(row))
                check_dimensions(len(rows), width)
                rows.append(row)
            raw = pd.DataFrame(rows, dtype=object).dropna(how="all", axis=1)
            return raw, sheet.title, len(book.worksheets)
        finally:
            book.close()

    with pd.ExcelFile(BytesIO(contents), engine="xlrd") as book:
        if not book.sheet_names:
            raise DataError("This workbook contains no worksheets.")
        first = sheet_name or book.sheet_names[0]
        sheet = book.book.sheet_by_name(first)
        check_dimensions(max(0, sheet.nrows - 1), sheet.ncols)
        # Read the headings as data first, so we can check blank or repeated names.
        raw = book.parse(sheet_name=first, header=None, dtype=object,
                         keep_default_na=False, nrows=MAX_ROWS + 2)
        check_dimensions(max(0, len(raw) - 1), raw.shape[1])
        return raw, first, len(book.sheet_names)


def normalise(value):
    if pd.isna(value) or (isinstance(value, str) and not value.strip()):
        return None
    return value


def display(value, limit=120):
    """Convert dates and other values to bounded text for the browser."""
    if value is None or pd.isna(value):
        return None
    if isinstance(value, (date, time)):
        value = value.isoformat().removesuffix("T00:00:00")
    text = str(value)
    return text if len(text) <= limit else text[:limit - 1] + "…"


def number(value):
    # Recognise plain numbers and grouped amounts such as 1,20,000.50.
    text = str(value).strip().removeprefix("₹").strip()
    if not re.fullmatch(r"[+-]?(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d+)?", text):
        return None
    if len(text) > 25 or re.match(r"^[+-]?0\d", text):
        return None
    return Decimal(text.replace(",", ""))


def describe_column(name, series):
    known = series.dropna()
    summary = {"name": name, "missing": int(series.isna().sum()),
               "unique": int(known.nunique()), "type": "Text"}
    if known.empty:
        summary["type"] = "Empty"
    elif all(isinstance(v, (date, time)) for v in known):
        summary["type"] = "Date/time"
    elif all(isinstance(v, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", v) for v in known):
        if pd.to_datetime(known, format="%Y-%m-%d", errors="coerce").notna().all():
            summary["type"] = "Date/time"
    elif all(isinstance(v, bool) for v in known):
        summary["type"] = "Boolean"
    elif not re.search(r"\b(id|code|sku|pin|phone|mobile|postcode|zip)\b", name.lower().replace("_", " ")):
        numbers = [number(v) for v in known]
        if all(v is not None for v in numbers):
            total = sum(numbers, Decimal(0))
            summary.update(type="Number", minimum=float(min(numbers)),
                           mean=round(float(total / len(numbers)), 4),
                           maximum=float(max(numbers)))
            # Only sum a clearly labelled rupee sales column. Never guess the currency.
            if name.casefold() in {"sales (inr)", "sales (₹)", "sales inr", "sales_inr"}:
                summary["sales_inr"] = float(total)
    return summary


def profile_data(contents: bytes, extension: str, sheet_name=None, header_row=1) -> dict:
    """Profile a table and return the active records for the local dashboard."""
    if extension not in TABLE_TYPES:
        raise DataError("Choose a CSV, XLSX or XLS file for analysis.")
    try:
        raw, sheet, sheet_count = (read_csv(contents) if extension == ".csv"
                                   else read_excel(contents, extension, sheet_name))
    except DataError:
        raise
    except UnicodeDecodeError as exc:
        raise DataError("Save this CSV using UTF-8 encoding and try again.") from exc
    except ImportError as exc:
        raise DataError("The Excel reader is missing. Check openpyxl and xlrd in the backend environment.") from exc
    except Exception as exc:
        raise DataError("Could not read this file. Check its format and remove any password protection.") from exc

    if not isinstance(header_row, int) or not 1 <= header_row <= 100:
        raise DataError("Choose a header row between 1 and 100.")
    raw = raw.iloc[header_row - 1:].dropna(how="all", axis=1)
    if raw.empty:
        raise DataError("The table is empty. Include column headings and at least one data row.")
    headers = [str(v).strip() if normalise(v) is not None else "" for v in raw.iloc[0]]
    if not all(headers) or len(set(h.casefold() for h in headers)) != len(headers):
        raise DataError("Give every column a different, non-blank heading in the first row.")
    if any(len(h) > 160 for h in headers):
        raise DataError("Use column headings of at most 160 characters.")

    # Keep the user's original file intact. Only the in-memory table is profiled.
    df = raw.iloc[1:].copy()
    df.columns = headers
    for name in headers:
        df[name] = pd.Series([normalise(v) for v in df[name]], index=df.index, dtype=object)
    df = df.dropna(how="all")
    if df.empty or df.isna().all().all():
        raise DataError("No data rows found under the headings.")
    columns = [describe_column(name, df[name]) for name in headers]
    sales_fields = [col for col in columns if "sales_inr" in col]
    sales = sales_fields[0] if len(sales_fields) == 1 else None
    preview = df.iloc[:PREVIEW_ROWS, :PREVIEW_COLUMNS]
    # For multi-sheet workbooks, the browser worker reads the full set of tabs
    # from the original workbook, so we avoid also transferring the first sheet.
    def cell(value):
        if value is None or pd.isna(value):
            return None
        if isinstance(value, (str, int, bool)):
            return value
        if isinstance(value, float):
            return value if abs(value) < float("inf") else None
        return display(value, 32768)

    tables = [{
        "tab": sheet if (sheet_count or 1) > 1 else "", "headers": headers,
        "rows": [[cell(v) for v in row] for row in df.itertuples(index=False, name=None)]
    }]
    return {
        "tables": tables,
        "sheet": sheet,
        "sheet_count": sheet_count,
        "rows": len(df),
        "columns": len(headers),
        "missing_values": int(df.isna().sum().sum()),
        "duplicate_rows": int(df.duplicated().sum()),
        "sales_inr": sales["sales_inr"] if sales else None,
        "sales_column": sales["name"] if sales else None,
        "column_summary": columns,
        "preview_headers": list(preview.columns),
        "preview": [[display(v) for v in row]
                    for row in preview.itertuples(index=False, name=None)],
    }
