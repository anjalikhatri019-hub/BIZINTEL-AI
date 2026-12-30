"""Reuse a running local instance, otherwise start the packaged application."""
import json
import sys
import webbrowser
from urllib.request import urlopen


def main():
    for port in (3000, 3001, 8010):
        url = f"http://localhost:{port}"
        try:
            with urlopen(url + "/health", timeout=1) as response:
                health = json.load(response)
            if health.get("application") == "BIZINTEL AI" and health.get("status") == "healthy" and health.get("version") == "2.0.0":
                print("BIZINTEL AI is already running at " + url)
                if "--no-browser" not in sys.argv:
                    webbrowser.open(url)
                return
        except (OSError, ValueError):
            continue
    from run import run
    run()


if __name__ == "__main__":
    main()
