#!/usr/bin/env bash
# 웹에서 소리를 켠 사람에게 보낼 소리 파일을 만든다: sounds/*.wav → apps/web/public/wall/<버전>/sounds/*.mp3
# 되풀이하는 소리는 앞뒤로 0.1초씩 더 감아 둔다 — mp3는 앞뒤에 빈틈이 생기므로, 가운데 한 바퀴만 되풀이하면 이음매가 없다(wallSound.ts).
# 파일을 1년 캐시하므로 소리를 고치면 버전을 올리고 wallSound.ts의 BASE도 같이 바꾼다.
#   apps/wall/tools/pack_sounds.sh v4
set -euo pipefail
VERSION="${1:?버전을 적어 주세요 (예: v3)}"
WALL="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$WALL/../web/public/wall/$VERSION/sounds"
LOOPS=" low rain sand water silk wipe scales brush strings knife flutter paper tray sink wood beads "

mkdir -p "$OUT"
for FILE in "$WALL"/sounds/*.wav; do
  NAME="$(basename "$FILE" .wav)"
  RATE=64k; [ "$NAME" = low ] && RATE=40k
  if [[ "$LOOPS" == *" $NAME "* ]]; then
    LONG="$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$FILE")"
    FILTER="[0]asplit=3[a][b][c];[a]atrim=start=$(python3 -c "print($LONG - 0.1)"),asetpts=PTS-STARTPTS[x];[c]atrim=end=0.1,asetpts=PTS-STARTPTS[z];[x][b][z]concat=n=3:v=0:a=1"
  else
    FILTER="[0]anull"
  fi
  ffmpeg -v error -y -i "$FILE" -filter_complex "$FILTER" -ac 1 -ar 32000 -c:a libmp3lame -b:a "$RATE" -map_metadata -1 "$OUT/$NAME.mp3"
done
du -sh "$OUT"
