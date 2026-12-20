import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: './tests/global-setup.js',
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 120000,
    env: {
      NODE_ENV: 'test',
      JWT_ACCESS_SECRET: 'test-only-secret-that-is-at-least-32-chars',
      BCRYPT_ROUNDS: '4',
      MONGODB_URI: 'mongodb://placeholder',
      CLIENT_ORIGINS: 'http://localhost:5173',
      UPLOAD_DIR: 'node_modules/.cache/civicloop-test-uploads',
    },
  },
});
