import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Every build gets its own id. The game is built with it, and version.json next to index.html
// carries it, so an open web page can tell when a newer build has been published (src/update.ts).
const buildId = String(Date.now());
const versionFile = (): Plugin => ({
  name: 'version-file',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ id: buildId }) });
  },
});

// The version players see in Settings, read from the Android build so it is set in one place.
const appVersion = /versionName "([^"]+)"/.exec(readFileSync('android/app/build.gradle', 'utf8'))?.[1] ?? '';

// "single" mode inlines everything into one HTML file for quick sharing. "store" mode builds what
// goes to Google Play and the App Store: the same game without the Developer Panel.
export default defineConfig(({ mode }) => ({
  base: './',
  define: { __BUILD_ID__: JSON.stringify(buildId), __APP_VERSION__: JSON.stringify(appVersion), __STORE__: JSON.stringify(mode === 'store') },
  plugins: mode === 'single' ? [viteSingleFile()] : [versionFile()],
  build: { outDir: mode === 'single' ? 'dist-single' : 'dist' },
}));
