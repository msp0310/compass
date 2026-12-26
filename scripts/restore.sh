#!/usr/bin/env bash
# バックアップからDBと添付を戻します。現在のデータは消さず、同じ領域の退避フォルダへ移します。
set -euo pipefail
umask 077

data_dir="${COMPASS_DATA_DIR:-/data}"
backup_dir="${COMPASS_BACKUP_DIR:-/backups}"
archive="${backup_dir}/$(basename "${1:?使い方: compass-restore <バックアップのファイル名>}")"
previous_dir="${data_dir}/before-restore-$(date -u +%Y%m%dT%H%M%SZ)"
incoming_dir="${data_dir}/.restore-incoming-$$"

# 壊れたファイルで現在のデータを置き換えないよう、先に展開と検査を終わらせます。
mkdir "${incoming_dir}"
trap 'rmdir "${incoming_dir}" 2>/dev/null || true' EXIT
tar -xzf "${archive}" -C "${incoming_dir}"
if [[ "$(sqlite3 "${incoming_dir}/compass.db" 'PRAGMA integrity_check;')" != "ok" ]]; then
  echo "バックアップのDBが壊れているため、復元を中止しました。" >&2
  exit 1
fi
mkdir -p "${incoming_dir}/attachments"

mkdir "${previous_dir}"
for name in compass.db compass.db-wal compass.db-shm attachments; do
  if [[ -e "${data_dir}/${name}" ]]; then
    mv "${data_dir}/${name}" "${previous_dir}/"
  fi
done
mv "${incoming_dir}/compass.db" "${incoming_dir}/attachments" "${data_dir}/"
mv "${incoming_dir}" "${previous_dir}/restore-info"
if [[ "$(id -u)" == "0" ]]; then
  chown -R app:app "${data_dir}"
fi
printf '復元しました。元のデータ: %s\n' "${previous_dir}"
