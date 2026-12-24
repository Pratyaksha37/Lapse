import { defineConfig } from 'wxt';
import preact from '@preact/preset-vite';
import tailwindcss from '@tailwindcss/vite';

// See https://wxt.dev/api/config.html
export default defineConfig({
  manifest: {
    name: 'Lapse',
    description:
      'Catches free trials and autopay mandates at sign-up, and asks you to decide before any money moves.',
    // Narrow by design (PRD: Privacy, permissions and data handling).
    // `scripting` is required alongside `activeTab` to run "Check this page".
    permissions: ['storage', 'alarms', 'notifications', 'activeTab', 'scripting'],
    action: { default_title: 'Lapse' },
    // Asked for one domain at a time, only when the user chooses to
    // count visits to a tracked service's own site.
    optional_host_permissions: ['https://*/*'],
    // E2E builds pre-grant a test domain so the permission prompt is skipped.
    ...(process.env.LAPSE_E2E ? { host_permissions: ['https://usage.example/*', 'https://*.usage.example/*'] } : {}),
  },
  vite: () => ({
    plugins: [preact(), tailwindcss()],
  }),
});
