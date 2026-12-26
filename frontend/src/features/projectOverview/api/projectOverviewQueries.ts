import { queryOptions } from "@tanstack/react-query";

import { getProjectOverview } from "../../../data/projectOverviewRepository";

export function projectOverviewQueryOptions(projectId: string) {
  return queryOptions({
    queryFn: () => getProjectOverview(projectId),
    queryKey: ["project-overview", projectId] as const,
  });
}
