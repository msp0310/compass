# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS frontend-build

WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --ignore-scripts

COPY frontend/ ./
RUN npm run build

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS api-build

ENV DOTNET_CLI_TELEMETRY_OPTOUT=1

WORKDIR /src
COPY global.json ./
COPY backend/ScheduleManager.sln ./backend/
COPY backend/src/Schedule.Api/Schedule.Api.csproj ./backend/src/Schedule.Api/
RUN dotnet restore backend/src/Schedule.Api/Schedule.Api.csproj

COPY backend/ ./backend/
RUN dotnet publish backend/src/Schedule.Api/Schedule.Api.csproj \
    --configuration Release \
    --output /app/publish \
    --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime

WORKDIR /app
RUN apt-get update \
    && apt-get install -y --no-install-recommends libgssapi-krb5-2 sqlite3 \
    && rm -rf /var/lib/apt/lists/*
ENV ASPNETCORE_HTTP_PORTS=8080 \
    Database__Provider="Sqlite" \
    ConnectionStrings__ScheduleDb="Data Source=/data/compass.db" \
    Attachments__RootPath="/data/attachments"

COPY --from=api-build /app/publish ./
COPY --from=frontend-build /src/frontend/dist ./wwwroot
COPY --chmod=755 scripts/backup.sh /usr/local/bin/compass-backup
COPY --chmod=755 scripts/restore.sh /usr/local/bin/compass-restore

# 書き込みが必要なデータ領域だけを実行ユーザーへ渡し、アプリ本体は変更できないようにします。
RUN mkdir -p /data/attachments && chown -R app:app /data
VOLUME ["/data"]
EXPOSE 8080

# イメージにcurlがないため、bashの機能でDB接続を含む準備完了を確認します。
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
    CMD ["bash", "-c", "exec 3<>/dev/tcp/127.0.0.1/8080 && printf 'GET /api/health/ready HTTP/1.0\\r\\nHost: localhost\\r\\n\\r\\n' >&3 && grep -q ' 200 ' <&3"]

USER app
ENTRYPOINT ["dotnet", "Schedule.Api.dll"]
