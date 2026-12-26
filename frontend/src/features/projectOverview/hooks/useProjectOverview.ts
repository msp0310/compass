import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAtom } from "jotai";

import { ApiRequestError, getApiErrorMessage } from "../../../data/apiClient";
import {
  type ProjectLinkInput,
  type ProjectOverview,
  addProjectLink,
  deleteProjectLink,
  reorderProjectLinks,
  saveProjectOverviewBody,
  updateProjectLink,
} from "../../../data/projectOverviewRepository";
import type { ToastInput } from "../../../hooks/useToastQueue";
import { projectOverviewQueryOptions } from "../api/projectOverviewQueries";
import { moveLinkWithinCategory, overviewTemplate } from "../model/projectOverview";
import { type OverviewDraft, overviewDraftsAtom } from "../state/overviewDraftAtom";

type UseProjectOverviewOptions = {
  onToast: (input: ToastInput) => void;
  projectId: string;
};

/** 案件概要の取得・編集と、リンク集の更新操作をまとめます。日程の保存とは独立しています。 */
export function useProjectOverview({ onToast, projectId }: UseProjectOverviewOptions) {
  const queryClient = useQueryClient();
  const queryOptions = projectOverviewQueryOptions(projectId);
  const query = useQuery(queryOptions);
  const [drafts, setDrafts] = useAtom(overviewDraftsAtom);
  const draft = drafts[projectId];

  function setDraft(next: OverviewDraft | null) {
    setDrafts((current) => {
      const { [projectId]: _discarded, ...others } = current;
      return next ? { ...others, [projectId]: next } : others;
    });
  }

  function setLinks(update: (links: ProjectOverview["links"]) => ProjectOverview["links"]) {
    queryClient.setQueryData(queryOptions.queryKey, (current) =>
      current ? { ...current, links: update(current.links) } : current,
    );
  }

  function showError(error: unknown, title: string) {
    onToast({
      detail: getApiErrorMessage(error, "時間をおいて、もう一度お試しください。"),
      title,
      tone: "warning",
    });
  }

  const bodyMutation = useMutation({
    mutationFn: (value: OverviewDraft) =>
      saveProjectOverviewBody(projectId, value.body, value.baseVersion),
    onError: async (error) => {
      if (error instanceof ApiRequestError && error.status === 409) {
        // 下書きは残し、画面側で最新の内容と見比べてから保存し直せるようにします。
        await queryClient.invalidateQueries({ queryKey: queryOptions.queryKey });
        return;
      }
      showError(error, "案件概要を保存できませんでした");
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(queryOptions.queryKey, saved);
      setDraft(null);
      onToast({ title: "案件概要を保存しました" });
    },
  });
  const saveLinkMutation = useMutation({
    mutationFn: ({ input, linkId }: { input: ProjectLinkInput; linkId?: string }) =>
      linkId ? updateProjectLink(projectId, linkId, input) : addProjectLink(projectId, input),
    onError: (error) => showError(error, "リンクを保存できませんでした"),
    onSuccess: (saved, { linkId }) =>
      setLinks((links) =>
        linkId ? links.map((link) => (link.id === linkId ? saved : link)) : [...links, saved],
      ),
  });
  const deleteLinkMutation = useMutation({
    mutationFn: (linkId: string) => deleteProjectLink(projectId, linkId),
    onError: (error) => showError(error, "リンクを削除できませんでした"),
    onSuccess: (_result, linkId) => {
      setLinks((links) => links.filter((link) => link.id !== linkId));
      onToast({ title: "リンクを削除しました" });
    },
  });
  const reorderMutation = useMutation({
    mutationFn: (linkIds: string[]) => reorderProjectLinks(projectId, linkIds),
    onError: (error) => {
      showError(error, "並び順を保存できませんでした");
      void queryClient.invalidateQueries({ queryKey: queryOptions.queryKey });
    },
  });

  const overview = query.data;
  return {
    conflicted: Boolean(draft && overview && draft.baseVersion !== overview.version),
    deleteLink: (linkId: string) => deleteLinkMutation.mutate(linkId),
    draft,
    editBody: (body: string) => {
      if (draft) {
        setDraft({ ...draft, body });
      }
    },
    failed: query.isError && !overview,
    moveLink: (linkId: string, direction: -1 | 1) => {
      const next = overview && moveLinkWithinCategory(overview.links, linkId, direction);
      if (next) {
        setLinks(() => next);
        reorderMutation.mutate(next.map((link) => link.id));
      }
    },
    overview,
    reload: () => void query.refetch(),
    saveBody: () => {
      if (draft) {
        bodyMutation.mutate(draft);
      }
    },
    /** 最新の内容を確認したうえで、手元の下書きを保存できる状態にします。 */
    acceptLatestVersion: () => {
      if (draft && overview) {
        setDraft({ ...draft, baseVersion: overview.version });
      }
    },
    saveLink: (input: ProjectLinkInput, linkId?: string) =>
      saveLinkMutation.mutateAsync({ input, linkId }),
    savingBody: bodyMutation.isPending,
    startEditing: () => {
      if (overview) {
        setDraft({
          baseVersion: overview.version,
          body: overview.body || overviewTemplate,
        });
      }
    },
    stopEditing: () => setDraft(null),
  };
}
