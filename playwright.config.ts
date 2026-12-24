import { defineConfig } from '@playwright/test';

// The browser runs in this zone (see tests/e2e/fixtures.ts); test workers use it
// too, so date maths in the tests matches the extension's on any CI machine.
export const TIME_ZONE = 'Asia/Kolkata';
process.env.TZ = TIME_ZONE;

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: { trace: 'retain-on-failure' },
});
