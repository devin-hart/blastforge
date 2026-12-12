#!/usr/bin/env bash
# Builds public/samples/*.ogg + manifest.json from the DrumGizmo Muldjord Kit (CC-BY-4.0).
# Source: https://github.com/sfzinstruments/DrumGizmo.MuldjordKit
# Each file = close mic (if any) + overheads, summed to mono, trimmed, faded, Ogg Vorbis.
# Velocity layers / take indices come from the kit's Data/region/*.txt (lovel/hivel per region).
# Requires: curl, ffmpeg.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CACHE="$ROOT/scripts/.cache"
OUT="$ROOT/public/samples"
BASE="https://raw.githubusercontent.com/sfzinstruments/DrumGizmo.MuldjordKit/master/DrumGizmo/MuldjordKit/Samples"
mkdir -p "$CACHE" "$OUT"
rm -f "$OUT"/*.ogg "$OUT"/manifest.json

command -v ffmpeg >/dev/null || { echo "fetch-samples: ffmpeg not found" >&2; exit 1; }

fetch() { # instrument index mic
  local f="$2-$1-$3.flac"
  if [[ ! -s "$CACHE/$f" ]]; then
    curl -fsSL "$BASE/$1/$f" -o "$CACHE/$f" || { echo "fetch-samples: download failed: $1/$f" >&2; exit 1; }
  fi
  echo "$CACHE/$f"
}

render() { # outName instrument index closeMic(or -) seconds extraFilter
  local name=$1 inst=$2 idx=$3 close=$4 secs=$5 extra=$6
  local inputs=() weights=()
  if [[ "$close" != "-" ]]; then inputs+=(-i "$(fetch "$inst" "$idx" "$close")"); weights+=(1); fi
  inputs+=(-i "$(fetch "$inst" "$idx" OHL)" -i "$(fetch "$inst" "$idx" OHR)")
  weights+=(0.6 0.6)
  local fade_start fade_len
  fade_start=$(awk "BEGIN{print $secs*0.6}")
  fade_len=$(awk "BEGIN{print $secs*0.4}")
  local chain="amix=inputs=${#weights[@]}:weights=${weights[*]}:normalize=0,pan=mono|c0=c0"
  [[ -n "$extra" ]] && chain="$chain,$extra"
  chain="$chain,atrim=0:$secs,afade=t=out:st=$fade_start:d=$fade_len,alimiter=limit=0.95"
  ffmpeg -nostdin -loglevel error -y "${inputs[@]}" -filter_complex "$chain" \
    -ac 1 -ar 44100 -c:a libvorbis -q:a 2 "$OUT/$name.ogg"
}

MANIFEST=""   # JSON body, built per sample key
CURRENT_KEY=""
LAYERS=""

begin() { CURRENT_KEY=$1; LAYERS=""; }
end() {
  [[ -n "$MANIFEST" ]] && MANIFEST+=$',\n'
  MANIFEST+="  \"$CURRENT_KEY\": [${LAYERS}]"
  echo "built $CURRENT_KEY"
}

# layer minVelocity instrument closeMic seconds extraFilter takeIndex...
layer() {
  local minv=$1 inst=$2 close=$3 secs=$4 extra=$5
  shift 5
  local files="" letter=a
  for idx in "$@"; do
    local name="${CURRENT_KEY}_v${minv}_${letter}"
    render "$name" "$inst" "$idx" "$close" "$secs" "$extra"
    [[ -n "$files" ]] && files+=", "
    files+="\"$name\""
    letter=$(echo "$letter" | tr 'a-y' 'b-z')
  done
  [[ -n "$LAYERS" ]] && LAYERS+=", "
  LAYERS+="{ \"minVelocity\": $minv, \"files\": [$files] }"
}

SPLASH="asetrate=44100*1.5,aresample=44100" # no splash in the kit: CrashR pitched up ~7 semitones

begin kick
layer 1   KdrumR KdrumR 0.8 "" 2 3
layer 51  KdrumR KdrumR 0.8 "" 4 5
layer 77  KdrumR KdrumR 0.8 "" 10 11
layer 102 KdrumR KdrumR 0.8 "" 20 21
end
begin snare
layer 1   Snare Snare_top 1.0 "" 10 11
layer 51  Snare Snare_top 1.0 "" 20 21
layer 77  Snare Snare_top 1.0 "" 34 35
layer 102 Snare Snare_top 1.0 "" 50 51
end
begin hat_closed
layer 1   HihatClosed Hihat 0.5 "" 6 7
layer 51  HihatClosed Hihat 0.5 "" 11 12
layer 102 HihatClosed Hihat 0.5 "" 20 21
end
begin hat_pedal  # no pedal articulation in the kit: soft closed hat
layer 1   HihatClosed Hihat 0.4 "" 11
end
begin hat_open
layer 1   HihatOpen Hihat 1.5 "" 4
layer 51  HihatOpen Hihat 1.5 "" 8
layer 102 HihatOpen Hihat 1.5 "" 15
end
begin ride
layer 1   RideR RideR 2.0 "" 2 3
layer 64  RideR RideR 2.0 "" 5 6
layer 96  RideR RideR 2.0 "" 7 8
end
begin ride_bell
layer 1   RideRBell RideR 2.0 "" 3
layer 64  RideRBell RideR 2.0 "" 5
layer 96  RideRBell RideR 2.0 "" 7
end
begin tom_high
layer 1   Tom1 Tom1 1.2 "" 3
layer 64  Tom1 Tom1 1.2 "" 5
layer 96  Tom1 Tom1 1.2 "" 7
end
begin tom_mid
layer 1   Tom3 Tom3 1.2 "" 3
layer 64  Tom3 Tom3 1.2 "" 5
layer 96  Tom3 Tom3 1.2 "" 8
end
begin tom_floor
layer 1   Tom4 Tom4 1.4 "" 3
layer 64  Tom4 Tom4 1.4 "" 6
layer 96  Tom4 Tom4 1.4 "" 9
end
begin china
layer 1   China - 2.2 "" 5
layer 96  China - 2.2 "" 8
end
begin crash
layer 1   CrashL - 2.5 "" 5
layer 96  CrashL - 2.5 "" 7
end
begin crash2
layer 1   CrashR - 2.5 "" 6
layer 96  CrashR - 2.5 "" 9
end
begin splash
layer 1   CrashR - 1.2 "$SPLASH" 3
layer 96  CrashR - 1.2 "$SPLASH" 6
end

printf '{\n%s\n}\n' "$MANIFEST" > "$OUT/manifest.json"
echo "$(ls "$OUT"/*.ogg | wc -l) files, $(du -ch "$OUT"/*.ogg | tail -n 1 | cut -f1) total"
