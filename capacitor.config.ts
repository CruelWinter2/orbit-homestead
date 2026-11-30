import type { CapacitorConfig } from '@capacitor/cli';

// App packaging for Android and iOS. Build the web game into dist/, then run `npx cap sync`.
const config: CapacitorConfig = {
  appId: 'com.pavelcastro.orbithomestead',
  appName: 'Orbit Homestead',
  webDir: 'dist',
  backgroundColor: '#1d1640',
  android: { allowMixedContent: false },
  plugins: {
    LocalNotifications: { smallIcon: 'ic_stat_orbit', iconColor: '#ffc93c' },
  },
};

export default config;
