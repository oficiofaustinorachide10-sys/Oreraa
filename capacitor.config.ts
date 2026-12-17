const config = {
  appId: 'org.orera.app',
  appName: 'ORERA',
  webDir: 'dist',
  bundledWebRuntime: false,
  server: {
    androidScheme: 'https',
    iosScheme: 'https',
  },
  android: {
    backgroundColor: '#FFFFFF',
    allowMixedContent: false,
  },
  ios: {
    backgroundColor: '#FFFFFF',
    contentInset: 'automatic',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1500,
      backgroundColor: '#FFFFFF',
      androidScaleType: 'CENTER_INSIDE',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#4C1D95',
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_orera',
      iconColor: '#4C1D95',
    },
  },
};

export default config;
