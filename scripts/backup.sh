#!/usr/bin/env bash
set -euo pipefail
# 利用者情報や案件の内容を含むため、作成した本人だけが読めるようにします。
umask 077

data_dir="${COMPASS_DATA_DIR:-/data}"
backup_dir="${COMPASS_BACKUP_DIR:-/backups}"
timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
keep_days="${COMPASS_BACKUP_KEEP_DAYS:-0}"
work_dir="${backup_dir}/.compass-${timestamp}"
archive="${backup_dir}/compass-${timestamp}.tar.gz"

mkdir -p "${work_dir}" "${backup_dir}"
# 途中で失敗しても、作業用のファイルを残しません。
trap 'rm -rf "${work_dir}"' EXIT
sqlite3 "${data_dir}/compass.db" ".timeout 30000" ".backup '${work_dir}/compass.db'"
if [[ -d "${data_dir}/attachments" ]]; then
  cp -a "${data_dir}/attachments" "${work_dir}/attachments"
fi
printf '%s\n' "${timestamp}" > "${work_dir}/created-at.txt"
# 作成途中のファイルを完成品と取り違えないよう、最後に名前を変えます。
tar -C "${work_dir}" -czf "${work_dir}.tmp.tar.gz" .
mv "${work_dir}.tmp.tar.gz" "${archive}"
printf 'Backup created: %s\n' "${archive}"

if [[ "${keep_days}" =~ ^[1-9][0-9]*$ ]]; then
  find "${backup_dir}" -maxdepth 1 -name 'compass-*.tar.gz' -mtime "+${keep_days}" -print -delete
fi
