import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";

import { buildDangerousGoodsFiles } from "../../../src/tool/app/training-attendance/programs/dangerous-goods/export";
import { DangerousGoodsLogic } from "../../../src/tool/app/training-attendance/programs/dangerous-goods/logic";
import type { DangerousGoodsTemplates } from "../../../src/tool/app/training-attendance/programs/dangerous-goods/models";
import type { CrewRosterEntry } from "../../../src/tool/app/crew-match-name-id/models";
import { parseWordXml, wordChildren, wordRows, wordText, type WordElement } from "../../../src/tool/app/personnel-structure-stats/docx-xml";

const serializeElement = (node: WordElement): string => new XMLSerializer().serializeToString(node);

const templateRoot = resolve("public/template/training-attendance/dangerous-goods");
function bytes(name: string): Uint8Array { return new Uint8Array(readFileSync(resolve(templateRoot, name))); }
const templates: DangerousGoodsTemplates = {
  instructorSurvey: bytes("instructor-survey.docx"),
  attitude: bytes("attitude.docx"),
  postSurvey: bytes("post-survey.docx"),
  simulation: bytes("simulation.docx"),
  exam: bytes("exam.docx"),
  attendanceInitial: bytes("attendance-initial.docx"),
  attendanceRecurrent: bytes("attendance.docx")
};
const roster: CrewRosterEntry[] = [
  { id: "001", name: "张三", department: "飞行部", techInfo: "777:C类机长", techLevel: "C" },
  { id: "002", name: "李四", department: "飞行部", techInfo: "777:A类副驾驶", techLevel: "A" }
];

const recurrentInput = {
  kind: "recurrent",
  sourceText: "张三 李四",
  instructor: "教员甲",
  trainingDate: "2026-10-20",
  taskDate: "2026-10-21",
  examDate: "2026-10-22",
  location: "飞行部会议室"
};

describe("dangerous goods training", () => {
  it.each([1, 21, 22, 26, 27, 60])("按实际 %i 人生成评价表和复训签到表，保留评分栏、签字空栏及表尾说明", async count => {
    const many = Array.from({ length: count }, (_, i) => ({ ...roster[0], id: `00${i}`, name: `人员${String.fromCharCode(0x4e00 + i)}` }));
    const draft = DangerousGoodsLogic.buildDangerousGoodsDraft(many, {
      ...recurrentInput,
      sourceText: many.map(p => p.name).join("、")
    });
    expect(draft.participants).toHaveLength(count);
    expect(DangerousGoodsLogic.canExportDangerousGoods(draft)).toBe(true);
    const files = await buildDangerousGoodsFiles(templates, draft);
    expect(files).toHaveLength(6);
    expect(files[3].fileName).toBe("危险品复训_学员培训后调查问卷_打3份.docx");
    expect(files[4].fileName).toBe(`危险品复训_飞行机组任务模拟评估表_打${count + 1}份.docx`);
    expect(files[5].fileName).toBe(`危险品复训_飞行机组试卷_打${count + 1}份.docx`);
    for (const [outputIndex, source, start, footerCount] of [[1, templates.attitude, 3, 1], [2, templates.attendanceRecurrent, 9, 0]] as const) {
      const before = await JSZip.loadAsync(source);
      const after = await JSZip.loadAsync(files[outputIndex].bytes);
      const readTable = async (zip: JSZip) => {
        const doc = parseWordXml(await zip.file("word/document.xml")!.async("string"));
        return wordRows(wordChildren(wordChildren(doc.documentElement!, "body")[0], "tbl")[0]);
      };
      const original = await readTable(before);
      const rows = await readTable(after);
      expect(rows).toHaveLength(start + count + footerCount);
      rows.slice(start, start + count).forEach((row, i) => {
        expect(wordText(row.cells[0])).toBe(String(i + 1));
        expect(wordText(row.cells[1])).toBe(many[i].id);
        expect(wordText(row.cells[2])).toBe(many[i].name);
        if (outputIndex === 1) {
          expect(wordText(row.cells[3])).toBe("飞行部");
          expect(wordText(row.cells[8])).toBe(wordText(original[start].cells[8]));
          expect(wordText(row.cells[8])).toContain("合格");
          for (const col of [4, 5, 6, 7, 9]) expect(wordText(row.cells[col])).toBe("");
        } else {
          expect(row.cells[3]).toBe(row.cells[4]);
          expect(row.cells[5]).toBe(row.cells[6]);
          for (const col of [3, 5, 7]) expect(wordText(row.cells[col])).toBe("");
        }
        for (const [col, cell] of row.cells.entries()) {
          const originalCell = original[start].cells[col];
          expect(wordChildren(cell, "tcPr").map(serializeElement)).toEqual(wordChildren(originalCell, "tcPr").map(serializeElement));
          const firstRunProps = (target: typeof cell) => {
            const run = wordChildren(wordChildren(target, "p")[0], "r")[0];
            return run ? wordChildren(run, "rPr").map(serializeElement) : [];
          };
          expect(firstRunProps(cell)).toEqual(firstRunProps(originalCell));
        }
      });
      if (footerCount) expect(serializeElement(rows.at(-1)!.element)).toBe(serializeElement(original.at(-1)!.element));
      for (const name of Object.keys(before.files)) {
        if (name !== "word/document.xml" && !before.files[name].dir) expect(await after.file(name)!.async("uint8array")).toEqual(await before.file(name)!.async("uint8array"));
      }
    }
    expect(files.filter(f => f.fileName.includes("飞行机组任务模拟评估表"))).toHaveLength(1);
    expect(files.filter(f => f.fileName.includes("飞行机组试卷"))).toHaveLength(1);
  });

  it("matches the roster and validates required dates for recurrent", () => {
    const draft = DangerousGoodsLogic.buildDangerousGoodsDraft(roster, {
      ...recurrentInput,
      sourceText: "李四、张三"
    });
    expect(draft.kind).toBe("recurrent");
    expect(draft.participants.map(item => item.name)).toEqual(["李四", "张三"]);
    expect(draft.participants.map(item => item.employeeId)).toEqual(["002", "001"]);
    expect(draft.trainingDate).toBe("2026年10月20日");
    expect(DangerousGoodsLogic.shortDate(draft.examDate)).toBe("10月22日");
    expect(DangerousGoodsLogic.canExportDangerousGoods(draft)).toBe(true);
  });

  it("exports one filled recurrent set and three blank templates with print-count suffixes", async () => {
    const draft = DangerousGoodsLogic.buildDangerousGoodsDraft(roster, recurrentInput);
    const files = await buildDangerousGoodsFiles(templates, draft);
    expect(files).toHaveLength(6);
    expect(files[0].fileName).toContain("教员评估员调查问卷");
    expect(files[2].fileName).toBe("危险品复训_签到表.docx");
    expect(files[3].fileName).toBe("危险品复训_学员培训后调查问卷_打3份.docx");
    expect(files[4].fileName).toBe("危险品复训_飞行机组任务模拟评估表_打3份.docx");
    expect(files[5].fileName).toBe("危险品复训_飞行机组试卷_打3份.docx");
    expect(files[3].bytes).toEqual(templates.postSurvey);
    expect(files[4].bytes).toEqual(templates.simulation);
    expect(files[5].bytes).toEqual(templates.exam);
    const instructorXml = await (await JSZip.loadAsync(files[0].bytes)).file("word/document.xml")!.async("string");
    expect(instructorXml).toContain("教员甲");
    const attitudeXml = await (await JSZip.loadAsync(files[1].bytes)).file("word/document.xml")!.async("string");
    expect(attitudeXml).toContain("张三");
    expect(attitudeXml).toContain("李四");
    const attendanceXml = await (await JSZip.loadAsync(files[2].bytes)).file("word/document.xml")!.async("string");
    expect(attendanceXml).toContain("2026年10月20日");
    expect(attendanceXml).toContain("2026年10月21日");
    expect(attendanceXml).toContain("2026年10月22日");
    expect(attendanceXml).not.toContain("2026年10月20日日");
    const attendanceDocument = new DOMParser().parseFromString(attendanceXml, "application/xml");
    const documentElement = attendanceDocument.documentElement;
    if (!documentElement) throw new Error("签到表 XML 缺少根节点");
    expect(documentElement.localName).toBe("document");
    expect(documentElement.textContent).toContain("培训地点飞行部会议室");
    expect(documentElement.textContent).toContain("10月22日(9:00-12:00)上午签名");
    expect(documentElement.textContent).toContain("10月22日(13:00-17:30)下午签名");
    expect(documentElement.textContent).toContain("7小时");
  });

  it("builds initial two-day training time and day signature columns", async () => {
    const draft = DangerousGoodsLogic.buildDangerousGoodsDraft(roster, {
      kind: "initial",
      sourceText: "张三",
      instructor: "教员乙",
      trainingDate: "2026-07-20",
      taskDate: "2026-07-21",
      examDate: "2026-07-21",
      location: "南货航飞行部"
    });
    expect(draft.kind).toBe("initial");
    expect(draft.trainingDate).toBe("2026年07月20日-21日");
    expect(draft.day1Sign).toBe("07月20日");
    expect(draft.day2Sign).toBe("07月21日");
    expect(DangerousGoodsLogic.canExportDangerousGoods(draft)).toBe(true);

    const crossMonth = DangerousGoodsLogic.buildDangerousGoodsDraft(roster, {
      kind: "initial",
      sourceText: "张三",
      instructor: "教员乙",
      trainingDate: "2026-07-31",
      taskDate: "2026-08-01",
      examDate: "2026-08-01",
      location: "南货航飞行部"
    });
    expect(crossMonth.trainingDate).toBe("2026年07月31日-08月01日");
    expect(crossMonth.day1Sign).toBe("07月31日");
    expect(crossMonth.day2Sign).toBe("08月01日");

    const files = await buildDangerousGoodsFiles(templates, draft);
    expect(files).toHaveLength(6);
    expect(files.map(f => f.fileName)).toEqual([
      "危险品初训_教员评估员调查问卷.docx",
      "危险品初训_学员态度评价表.docx",
      "危险品初训_签到表.docx",
      "危险品初训_学员培训后调查问卷_打3份.docx",
      "危险品初训_飞行机组任务模拟评估表_打2份.docx",
      "危险品初训_飞行机组试卷_打2份.docx"
    ]);
    expect(files[1].bytes).not.toEqual(files[2].bytes);
    expect(files[3].bytes).toEqual(templates.postSurvey);
    const attendanceXml = await (await JSZip.loadAsync(files[2].bytes)).file("word/document.xml")!.async("string");
    expect(attendanceXml).toContain("2026年07月20日-21日");
    expect(attendanceXml).toContain("2026年07月21日");
    expect(attendanceXml).toContain("南货航飞行部");
    expect(attendanceXml).toContain("11课时");
    expect(attendanceXml).toContain("07月20日");
    expect(attendanceXml).toContain("07月21日");
    expect(attendanceXml).not.toContain("{第1天签名}");
    expect(attendanceXml).not.toContain("{第2天签名}");
    expect(attendanceXml).not.toContain("上午签名");
    expect(attendanceXml).not.toContain("7小时");
    const doc = parseWordXml(attendanceXml);
    const rows = wordRows(wordChildren(wordChildren(doc.documentElement!, "body")[0], "tbl")[0]);
    expect(rows).toHaveLength(10);
    expect(wordText(rows[9].cells[0])).toBe("1");
    expect(wordText(rows[9].cells[1])).toBe("001");
    expect(wordText(rows[9].cells[2])).toBe("张三");
  });

  it("rejects missing kind", () => {
    const draft = DangerousGoodsLogic.buildDangerousGoodsDraft(roster, { ...recurrentInput, kind: "" });
    expect(DangerousGoodsLogic.canExportDangerousGoods(draft)).toBe(false);
    expect(draft.issues.some(item => item.id === "invalid-kind")).toBe(true);
  });
});
