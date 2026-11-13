// Build the standalone export dependency from the existing model registry and engine.
import { build } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';

const result = await build({
  configFile: false,
  logLevel: 'error',
  build: {
    write: false,
    minify: true,
    lib: { entry: 'src/prep/modelExportRuntime.js', name: 'PhysicsPrepRuntime', formats: ['iife'] },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
const chunk = (Array.isArray(result) ? result[0] : result).output.find(item => item.type === 'chunk');
if (!chunk) throw new Error('未能生成独立模型运行库');
await mkdir('public/vendor', { recursive: true });
await writeFile('public/vendor/prep-model-runtime.js', chunk.code);
