import { defineConfig, loadEnv } from 'vite';
import { handleMobileUpload } from './server/mobileUpload.js';
import { handleAiProxy } from './server/aiProxy.js';
import { handleRagRoute } from './server/ragRoute.js';
import { handleQuizRoute } from './server/quizRoute.js';
import { loadProjectEnv } from './server/env.js';
import { normalizeFunctionRequestPath } from './server/functionPath.js';

// 项目根目录：显式传给 loadEnv/loadProjectEnv，避免换成其它工作目录启动时读不到 .env.local
const PROJECT_ROOT = process.cwd();

export default defineConfig(({ mode }) => {
  // 与 server/index.js 共用同一个加载器：优先 .env.local，其次 .env，进程环境变量最优先
  const env = { ...loadEnv(mode, PROJECT_ROOT, ''), ...loadProjectEnv(PROJECT_ROOT) };
  return {
  base: './',
  plugins: [{
    name: 'mobile-upload-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        normalizeFunctionRequestPath(req);
        handleRagRoute(req, res, { env }).then((handled) => { if (!handled) next(); }).catch(next);
      });
      server.middlewares.use((req, res, next) => {
        handleQuizRoute(req, res, { env }).then((handled) => { if (!handled) next(); }).catch(next);
      });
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
