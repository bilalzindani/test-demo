import React from 'react';
import { Audio, staticFile } from 'remotion';

// Studio preview plays the finished mix (scripts/mix.py, copied to public/audio by build.sh).
// The delivered film is rendered muted and the mix is muxed with ffmpeg (sample-exact, see README).
export const Soundtrack: React.FC<{ bgm: boolean }> = ({ bgm }) => (
  <Audio src={staticFile(bgm ? 'audio/mix.wav' : 'audio/mix-nobgm.wav')} />
);
