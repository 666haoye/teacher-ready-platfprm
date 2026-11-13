import { defineConfig, loadEnv } from 'vite';
import { handleMobileUpload } from './server/mobileUpload.js';
import { handleAiProxy } from './server/aiProxy.js';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
  base: './',
  plugins: [{
    name: 'mobile-upload-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        handleAiProxy(req, res, env).then((handled) => { if (!handled) next(); }).catch(next);
      });
      server.middlewares.use((req, res, next) => {
        handleMobileUpload(req, res).then((handled) => { if (!handled) next(); }).catch(next);
      });
    },
  }],
  server: {
    host: '0.0.0.0',

  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/three/')) return 'three-vendor';
          if (id.includes('/node_modules/ajv/')) return 'validation-vendor';
          // cannon-es 只在碰撞模型里动态 import，单独成 chunk，按需下载
          if (id.includes('/node_modules/cannon-es/')) return 'physics-vendor';
          if (id.includes('/node_modules/chart.js/')) return 'chart-vendor';
        },
      },
    },
  },
  };
});
