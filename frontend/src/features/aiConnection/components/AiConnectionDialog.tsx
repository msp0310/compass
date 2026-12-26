import { XMarkIcon } from "@heroicons/react/24/outline";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import {
  type AccessToken,
  createAccessToken,
  revokeAccessToken,
} from "../../../data/accessTokenRepository";
import { getApiErrorMessage } from "../../../data/apiClient";
import type { ToastInput } from "../../../hooks/useToastQueue";
import { accessTokensQueryOptions } from "../api/accessTokenQueries";
import { tokenLifetimes } from "../model/setupGuide";
import { ConnectionSetup } from "./ConnectionSetup";

import * as styles from "./AiConnectionDialog.css";

type AiConnectionDialogProps = {
  onClose: () => void;
  onToast: (input: ToastInput) => void;
};

/** AIツールから自分の権限で案件を読み取るための、アクセスキーの発行と管理を行います。 */
export function AiConnectionDialog({ onClose, onToast }: AiConnectionDialogProps) {
  const queryClient = useQueryClient();
  const queryOptions = accessTokensQueryOptions();
  const { data, isError, refetch } = useQuery(queryOptions);
  const [name, setName] = useState("");
  const [canWrite, setCanWrite] = useState(false);
  const [expiresInDays, setExpiresInDays] = useState<number>(90);
  const [issuedToken, setIssuedToken] = useState<string | null>(null);

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    }
    document.addEventListener("keydown", closeOnEscape, true);
    return () => document.removeEventListener("keydown", closeOnEscape, true);
  }, [onClose]);

  function showError(error: unknown, title: string) {
    onToast({
      detail: getApiErrorMessage(error, "時間をおいて、もう一度お試しください。"),
      title,
      tone: "warning",
    });
  }

  const createMutation = useMutation({
    mutationFn: createAccessToken,
    onError: (error) => showError(error, "アクセスキーを発行できませんでした"),
    onSuccess: ({ item, token }) => {
      setIssuedToken(token);
      setName("");
      queryClient.setQueryData(
        queryOptions.queryKey,
        (current) => current && { ...current, items: [item, ...current.items] },
      );
    },
  });
  const revokeMutation = useMutation({
    mutationFn: revokeAccessToken,
    onError: (error) => showError(error, "アクセスキーを無効にできませんでした"),
    onSuccess: (_result, tokenId) => {
      queryClient.setQueryData(
        queryOptions.queryKey,
        (current) =>
          current && { ...current, items: current.items.filter((item) => item.id !== tokenId) },
      );
      onToast({ title: "アクセスキーを無効にしました" });
    },
  });

  return (
    <div className="settings-overlay" role="presentation">
      <aside aria-label="AI連携" aria-modal="true" className="save-review-sheet" role="dialog">
        <div className="panel-heading">
          <div>
            <strong>AI連携</strong>
            <span>ClaudeやChatGPTに、案件の状況を聞いたり更新を頼んだりできます。</span>
          </div>
          <button aria-label="閉じる" className="close-button" onClick={onClose} type="button">
            <XMarkIcon />
          </button>
        </div>

        {isError ? (
          <p className={styles.note}>
            設定を読み込めませんでした。
            <button className="subtle-action" onClick={() => void refetch()} type="button">
              再読み込み
            </button>
          </p>
        ) : null}
        {data?.enabled === false ? (
          <p className={styles.note}>
            このサーバーではAI連携が無効です。使うには、サーバーの管理者に設定を依頼してください。
          </p>
        ) : null}
        {data?.enabled ? (
          <>
            <ul className={styles.points}>
              <li>あなたの権限の範囲だけで動きます。見られない案件は答えません。</li>
              <li>AIが読んだ案件の内容は、お使いのAIサービスへ送られます。</li>
            </ul>
            {issuedToken ? (
              <ConnectionSetup
                onDone={() => setIssuedToken(null)}
                onToast={onToast}
                token={issuedToken}
              />
            ) : (
              <form
                className={styles.form}
                onSubmit={(event) => {
                  event.preventDefault();
                  createMutation.mutate({ canWrite, expiresInDays, name });
                }}
              >
                <label className={styles.field}>
                  使う場所の名前
                  <input
                    maxLength={60}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="例: 自分のMacBook"
                    required
                    value={name}
                  />
                </label>
                <label className={styles.field}>
                  有効期限
                  <select
                    onChange={(event) => setExpiresInDays(Number(event.target.value))}
                    value={expiresInDays}
                  >
                    {tokenLifetimes.map((days) => (
                      <option key={days} value={days}>
                        {days}日
                      </option>
                    ))}
                  </select>
                </label>
                <label className={styles.checkbox}>
                  <input
                    checked={canWrite}
                    onChange={(event) => setCanWrite(event.target.checked)}
                    type="checkbox"
                  />
                  <span>
                    更新も許可する
                    <small>進捗、日程、コメント、課題を、会話から変更できるようになります。</small>
                  </span>
                </label>
                <button
                  className="primary-button"
                  disabled={!name.trim() || createMutation.isPending}
                  type="submit"
                >
                  アクセスキーを発行
                </button>
              </form>
            )}
          </>
        ) : null}
        {data && data.items.length > 0 ? (
          <section aria-label="発行済みのアクセスキー">
            <h3 className={styles.heading}>発行済みのアクセスキー</h3>
            <ul className={styles.tokenList}>
              {data.items.map((item) => (
                <TokenRow
                  item={item}
                  key={item.id}
                  onRevoke={() => {
                    if (window.confirm(`「${item.name}」を無効にします。元には戻せません。`)) {
                      revokeMutation.mutate(item.id);
                    }
                  }}
                />
              ))}
            </ul>
          </section>
        ) : null}
      </aside>
    </div>
  );
}

function TokenRow({ item, onRevoke }: { item: AccessToken; onRevoke: () => void }) {
  return (
    <li className={styles.tokenRow}>
      <div className={styles.tokenCopy}>
        <strong>{item.name}</strong>
        <small>
          {item.canWrite ? "更新も可" : "読み取り専用"} / {formatDate(item.expiresAt)}まで有効 /{" "}
          {item.lastUsedAt ? `最終利用 ${formatDate(item.lastUsedAt)}` : "まだ使われていません"}
        </small>
      </div>
      <button
        aria-label={`${item.name}を無効にする`}
        className="subtle-action"
        onClick={onRevoke}
        type="button"
      >
        無効にする
      </button>
    </li>
  );
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString("ja-JP");
}
