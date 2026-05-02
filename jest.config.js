/**
 * Jest config for the Munchly Expo / React Native app.
 *
 * Uses the official `jest-expo` preset, which sets up the React Native
 * transformer, mocks Expo native modules, and configures jsdom-equivalent
 * test environments. We layer on:
 *   - the `@/` path alias from tsconfig
 *   - a coverage collection scope that excludes generated/native folders
 *   - explicit ignore for native folders so CI on Linux doesn't try to parse them
 */
module.exports = {
  preset: 'jest-expo',
  setupFilesAfterEach: [],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
  },
  testPathIgnorePatterns: [
    '/node_modules/',
    '/android/',
    '/ios/',
    '/dist/',
    '/web/',
    '/stripe-connect-sample/',
  ],
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|expo(nent)?|@expo(nent)?/.*|expo-.*|@expo/.*|@sentry/.*|@gluestack-ui/.*|@gluestack-style/.*|@unimodules/.*|unimodules|react-native-.*)/)',
  ],
  collectCoverageFrom: [
    'lib/**/*.{ts,tsx}',
    'components/**/*.{ts,tsx}',
    'contexts/**/*.{ts,tsx}',
    '!**/*.d.ts',
    '!**/*.test.{ts,tsx}',
    '!**/__mocks__/**',
  ],
  coverageThreshold: {
    // Ratchet these up as coverage grows — start permissive so the gate is
    // a real signal rather than a noisy obstacle.
    global: { lines: 0, branches: 0, functions: 0, statements: 0 },
  },
};
