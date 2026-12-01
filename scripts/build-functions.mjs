import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

await build({
  entryPoints: [path.join(root, 'functions/src/handler.js')],
  outfile: path.join(root, 'functions/app.js'),
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  charset: 'utf8',
  sourcemap: false,
  minify: false,
  define: { 'process.env': '{}' },
  plugins: [{
    name: 'function-scene-cache',
    setup(builder) {
      builder.onResolve({ filter: /^\.\/sceneCache\.js$/ }, (args) => {
        if (args.importer.endsWith(path.join('server', 'ragOrchestrator.js'))) {
          return { path: path.join(root, 'functions/src/sceneCache.js') };
        }
        return null;
      });
    },
  }],
});

console.log('[functions] built functions/app.js');
