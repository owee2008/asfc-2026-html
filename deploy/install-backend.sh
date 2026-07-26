#!/usr/bin/env bash
set -euo pipefail

# 在 Ubuntu 服务器上以 root 执行，例如：
# sudo bash deploy/install-backend.sh /tmp/aviation-oss-release
# 脚本只安装后端和配置模板，不自行改写未知结构的 Nginx server 块。

SOURCE_DIR="${1:-}"
APP_USER="aviation-quiz-sync"
APP_DIR="/opt/aviation-quiz-sync"
CONFIG_DIR="/etc/aviation-quiz-sync"
SYSTEMD_UNIT="/etc/systemd/system/aviation-oss-sync.service"
NGINX_RATE="/etc/nginx/conf.d/aviation-quiz-sync-rate.conf"
NGINX_SNIPPET="/etc/nginx/snippets/aviation-quiz-sync-location.conf"
BACKUP_ROOT="/var/backups/aviation-quiz-sync"

if [[ "${EUID}" -ne 0 ]]; then
  echo "必须使用 root 或 sudo 执行。" >&2
  exit 1
fi

if [[ -z "${SOURCE_DIR}" ]]; then
  echo "用法：sudo bash $0 <包含 server/ 和 deploy/ 的发布目录>" >&2
  exit 1
fi

required_files=(
  "${SOURCE_DIR}/server/oss_sync_service.py"
  "${SOURCE_DIR}/server/requirements.txt"
  "${SOURCE_DIR}/deploy/aviation-oss-sync.service"
  "${SOURCE_DIR}/deploy/nginx-rate-limit.conf"
  "${SOURCE_DIR}/deploy/nginx-location.conf"
)
for required_file in "${required_files[@]}"; do
  if [[ ! -s "${required_file}" ]]; then
    echo "缺少非空文件：${required_file}" >&2
    exit 1
  fi
done

python3 - <<'PY'
import sys

if sys.version_info < (3, 8):
    raise SystemExit("需要 Python 3.8 或更高版本")
print(f"检测到 Python {sys.version_info.major}.{sys.version_info.minor}")
PY

timestamp="$(date +%Y%m%d%H%M%S)"
backup_dir="${BACKUP_ROOT}/${timestamp}"
install -d -o root -g root -m 0700 "${backup_dir}"

backup_if_exists() {
  local path="$1"
  if [[ -e "${path}" ]]; then
    # 用路径摘要避免同名文件互相覆盖，例如两个目录中的 service.conf 会生成不同名字。
    local safe_name
    safe_name="$(printf '%s' "${path}" | sha256sum | cut -c1-12)-$(basename "${path}")"
    cp -a "${path}" "${backup_dir}/${safe_name}"
  fi
}

backup_if_exists "${APP_DIR}/oss_sync_service.py"
backup_if_exists "${APP_DIR}/requirements.txt"
backup_if_exists "${SYSTEMD_UNIT}"
backup_if_exists "${NGINX_RATE}"
backup_if_exists "${NGINX_SNIPPET}"

if ! id "${APP_USER}" >/dev/null 2>&1; then
  useradd --system --home-dir "${APP_DIR}" --shell /usr/sbin/nologin "${APP_USER}"
fi

install -d -o root -g "${APP_USER}" -m 0750 "${APP_DIR}"
install -d -o root -g root -m 0700 "${CONFIG_DIR}"
install -d -o root -g root -m 0755 "$(dirname "${NGINX_SNIPPET}")"

install -o root -g "${APP_USER}" -m 0640 \
  "${SOURCE_DIR}/server/oss_sync_service.py" "${APP_DIR}/oss_sync_service.py"
install -o root -g "${APP_USER}" -m 0640 \
  "${SOURCE_DIR}/server/requirements.txt" "${APP_DIR}/requirements.txt"
install -o root -g root -m 0644 \
  "${SOURCE_DIR}/deploy/aviation-oss-sync.service" "${SYSTEMD_UNIT}"
install -o root -g root -m 0644 \
  "${SOURCE_DIR}/deploy/nginx-rate-limit.conf" "${NGINX_RATE}"
install -o root -g root -m 0644 \
  "${SOURCE_DIR}/deploy/nginx-location.conf" "${NGINX_SNIPPET}"

if [[ ! -x "${APP_DIR}/venv/bin/python" || ! -x "${APP_DIR}/venv/bin/pip" ]]; then
  # 例如首次部署因系统缺少 python3-venv 失败时，可能残留“有 python、无 pip”的半成品。
  # --clear 会只重建这个明确的应用 venv，不影响系统 Python 或其他虚拟环境。
  python3 -m venv --clear "${APP_DIR}/venv"
fi
"${APP_DIR}/venv/bin/pip" install --disable-pip-version-check \
  --requirement "${APP_DIR}/requirements.txt"

chown -R root:"${APP_USER}" "${APP_DIR}"
chmod -R o-rwx "${APP_DIR}"
systemctl daemon-reload

if [[ ! -s "${CONFIG_DIR}/service.env" ]]; then
  echo "后端文件已安装，但尚未启动：请创建 ${CONFIG_DIR}/service.env（root:root 0600）。"
  echo "本次备份目录：${backup_dir}"
  exit 2
fi

if grep -q 'REPLACE_WITH_' "${CONFIG_DIR}/service.env" 2>/dev/null; then
  echo "环境文件仍包含占位符，拒绝启动服务。" >&2
  exit 1
fi

chown root:root "${CONFIG_DIR}/service.env"
chmod 0600 "${CONFIG_DIR}/service.env"
systemctl enable --now aviation-oss-sync.service

health_ready=false
for attempt in {1..10}; do
  # 首次安装依赖后 Python 冷启动可能超过瞬时检查，例如第 2 次请求才成功。
  if curl -fsS --max-time 2 http://127.0.0.1:8765/api/aviation-quiz/health; then
    health_ready=true
    break
  fi
  sleep 1
done
if [[ "${health_ready}" != "true" ]]; then
  echo "服务启动后 10 次健康检查均失败，请查看 systemctl status aviation-oss-sync.service。" >&2
  exit 1
fi
echo
echo "后端安装完成；Nginx server 块仍需 include ${NGINX_SNIPPET}"
echo "修改 Nginx 前请另行备份站点配置并执行 nginx -t。"
echo "本次备份目录：${backup_dir}"
