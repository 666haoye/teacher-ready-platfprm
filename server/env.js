import fs from 'node:fs';
import path from 'node:path';

// 只用于启动提示；日志里只会出现键名，永远不会打印值。
const REQUIRED_KEYS = ['QWEN_API_KEY', 'DEEPSEEK_API_KEY'];
// 优先级：进程已有的环境变量 > .env.local > .env
// （Node 内置解析器不会覆盖已存在的变量，所以进程里 export 的值始终优先）
const ENV_FILES = ['.env.local', '.env'];

let loadedRoot = null;

/**
 * 从项目根目录加载 .env.local / .env 到 process.env。
 * 生产（server/index.js）与开发（vite.config.js）共用这一份逻辑。
 * @param {string} [rootDir] 项目根目录，默认取当前工作目录
 * @returns {NodeJS.ProcessEnv}
 */
export function loadProjectEnv(rootDir = process.cwd()) {
  if (loadedRoot === rootDir) return process.env;
  loadedRoot = rootDir;

  for (const name of ENV_FILES) {
    const file = path.join(rootDir, name);
    if (!fs.existsSync(file)) continue;
    try {
      process.loadEnvFile(file);
    } catch (error) {
      // 解析失败不阻塞服务启动，继续用进程环境变量
      console.warn(`[env] 解析 ${name} 失败：${error.message}`);
    }
  }

  const missing = REQUIRED_KEYS.filter((key) => !process.env[key]);
  if (missing.length) {
    console.warn(
      `[env] 未检测到 ${missing.join('、')}：请把 .env.example 复制为项目根目录的 .env.local 并填入密钥，` +
        '否则 /api/qwen、/api/deepseek 会返回 401 missing token。',
    );
  }
  return process.env;
}
