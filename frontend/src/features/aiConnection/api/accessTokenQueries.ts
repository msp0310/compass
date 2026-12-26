import { queryOptions } from "@tanstack/react-query";

import { listAccessTokens } from "../../../data/accessTokenRepository";

export function accessTokensQueryOptions() {
  return queryOptions({
    queryFn: listAccessTokens,
    queryKey: ["access-tokens"] as const,
  });
}
