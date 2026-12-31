"""Run imports in an isolated process which can be stopped on browser cancellation."""
import asyncio
import json
import multiprocessing
import time
from fastapi import HTTPException
from .data_processor import DataError, profile_data
from .workbooks import inspect_workbook
from . import settings


def calculate(action, contents, extension, selection, channel):
    try:
        if action == "inspect":
            result = {"sheets": inspect_workbook(contents, extension)}
        else:
            choices = json.loads(selection) if selection else [{"name": "", "header": 1}]
            if not isinstance(choices, list) or not 1 <= len(choices) <= 12:
                raise DataError("Select one to twelve worksheets.")
            tables, warnings = [], []
            for choice in choices:
                if not isinstance(choice, dict) or not isinstance(choice.get("name"), str):
                    raise DataError("Invalid worksheet selection.")
                try:
                    data = profile_data(contents, extension, None if extension == ".csv" else choice["name"] or None,
                                        choice.get("header", 1))
                    tables.extend(data["tables"])
                    if settings.CLOUD and sum(len(t["rows"]) * len(t["headers"]) for t in tables) > settings.MAX_CELLS:
                        channel.send({"error": "Select fewer worksheets. Combined imports are limited to 500,000 cells."})
                        return
                except DataError as exc:
                    warnings.append(choice["name"] + ": " + str(exc))
            if not tables:
                raise DataError("; ".join(warnings))
            result = {"tables": tables, "warnings": warnings, "status": "success"}
        channel.send({"result": result})
    except (DataError, ValueError, TypeError) as exc:
        channel.send({"error": str(exc)})
    except Exception:
        channel.send({"error": "The import could not finish. Check the file and try a smaller worksheet."})
    finally:
        channel.close()


async def run_job(request, action, contents, extension, selection=""):
    context = multiprocessing.get_context("spawn")
    reader, writer = context.Pipe(duplex=False)
    process = context.Process(target=calculate, args=(action, contents, extension, selection, writer), daemon=True)
    process.start(); writer.close()
    started = time.monotonic()
    try:
        while True:
            if await request.is_disconnected():
                raise HTTPException(499, "Import cancelled.")
            if time.monotonic() - started > (20 if settings.CLOUD else 60):
                raise HTTPException(408, "Import timed out. Try a smaller worksheet.")
            if reader.poll():
                data = await asyncio.to_thread(reader.recv)
                if "error" in data:
                    raise HTTPException(422, data["error"])
                return data["result"]
            if not process.is_alive():
                raise HTTPException(422, "The import worker stopped. Try a smaller file.")
            await asyncio.sleep(.05)
    finally:
        if process.is_alive():
            process.terminate()
        await asyncio.to_thread(process.join, 3)
        reader.close()
