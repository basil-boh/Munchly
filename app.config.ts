import type { ExpoConfig } from 'expo/config';

const config: ExpoConfig = {
  name: 'Munchly',
  slug: 'kindra',
  owner: 'basil-boh',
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
  icon: './assets/icon/MunchlyIcon.png',
  scheme: 'munchly',
  userInterfaceStyle: 'light',
  splash: {
    image: './assets/images/splash-icon.png',
    resizeMode: 'contain',
    backgroundColor: '#ffffff',
  },
  ios: {
    bundleIdentifier: 'com.basil.munchly.app.mobile',
    supportsTablet: true,
    /** Declares the app uses only exempt encryption (HTTPS), so Apple skips the
     * export-compliance prompt on every TestFlight/App Store upload. */
    config: {
      usesNonExemptEncryption: false,
    },
    infoPlist: {
      NSLocationWhenInUseUsageDescription:
        'Munchly can use your location to show nearby home cooks (optional).',
    },
  },
  android: {
    package: 'com.basil.munchly.app.mobile',
    /** Lets the form scroll so the address dropdown stays above the software keyboard. */
    softwareKeyboardLayoutMode: 'resize',
    /** POST_NOTIFICATIONS is required for the runtime prompt on Android 13+ (API 33). */
    permissions: ['POST_NOTIFICATIONS'],
    config: {
      googleMaps: {
        apiKey: process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ?? process.env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY ?? '',
      },
    },
    adaptiveIcon: {
      foregroundImage: './assets/icon/MunchlyIcon.png',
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
        cameraPermission: 'Allow Munchly to photograph food for listings.',
      },
    ],
    'expo-image',
    [
      'expo-image-picker',
      {
        photosPermission: 'Allow Munchly to choose food photos.',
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
        locationPermission: 'Munchly uses your location to show where you are on the map.',
      },
    ],
    'expo-font',
    '@react-native-community/datetimepicker',
    'expo-secure-store',
    '@sentry/react-native/expo',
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
