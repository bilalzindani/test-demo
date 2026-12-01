#!/bin/bash
# Final render of 'Little Light' (must complete within 3 hours on this machine).
#   1. fog pass (quarter res, path-traced volumes)
#   2. beauty pass (1920x804, 4 spp + OIDN, motion blur, DOF)  -- compositor follows at low priority
#   3. end title, encode with the final mix
set -uo pipefail
PY=/home/user/venv-film/bin/python
SRC=/home/user/test-demo/film/src
W=/home/user/film-work
OUT=${OUT:-$W/final}
LOG=$W/render_final.log
cd "$SRC"
mkdir -p "$OUT"
stamp() { echo "$(date '+%F %T') $*" | tee -a "$LOG"; }
T0=$(date +%s)
stamp "START final render"

stamp "fog pass"
$PY render_pass.py -- fog 1 480 1 $W/frames_fog 16 0.25 >> $W/fog.log 2>&1
stamp "fog pass done"

# compositor follows the beauty pass, one frame behind, at low priority
(
  f=1
  while [ $f -le 480 ]; do
    nxt=$(printf "%s/frames_beauty/%04d.exr" $W $((f + 1)))
    cur=$(printf "%s/frames_beauty/%04d.exr" $W $f)
    if [ -f "$nxt" ] || { [ $f -eq 480 ] && [ -f $W/beauty.done ]; }; then
      nice -n 19 $PY -c "import comp; comp.composite_frame($f, '$W/frames_beauty', '$W/frames_fog', '$OUT')" >> $W/comp.log 2>&1
      f=$((f + 1))
    else
      sleep 2
    fi
  done
  touch $W/comp.done
) &
CPID=$!

stamp "beauty pass"
rm -f $W/beauty.done
$PY render_pass.py -- beauty 1 480 1 $W/frames_beauty 4 >> $W/beauty.log 2>&1
touch $W/beauty.done
stamp "beauty pass done"
wait $CPID
stamp "composite done"

$PY title.py "$OUT" >> $W/title.log 2>&1
stamp "title done"
bash encode.sh "$OUT" $W/audio/mix_final.wav $W/little_light.mp4 | tee -a "$LOG"
T1=$(date +%s)
stamp "END final render; total $(( (T1 - T0) / 60 )) min $(( (T1 - T0) % 60 )) s"
