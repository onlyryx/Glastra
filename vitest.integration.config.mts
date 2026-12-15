import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@shared': resolve('src/shared'),
      '@main': resolve('src/main')
    }
  },
  test: {
    environment: 'node',
    include: ['tests/integration/**/*.test.ts'],
    setupFiles: ['tests/setup/ensure-artifacts.ts'],
    testTimeout: 30 * 60 * 1000,
    hookTimeout: 60 * 1000,
    clearMocks: true,
    restoreMocks: true
  }
})
