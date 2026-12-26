import { useQuery } from "@tanstack/react-query";

import { projectOverviewQueryOptions } from "../api/projectOverviewQueries";
import { groupProjectLinks, linkCategoryLabels } from "../model/projectOverview";

/** 案件メニューなど、概要以外の画面でリンク集を概要と同じ分類・並び順で使うための公開Hookです。 */
export function useProjectLinks(projectId: string, enabled: boolean) {
  const { data } = useQuery({ ...projectOverviewQueryOptions(projectId), enabled });
  return data
    ? groupProjectLinks(data.links).map((group) => ({
        label: linkCategoryLabels[group.category],
        links: group.links,
      }))
    : undefined;
}
