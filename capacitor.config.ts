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
    url: 'https://control-pilotes.vercel.app',
    cleartext: false,
    androidScheme: 'https',
    errorPath: 'offline.html',
    allowNavigation: [
      'control-pilotes.vercel.app',
      '*.vercel-storage.com',
    ],
  },
};

export default config;
