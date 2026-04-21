import type { ExpoConfig } from 'expo/config';

const config: ExpoConfig = {
  name: 'Kindra',
  slug: 'kindra',
  version: '1.0.0',
  updates: {
    url:
      process.env.EXPO_PUBLIC_UPDATES_URL ??
      'https://u.expo.dev/0bd89bd1-77d6-42b2-840a-8a599a701117',
  },
  runtimeVersion: {
    policy: 'appVersion',
  },
  orientation: 'portrait',
  icon: './assets/icon/KindraIcon.png',
  scheme: 'kindra',
  userInterfaceStyle: 'light',
  splash: {
    image: './assets/images/splash-icon.png',
    resizeMode: 'contain',
    backgroundColor: '#ffffff',
  },
  ios: {
    bundleIdentifier: 'com.basil.kindra.app.mobile',
    supportsTablet: true,
    infoPlist: {
      NSLocationWhenInUseUsageDescription:
        'Kindra can use your location to show nearby home cooks (optional).',
    },
  },
  android: {
    package: 'com.basil.kindra.app.mobile',
    config: {
      googleMaps: {
        apiKey: process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ?? process.env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY ?? '',
      },
    },
    adaptiveIcon: {
      foregroundImage: './assets/icon/KindraIcon.png',
      backgroundColor: '#ffffff',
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
    'expo-apple-authentication',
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
        '0bd89bd1-77d6-42b2-840a-8a599a701117',
    },
  },
};

export default config;
