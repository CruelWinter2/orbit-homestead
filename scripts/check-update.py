#!/usr/bin/env python3
"""Downloads the published build the way the phone apps do and checks every file's SHA-256."""
import hashlib
import json
import sys
import urllib.parse
import urllib.request

SITE = "https://cruelwinter.org/orbit/"
# the content network can answer apps and browsers differently, so both are tried
CALLERS = [{"User-Agent": "okhttp/4.12.0"}, {"User-Agent": "Mozilla/5.0", "Accept": "text/html,*/*"}]


def get(name, query, headers):
    url = SITE + urllib.parse.quote(name) + "?" + query
    with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=60) as r:
        return r.read()


listing = json.loads(get("files.json", "t=check", CALLERS[0]))
bad = [
    name
    for name, want in listing["files"]
    for caller in CALLERS
    if hashlib.sha256(get(name, "h=" + want, caller)).hexdigest() != want
]
if bad:
    sys.exit("These files don't arrive as published, so phones will refuse the update: " + ", ".join(sorted(set(bad))))
print(f"Build {listing['build']}: all {len(listing['files'])} files arrive as published.")
