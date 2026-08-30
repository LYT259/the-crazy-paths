import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    // three(734KB)/opencc(483KB) 是独立 chunk 按需加载——主包 489KB;这是预期行为
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        manualChunks: {
          // three.js 只被 3D 视图用——独立 chunk 使主包不背 600KB
          three: ['three'],
          // opencc 字典大——独立 chunk,切到繁体时才需已加载
          opencc: ['opencc-js'],
        },
      },
    },
  },
});
