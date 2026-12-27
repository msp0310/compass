import { expect, test } from "@playwright/test";

import { getWeekRange } from "../../frontend/src/features/analysis/model/weeklyProgress";
import { createProjectExportFile } from "../../frontend/src/features/projects/lib/projectExportService";
import { createBlankWorkLogDraft } from "../../frontend/src/features/worklogs/model/workLogs";
import { shiftDateKey } from "../../frontend/src/lib/schedule/dates";
import { calendar, members, project, tasks } from "../fixtures/schedule";

const originalTimeZone = process.env.TZ;

// テストのworkerは他のspecと共有されるため、変更したタイムゾーンを必ず元へ戻します。
test.afterEach(() => {
  if (originalTimeZone === undefined) {
    delete process.env.TZ;
  } else {
    process.env.TZ = originalTimeZone;
  }
});

// UTCより進んだ地域・UTC・遅れた地域で、同じ日付キーになることを確認します。
for (const timeZone of ["Asia/Tokyo", "UTC", "America/New_York"]) {
  test.describe(`TZ=${timeZone}`, () => {
    test.beforeEach(() => {
      process.env.TZ = timeZone;
      expect(new Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(timeZone);
    });

    test("週の範囲は月曜日から日曜日になる", () => {
      const week = ["2026-12-21", "2026-12-27"];
      expect(getWeekRange("2026-12-21")).toEqual(week);
      expect(getWeekRange("2026-12-23")).toEqual(week);
      expect(getWeekRange("2026-12-27")).toEqual(week);
      expect(getWeekRange("2027-01-01")).toEqual(["2026-12-28", "2027-01-03"]);
    });

    test("日付キーを前日と翌日へ1日ずつ移動する", () => {
      expect(shiftDateKey("2026-12-31", 1)).toBe("2027-01-01");
      expect(shiftDateKey("2027-01-01", -1)).toBe("2026-12-31");
    });
  });
}

test.describe("日本時間の早朝", () => {
  // UTCではまだ2026-12-22となる時刻です。
  const earlyMorning = "2026-12-23T08:00:00+09:00";

  test.beforeEach(() => {
    process.env.TZ = "Asia/Tokyo";
  });

  test("案件の書き出しファイル名は端末の当日になる", () => {
    const schedule = { calendar, members, project, tasks };
    const file = createProjectExportFile("csv", schedule, tasks, undefined, new Date(earlyMorning));
    expect(file.fileName).toBe(`${project.workspace}-2026-12-23.csv`);
  });

  test("作業ログdraftの日付は端末の当日になる", () => {
    const now = new Date(earlyMorning).toISOString();
    const draft = createBlankWorkLogDraft(members, { name: "山田 健太" }, now);
    expect(draft.date).toBe("2026-12-23");
    expect(draft.createdAt).toBe(now);
  });
});
