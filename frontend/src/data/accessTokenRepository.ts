import { requestJson } from "./apiClient";

export type AccessToken = {
  canWrite: boolean;
  createdAt: string;
  expiresAt: string;
  id: string;
  lastUsedAt?: string | null;
  name: string;
};

export type AccessTokenList = {
  /** サーバー管理者がAI連携を有効にしているかを表します。 */
  enabled: boolean;
  items: AccessToken[];
};

export type AccessTokenInput = {
  canWrite: boolean;
  expiresInDays: number;
  name: string;
};

export function listAccessTokens() {
  return requestJson<AccessTokenList>("/auth/access-tokens");
}

/** キー本体は発行時の応答でしか取得できません。 */
export function createAccessToken(input: AccessTokenInput) {
  return requestJson<{ item: AccessToken; token: string }>("/auth/access-tokens", {
    body: JSON.stringify(input),
    method: "POST",
  });
}

export function revokeAccessToken(tokenId: string) {
  return requestJson<void>(`/auth/access-tokens/${encodeURIComponent(tokenId)}`, {
    method: "DELETE",
  });
}
