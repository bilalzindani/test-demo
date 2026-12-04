import { Config } from '@remotion/cli/config';

Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(95);
Config.setOverwriteOutput(true);
Config.setConcurrency(4);
// Use the pre-installed headless Chromium in this environment when present.
const LOCAL_SHELL = '/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell';
// eslint-disable-next-line @typescript-eslint/no-var-requires
if (require('fs').existsSync(LOCAL_SHELL)) Config.setBrowserExecutable(LOCAL_SHELL);
