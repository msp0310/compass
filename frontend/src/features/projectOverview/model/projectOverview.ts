import { z } from "zod";

import type { ProjectLink, ProjectLinkCategory } from "../../../data/projectOverviewRepository";
import type { Member, Project } from "../../../types/schedule";

export const linkCategoryLabels: Record<ProjectLinkCategory, string> = {
  design: "設計",
  development: "開発",
  environment: "環境",
  communication: "連絡",
  other: "その他",
};

export const linkCategories = Object.keys(linkCategoryLabels) as ProjectLinkCategory[];

/** 何を書けばよいか迷わないよう、空の概要を編集するときに差し込むひな形です。 */
export const overviewTemplate = `## 目的

## 対象範囲

## 対象外

## 前提・制約

## 連絡体制
`;

export const projectLinkFormSchema = z.object({
  category: z.enum(["communication", "design", "development", "environment", "other"]),
  note: z.string().trim().max(200, "メモは200文字以内で入力してください。"),
  title: z
    .string()
    .trim()
    .min(1, "名前を入力してください。")
    .max(100, "名前は100文字以内で入力してください。"),
  url: z
    .string()
    .trim()
    .max(2000, "URLが長すぎます。")
    .refine(isWebUrl, "http:// または https:// から始まるURLを入力してください。"),
});

export type ProjectLinkFormValue = z.infer<typeof projectLinkFormSchema>;

function isWebUrl(value: string) {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

/** 分類の定義順にまとめ、リンクのない分類は省きます。 */
export function groupProjectLinks(links: ProjectLink[]) {
  return linkCategories
    .map((category) => ({ category, links: links.filter((link) => link.category === category) }))
    .filter((group) => group.links.length > 0);
}

/** 同じ分類の隣のリンクと入れ替えた全体の並び順を返します。動かせなければnullです。 */
export function moveLinkWithinCategory(links: ProjectLink[], linkId: string, direction: -1 | 1) {
  const link = links.find((item) => item.id === linkId);
  if (!link) {
    return null;
  }
  const siblings = links.filter((item) => item.category === link.category);
  const neighbor = siblings[siblings.indexOf(link) + direction];
  if (!neighbor) {
    return null;
  }
  return links.map((item) => {
    if (item.id === link.id) {
      return neighbor;
    }
    return item.id === neighbor.id ? link : item;
  });
}

/** 登録済みの案件情報から、概要に表示する基本項目を作ります。未登録の項目は省きます。 */
export function buildProjectFacts(project: Project, members: Member[], teamName?: string) {
  const ownerIds = new Set(
    (project.memberships ?? [])
      .filter((membership) => membership.role === "owner")
      .map((membership) => membership.memberId),
  );
  const ownerNames = members.filter((member) => ownerIds.has(member.id)).map((item) => item.name);
  return [
    { label: "顧客", value: project.customerName },
    { label: "発注元", value: project.orderingCompanyName },
    { label: "案件No.", value: project.projectNo },
    { label: "種別", value: project.projectTypeName },
    { label: "担当チーム", value: teamName ?? "未所属" },
    { label: "案件責任者", value: ownerNames.join("、") },
    {
      label: "期間",
      value: `${project.rangeStart.replaceAll("-", "/")}〜${project.rangeEnd.replaceAll("-", "/")}`,
    },
  ].filter((fact): fact is { label: string; value: string } => Boolean(fact.value));
}
