import type {
    AllocationResult,
    CandidateSheet,
    DailyLoad,
    ExamWarning,
    HealthItem,
    MedicalExamPerson,
    MedicalWorkbookImport,
    QuotaSlot,
    RosterParseResult,
    RosterPerson
} from "./models";
import { MedicalExamWorkbook as workbook } from "./workbook";

const DAILY_RESERVED_CAPACITY = 2;
const LEADER_NAMES = new Set(["夏晴", "伍文彬", "李星龙", "姚诚", "仪少丰", "吴熙泰"]);
const ENGLISH_NAME_PATTERN = /^[A-Za-z][A-Za-z .'-]*$/;

function clonePerson(person: MedicalExamPerson): MedicalExamPerson {
    return { ...person, adjustmentNotes: [...person.adjustmentNotes] };
}

function isLeaderName(name: string): boolean {
    return LEADER_NAMES.has(name.trim());
}

function isEnglishName(name: string): boolean {
    return ENGLISH_NAME_PATTERN.test(name.trim());
}

function canAutoAllocate(person: MedicalExamPerson): boolean {
    return !person.examDate && !person.isNorthAmericaLeader && !person.isLeader && !person.isForeignPilot;
}

function enrichPeople(people: MedicalExamPerson[], roster: RosterPerson[]): MedicalExamPerson[] {
    const rosterById = new Map(roster.map((person) => [person.employeeId, person]));
    return people.map((person) => {
        const match = rosterById.get(person.employeeId);
        const name = person.name.trim() || match?.name.trim() || "";
        return {
            ...clonePerson(person),
            department: match?.department || "",
            technicalInfo: match?.technicalInfo || "",
            isNorthAmericaLeader: match?.isNorthAmericaLeader || false,
            isLeader: isLeaderName(name),
            isForeignPilot: isEnglishName(name),
            matchedRoster: Boolean(match)
        };
    });
}

function buildLoads(people: MedicalExamPerson[], slots: QuotaSlot[]): DailyLoad[] {
    const counts = new Map<string, number>();
    people.forEach((person) => {
        if (person.examDate) counts.set(person.examDate, (counts.get(person.examDate) || 0) + 1);
    });
    return slots.map((slot) => {
        const assigned = counts.get(slot.date) || 0;
        return {
            ...slot,
            assigned,
            remaining: slot.capacity - assigned,
            protectedRemaining: Math.max(slot.capacity - DAILY_RESERVED_CAPACITY - assigned, 0)
        };
    });
}

function shuffled<T>(items: T[], random: () => number): T[] {
    const result = [...items];
    for (let index = result.length - 1; index > 0; index -= 1) {
        const target = Math.floor(random() * (index + 1));
        [result[index], result[target]] = [result[target], result[index]];
    }
    return result;
}

function runAllocation(
    people: MedicalExamPerson[],
    slots: QuotaSlot[],
    random: () => number,
    reservedCapacity: number
): AllocationResult {
    const next = people.map(clonePerson);
    const byId = new Map(next.map((person) => [person.employeeId, person]));
    const queue = shuffled(next.filter(canAutoAllocate), random);
    const assignedCounts = new Map(buildLoads(next, slots).map((load) => [load.date, load.assigned]));
    const newlyAssignedEmployeeIds: string[] = [];

    const assignQueue = (waiting: MedicalExamPerson[], reserve: number): MedicalExamPerson[] => {
        const pending: MedicalExamPerson[] = [];
        waiting.forEach((person) => {
            const eligible = slots
                .filter((slot) => (assignedCounts.get(slot.date) || 0) < Math.max(slot.capacity - reserve, 0))
                .sort((left, right) => {
                    const loadDifference = (assignedCounts.get(left.date) || 0) - (assignedCounts.get(right.date) || 0);
                    return loadDifference || left.date.localeCompare(right.date);
                });
            const target = eligible[0];
            if (!target) {
                pending.push(person);
                return;
            }
            const original = byId.get(person.employeeId) as MedicalExamPerson;
            original.examDate = target.date;
            newlyAssignedEmployeeIds.push(person.employeeId);
            assignedCounts.set(target.date, (assignedCounts.get(target.date) || 0) + 1);
        });
        return pending;
    };

    const pendingQueue = reservedCapacity > 0
        ? assignQueue(assignQueue(queue, reservedCapacity), 0)
        : assignQueue(queue, 0);
    return {
        people: next,
        dailyLoads: buildLoads(next, slots),
        pendingEmployeeIds: pendingQueue.map((person) => person.employeeId),
        newlyAssignedEmployeeIds
    };
}

function allocatePeople(people: MedicalExamPerson[], slots: QuotaSlot[], random: () => number = Math.random): AllocationResult {
    return runAllocation(people, slots, random, DAILY_RESERVED_CAPACITY);
}

function allocateRemainingPeople(people: MedicalExamPerson[], slots: QuotaSlot[], random: () => number = Math.random): AllocationResult {
    return runAllocation(people, slots, random, 0);
}

function parseDateKey(dateKey: string): Date | null {
    const matched = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!matched) return null;
    const year = Number(matched[1]);
    const month = Number(matched[2]);
    const day = Number(matched[3]);
    const date = new Date(year, month - 1, day, 12);
    return date.getFullYear() === year && date.getMonth() + 1 === month && date.getDate() === day ? date : null;
}

function getWarning(examDate: string, availableDate: string, today = new Date()): ExamWarning {
    if (examDate) return { level: "scheduled", daysUntilAvailableDate: null, label: "已安排" };
    const date = parseDateKey(availableDate);
    if (!date) return { level: "unassigned", daysUntilAvailableDate: null, label: "未安排" };
    const current = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12);
    const daysUntilAvailableDate = Math.round((date.getTime() - current.getTime()) / 86400000);
    if (daysUntilAvailableDate < 0) return { level: "overdue", daysUntilAvailableDate, label: "未安排" };
    if (daysUntilAvailableDate <= 10) return { level: "urgent10", daysUntilAvailableDate, label: "10天未安排预警" };
    if (daysUntilAvailableDate <= 15) return { level: "warning15", daysUntilAvailableDate, label: "15天未安排预警" };
    if (daysUntilAvailableDate <= 30) return { level: "notice30", daysUntilAvailableDate, label: "30天未安排提醒" };
    return { level: "none", daysUntilAvailableDate, label: "未安排" };
}

function displayDate(dateKey: string): string {
    const matched = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!matched) return dateKey;
    return `${Number(matched[1])}年${Number(matched[2])}月${Number(matched[3])}日`;
}

function buildLeaderCopyText(people: MedicalExamPerson[], slots: QuotaSlot[]): string {
    const leaders = people.filter((person) => person.isNorthAmericaLeader);
    if (!leaders.length) return "当前名单没有北美带队。";
    const peopleText = leaders
        .map((person) => {
            const status = person.examDate ? `已安排${displayDate(person.examDate)}` : "未安排";
            return `${person.name || "未填写姓名"}（${person.employeeId}）${status}`;
        })
        .join("、");
    const availableText = buildLoads(people, slots)
        .filter((load) => load.remaining > 0)
        .map((load) => `${displayDate(load.date)}剩余${load.remaining}个名额`)
        .join("、");
    const datesText = availableText
        ? `当前有空余的体检日：${availableText}。`
        : "当前没有剩余额度的体检日。";
    return `北美带队安排情况：${peopleText}。${datesText}`;
}

function healthItem(id: string, severity: HealthItem["severity"], title: string, message: string): HealthItem {
    return { id, severity, title, message };
}

function buildHealthReport(
    roster: RosterParseResult,
    imported: MedicalWorkbookImport,
    candidate: CandidateSheet,
    people: MedicalExamPerson[]
): HealthItem[] {
    const items = [...roster.issues, ...imported.issues];
    const rosterById = new Map(roster.people.map((person) => [person.employeeId, person]));
    const unmatched = people.filter((person) => !person.matchedRoster);
    if (unmatched.length) {
        items.push(healthItem("unmatched-roster", "warning", "花名册未匹配", `${unmatched.length} 人未按员工号匹配花名册：${unmatched.map((person) => `${person.name || "未填写姓名"}(${person.employeeId})`).join("、")}。`));
    }
    const nameMismatches = people.filter((person) => {
        const rosterPerson = rosterById.get(person.employeeId);
        return rosterPerson && rosterPerson.name && person.name && rosterPerson.name !== person.name;
    });
    if (nameMismatches.length) {
        items.push(healthItem("name-mismatch", "warning", "姓名不一致", `${nameMismatches.length} 人的待排名单姓名与花名册不一致。`));
    }
    const slotDates = new Set(imported.slots.map((slot) => slot.date));
    const outsideDates = people.filter((person) => person.examDate && !slotDates.has(person.examDate));
    if (outsideDates.length) {
        items.push(healthItem("outside-quota", "warning", "体检日不在额度表", `${outsideDates.length} 人的既有体检日不在已识别额度中。`));
    }
    const overloaded = buildLoads(people, imported.slots).filter((load) => load.remaining < 0);
    if (overloaded.length) {
        items.push(healthItem("over-capacity", "error", "既有安排超过额度", overloaded.map((load) => `${load.date} 超过额度 ${Math.abs(load.remaining)} 人`).join("；") + "。"));
    }
    const totalCapacity = imported.slots.reduce((sum, slot) => sum + slot.capacity, 0);
    if (people.length > totalCapacity) {
        items.push(healthItem("insufficient-capacity", "warning", "总额度不足", `待排 ${people.length} 人，当前月份总额度 ${totalCapacity} 人，将有 ${people.length - totalCapacity} 人无法预排。`));
    }
    const protectedCapacity = imported.slots.reduce((sum, slot) => sum + Math.max(slot.capacity - DAILY_RESERVED_CAPACITY, 0), 0);
    items.push(
        healthItem("roster-summary", "info", "花名册识别", `已从 ${roster.sheetName} 识别 ${roster.people.length} 人，其中 RAMA=1 共 ${roster.people.filter((person) => person.isNorthAmericaLeader).length} 人。`),
        healthItem("candidate-summary", "info", "待排名单", `${candidate.name} 共 ${people.length} 人，其中北美带队 ${people.filter((person) => person.isNorthAmericaLeader).length} 人、领导 ${people.filter((person) => person.isLeader).length} 人、外籍飞行员 ${people.filter((person) => person.isForeignPilot).length} 人。`),
        healthItem("quota-summary", "info", "体检额度", `识别 ${imported.slots.length} 个可用体检日，总额度 ${totalCapacity} 人；第一轮保留每日 ${DAILY_RESERVED_CAPACITY} 个名额后可排 ${protectedCapacity} 人。`)
    );
    return items;
}

function movePeople(people: MedicalExamPerson[], employeeIds: string[], targetDate: string, slots: QuotaSlot[]): MedicalExamPerson[] {
    const selected = new Set(employeeIds);
    if (!selected.size) throw new Error("请先选择人员。");
    const target = slots.find((slot) => slot.date === targetDate);
    if (!target) throw new Error("目标日期没有可用额度。");
    const next = people.map(clonePerson);
    const moving = next.filter((person) => selected.has(person.employeeId) && person.examDate !== targetDate);
    if (!moving.length) throw new Error("所选人员已经在目标日期。");
    const occupiedByOthers = next.filter((person) => person.examDate === targetDate && !selected.has(person.employeeId)).length;
    if (occupiedByOthers + moving.length > target.capacity) throw new Error("目标体检日额度不足。");
    moving.forEach((person) => {
        const from = person.examDate || "待分配";
        person.examDate = targetDate;
        person.adjusted = true;
        person.adjustmentNotes.push(`移动：${from} → ${targetDate}`);
    });
    return next;
}

function unassignPeople(people: MedicalExamPerson[], employeeIds: string[]): MedicalExamPerson[] {
    const selected = new Set(employeeIds);
    if (!selected.size) throw new Error("请先选择人员。");
    const next = people.map(clonePerson);
    const moving = next.filter((person) => selected.has(person.employeeId) && person.examDate);
    if (!moving.length) throw new Error("所选人员都在待分配区。");
    moving.forEach((person) => {
        const from = person.examDate;
        person.examDate = "";
        person.adjusted = true;
        person.adjustmentNotes.push(`移动：${from} → 待分配`);
    });
    return next;
}

export const MedicalExamLogic = {
    ...workbook,
    enrichPeople,
    buildLoads,
    canAutoAllocate,
    allocatePeople,
    allocateRemainingPeople,
    getWarning,
    buildLeaderCopyText,
    buildHealthReport,
    movePeople,
    unassignPeople
};
