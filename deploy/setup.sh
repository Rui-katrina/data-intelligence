#!/usr/bin/env bash
# DATA / INTELLIGENCE 一键部署脚本（Ubuntu 22.04 / 24.04）
# 用法：sudo bash deploy/setup.sh
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/di}"
REPO="${REPO:-https://github.com/Rui-katrina/data-intelligence.git}"
PIP_INDEX="${PIP_INDEX:-https://pypi.tuna.tsinghua.edu.cn/simple}"

echo "==> 安装系统依赖"
sudo apt-get update -y
sudo apt-get install -y python3-venv python3-pip nginx git

echo "==> 拉取代码到 $APP_DIR"
if [ -d "$APP_DIR/.git" ]; then
  sudo git -C "$APP_DIR" pull --ff-only
else
  sudo mkdir -p "$APP_DIR"
  sudo git clone "$REPO" "$APP_DIR"
fi

echo "==> 创建虚拟环境并安装依赖"
sudo python3 -m venv "$APP_DIR/backend/.venv"
sudo "$APP_DIR/backend/.venv/bin/pip" install -q --upgrade pip
sudo "$APP_DIR/backend/.venv/bin/pip" install -q -r "$APP_DIR/backend/requirements.txt" -i "$PIP_INDEX"

if [ ! -f "$APP_DIR/backend/.env" ]; then
  sudo cp "$APP_DIR/backend/.env.example" "$APP_DIR/backend/.env"
  echo "==> 已生成 backend/.env（默认 LLM_MOCK=1，AI 返回演示回答）"
  echo "    如需真实模型：编辑 $APP_DIR/backend/.env 填入云 API Key，并把 LLM_MOCK 改为 0"
fi

echo "==> 注册 systemd 服务"
sudo cp "$APP_DIR/deploy/di-api.service" /etc/systemd/system/di-api.service
sudo systemctl daemon-reload
sudo systemctl enable --now di-api

echo "==> 配置 nginx"
sudo cp "$APP_DIR/deploy/nginx.conf" /etc/nginx/sites-available/di
sudo ln -sf /etc/nginx/sites-available/di /etc/nginx/sites-enabled/di
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx

echo "==> 健康检查"
sleep 2
curl -s http://127.0.0.1:8000/api/health || true
echo
IP=$(curl -s --max-time 3 ifconfig.me || echo "<server-ip>")
echo "部署完成：http://$IP/"
