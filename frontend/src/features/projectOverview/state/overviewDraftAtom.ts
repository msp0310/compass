import { atom } from "jotai";

export type OverviewDraft = {
  baseVersion: number;
  body: string;
};

/** 編集中に別の画面へ移動しても本文を失わないよう、案件ごとに下書きを保持します。 */
export const overviewDraftsAtom = atom<Record<string, OverviewDraft>>({});
