import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.efek0349.mesaitakip',
  appName: 'Mesai Takip',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 2000,
      backgroundColor: '#3B82F6',
      showSpinner: false,
    },
    StatusBar: {
      style: 'default',
      backgroundColor: '#3B82F6',
      overlaysWebView: false,
    },
    Share: {},
  },
};

export default config;
