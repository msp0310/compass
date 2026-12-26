import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useRef, useState } from "react";

import type { AuthUser } from "../data/authRepository";
import { loadLocalScheduleDraft } from "../data/localScheduleStorage";
import {
  projectQueryKeys,
  projectScheduleQueryOptions,
  workspaceSummaryQueryOptions,
} from "../features/projects/api/projectQueries";
import { createInitialAppState } from "./appState";
import type { AppInitialState } from "./appTypes";
import { createInitialScheduleWorkspace, selectInitialProject } from "./projectLoading";
import { getProjectIdFromCurrentRoute } from "./routing/compassRouteState";

type AppBootstrapState =
  | { status: "idle" }
  | { status: "loading" }
  | { error: unknown; reload: () => Promise<void>; status: "failed" }
  | {
      initialAppState: AppInitialState;
      loadId: string;
      reload: () => Promise<void>;
      status: "ready";
    };

/** 軽量サマリーと選択案件だけを取得し、ワークベンチ初期状態へ変換します。 */
export function useAppBootstrap(currentUser: AuthUser | null): AppBootstrapState {
  const queryClient = useQueryClient();
  const [generation, setGeneration] = useState(0);
  const enabled = Boolean(currentUser && !currentUser.passwordResetRequired);
  const summaryQuery = useQuery({ ...workspaceSummaryQueryOptions(), enabled });
  const loadId = `${currentUser?.id ?? ""}:${generation}`;
  const initialProjectRef = useRef<{ loadId: string; projectId: string } | null>(null);
  const initialProject = useMemo(() => {
    if (!summaryQuery.data) {
      initialProjectRef.current = null;
      return undefined;
    }
    // 一覧は保存後やウィンドウへ戻ったときにも再取得されます。
    // そのたびに選び直すと画面が作り直され、未保存の編集が失われるため、起動ごとに一度だけ決めます。
    const selected = initialProjectRef.current;
    if (selected?.loadId === loadId) {
      return { id: selected.projectId };
    }
    const draft = loadLocalScheduleDraft();
    const project = selectInitialProject(summaryQuery.data, {
      draftProjectId: draft?.activeProjectId,
      hashProjectId: getProjectIdFromCurrentRoute(),
    });
    initialProjectRef.current = project ? { loadId, projectId: project.id } : null;
    return project ? { id: project.id } : undefined;
  }, [loadId, summaryQuery.data]);
  const scheduleQuery = useQuery({
    ...projectScheduleQueryOptions(initialProject?.id ?? ""),
    enabled: enabled && Boolean(initialProject),
  });
  const reload = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: projectQueryKeys.all });
    setGeneration((current) => current + 1);
  }, [queryClient]);
  const initialAppState = useMemo(() => {
    if (!summaryQuery.data || !scheduleQuery.data) {
      return null;
    }
    return createInitialAppState(
      createInitialScheduleWorkspace(summaryQuery.data, scheduleQuery.data),
    );
  }, [scheduleQuery.data, summaryQuery.data]);

  if (!enabled) {
    return { status: "idle" };
  }
  if (summaryQuery.error && !summaryQuery.data) {
    return { error: summaryQuery.error, reload, status: "failed" };
  }
  if (summaryQuery.data && !initialProject) {
    return {
      error: new Error("APIからプロジェクトが取得できませんでした。"),
      reload,
      status: "failed",
    };
  }
  if (scheduleQuery.error && !scheduleQuery.data) {
    return { error: scheduleQuery.error, reload, status: "failed" };
  }
  if (!initialAppState || !initialProject || !currentUser) {
    return { status: "loading" };
  }
  return {
    initialAppState,
    loadId,
    reload,
    status: "ready",
  };
}
