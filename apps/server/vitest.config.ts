import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['test/**/*.test.ts'], testTimeout: 60000, hookTimeout: 60000, env: { JM_QUIET: '1', JM_FIXTURE_DELAY: '1' } } });
