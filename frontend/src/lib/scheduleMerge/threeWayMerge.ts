/** 自分の変更と最新の内容のどちらを採用するかを表します。 */
export type MergeSide = "latest" | "mine";

/** 両方が違う値に変更し、利用者の判断が必要な項目です。 */
export type ScheduleConflict = {
  itemTitle: string;
  key: string;
  label: string;
  latest: string;
  mine: string;
};

export type MergeItem = Record<string, unknown>;

type Versions<T> = { base: T; latest: T; mine: T };

/** 一緒に扱わないと矛盾する項目をまとめ、画面での表示方法を持ちます。 */
export type FieldGroup = {
  fields: string[];
  format: (item: MergeItem) => string;
  label: string;
};

export type MergeRules = {
  /** 一致する項目がないときは、項目ごとに独立して比べます。 */
  groups: FieldGroup[];
  /** IDなどで要素を対応づけて、1件ずつ合わせる項目です。 */
  lists?: Record<string, ListRules>;
  /** どちらの変更でもサーバー側の値を正とする項目です。 */
  latestFields?: string[];
  /** 表示状態など、確認せず自分の値を残す項目です。 */
  mineFields?: string[];
  /** 更新日時のように、新しいほうを残す項目です。 */
  newerFields?: string[];
  /** 順序に意味がなく、追加と削除をそれぞれ反映する項目です。 */
  sets?: string[];
};

export type ListRules = MergeRules & {
  getId: (item: MergeItem) => string;
  getTitle: (item: MergeItem) => string;
  /** 要素全体をサーバー側の内容に合わせる条件です。 */
  isServerOwned?: (item: MergeItem) => boolean;
  /** 利用者の変更として数えない差を除いて比べるときに指定します。 */
  toComparable?: (item: MergeItem) => MergeItem;
};

/** 選択結果を参照しながら、競合と取り込んだ件数を記録します。 */
export class MergeSession {
  readonly conflicts: ScheduleConflict[] = [];
  readonly takenKeys = new Set<string>();

  private readonly choices: ReadonlyMap<string, MergeSide>;

  constructor(choices: ReadonlyMap<string, MergeSide> = new Map()) {
    this.choices = choices;
  }

  /** 選択済みならその側を、未選択なら競合を記録して自分の側を返します。 */
  resolve(conflict: ScheduleConflict): MergeSide {
    const choice = this.choices.get(conflict.key);
    if (!choice) {
      this.conflicts.push(conflict);
    }
    return choice ?? "mine";
  }
}

/** キーの並びや、未設定・null・空配列の違いを無視して比べます。 */
export function isSameValue(left: unknown, right: unknown) {
  return (
    left === right || JSON.stringify(canonicalize(left)) === JSON.stringify(canonicalize(right))
  );
}

function canonicalize(value: unknown): unknown {
  if (value == null) {
    return undefined;
  }
  if (Array.isArray(value)) {
    return value.length === 0 ? undefined : value.map(canonicalize);
  }
  if (typeof value !== "object") {
    return value;
  }
  return Object.fromEntries(
    Object.entries(value)
      .map(([key, item]) => [key, canonicalize(item)] as const)
      .filter(([, item]) => item !== undefined)
      .toSorted(([left], [right]) => (left < right ? -1 : 1)),
  );
}

/** 同じ要素の3つの版を、項目のまとまりごとに合わせます。 */
export function mergeRecord(
  session: MergeSession,
  { base, latest, mine }: Versions<MergeItem>,
  rules: MergeRules,
  { countKey, itemTitle, key }: { countKey: string; itemTitle: string; key: string },
): MergeItem {
  // 片側だけの変更では元の要素をそのまま返し、不要な差分と再描画を増やしません。
  if (isSameValue(mine, base)) {
    if (!isSameValue(latest, base)) {
      session.takenKeys.add(countKey);
    }
    return latest;
  }
  if (isSameValue(latest, base)) {
    return mine;
  }

  const result: MergeItem = { ...latest };
  const handled = new Set<string>();
  const handle = (fields: string[] | undefined, pick: (field: string) => unknown) =>
    fields?.forEach((field) => {
      handled.add(field);
      result[field] = pick(field);
    });
  handle(rules.latestFields, (field) => latest[field]);
  handle(rules.mineFields, (field) => mine[field]);
  handle(rules.newerFields, (field) =>
    String(mine[field] ?? "") > String(latest[field] ?? "") ? mine[field] : latest[field],
  );
  handle(rules.sets, (field) =>
    mergeSet({ base: base[field], latest: latest[field], mine: mine[field] }),
  );
  handle(Object.keys(rules.lists ?? {}), (field) =>
    mergeList(
      session,
      {
        base: toItems(base[field]),
        latest: toItems(latest[field]),
        mine: toItems(mine[field]),
      },
      rules.lists![field],
      { countKey, key: `${key}/${field}`, parentTitle: itemTitle },
    ),
  );

  const groups = [...rules.groups];
  groups.forEach((group) => group.fields.forEach((field) => handled.add(field)));
  new Set([...Object.keys(base), ...Object.keys(latest), ...Object.keys(mine)]).forEach((field) => {
    if (!handled.has(field)) {
      groups.push({
        fields: [field],
        format: (item) => String(item[field] ?? "未設定"),
        label: "その他の項目",
      });
    }
  });

  groups.forEach((group) => {
    const pick = (item: MergeItem) => group.fields.map((field) => item[field] ?? null);
    const baseValue = pick(base);
    const latestValue = pick(latest);
    const mineValue = pick(mine);
    if (isSameValue(latestValue, baseValue) || isSameValue(mineValue, latestValue)) {
      group.fields.forEach((field) => (result[field] = mine[field]));
      return;
    }
    if (isSameValue(mineValue, baseValue)) {
      session.takenKeys.add(countKey);
      return;
    }
    const side = session.resolve({
      itemTitle,
      key: `${key}/${group.fields[0]}`,
      label: group.label,
      latest: group.format(latest),
      mine: group.format(mine),
    });
    if (side === "mine") {
      group.fields.forEach((field) => (result[field] = mine[field]));
    }
  });
  return result;
}

type ListContext = {
  /** 入れ子の要素の変更を、親の1件として数えるためのキーです。 */
  countKey?: string;
  key: string;
  parentTitle?: string;
};

/** 要素を対応づけて合わせ、最後に並び順を決めます。 */
export function mergeList(
  session: MergeSession,
  versions: Versions<MergeItem[]>,
  rules: ListRules,
  context: ListContext,
): MergeItem[] {
  const items = mergeListItems(session, versions, rules, context);
  return orderItems(items, versions, rules.getId);
}

/** 並び順を決める前の、ID別の統合結果を返します。 */
export function mergeListItems(
  session: MergeSession,
  versions: Versions<MergeItem[]>,
  rules: ListRules,
  context: ListContext,
): Map<string, MergeItem> {
  const toMap = (items: MergeItem[]) => new Map(items.map((item) => [rules.getId(item), item]));
  const baseById = toMap(versions.base);
  const latestById = toMap(versions.latest);
  const mineById = toMap(versions.mine);
  const toComparable = rules.toComparable ?? ((item: MergeItem) => item);
  const isUnchanged = (left: MergeItem, right: MergeItem) =>
    isSameValue(toComparable(left), toComparable(right));
  const result = new Map<string, MergeItem>();

  new Set([...latestById.keys(), ...mineById.keys(), ...baseById.keys()]).forEach((id) => {
    const base = baseById.get(id);
    const latest = latestById.get(id);
    const mine = mineById.get(id);
    const key = `${context.key}/${id}`;
    const countKey = context.countKey ?? key;
    const named = mine ?? latest ?? base!;
    const itemTitle = [context.parentTitle, rules.getTitle(named)].filter(Boolean).join(" / ");
    const take = () => session.takenKeys.add(countKey);
    const keep = (item: MergeItem | undefined) => item && result.set(id, item);

    if (rules.isServerOwned?.(latest ?? base ?? named)) {
      keep(latest);
      return;
    }
    if (latest && mine) {
      keep(
        mergeRecord(session, { base: base ?? {}, latest, mine }, rules, {
          countKey,
          itemTitle,
          key,
        }),
      );
      return;
    }
    if (!base) {
      if (latest) {
        take();
      }
      keep(latest ?? mine);
      return;
    }
    if (!latest && !mine) {
      return;
    }
    const remaining = (latest ?? mine)!;
    if (isUnchanged(remaining, base)) {
      if (mine) {
        take();
      }
      return;
    }
    const side = session.resolve({
      itemTitle,
      key: `${key}/removed`,
      label: "削除",
      latest: latest ? "内容を変更（残す）" : "削除",
      mine: mine ? "内容を変更（残す）" : "削除",
    });
    keep(side === "mine" ? mine : latest);
  });
  return result;
}

/** 自分が並べ替えていれば自分、そうでなければ最新の順を使い、残りは元の隣へ入れます。 */
export function orderItems(
  items: Map<string, MergeItem>,
  { base, latest, mine }: Versions<MergeItem[]>,
  getId: (item: MergeItem) => string,
): MergeItem[] {
  const [baseIds, latestIds, mineIds] = [base, latest, mine].map((list) => list.map(getId));
  const inMine = new Set(mineIds);
  const inBase = new Set(baseIds);
  const isReordered =
    baseIds.filter((id) => inMine.has(id)).join("\n") !==
    mineIds.filter((id) => inBase.has(id)).join("\n");
  const [primary, secondary] = isReordered ? [mineIds, latestIds] : [latestIds, mineIds];
  const placed = new Set(primary.filter((id) => items.has(id)));
  const insertedAfter = new Map<string | null, string[]>();
  let previous: string | null = null;
  secondary.forEach((id) => {
    if (!items.has(id)) {
      return;
    }
    if (placed.has(id)) {
      previous = id;
      return;
    }
    insertedAfter.set(previous, [...(insertedAfter.get(previous) ?? []), id]);
  });
  const ordered = [
    ...(insertedAfter.get(null) ?? []),
    ...[...placed].flatMap((id) => [id, ...(insertedAfter.get(id) ?? [])]),
  ];
  return ordered.map((id) => items.get(id)!);
}

function mergeSet({ base, latest, mine }: Versions<unknown>) {
  const baseValues = new Set(toValues(base));
  const mineValues = new Set(toValues(mine));
  const kept = toValues(latest).filter((value) => mineValues.has(value) || !baseValues.has(value));
  // 両方に残る値と、自分が追加した値だけを足し、相手が消した値は戻しません。
  const added = [...mineValues].filter((value) => !baseValues.has(value) && !kept.includes(value));
  return latest == null && mine == null ? latest : [...kept, ...added];
}

function toValues(value: unknown) {
  return Array.isArray(value) ? (value as unknown[]) : [];
}

function toItems(value: unknown) {
  return Array.isArray(value) ? (value as MergeItem[]) : [];
}
