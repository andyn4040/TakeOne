import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' keeps every URL relative, so the build works at a domain root
// or under a sub-path such as https://<user>.github.io/TakeOne/.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { target: 'safari16' },
});
