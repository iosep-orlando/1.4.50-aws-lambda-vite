import { defineConfig } from '@playwright/test'

// Prueba de punta a punta sin AWS: la misma Lambda corre detrás de
// scripts/local_api.py (con DynamoDB simulada) y Vite apunta a ella.
const API_PORT = 8100
const WEB_PORT = 5180

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  use: { baseURL: `http://localhost:${WEB_PORT}`, trace: 'retain-on-failure' },
  webServer: [
    {
      command: `python3 ../scripts/local_api.py`,
      env: { PORT: String(API_PORT) },
      url: `http://localhost:${API_PORT}/tasks`,
      reuseExistingServer: false,
    },
    {
      command: `npx vite --port ${WEB_PORT} --strictPort`,
      env: { VITE_API_URL: `http://localhost:${API_PORT}` },
      url: `http://localhost:${WEB_PORT}`,
      reuseExistingServer: false,
    },
  ],
})
