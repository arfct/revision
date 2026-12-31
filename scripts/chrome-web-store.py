#!/usr/bin/env python3
"""Uploads the extension to its Chrome Web Store item, or reads the item's state.

    scripts/chrome-web-store.py status
    scripts/chrome-web-store.py submit <zip>

`submit` uploads the package and sends it for review with STAGED_PUBLISH: once
Google approves it, it waits until a person publishes it in the dashboard.

The item is extension/store.json's: {"publisher": "...", "item": "..."}. The API can't
create an item, so the first package is uploaded by hand (docs/releasing.md).
Signs in as the service account in CWS_KEY_JSON, default
extension/keystore/service-account.json. Standard library and openssl only.
"""
import base64
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
API = "https://chromewebstore.googleapis.com"
SCOPE = "https://www.googleapis.com/auth/chromewebstore"


def b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def request(url: str, data: bytes | None = None, headers: dict | None = None, method: str | None = None) -> dict:
    try:
        with urllib.request.urlopen(urllib.request.Request(url, data, headers or {}, method=method), timeout=120) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        sys.exit(f"error: {error.code} from {urllib.parse.urlsplit(url).path}: {error.read().decode(errors='replace')[:600]}")


def token(key: dict) -> str:
    now = int(time.time())
    claims = {"iss": key["client_email"], "scope": SCOPE, "aud": key["token_uri"], "iat": now, "exp": now + 600}
    signing = f"{b64(json.dumps({'alg': 'RS256', 'typ': 'JWT'}).encode())}.{b64(json.dumps(claims).encode())}"
    with tempfile.NamedTemporaryFile("w", suffix=".pem") as f:  # Made with mode 600.
        f.write(key["private_key"])
        f.flush()
        signature = subprocess.run(["openssl", "dgst", "-sha256", "-sign", f.name], input=signing.encode(), capture_output=True, check=True).stdout
    body = urllib.parse.urlencode({"grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer", "assertion": f"{signing}.{b64(signature)}"})
    return request(key["token_uri"], body.encode())["access_token"]


def main() -> None:
    if sys.argv[1:] != ["status"] and not (len(sys.argv) == 3 and sys.argv[1] == "submit"):
        sys.exit(__doc__)
    store = ROOT / "extension/store.json"
    if not store.exists():
        sys.exit("error: no extension/store.json; the first package is uploaded by hand (docs/releasing.md)")
    item = json.loads(store.read_text())
    name = f"publishers/{item['publisher']}/items/{item['item']}"
    path = Path(os.environ.get("CWS_KEY_JSON", ROOT / "extension/keystore/service-account.json"))
    if not path.exists():
        sys.exit(f"error: no service account at {path} (docs/releasing.md)")
    auth = {"Authorization": f"Bearer {token(json.loads(path.read_text()))}"}

    def status() -> dict:
        return request(f"{API}/v2/{name}:fetchStatus", headers=auth)

    if sys.argv[1] == "status":
        print(json.dumps(status(), indent=2))
        return
    upload = request(f"{API}/upload/v2/{name}:upload", Path(sys.argv[2]).read_bytes(), {**auth, "Content-Type": "application/zip"}, "POST")
    state = upload.get("uploadState")
    for _ in range(30):
        if "IN_PROGRESS" not in str(state):
            break
        time.sleep(5)
        state = status().get("lastAsyncUploadState")
    if state != "SUCCEEDED":
        sys.exit(f"error: the upload ended as {state}")
    body = json.dumps({"publishType": "STAGED_PUBLISH", "blockOnWarnings": True}).encode()
    sent = request(f"{API}/v2/{name}:publish", body, {**auth, "Content-Type": "application/json"}, "POST")
    print(f"submitted for review: {sent.get('state')}. After approval, a person publishes it in the dashboard.")


if __name__ == "__main__":
    main()
