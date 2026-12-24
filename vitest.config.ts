import { defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing/vitest-plugin';

export default defineConfig({
  plugins: [WxtVitest()],
  test: {
    environment: 'happy-dom',
    include: ['tests/unit/**/*.test.ts'],
    // Reminders are scheduled in local time; pin the zone so tests are stable.
    env: { TZ: 'Asia/Kolkata' },
  },
});
