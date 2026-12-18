import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      include: ['src/modules/**/*.ts', 'src/middleware/api.ts'],
      reporter: ['text', 'json-summary', 'html'],
    },
  },
})
