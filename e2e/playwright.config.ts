import { defineConfig, devices } from '@playwright/test';
import { SERVER_URL } from './support/server';

const PORT = 4173;

export default defineConfig({
  testDir: './tests',
  outputDir: '../test-results',
  reporter: [['list']],
  // One shared game server that a test restarts on purpose: run tests one at a time.
  workers: 1,
  fullyParallel: false,
  globalSetup: './global-setup.ts',
  use: {
    baseURL: `http://localhost:${PORT}/`,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'phone-360', use: { ...devices['Pixel 5'], viewport: { width: 360, height: 640 } } },
    { name: 'phone-390', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium', viewport: { width: 390, height: 844 } } },
  ],
  webServer: {
    command: `npm run build -w @encore/web -- --base=/ && npm run preview -w @encore/web -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/`,
    // Always build fresh so the page points at the local test server.
    reuseExistingServer: false,
    env: { VITE_SERVER_URL: SERVER_URL },
    cwd: '..',
    timeout: 120_000,
  },
});
