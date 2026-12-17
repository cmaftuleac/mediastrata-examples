#!/usr/bin/env bash
# Dub one video with the MediaStrata REST API, using curl and jq.
#
#   export MEDIASTRATA_KEY="msk_..."
#   ./dub.sh interview.mp4 es,fr
#
# Needs curl, jq, and ffprobe (to read the video's length for the estimate). Files up to 64 MiB go in one
# request; larger ones need the resumable upload (POST /uploads/resumable), see the API reference.
set -euo pipefail

FILE="${1:?usage: dub.sh <video file> <languages, e.g. es,fr>}"
LANGS="${2:?usage: dub.sh <video file> <languages, e.g. es,fr>}"
: "${MEDIASTRATA_KEY:?export MEDIASTRATA_KEY first (an API key from your account page)}"
API="${MEDIASTRATA_API:-https://mediastrata.pro/api/v1}"
AUTH=(-H "Authorization: Bearer $MEDIASTRATA_KEY")

api() { # api METHOD PATH [curl args...]
  local method="$1" path="$2"; shift 2
  curl -sS --fail-with-body -X "$method" "${AUTH[@]}" "$API$path" "$@"
}

# 1. The key works and names your account.
api GET /account | jq '{email: .email, name: .name}'

# 2. What the order would use and cost now.
SECONDS_LONG=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$FILE")
api GET "/orders/estimate?seconds=$SECONDS_LONG&languages=$LANGS" | jq .estimate
read -r -p "Place this order? It spends trial minutes, plan minutes or money. [y/N] " ok
[ "$ok" = "y" ] || { echo "Nothing ordered."; exit 0; }

# 3. Upload the file as raw bytes; the name goes URL-encoded in X-File-Name.
NAME=$(jq -rn --arg n "$(basename "$FILE")" '$n|@uri')
UPLOAD_ID=$(api POST /uploads -H "Content-Type: application/octet-stream" -H "X-File-Name: $NAME" \
  --data-binary @"$FILE" | jq -r .id)
echo "upload $UPLOAD_ID"

# 4. Order the dub. orderKey makes a retry of this call return the same order instead of a second one.
BODY=$(jq -n --arg langs "$LANGS" --arg up "$UPLOAD_ID" --arg title "$(basename "$FILE")" \
  --argjson secs "$SECONDS_LONG" --arg key "example-$UPLOAD_ID" \
  '{targetLanguages: ($langs|split(",")), orderKey: $key,
    videos: [{key: "file1", title: $title, estimatedSeconds: $secs, uploadId: $up}]}')
ORDER=$(api POST /orders -H "Content-Type: application/json" -d "$BODY" | jq '.orders[0]')
ORDER_ID=$(jq -r .id <<<"$ORDER"); VIDEO_ID=$(jq -r .videoId <<<"$ORDER")
echo "order $ORDER_ID, video $VIDEO_ID"

# 5. Wait for the file check and the payment: the order gets a jobId, or stops with a reason.
while :; do
  ORDER=$(api GET "/orders/$ORDER_ID")
  STAGE=$(jq -r .stage <<<"$ORDER")
  echo "order stage: $STAGE"
  case "$STAGE" in
    started) JOB_ID=$(jq -r .jobId <<<"$ORDER"); break ;;
    rejected|stopped|paid) jq '{stage, reason, check}' <<<"$ORDER"
      echo "The order needs you: open the video's page on mediastrata.pro."; exit 1 ;;
  esac
  sleep 10
done

# 6. Follow the dub until the job is complete.
while :; do
  JOB=$(api GET "/videos/$VIDEO_ID/jobs/$JOB_ID")
  echo "job: $(jq -r '.status + " / " + (.phase // "")' <<<"$JOB")"
  [ "$(jq -r '.completion != null' <<<"$JOB")" = "true" ] && break
  case "$(jq -r .status <<<"$JOB")" in
    awaiting_transcript_review|awaiting_casting)
      echo "The job waits for your approval (an opt-in setting): approve it on mediastrata.pro or via the API." ;;
  esac
  sleep 30
done

# 7. Download every delivered file: dubbed video, audio and subtitles per language.
mkdir -p downloads
api GET "/videos/$VIDEO_ID/jobs/$JOB_ID/outcomes" | tee /dev/stderr \
  | jq -r '.outputs[] | [.outputId, .language, .kind] | @tsv' |
while IFS=$'\t' read -r OUT LANG KIND; do
  URL=$(api GET "/videos/$VIDEO_ID/jobs/$JOB_ID/media/$OUT/link" | jq -r .url)
  curl -sS --fail -o "downloads/$LANG-$KIND-$OUT" "$URL"
  echo "saved downloads/$LANG-$KIND-$OUT"
done
