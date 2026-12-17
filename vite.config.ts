import { defineConfig } from 'vite';

export default defineConfig({
  base: '/home-weather-observatory/',
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
