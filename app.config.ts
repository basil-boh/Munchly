import type { ExpoConfig } from 'expo/config';

const config: ExpoConfig = {
  name: 'Kindra',
  slug: 'kindra',
  version: '1.0.0',
  updates: {
    url: 'https://u.expo.dev/4969ca48-dff7-4883-936d-500cf0e6b263',
  },
  runtimeVersion: {
    policy: 'appVersion',
  },
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: 'kindra',
  userInterfaceStyle: 'light',
  splash: {
    image: './assets/images/splash-icon.png',
    resizeMode: 'contain',
    backgroundColor: '#ffffff',
  },
  ios: {
    bundleIdentifier: 'com.basil.kindra.app',
    supportsTablet: true,
    infoPlist: {
      NSLocationWhenInUseUsageDescription:
        'Kindra can use your location to show nearby home cooks (optional).',
    },
  },
  android: {
    package: 'com.basil.kindra.app',
    config: {
      googleMaps: {
        apiKey: process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ?? process.env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY ?? '',
      },
    },
    adaptiveIcon: {
      backgroundColor: '#E6F4FE',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
  },
  web: {
    bundler: 'metro',
    output: 'static',
    favicon: './assets/images/favicon.png',
  },
  plugins: [
    'expo-router',
    'react-native-bottom-tabs',
    [
      'expo-build-properties',
      {
        ios: {
          useFrameworks: 'static',
          /** Avoids React-Core-prebuilt pod lint failures on CocoaPods before 1.15.2 (nil dynamic source). */
          buildReactNativeFromSource: true,
        },
      },
    ],
    [
      'expo-camera',
      {
        cameraPermission: 'Allow Kindra to photograph food for listings.',
      },
    ],
    [
      'expo-image-picker',
      {
        photosPermission: 'Allow Kindra to choose food photos.',
      },
    ],
    [
      'expo-notifications',
      {
        sounds: [],
      },
    ],
    [
      'expo-maps',
      {
        requestLocationPermission: true,
        locationPermission: 'Kindra uses your location to show where you are on the map.',
      },
    ],
    'expo-font',
    '@react-native-community/datetimepicker',
  ],
  experiments: {
    typedRoutes: true,
  },
  extra: {
    eas: {
      projectId:
        process.env.EXPO_PUBLIC_EAS_PROJECT_ID ??
        '4969ca48-dff7-4883-936d-500cf0e6b263',
    },
  },
};

export default config;
