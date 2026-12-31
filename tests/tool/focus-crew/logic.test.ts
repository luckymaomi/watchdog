import * as XLSX from "xlsx-js-style";
import { describe, expect, it } from "vitest";

import { createFocusCrewLogic } from "../../../src/tool/app/focus-crew/logic";

const logic = createFocusCrewLogic(XLSX);

function makeWorkbook(sheets: Record<string, unknown[][]>) {
  const workbook = XLSX.utils.book_new();
  Object.entries(sheets).forEach(([sheetName, rows]) => {
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), sheetName);
  });
  return workbook;
}

describe("focus crew logic", () => {
  it("maps control-table categories by person type and control level", () => {
    expect(logic.mapRowCategory("“三新”人员", "预防关注")).toBe("三新人员（不上会）");
    expect(logic.mapRowCategory("作风类关注人员", "高度关注类")).toBe("重点关注");
    expect(logic.mapRowCategory("健康关注人员", "四级健康人员/一般关注")).toBe("一般关注");
    expect(logic.mapRowCategory("技术类关注人员", "预防关注类")).toBe("预防性关注");
    expect(logic.mapRowCategory("三新", "新进副驾驶")).toBe("三新人员（不上会）");
    expect(logic.mapRowCategory("三新", "新进机长")).toBe("三新人员（不上会）");
    expect(logic.mapRowCategory("（退出人员）\n技术类关注人员", "预防关注")).toBeNull();
    expect(logic.mapRowCategory("其他", "未知等级")).toBeNull();
  });

  it("detects control-table header row and auto columns", () => {
    const workbook = makeWorkbook({
      "2026年11月": [
        ["南货航飞行部飞行员精细化管控措施跟踪表（11月）"],
        [],
        ["基本信息", null, null, "管控信息"],
        ["人员类别", "管控等级", "分部", "姓名（报送时请隐去人员信息）"],
        ["作风类关注人员", "高度关注类", "一分部", "蒋元成"],
        ["健康关注人员", "四级健康人员/一般关注", "一分部", "孟庆荣"]
      ],
      "说明页": [
        ["无关内容"]
      ]
    });

    const sheets = logic.parseFocusWorkbook(workbook);

    expect(sheets).toHaveLength(1);
    expect(sheets[0].name).toBe("2026年11月");
    expect(sheets[0].headerRowIndex).toBe(3);
    expect(sheets[0].typeCol).toBe(0);
    expect(sheets[0].levelCol).toBe(1);
    expect(sheets[0].nameCol).toBe(3);
  });

  it("strips all name spaces, skips exited rows, and highlights by priority", () => {
    const workbook = makeWorkbook({
      "2026年11月": [
        ["标题"],
        [],
        ["分组"],
        ["人员类别", "管控等级", "分部", "姓名（报送时请隐去人员信息）"],
        ["作风类关注人员", "高度关注类", "一分部", "张 三"],
        ["健康关注人员", "一般关注类", "一分部", "张三"],
        ["技术类关注人员", "预防关注", "一分部", "李四"],
        ["（退出人员）技术类关注人员", "预防关注", "一分部", "王五"],
        ["三新", "新进副驾驶", "一分部", "赵六"]
      ]
    });
    const focusSheets = logic.parseFocusWorkbook(workbook);
    const collected = logic.collectFocusData(focusSheets);
    const scheduleWorkbook = makeWorkbook({
      "审班": [
        ["员工号", "姓名"],
        ["001", "张三[长期]"],
        ["002", "李  四"],
        ["003", "王五"],
        ["004", "赵六"]
      ]
    });

    const result = logic.buildHighlightedWorkbook(scheduleWorkbook, 1, collected.focusData);
    const sheet = result.workbook.Sheets["审班"];

    expect(collected.focusNames.sort()).toEqual(["张三", "李四", "赵六"].sort());
    expect(collected.skippedExitedCount).toBe(1);
    expect(sheet.B2.v).toBe("张三[重点][一般]");
    expect(sheet.B2.s.fill.fgColor.rgb).toBe("F6DADF");
    expect(sheet.B3.v).toBe("李四[预防]");
    expect(sheet.B4.v).toBe("王五");
    expect(sheet.B5.v).toBe("赵六[三新]");
    expect(result.matchedCategories).toEqual({
      "重点关注": 1,
      "一般关注": 1,
      "预防性关注": 1,
      "三新人员（不上会）": 1
    });
    expect(result.sheetMatchCounts).toEqual({ "审班": 3 });
  });
});
