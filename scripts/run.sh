#!/bin/bash
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_DIR"

PORT="${DEPLOY_RUN_PORT:-5000}"

# Node 服务：承载 dist 静态资源 + 转发 /api 到外部服务（从环境变量读 token 注入 Authorization）
exec node server/index.js