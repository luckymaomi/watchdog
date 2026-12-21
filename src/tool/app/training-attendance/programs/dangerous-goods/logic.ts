import { matchRosterEntriesByText } from "../../../crew-match-name-id/logic";
import type { CrewRosterEntry } from "../../../crew-match-name-id/models";
import type {
    DangerousGoodsDraft,
    DangerousGoodsInput,
    DangerousGoodsIssue,
    DangerousGoodsKind,
    DangerousGoodsParticipant
} from "./models";

function clean(value: unknown): string { return String(value ?? "").trim(); }

function parseDate(value: string): Date | null {
    const match = clean(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(year, month - 1, day, 12);
    if (date.getFullYear() !== year || date.getMonth() + 1 !== month || date.getDate() !== day) return null;
    return date;
}

function fullDate(date: Date): string {
    return `${date.getFullYear()}年${String(date.getMonth() + 1).padStart(2, "0")}月${String(date.getDate()).padStart(2, "0")}日`;
}

function shortDateFromDate(date: Date): string {
    return `${String(date.getMonth() + 1).padStart(2, "0")}月${String(date.getDate()).padStart(2, "0")}日`;
}

/** 初训连续两天：同月写 YYYY年MM月DD日-DD日，跨月/跨年补全结束月或年。 */
function initialTrainingTime(start: Date, end: Date): string {
    const first = fullDate(start);
    if (start.getFullYear() !== end.getFullYear()) return `${first}-${fullDate(end)}`;
    if (start.getMonth() !== end.getMonth()) return `${first}-${shortDateFromDate(end)}`;
    return `${first}-${String(end.getDate()).padStart(2, "0")}日`;
}

function issue(id: string, severity: DangerousGoodsIssue["severity"], message: string): DangerousGoodsIssue {
    return { id, severity, message };
}

function resolveKind(value: string): DangerousGoodsKind | null {
    if (value === "initial" || value === "recurrent") return value;
    return null;
}

export function buildDangerousGoodsDraft(roster: CrewRosterEntry[], input: DangerousGoodsInput): DangerousGoodsDraft {
    const kind = resolveKind(input.kind);
    const start = parseDate(input.trainingDate);
    const task = parseDate(input.taskDate);
    const exam = parseDate(input.examDate);
    const end = start ? new Date(start.getTime()) : null;
    if (end && kind === "initial") end.setDate(end.getDate() + 1);
    const participants = matchRosterEntriesByText(roster, input.sourceText)
        .map<DangerousGoodsParticipant>((person) => ({ employeeId: person.id, name: person.name }));
    const issues: DangerousGoodsIssue[] = [];
    if (!kind) issues.push(issue("invalid-kind", "error", "请选择初训或复训。"));
    if (!clean(input.sourceText)) issues.push(issue("missing-source", "error", "请粘贴包含参训人员姓名的文本。"));
    else if (!participants.length) issues.push(issue("no-match", "error", "粘贴内容没有匹配到花名册人员。"));
    if (!clean(input.instructor)) issues.push(issue("missing-instructor", "error", "请填写培训教员。"));
    if (!start || (kind === "initial" && (!end || end.getFullYear() > 9999))) {
        issues.push(issue("invalid-training-date", "error", kind === "initial" ? "请选择有效的培训开始日期。" : "请选择培训时间。"));
    }
    if (!task) issues.push(issue("invalid-task-date", "error", "请选择任务模拟日期。"));
    if (!exam) issues.push(issue("invalid-exam-date", "error", "请选择试卷考核日期。"));
    if (!clean(input.location)) issues.push(issue("missing-location", "error", "请填写培训地点。"));
    if (participants.length && kind) {
        const detail = kind === "initial" ? "初训连续 2 天，签到表按日签名，课时 11课时" : "复训签到表按考核日上下午签名，课时 7小时";
        issues.push(issue("summary", "info", `已匹配 ${participants.length} 名学员；${detail}。`));
    }
    const trainingDate = start && end && kind === "initial"
        ? initialTrainingTime(start, end)
        : start
            ? fullDate(start)
            : "";
    return {
        kind: kind || "recurrent",
        instructor: clean(input.instructor),
        trainingDate,
        taskDate: task ? fullDate(task) : "",
        examDate: exam ? fullDate(exam) : "",
        location: clean(input.location),
        day1Sign: kind === "initial" && start ? shortDateFromDate(start) : "",
        day2Sign: kind === "initial" && end ? shortDateFromDate(end) : "",
        participants,
        issues
    };
}

export function shortDate(value: string): string {
    const match = value.match(/^(\d{4})年(\d{2})月(\d{2})日$/);
    return match ? `${match[2]}月${match[3]}日` : "";
}

export function canExportDangerousGoods(draft: DangerousGoodsDraft): boolean {
    return draft.participants.length > 0 && !draft.issues.some((item) => item.severity === "error");
}

export function kindLabel(kind: DangerousGoodsKind): string {
    return kind === "initial" ? "初训" : "复训";
}

export const DangerousGoodsLogic = {
    buildDangerousGoodsDraft,
    shortDate,
    canExportDangerousGoods,
    kindLabel
};
