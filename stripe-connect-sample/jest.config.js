/**
 * Jest config for the Stripe Connect Express server.
 * Plain Node, no transform — server is CommonJS already.
 */
module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/__tests__/**/*.test.js', '**/*.test.js'],
  testPathIgnorePatterns: ['/node_modules/'],
  collectCoverageFrom: ['*.js', '!jest.config.js', '!**/*.test.js'],
  coverageThreshold: {
    global: { lines: 0, branches: 0, functions: 0, statements: 0 },
  },
};
