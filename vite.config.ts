import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  server: { port: 8080 },
  build: { target: 'safari17.4' },
  test: { env: { TZ: 'America/Bogota' }, css: { include: [/tokens\.css/] } },
});
