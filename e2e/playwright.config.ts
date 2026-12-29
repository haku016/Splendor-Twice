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
    // Laptops: the page area of a 1366x768 screen and of a 1920x1080 screen at 125% scaling.
    // Only the layout checks and one full online game run here.
    { name: 'laptop-1366', grep: /@layout/, use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 657 } } },
    { name: 'laptop-1536', grep: /@layout/, use: { ...devices['Desktop Chrome'], viewport: { width: 1536, height: 730 } } },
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
