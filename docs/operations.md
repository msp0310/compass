# 運用ガイド

Dockerでの配置・更新・バックアップ・復元の具体的な手順は[社内Linuxサーバーへの配置](deployment.md)を参照してください。

## ヘルスチェック

- `GET /api/health`: APIプロセスの稼働確認
- `GET /api/health/ready`: SQLiteへの接続を含む準備完了確認

予期しない例外はイベントID `500`、パス付きの構造化ログとして標準出力へ記録されます。コンテナ基盤では標準出力を収集し、HTTP 5xx率、`health/ready`失敗、ディスク使用率を監視してください。

## 本番初期管理者

空の本番DBを初めて起動するときは、次の環境変数を設定します。初回ログイン後にパスワード変更が必須になります。

```bash
Schedule__InitialAdminEmail=admin@example.com
Schedule__InitialAdminPassword='<12文字以上の初期パスワード>'
Schedule__InitialAdminName='システム管理者'
```

既にユーザーが存在するDBではこれらの値からアカウントを追加・更新しません。初期設定後はコンテナ設定からパスワードを削除してください。

## バックアップ

`scripts/backup.sh`はSQLiteのオンラインバックアップAPIでDBを複製し、添付ディレクトリと一緒にtar.gzへ保存します。

```bash
COMPASS_DATA_DIR=/data COMPASS_BACKUP_DIR=/backups ./scripts/backup.sh
```

添付アップロードとDB更新を完全に同一時点へ揃える必要がある場合は、メンテナンス表示中に実行してください。日次バックアップに加えて世代管理と別ストレージへの転送を設定し、四半期ごとに復元試験を行います。

## AI連携（MCP）

初期状態では無効です。有効にする前の確認事項と設定は[AI連携（MCP）](mcp.md)を参照してください。

## PostgreSQL

本番環境でPostgreSQLを使用する場合は、次の環境変数を設定します。起動時にPostgreSQL専用Migrationが自動適用されます。

```bash
Database__Provider=PostgreSql
ConnectionStrings__ScheduleDb='Host=<postgres-host>;Port=5432;Database=compass;Username=compass;Password=<password>'
```

SQLiteへ戻す場合は`Database__Provider=Sqlite`を指定します。SQLiteとPostgreSQLは別のMigration履歴を持つため、既存データは自動移行されません。

PostgreSQL運用時は`pg_dump`でDBをバックアップし、添付ディレクトリも同じ世代として保管してください。

## 復元

1. APIを停止します。
2. バックアップを空の一時ディレクトリへ展開します。
3. `compass.db`と`attachments/`をデータボリュームへ戻します。
4. 所有者を実行ユーザーへ揃え、APIを起動します。
5. `health/ready`と添付ダウンロードを確認します。
