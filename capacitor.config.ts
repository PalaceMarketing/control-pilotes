import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.pilotar.controlpilotes',
  appName: 'PILOTAR',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
    backgroundColor: '#0F172A',
    webContentsDebuggingEnabled: false,
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
