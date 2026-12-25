import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.liftbig.macros',
  appName: 'LiftBig Macros',
  // Only the native builds write here (`npm run native`), so a web build, which
  // calls /api on its own address, never gets into the phone app
  webDir: 'www-native',
  android: {
    // Graphite instead of white while the web view loads after the splash screen
    backgroundColor: '#0C0D0F',
  },
};

export default config;
