import { useEffect, useRef } from "react";

import { getTourCompletionKey } from "../tourScenarios";

type UseInitialTourOptions = {
  enabled: boolean;
  onStart: () => void;
  userEmail: string;
};

/** 基本操作ツアーを未完了の利用者へ、対象画面を開いたときに一度だけ表示します。 */
export function useInitialTour({ enabled, onStart, userEmail }: UseInitialTourOptions) {
  const checkedRef = useRef(false);

  useEffect(() => {
    if (checkedRef.current || !enabled) {
      return;
    }
    try {
      if (window.localStorage.getItem(getTourCompletionKey(userEmail, "basic"))) {
        checkedRef.current = true;
        return;
      }
    } catch {
      // ストレージが利用できない場合は、このセッション内だけ初回ツアーを表示します。
    }
    const timeoutId = window.setTimeout(() => {
      checkedRef.current = true;
      onStart();
    }, 350);
    return () => window.clearTimeout(timeoutId);
  }, [enabled, onStart, userEmail]);
}
