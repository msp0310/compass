import { requestJson } from "./apiClient";

export type ProjectLinkCategory =
  | "communication"
  | "design"
  | "development"
  | "environment"
  | "other";

export type ProjectLink = {
  category: ProjectLinkCategory;
  createdBy: string;
  id: string;
  note?: string | null;
  title: string;
  updatedAt: string;
  url: string;
};

export type ProjectLinkInput = Pick<ProjectLink, "category" | "note" | "title" | "url">;

/** 案件概要とリンク集です。まだ保存されていない概要の`version`は0です。 */
export type ProjectOverview = {
  body: string;
  links: ProjectLink[];
  projectId: string;
  updatedAt?: string | null;
  updatedBy?: string | null;
  version: number;
};

function overviewPath(projectId: string, suffix = "") {
  return `/projects/${encodeURIComponent(projectId)}/overview${suffix}`;
}

export function getProjectOverview(projectId: string) {
  return requestJson<ProjectOverview>(overviewPath(projectId));
}

export function saveProjectOverviewBody(projectId: string, body: string, expectedVersion: number) {
  return requestJson<ProjectOverview>(overviewPath(projectId), {
    body: JSON.stringify({ body, expectedVersion }),
    method: "PUT",
  });
}

export function addProjectLink(projectId: string, input: ProjectLinkInput) {
  return requestJson<ProjectLink>(overviewPath(projectId, "/links"), {
    body: JSON.stringify(input),
    method: "POST",
  });
}

export function updateProjectLink(projectId: string, linkId: string, input: ProjectLinkInput) {
  return requestJson<ProjectLink>(overviewPath(projectId, `/links/${encodeURIComponent(linkId)}`), {
    body: JSON.stringify(input),
    method: "PUT",
  });
}

export function deleteProjectLink(projectId: string, linkId: string) {
  return requestJson<void>(overviewPath(projectId, `/links/${encodeURIComponent(linkId)}`), {
    method: "DELETE",
  });
}

export function reorderProjectLinks(projectId: string, linkIds: string[]) {
  return requestJson<void>(overviewPath(projectId, "/links/order"), {
    body: JSON.stringify({ linkIds }),
    method: "PUT",
  });
}
