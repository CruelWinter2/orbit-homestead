import type { CapacitorConfig } from '@capacitor/cli';

// App packaging for Android and iOS. Build the web game into dist/, then run `npx cap sync`.
const config: CapacitorConfig = {
  appId: 'com.cruelwinter.orbithomestead',
  appName: 'Orbit Homestead',
  webDir: 'dist',
  backgroundColor: '#5a44c8',
  android: { allowMixedContent: false },
  plugins: {
    LocalNotifications: { smallIcon: 'ic_stat_orbit', iconColor: '#ffc93c' },
    // src/update.ts does the checking and decides when an update starts; nothing is reported to
    // anyone. A new build has this long (ms) to start before the one before it comes back.
    CapacitorUpdater: { autoUpdate: false, statsUrl: '', updateUrl: '', channelUrl: '', appReadyTimeout: 30000, stripShakeMenu: true },
  },
};

export default config;
