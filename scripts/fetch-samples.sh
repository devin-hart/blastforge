#!/usr/bin/env bash
# Builds public/samples/*.ogg from the DrumGizmo Muldjord Kit (CC-BY-4.0).
# Source: https://github.com/sfzinstruments/DrumGizmo.MuldjordKit
# Each output = close mic (if any) + overheads, summed to mono, trimmed, faded, Ogg Vorbis.
# Velocity layer indices come from the kit's Data/region/*.txt files.
# Requires: curl, ffmpeg.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CACHE="$ROOT/scripts/.cache"
OUT="$ROOT/public/samples"
BASE="https://raw.githubusercontent.com/sfzinstruments/DrumGizmo.MuldjordKit/master/DrumGizmo/MuldjordKit/Samples"
mkdir -p "$CACHE" "$OUT"

command -v ffmpeg >/dev/null || { echo "fetch-samples: ffmpeg not found" >&2; exit 1; }

fetch() { # instrument index mic
  local f="$2-$1-$3.flac"
  if [[ ! -s "$CACHE/$f" ]]; then
    curl -fsSL "$BASE/$1/$f" -o "$CACHE/$f" || { echo "fetch-samples: download failed: $1/$f" >&2; exit 1; }
  fi
  echo "$CACHE/$f"
}

# name instrument index closeMic(or -) seconds [extra ffmpeg filter]
build() {
  local name=$1 inst=$2 idx=$3 close=$4 secs=$5 extra=${6:-}
  local inputs=() weights=()
  if [[ "$close" != "-" ]]; then inputs+=(-i "$(fetch "$inst" "$idx" "$close")"); weights+=(1); fi
  inputs+=(-i "$(fetch "$inst" "$idx" OHL)" -i "$(fetch "$inst" "$idx" OHR)")
  weights+=(0.6 0.6)
  local n=${#weights[@]}
  local fade_start
  fade_start=$(awk "BEGIN{print $secs*0.6}")
  local fade_len
  fade_len=$(awk "BEGIN{print $secs*0.4}")
  local chain="amix=inputs=$n:weights=${weights[*]}:normalize=0,pan=mono|c0=c0"
  [[ -n "$extra" ]] && chain="$chain,$extra"
  chain="$chain,atrim=0:$secs,afade=t=out:st=$fade_start:d=$fade_len,alimiter=limit=0.95"
  ffmpeg -nostdin -loglevel error -y "${inputs[@]}" -filter_complex "$chain" \
    -ac 1 -ar 44100 -c:a libvorbis -q:a 2 "$OUT/$name.ogg"
  echo "built $name.ogg"
}

build kick_hard   KdrumR      27 KdrumR    0.8
build kick_soft   KdrumR      4  KdrumR    0.8
build snare_hard  Snare       56 Snare_top 1.0
build snare_soft  Snare       20 Snare_top 1.0
build tom_high    Tom1        9  Tom1      1.2
build tom_mid     Tom3        10 Tom3      1.2
build tom_floor   Tom4        11 Tom4      1.4
build hat_closed  HihatClosed 22 Hihat     0.5
build hat_pedal   HihatClosed 11 Hihat     0.4
build hat_open    HihatOpen   18 Hihat     1.5
build ride        RideR       9  RideR     2.0
build ride_bell   RideRBell   8  RideR     2.0
build china       China       10 -         2.2
build crash       CrashL      9  -         2.5
build crash2      CrashR      10 -         2.5
# No splash in the kit: soft CrashR pitched up ~7 semitones and shortened.
build splash      CrashR      6  -         1.2 "asetrate=44100*1.5,aresample=44100"

du -ch "$OUT"/*.ogg | tail -n 1
