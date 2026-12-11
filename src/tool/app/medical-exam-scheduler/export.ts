import type * as XlsxRuntime from "xlsx-js-style";

import type { MedicalExamPerson } from "./models";

type XlsxApi = typeof XlsxRuntime;

const LOCK_SHEET_NAME = "锁班数据";
const TYPE_SHEET_NAME = "类型列表";
const LOCK_HEADERS = ["员工号", "姓名", "锁班类型", "开始日期", "结束日期", "备注"] as const;
const LOCK_TYPE = "MEDL_CHK-体检_临床";
const DATE_FORMAT = "yyyy\\-mm\\-dd;@";

const TYPE_OPTIONS = [
    "ALV-年假（公休假）",
    "ALV_FD-飞行员公休（订座）",
    "RECU_LVE-健康疗养",
    "RECU_LVE_R-康复疗养",
    "MAT_FA_LVE-陪产假",
    "MAT_MO_LVE-产假",
    "PREGNANT-孕假",
    "PARENT_LVE-探亲假-探父母",
    "SPOUSE_LVE-探亲假-探配偶",
    "MARR_LVE-婚假",
    "COMP_LVE-丧假",
    "CHILD_LVE-育儿假",
    "INJURY_LVE-工伤假",
    "LWOP_LVE-其他（事假）",
    "UNPAID_LVE-无薪",
    "HOUSE_LVE-搬家",
    "BREED_LVE-哺乳假",
    "PATERNITY-独生子女护理假",
    "BIRC_LVE-计划生育假",
    "REWARD_LVE-奖励",
    "PENALTY-停飞",
    "PRD_LVE-经期假",
    "GRD-地面班",
    "GDO-地面休息",
    "TRNG1-训练",
    "BS_STUDY-业务学习",
    "BUSINESS-公务",
    "GRD_ONDUTY-地面值班",
    "LG_STUDY-语言学习/考试",
    LOCK_TYPE,
    "MEDL_PHLE-体检_抽血",
    "MEDL_EET-体检_平板",
    "MEDL_PSYC-体检_心理测试",
    "MTG-会议",
    "MTG_SF-安全讲评会",
    "DGET-危险品培训",
    "EP-飞行人员应急复训",
    "CRM-CRM培训",
    "T_SIM_INS-模拟机检查",
    "T_SIM_REC-模拟机复训",
    "T_SIM_INT-模拟机初始",
    "T_SIM_UPG-模拟机升级",
    "T_SIM_CON-模拟机_转机型",
    "MAKEUP-补考",
    "BS_CONCL-飞行后讲评",
    "BS_CHK-业务检查",
    "ADMN-管理任务",
    "SOCIAL-社会活动",
    "HANDBOOK-手册",
    "POL_STUDY-政治学习",
    "T/A-部门活动"
];

const NO_BORDER = {
    top: { style: "none" },
    bottom: { style: "none" },
    left: { style: "none" },
    right: { style: "none" }
};

const PLAIN_STYLE = {
    font: { sz: 10 },
    fill: { patternType: "none" },
    alignment: {},
    border: NO_BORDER
};

const DATE_STYLE = {
    font: { name: "Microsoft YaHei", sz: 10, color: { rgb: "FF000000" } },
    fill: { patternType: "none" },
    alignment: { horizontal: "center", vertical: "center", wrapText: true },
    border: NO_BORDER
};

function parseDateKey(value: string): Date | null {
    const matched = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!matched) return null;
    const year = Number(matched[1]);
    const month = Number(matched[2]);
    const day = Number(matched[3]);
    const date = new Date(year, month - 1, day, 12);
    return date.getFullYear() === year && date.getMonth() + 1 === month && date.getDate() === day ? date : null;
}

function employeeIdValue(employeeId: string): string | number {
    return /^[1-9]\d*$/.test(employeeId) && Number.isSafeInteger(Number(employeeId)) ? Number(employeeId) : employeeId;
}

function selectAssignedPeopleForMonth(people: MedicalExamPerson[], monthKey: string): MedicalExamPerson[] {
    return people
        .filter((person) => Boolean(person.examDate) && person.examDate.startsWith(monthKey))
        .sort((left, right) => left.examDate.localeCompare(right.examDate) || left.sourceRow - right.sourceRow);
}

export function createMedicalExamExporter(XLSX: XlsxApi) {
    function buildLockTableWorkbook(people: MedicalExamPerson[], monthKey: string): XlsxRuntime.WorkBook {
        const assigned = selectAssignedPeopleForMonth(people, monthKey);
        const rows: unknown[][] = [LOCK_HEADERS.map((header) => header)];
        assigned.forEach(() => rows.push([null, null, LOCK_TYPE, null, null, ""]));

        const workbook = XLSX.utils.book_new();
        const lockSheet = XLSX.utils.aoa_to_sheet(rows);
        assigned.forEach((person, index) => {
            const row = index + 1;
            const date = parseDateKey(person.examDate);
            if (!date) return;
            const employeeIdCell = XLSX.utils.encode_cell({ r: row, c: 0 });
            const employeeId = employeeIdValue(person.employeeId);
            lockSheet[employeeIdCell] = {
                t: typeof employeeId === "number" ? "n" : "s",
                v: employeeId,
                s: PLAIN_STYLE
            };
            lockSheet[XLSX.utils.encode_cell({ r: row, c: 1 })] = { t: "s", v: person.name, s: PLAIN_STYLE };
            lockSheet[XLSX.utils.encode_cell({ r: row, c: 2 })] = { t: "s", v: LOCK_TYPE, s: PLAIN_STYLE };
            lockSheet[XLSX.utils.encode_cell({ r: row, c: 3 })] = { t: "d", v: date, z: DATE_FORMAT, s: DATE_STYLE };
            lockSheet[XLSX.utils.encode_cell({ r: row, c: 4 })] = { t: "d", v: date, z: DATE_FORMAT, s: DATE_STYLE };
            lockSheet[XLSX.utils.encode_cell({ r: row, c: 5 })] = { t: "s", v: "", s: PLAIN_STYLE };
        });
        for (let column = 0; column < LOCK_HEADERS.length; column += 1) {
            const address = XLSX.utils.encode_cell({ r: 0, c: column });
            lockSheet[address] = { t: "s", v: LOCK_HEADERS[column], s: PLAIN_STYLE };
        }
        lockSheet["!cols"] = [
            { wch: 11.29 }, { wch: 9.29 }, { wch: 29.29 }, { wch: 13.29 }, { wch: 13.29 }, { wch: 8.43 }
        ];
        lockSheet["!rows"] = Array.from({ length: assigned.length + 1 }, (_, row) => ({ hpt: row === 0 ? 13.5 : 16.5 }));

        const typeSheet = XLSX.utils.aoa_to_sheet(TYPE_OPTIONS.map((type) => [type]));
        TYPE_OPTIONS.forEach((type, index) => {
            const address = XLSX.utils.encode_cell({ r: index, c: 0 });
            typeSheet[address] = { t: "s", v: type, s: PLAIN_STYLE };
        });
        typeSheet["!cols"] = [{ wch: 8.43 }];
        typeSheet["!rows"] = TYPE_OPTIONS.map(() => ({ hpt: 13.5 }));

        XLSX.utils.book_append_sheet(workbook, lockSheet, LOCK_SHEET_NAME);
        XLSX.utils.book_append_sheet(workbook, typeSheet, TYPE_SHEET_NAME);
        return workbook;
    }

    function exportLockTable(people: MedicalExamPerson[], monthKey: string, suffix = ""): void {
        const workbook = buildLockTableWorkbook(people, monthKey);
        const fileName = `锁班导入_${monthKey.replace("-", ".")}${suffix ? `_${suffix}` : ""}.xlsx`;
        XLSX.writeFile(workbook, fileName, { bookType: "xlsx", cellStyles: true });
    }

    return { buildLockTableWorkbook, exportLockTable };
}
