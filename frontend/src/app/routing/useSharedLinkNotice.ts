import { useEffect, useRef } from "react";

import type { ToastInput } from "../../hooks/useToastQueue";
import type { AppInitialState } from "../appTypes";

type UseSharedLinkNoticeOptions = {
  addToast: (input: ToastInput) => void;
  initialAppState: AppInitialState;
  projectName: string;
};

/** 案件URLから起動したとき、対象を開けたかどうかを一度だけ通知します。 */
export function useSharedLinkNotice({
  addToast,
  initialAppState,
  projectName,
}: UseSharedLinkNoticeOptions) {
  const shownRef = useRef(false);

  useEffect(() => {
    if (shownRef.current) {
      return;
    }
    shownRef.current = true;
    if (!initialAppState.routeProjectId) {
      return;
    }
    if (initialAppState.routeProjectMatched) {
      addToast({ detail: projectName, title: "共有リンクから開きました", tone: "info" });
      return;
    }
    addToast({
      detail: initialAppState.routeProjectId,
      title: "共有リンクのプロジェクトが見つかりません",
      tone: "warning",
    });
  }, []);
}
