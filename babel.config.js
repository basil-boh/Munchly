module.exports = function (api) {
  api.cache(true);

  // In production, strip every console.* call from the bundle. Keeps dev logs
  // verbose for local iteration while shipping a quieter, smaller binary —
  // genuine errors still surface through Sentry, which doesn't go via console.
  // Whitelist `error` so any pre-Sentry-init crashes aren't silenced.
  const isProduction = process.env.NODE_ENV === 'production';

  return {
    presets: ['babel-preset-expo'],
    plugins: [
      'react-native-reanimated/plugin',
      ...(isProduction
        ? [['transform-remove-console', { exclude: ['error'] }]]
        : []),
    ],
  };
};
