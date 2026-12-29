#!/usr/bin/env bash
# One-command setup for a fresh Ubuntu server. Safe to run again to update.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "请用 root 运行：sudo bash deploy/install.sh"; exit 1; }
cd "$(dirname "$0")/.."
if ! docker compose version >/dev/null 2>&1; then
  apt-get update -q && DEBIAN_FRONTEND=noninteractive apt-get install -y -q docker.io docker-compose-v2 openssl curl
  systemctl enable --now docker
fi
if [ ! -f .env ]; then
  read -rp "网站域名（如 anjia.example.com）： " DOMAIN
  [[ "$DOMAIN" =~ ^([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}$ ]] || { echo "域名格式不对，不要带 https://"; exit 1; }
  read -rsp "百炼 API Key（输入时不显示，可先留空回车）： " KEY; echo
  read -rp "百炼 API Host（创建 Key 时一起显示的地址，没有就回车）： " URL
  if [ -n "$URL" ]; then
    URL="${URL#http*://}"; URL="https://${URL%%/*}/compatible-mode/v1"
  fi
  CODE="$(openssl rand -hex 8)"
  (umask 077; printf 'AI_PROVIDER=qwen\nAI_API_KEY=%s\nAI_BASE_URL=%s\nAI_ACCESS_CODE=%s\n' "$KEY" "$URL" "$CODE" > .env)
  printf 'DOMAIN=%s\n' "$DOMAIN" > deploy/.env
fi
docker compose -f deploy/compose.yml up -d --build
echo
echo "网址：  https://$(sed -n 's/^DOMAIN=//p' deploy/.env)"
echo "访问码：$(sed -n 's/^AI_ACCESS_CODE=//p' .env)   （发给家人，在「设置」里输入）"
echo "首次打开可能要等一两分钟。以后修改密钥：编辑 .env，再运行本脚本。"
