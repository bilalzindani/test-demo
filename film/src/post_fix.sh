#!/bin/bash
# Fix-ups found while reviewing the final render, applied before delivery:
#  - frames 168-196: stronger ember (rendered in parallel at low priority with the updated scene)
#  - frames composited before the shot-2/shot-4 grade change: re-composite
#  - regenerate ember SFX + mix to match; re-encode
set -uo pipefail
PY=/home/user/venv-film/bin/python
SRC=/home/user/test-demo/film/src
W=/home/user/film-work
LOG=$W/render_final.log
stamp() { echo "$(date '+%F %T') $*" | tee -a "$LOG"; }
cd "$SRC"
until grep -q "END final render" "$LOG" 2>/dev/null; do sleep 5; done
until [ -f $W/ember.done ]; do sleep 5; done
stamp "post-fix: ember frames 168-196 in place"
cp $W/frames_ember/01[6-9][0-9].exr $W/frames_beauty/ 2>/dev/null
REF=$W/grade_change.ref
$PY -c "
import os, comp
W = '$W'
ref = os.path.getmtime('$REF')
todo = list(range(168, 197)) + [f for f in range(289, 385) if os.path.getmtime(f'{W}/final/{f:04d}.png') < ref]
print('recomposite', len(todo), 'frames')
for f in todo:
    comp.composite_frame(f, f'{W}/frames_beauty', f'{W}/frames_fog', f'{W}/final')
" 2>&1 | tee -a "$LOG"
stamp "post-fix: sound"
$PY ../audio/sfx.py $W/audio >> $W/audio.log 2>&1
$PY ../audio/mix.py $W/audio $W/audio/mix_final.wav >> $W/audio.log 2>&1
tail -1 $W/audio.log | tee -a "$LOG"
stamp "post-fix: encode"
bash encode.sh $W/final $W/audio/mix_final.wav $W/little_light.mp4 | tee -a "$LOG"
T0=$(date -d "$(head -1 $LOG | cut -c1-19)" +%s); T1=$(date +%s)
stamp "POST-FIX END; total final render time $(( (T1 - T0) / 60 )) min $(( (T1 - T0) % 60 )) s"
