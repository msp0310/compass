import { ClipboardDocumentIcon } from "@heroicons/react/24/outline";
import { useRef, useState } from "react";

import type { ToastInput } from "../../../hooks/useToastQueue";
import { type AiClient, aiClientLabels, aiClients, buildSetupSnippet } from "../model/setupGuide";

import * as styles from "./AiConnectionDialog.css";

type ConnectionSetupProps = {
  onDone: () => void;
  onToast: (input: ToastInput) => void;
  token: string;
};

const instructions: Record<AiClient, string> = {
  chatGpt:
    "ホームフォルダの .codex/config.toml の末尾に追加し、アプリを再起動します。ChatGPTデスクトップとCodexで共通の設定です。",
  claudeCode: "ターミナルに貼り付けて実行すると、設定が終わります。",
  claudeDesktop:
    "設定 → 開発者 → 構成を編集 で開くファイルに追加し、アプリを再起動します。PCにNode.jsが必要です。",
};

/** 発行直後のキーを含む設定を表示します。閉じるとキーは二度と表示できません。 */
export function ConnectionSetup({ onDone, onToast, token }: ConnectionSetupProps) {
  const [client, setClient] = useState<AiClient>("claudeCode");
  const snippetRef = useRef<HTMLTextAreaElement>(null);
  const snippet = buildSetupSnippet(client, window.location.origin, token);

  async function copySnippet() {
    try {
      await navigator.clipboard.writeText(snippet);
      onToast({ title: "設定をコピーしました" });
    } catch {
      // 社内のhttp接続ではクリップボードを使えないため、選択状態にして手動コピーへ切り替えます。
      snippetRef.current?.select();
      onToast({
        detail: "選択した状態で、⌘C または Ctrl+C を押してください。",
        title: "自動でコピーできませんでした",
        tone: "info",
      });
    }
  }

  return (
    <section aria-label="接続の設定" className={styles.setup}>
      <strong>この設定は今しか表示されません</strong>
      <div aria-label="使うツール" className={styles.clientTabs} role="group">
        {aiClients.map((key) => (
          <button
            aria-pressed={client === key}
            className={styles.clientTab}
            key={key}
            onClick={() => setClient(key)}
            type="button"
          >
            {aiClientLabels[key]}
          </button>
        ))}
      </div>
      <p className={styles.instruction}>{instructions[client]}</p>
      <textarea
        aria-label="貼り付ける設定"
        className={styles.snippet}
        readOnly
        ref={snippetRef}
        rows={client === "claudeDesktop" ? 11 : 5}
        spellCheck={false}
        value={snippet}
      />
      <p className={styles.instruction}>
        つながったら「販売管理の案件、いまどう？」のように聞いてみてください。
      </p>
      <div className={styles.actions}>
        <button className="subtle-action" onClick={onDone} type="button">
          設定できたので閉じる
        </button>
        <button className="primary-button" onClick={() => void copySnippet()} type="button">
          <ClipboardDocumentIcon />
          設定をコピー
        </button>
      </div>
    </section>
  );
}
