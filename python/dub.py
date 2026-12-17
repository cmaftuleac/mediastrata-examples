"""Dub one video with the MediaStrata REST API. Standard library only (Python 3.9+).

    export MEDIASTRATA_KEY="msk_..."
    python3 dub.py interview.mp4 es,fr 754.2

The third argument is the video's length in seconds, used for the estimate (the order is charged for the length
the server measures). Files up to 64 MiB go in one request; larger ones need the resumable upload
(POST /uploads/resumable), see https://mediastrata.pro/docs/api.
"""

import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

API = os.environ.get("MEDIASTRATA_API", "https://mediastrata.pro/api/v1")
KEY = os.environ.get("MEDIASTRATA_KEY") or sys.exit("export MEDIASTRATA_KEY first (an API key from your account page)")
# urllib's default User-Agent is blocked at the network edge: always send your own.
USER_AGENT = "mediastrata-examples/1.0"


def api(method, path, body=None, headers=None):
    """One API call; returns the decoded JSON answer, or raises with the server's error body."""
    data = None
    h = {"Authorization": f"Bearer {KEY}", "User-Agent": USER_AGENT, **(headers or {})}
    if isinstance(body, (bytes, bytearray)):
        data = bytes(body)
    elif body is not None:
        data = json.dumps(body).encode()
        h["Content-Type"] = "application/json"
    req = urllib.request.Request(API + path, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(req, timeout=300) as res:
            return json.loads(res.read() or b"null")
    except urllib.error.HTTPError as err:
        raise SystemExit(f"{method} {path}: {err.code} {err.read().decode(errors='replace')}")


def main():
    if len(sys.argv) != 4:
        sys.exit("usage: dub.py <video file> <languages, e.g. es,fr> <length in seconds>")
    path, langs, seconds = sys.argv[1], sys.argv[2].split(","), float(sys.argv[3])
    name = os.path.basename(path)

    # 1. What the order would use and cost now.
    q = urllib.parse.urlencode({"seconds": seconds, "languages": ",".join(langs)})
    print(json.dumps(api("GET", f"/orders/estimate?{q}")["estimate"], indent=2))
    if input("Place this order? It spends trial minutes, plan minutes or money. [y/N] ").strip() != "y":
        return print("Nothing ordered.")

    # 2. Upload the file as raw bytes; the name goes URL-encoded in X-File-Name.
    with open(path, "rb") as f:
        upload = api("POST", "/uploads", f.read(),
                     {"Content-Type": "application/octet-stream", "X-File-Name": urllib.parse.quote(name)})
    print("upload", upload["id"])

    # 3. Order the dub. orderKey makes a retry of this call return the same order instead of a second one.
    order = api("POST", "/orders", {
        "targetLanguages": langs,
        "orderKey": f"example-{upload['id']}",
        "videos": [{"key": "file1", "title": name, "estimatedSeconds": seconds, "uploadId": upload["id"]}],
    })["orders"][0]
    video_id = order["videoId"]
    print("order", order["id"], "video", video_id)

    # 4. Wait for the file check and the payment: the order gets a jobId, or stops with a reason.
    while order["stage"] != "started":
        if order["stage"] in ("rejected", "stopped", "paid"):
            sys.exit(f"The order needs you ({order['stage']}: {order.get('reason') or order.get('check')}); "
                     "open the video's page on mediastrata.pro.")
        time.sleep(10)
        order = api("GET", f"/orders/{order['id']}")
        print("order stage:", order["stage"])
    job_id = order["jobId"]

    # 5. Follow the dub until the job is complete.
    while True:
        job = api("GET", f"/videos/{video_id}/jobs/{job_id}")
        print("job:", job["status"], "/", job.get("phase"))
        if job.get("completion") is not None:
            break
        if job["status"] in ("awaiting_transcript_review", "awaiting_casting"):
            print("The job waits for your approval (an opt-in setting): approve it on mediastrata.pro or via the API.")
        time.sleep(30)

    # 6. Download every delivered file: dubbed video, audio and subtitles per language.
    outcomes = api("GET", f"/videos/{video_id}/jobs/{job_id}/outcomes")
    for lang in outcomes["languages"]:
        print(lang["language"], lang["status"], lang.get("notes") or "")
    os.makedirs("downloads", exist_ok=True)
    for out in outcomes["outputs"]:
        link = api("GET", f"/videos/{video_id}/jobs/{job_id}/media/{out['outputId']}/link")
        target = os.path.join("downloads", f"{out['language']}-{out['kind']}-{out['outputId']}")
        req = urllib.request.Request(link["url"], headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=600) as res, open(target, "wb") as f:
            while chunk := res.read(1 << 20):
                f.write(chunk)
        print("saved", target)


if __name__ == "__main__":
    main()
