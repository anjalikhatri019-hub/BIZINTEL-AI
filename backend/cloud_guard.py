"""Small, bounded admission controls for the single-worker free service."""
import time
from collections import OrderedDict


class RateLimit:
    def __init__(self):
        self.entries = OrderedDict()

    def allow(self, key, limit, window=60):
        now = time.monotonic()
        start, count = self.entries.pop(key, (now, 0))
        if now - start >= window:
            start, count = now, 0
        self.entries[key] = (start, count + 1)
        while len(self.entries) > 2048:
            self.entries.popitem(last=False)
        return count < limit


rates = RateLimit()
# Admission happens synchronously in the event loop before awaiting a request.
active_writes = 0
