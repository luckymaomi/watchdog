import * as XLSX from "xlsx-js-style";
import { describe, expect, it } from "vitest";

import { createMedicalExamExporter } from "../../../src/tool/app/medical-exam-scheduler/export";
import type { MedicalExamPerson } from "../../../src/tool/app/medical-exam-scheduler/models";

function person(employeeId: string, name: string, examDate: string, sourceRow: number): MedicalExamPerson {
  return {
    employeeId,
    name,
    sourceRow,
    department: "",
    technicalInfo: "",
    isNorthAmericaLeader: false,
    isLeader: false,
    isForeignPilot: false,
    examDate,
    note: "原备注",
    matchedRoster: true,
    adjusted: false,
    adjustmentNotes: []
  };
}

describe("medical exam scheduler lock table export", () => {
  it("builds the template-shaped lock table with only assigned people in the selected month", () => {
    const exporter = createMedicalExamExporter(XLSX);
    const output = exporter.buildLockTableWorkbook([
      person("100001", "甲", "2026-11-02", 2),
      person("100002", "乙", "2026-12-02", 3),
      person("100003", "丙", "", 4),
      person("100004", "丁", "2026-11-03", 5)
    ], "2026-11");

    expect(output.SheetNames).toEqual(["锁班数据", "类型列表"]);
    const sheet = output.Sheets["锁班数据"];
    expect(sheet["!ref"]).toBe("A1:F3");
    expect([sheet.A1.v, sheet.B1.v, sheet.C1.v, sheet.D1.v, sheet.E1.v, sheet.F1.v]).toEqual([
      "员工号", "姓名", "锁班类型", "开始日期", "结束日期", "备注"
    ]);
    expect(sheet.A2.t).toBe("n");
    expect(sheet.A2.v).toBe(100001);
    expect(sheet.B2.v).toBe("甲");
    expect(sheet.C2.v).toBe("MEDL_CHK-体检_临床");
    expect(sheet.D2.t).toBe("d");
    expect(sheet.D2.z).toBe("yyyy\\-mm\\-dd;@");
    expect(sheet.D2.v).toEqual(new Date(2026, 10, 2, 12));
    expect(sheet.E2.v).toEqual(sheet.D2.v);
    expect(sheet.F2.v).toBe("");
    expect(sheet.A1.s.fill.patternType).toBe("none");
    expect(sheet.D2.s.alignment.horizontal).toBe("center");
    expect(sheet.D2.s.alignment.wrapText).toBe(true);
    expect(sheet.D2.s.font.name).toBe("Microsoft YaHei");
    expect(sheet.D2.s.fill.patternType).toBe("none");
    expect(sheet.B4).toBeUndefined();
    expect(XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1 }).map((row) => row[1])).toEqual(["姓名", "甲", "丁"]);

    const types = output.Sheets["类型列表"];
    expect(types["!ref"]).toBe("A1:A51");
    expect(types.A1.v).toBe("ALV-年假（公休假）");
    expect(types.A30.v).toBe("MEDL_CHK-体检_临床");
    expect(types.A51.v).toBe("T/A-部门活动");
  });
});
