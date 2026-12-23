import { defineConfig, devices } from '@playwright/test';

const PORT = 4179;

/** Runs against the production build, in the engine used by iPhones. */
export default defineConfig({
  testDir: 'e2e',
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'fr-FR',
    // The offline cache would hide the network from the tests.
    serviceWorkers: 'block',
  },
  projects: [{ name: 'iphone', use: { ...devices['iPhone 15'] } }],
  webServer: {
    command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
    port: PORT,
    reuseExistingServer: false,
  },
});
