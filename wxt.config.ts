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
  },
  vite: () => ({
    plugins: [preact(), tailwindcss()],
  }),
});
