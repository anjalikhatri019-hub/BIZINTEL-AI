"""Bounded workbook inspection; no files are written to disk."""
from io import BytesIO
from itertools import islice
from zipfile import ZipFile
from .data_processor import DataError, display, normalise, read_csv
from . import settings


def inspect_workbook(contents, extension):
    def preview(name, rows):
        values = [[display(normalise(v), 180) for v in row[:200]] for row in islice(rows, 20)]
        header = next((i + 1 for i, row in enumerate(values)
                       if sum(v is not None for v in row) >= 2), 1)
        return {"name": name, "preview": values, "header": header,
                "empty": not any(any(v is not None for v in row) for row in values)}
    try:
        if extension == ".csv":
            raw, _, _ = read_csv(contents)
            return [preview("CSV", raw.itertuples(index=False, name=None))]
        if extension == ".xlsx":
            with ZipFile(BytesIO(contents)) as archive:
                cap = 20 if settings.CLOUD else 80
                if sum(e.file_size for e in archive.infolist()) > cap * 1024 * 1024:
                    raise DataError(f"Workbook expands beyond {cap} MiB. Export a smaller worksheet.")
            from openpyxl import load_workbook
            book = load_workbook(BytesIO(contents), read_only=True, data_only=True, keep_links=False)
            try:
                return [preview(s.title, s.iter_rows(values_only=True)) for s in book.worksheets[:12]]
            finally:
                book.close()
        if extension == ".xls":
            import xlrd
            book = xlrd.open_workbook(file_contents=contents, on_demand=True)
            try:
                return [preview(s.name, (s.row_values(i) for i in range(min(20, s.nrows))))
                        for s in (book.sheet_by_index(i) for i in range(min(12, book.nsheets)))]
            finally:
                book.release_resources()
        raise DataError("Preview supports CSV, XLSX and XLS files.")
    except DataError:
        raise
    except Exception as exc:
        raise DataError("Cannot inspect this file. Check its format and password protection.") from exc
