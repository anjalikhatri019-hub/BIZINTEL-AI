"""Start one loopback server for the exported Next.js site and Python APIs."""
import socket
import sys
import threading
import time
import webbrowser
from pathlib import Path
from urllib.request import urlopen

import uvicorn
from backend.main import app
from backend.integrations import PAIR


def open_when_ready(url):
    for _ in range(50):
        try:
            with urlopen(url + "/health", timeout=1) as result:
                if result.status == 200 and b"BIZINTEL AI" in result.read():
                    webbrowser.open(url)
                    return
        except OSError:
            pass
        time.sleep(0.2)


def run():
    if not (Path(__file__).parent / "out" / "index.html").exists():
        sys.exit("The out folder is missing. Extract the entire ZIP, then start again.")
    # Reserve an available port before opening a tab, even if the older project is running.
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        for port in (3000, 3001, 8010, 0):
            try:
                sock.bind(("127.0.0.1", port))
                break
            except OSError:
                if not port:
                    raise
        url = "http://localhost:" + str(sock.getsockname()[1])
        print("\nBIZINTEL AI is starting at " + url)
        print("Optional pairing code for your private hosted site only:")
        print(str(sock.getsockname()[1]) + "-" + PAIR)
        print("This code gives access to the local connector until you stop the app. Keep it private.")
        print("Keep this window open while you work. Press Ctrl+C when finished.\n")
        server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=sock.getsockname()[1],
                                               use_colors=False, access_log=False))
        if "--no-browser" not in sys.argv:
            threading.Thread(target=open_when_ready, args=(url,), daemon=True).start()
        server.run(sockets=[sock])


if __name__ == "__main__":
    run()
