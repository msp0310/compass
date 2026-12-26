#!/usr/bin/env node
// EF Coreのエンティティ定義からテーブル一覧を生成します。--check は差分の検出だけを行います。
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8").replaceAll("\r\n", "\n");
const entities = read("backend/src/Schedule.Api/Domain/Entities.cs");
const context = read("backend/src/Schedule.Api/Infrastructure/ScheduleDbContext.cs");
const outputUrl = new URL("docs/databases/tables.md", root);

/** 式中の `entity.Name` を列名の配列へ変換します。 */
const columnNames = (expression) =>
  [...expression.matchAll(/entity\.(\w+)/g)].map((match) => match[1]).filter((name) => name !== "");

/** 表の整形による空白の差を、内容の差として扱わないようにします。 */
const normalize = (text) => text.replace(/-{3,}/g, "---").replace(/[ \t]+/g, " ");

const statements = context
  .split(";")
  .map((statement) => statement.replace(/\s+/g, " "))
  .filter((statement) => statement.includes("modelBuilder.Entity<"));
const classes = new Map(
  [
    ...entities.matchAll(
      /\/\/\/ <summary>(.*?)<\/summary>\npublic sealed class (\w+)\n\{\n(.*?)\n\}/gs,
    ),
  ].map(([, summary, name, body]) => [name, { body, summary }]),
);

const tables = [...context.matchAll(/DbSet<(\w+)> (\w+) =>/g)].map(([, entity, table]) => {
  const definition = classes.get(entity);
  if (!definition) {
    throw new Error(`${entity} の定義を読み取れませんでした。`);
  }
  const columns = [
    ...definition.body.matchAll(
      /(\[Key\]\n\s*)?public (string|int|bool|double|decimal|long)(\?)? (\w+) \{/g,
    ),
  ].map(([, key, type, nullable, name]) => ({
    key: Boolean(key),
    name,
    nullable: Boolean(nullable),
    type,
  }));
  const own = statements.filter((statement) => statement.includes(`Entity<${entity}>()`));
  const compositeKey = own.find((statement) => statement.includes(".HasKey("));
  const primaryKey = compositeKey
    ? columnNames(compositeKey)
    : columns.filter((column) => column.key).map((column) => column.name);
  const indexes = own
    .filter((statement) => statement.includes(".HasIndex("))
    .map((statement) => {
      const [, definitionText] = statement.split(".HasIndex(");
      const unique = definitionText.includes(".IsUnique()") ? "一意" : "検索";
      const partial = definitionText.includes(".HasFilter(") ? "、値がある行のみ" : "";
      return `- ${unique}${partial}: ${columnNames(definitionText)
        .map((name) => `\`${name}\``)
        .join(", ")}`;
    });
  return { columns, indexes, primaryKey, summary: definition.summary, table };
});

const lines = [
  "# テーブル一覧",
  "",
  "<!-- scripts/generate-database-docs.mjs が生成します。直接編集しないでください。 -->",
  "",
  "`npm run docs:database` でエンティティ定義から生成しています。型はC#上の型です。",
  "列の値の種類は [enums.md](enums.md)、設計方針は [README.md](README.md) を参照してください。",
  "",
  ...tables.flatMap(({ columns, indexes, primaryKey, summary, table }) => [
    `## ${table}`,
    "",
    summary,
    "",
    "| 列 | 型 | NULL | 主キー |",
    "| --- | --- | --- | --- |",
    ...columns.map(
      ({ name, nullable, type }) =>
        `| ${name} | ${type} | ${nullable ? "可" : ""} | ${primaryKey.includes(name) ? "○" : ""} |`,
    ),
    "",
    ...(indexes.length > 0 ? ["インデックス:", "", ...indexes, ""] : []),
  ]),
];
const output = `${lines.join("\n").trimEnd()}\n`;

if (process.argv.includes("--check")) {
  if (normalize(readFileSync(outputUrl, "utf8")) !== normalize(output)) {
    console.error("テーブル一覧が古くなっています。npm run docs:database を実行してください。");
    process.exitCode = 1;
  }
} else {
  writeFileSync(outputUrl, output);
  console.log(`${tables.length}テーブルを ${fileURLToPath(outputUrl)} へ出力しました。`);
}
