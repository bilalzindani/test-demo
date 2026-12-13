#!/usr/bin/env bash
# Downloads the on-device ML runtime + models into tryon/vendor so the app runs
# fully offline / self-hosted (otherwise it falls back to public CDNs).
set -euo pipefail
cd "$(dirname "$0")/.."
MP_VER="1.2.3"
mkdir -p vendor/mediapipe/wasm vendor/models
tmp=$(mktemp -d)
( cd "$tmp" && npm pack "@mediapipe/tasks-vision@${MP_VER}" --silent >/dev/null && tar xzf mediapipe-tasks-vision-${MP_VER}.tgz )
cp "$tmp/package/vision_bundle.mjs" vendor/mediapipe/
cp "$tmp/package/wasm/vision_wasm_internal.js" "$tmp/package/wasm/vision_wasm_internal.wasm" vendor/mediapipe/wasm/
rm -rf "$tmp"
base="https://storage.googleapis.com/mediapipe-models"
curl -fsSL -o vendor/models/pose_landmarker_full.task "$base/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task"
curl -fsSL -o vendor/models/pose_landmarker_lite.task "$base/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task"
curl -fsSL -o vendor/models/selfie_multiclass_256x256.tflite "$base/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite"
ls -la vendor/mediapipe vendor/mediapipe/wasm vendor/models
