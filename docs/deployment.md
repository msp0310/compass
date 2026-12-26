# 社内Linuxサーバーへの配置

Dockerで動かす手順です。必要なものはDocker EngineとCompose（2.24以降）、Gitです。設定ファイルは`deploy/`にあります。

## 最初の起動

```bash
git clone https://github.com/msp0310/compass.git
cd compass/deploy
cp .env.example .env
chmod 600 .env
```

`.env`の`COMPASS_ADMIN_EMAIL`と、`COMPASS_ADMIN_PASSWORD`（12文字以上）を設定してから起動します。

### HTTPSで使う（推奨）

`.env`の`COMPASS_HOST`に、社内DNSで引けるホスト名を設定し、次の行のコメントを外します。80番と443番ポートを使います。

```bash
COMPOSE_FILE=compose.yaml:compose.https.yaml
```

```bash
docker compose up -d --build
```

証明書は次のどちらかです。

- **会社の証明書を使う:** `deploy/certs/`に置き、`.env`で`COMPASS_TLS=/certs/compass.crt /certs/compass.key`のように指定します。
- **自動で発行する（既定）:** Caddyが社内用の証明書を作ります。各PCに次のルート証明書を登録しないと、ブラウザに警告が出ます。

  ```bash
  docker compose cp proxy:/data/caddy/pki/authorities/local/root.crt ./compass-root.crt
  ```

  Claude CodeなどNode.jsで動くツールには、環境変数`NODE_EXTRA_CA_CERTS`でこのファイルのパスも指定します。

### HTTPで試す

`COMPOSE_FILE`を設定せずに起動すると、`http://<サーバー>:8080/`で使えます。パスワードやアクセスキーが暗号化されずに流れるため、動作確認だけに使ってください。

### 起動後

1. `docker compose ps`で`healthy`になったことを確認します。
2. `.env`の管理者でログインし、パスワードを変更します。
3. `.env`の`COMPASS_ADMIN_PASSWORD`を空にして、`docker compose up -d`を実行します。

AI連携を使う場合は、[確認事項](mcp.md#サーバー側の設定)を読んでから`COMPASS_MCP_ENABLED=true`にして、同じく`docker compose up -d`を実行します。

## 更新

DBは起動時に自動で更新されます。戻せるように、先にバックアップを取ります。

```bash
cd compass/deploy
docker compose exec -u root compass compass-backup
git pull
docker compose up -d --build
```

新しい版でDBが更新されたあとは、アプリだけを古い版に戻すことはできません。戻すときは、更新前のバックアップも復元してください。

## バックアップ

DBと添付ファイルをまとめて`deploy/backups/`に保存します。動かしたまま実行できます。

```bash
docker compose exec -u root compass compass-backup
```

毎日3時に取り、30日より古いものを消す場合は、`sudo crontab -e`に次を加えます（パスは環境に合わせてください）。

```cron
0 3 * * * cd /opt/compass/deploy && docker compose exec -T -u root -e COMPASS_BACKUP_KEEP_DAYS=30 compass compass-backup >> /var/log/compass-backup.log 2>&1
```

サーバーの故障に備えて、`backups/`は別のサーバーやNASにもコピーしてください。案件の内容と利用者情報を含むので、置き場所の権限にも注意してください。

## 復元

COMPASSを止めて、戻したいバックアップのファイル名を指定します。

```bash
docker compose stop compass
docker compose run --rm --no-deps -u root --entrypoint compass-restore compass compass-20260101T030000Z.tar.gz
docker compose start compass
```

復元前のデータは消さず、データ領域の`before-restore-<日時>`へ移します。画面で内容を確認し、不要と判断したら管理者が削除してください。

別のサーバーへ引っ越すときも、新しい側を一度起動してから、バックアップを`deploy/backups/`に置いて同じ手順で復元します。

## 困ったとき

| 症状                             | 確認すること                                                                                                                                                                                                                 |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 起動しない                       | `docker compose logs compass`。初回は管理者のメールアドレスと12文字以上のパスワードが必要                                                                                                                                    |
| ログインで429になる              | 接続元ごとに1分間5回までの制限。1分待つ。HTTPSの中継に別の製品を使う場合は`X-Forwarded-For`と`X-Forwarded-Proto`を渡し、`ASPNETCORE_FORWARDEDHEADERS_ENABLED=true`を設定する                                                 |
| 社内プロキシがありビルドできない | Dockerの[プロキシ設定](https://docs.docker.com/engine/cli/proxy/)を行う。できない場合は、別のPCでビルドして`docker save compass:local`で書き出し、サーバーで`docker load`してから`docker compose up -d --no-build`を実行する |

`docker compose down -v`は**データも消す**ため、停止には`docker compose stop`か`docker compose down`を使ってください。

PostgreSQLの利用と監視については[運用ガイド](operations.md)を参照してください。
