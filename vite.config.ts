import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Read from the Android build so each is set in one place: the version players see in Settings,
// and the build number the phone apps compare to know a newer build is out.
const gradle = readFileSync('android/app/build.gradle', 'utf8');
const appVersion = /versionName "([^"]+)"/.exec(gradle)?.[1] ?? '';
const buildNumber = Number(/versionCode (\d+)/.exec(gradle)?.[1] ?? 0);

// The app shell this build needs: everything in the installed app that isn't the web build (the
// plugins, permissions, icons and native code). Raise it by one when any of those change and the
// game relies on it; apps with a lower shell then ask for a full download.
const APP_SHELL = 1;

// Every build gets its own id, so an open web page can tell when another has been published.
const buildId = String(Date.now());

// Writes version.json (which build this is) and files.json (each file and its SHA-256, so a phone
// fetches only what changed) once everything else is in the output folder. See src/update.ts.
const updateFiles = (): Plugin => {
  let out = '';
  return {
    name: 'update-files',
    configResolved(c) {
      out = c.build.outDir;
    },
    closeBundle() {
      const files = readdirSync(out, { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile())
        .map((f) => join(f.parentPath, f.name).slice(join(out, '/').length))
        .filter((f) => f !== 'version.json' && f !== 'files.json')
        .sort()
        .map((f) => [f, createHash('sha256').update(readFileSync(join(out, f))).digest('hex')]);
      writeFileSync(join(out, 'files.json'), JSON.stringify({ build: buildNumber, files }));
      writeFileSync(join(out, 'version.json'), JSON.stringify({ id: buildId, build: buildNumber, shell: APP_SHELL, version: appVersion }));
    },
  };
};

// "single" mode inlines everything into one HTML file for quick sharing. "store" mode builds what
// goes to Google Play and the App Store: the same game without the Developer Panel.
export default defineConfig(({ mode }) => ({
  base: './',
  define: {
    __BUILD_ID__: JSON.stringify(buildId),
    __BUILD_NUMBER__: JSON.stringify(buildNumber),
    __APP_SHELL__: JSON.stringify(APP_SHELL),
    __APP_VERSION__: JSON.stringify(appVersion),
    __STORE__: JSON.stringify(mode === 'store'),
  },
  plugins: mode === 'single' ? [viteSingleFile()] : [updateFiles()],
  build: { outDir: mode === 'single' ? 'dist-single' : 'dist' },
}));
