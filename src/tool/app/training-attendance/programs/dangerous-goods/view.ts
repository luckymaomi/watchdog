import type { DangerousGoodsDraft, DangerousGoodsKind } from "./models";

export function requireElement<T extends HTMLElement>(id: string, Type: { new(): T }): T {
    const element = document.getElementById(id);
    if (!(element instanceof Type)) throw new Error(`页面缺少必要元素：${id}`);
    return element;
}

function escapeHtml(value: unknown): string {
    return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export function setStatus(message: string, type: "muted" | "success" | "danger" = "muted"): void {
    const element = requireElement("appStatus", HTMLElement);
    element.textContent = message;
    element.className = type === "muted" ? "status-line" : `status-line status-${type}`;
}

export function renderKindHints(kind: DangerousGoodsKind): void {
    requireElement("trainingDateLabel", HTMLElement).textContent = kind === "initial" ? "培训开始日期" : "培训时间";
    requireElement("kindNotice", HTMLElement).textContent = kind === "initial"
        ? "初训连续两天，签到表按两天日期签名，培训课时固定 11课时；态度评价及其他资料与复训相同。训练类型勾选留空手填。"
        : "复训签到表按试卷考核日上下午签名，培训课时固定 7小时；训练类型勾选留空手填。";
}

export function renderDraft(draft: DangerousGoodsDraft, templatesReady: boolean, exporting = false): void {
    const health = requireElement("healthList", HTMLElement);
    health.innerHTML = draft.issues.map((item) => `<div class="health-item health-${item.severity}">${escapeHtml(item.message)}</div>`).join("");
    const body = requireElement("previewBody", HTMLTableSectionElement);
    body.innerHTML = draft.participants.length
        ? draft.participants.map((person, index) => `<tr><td>${index + 1}</td><td>${escapeHtml(person.employeeId)}</td><td>${escapeHtml(person.name)}</td><td>飞行部</td></tr>`).join("")
        : `<tr><td colspan="4" class="empty-cell">等待匹配人员</td></tr>`;
    requireElement("previewSummary", HTMLElement).textContent = draft.participants.length ? `共 ${draft.participants.length} 人` : "尚未匹配人员";
    const timePreview = requireElement("trainingTimePreview", HTMLElement);
    timePreview.textContent = draft.trainingDate
        ? `签到表培训时间：${draft.trainingDate}${draft.kind === "initial" ? `；签名列 ${draft.day1Sign} / ${draft.day2Sign}` : ""}`
        : "请选择培训日期";
    const button = requireElement("exportButton", HTMLButtonElement);
    button.disabled = exporting || !templatesReady || !draft.participants.length || draft.issues.some((item) => item.severity === "error");
    button.textContent = exporting ? "正在生成..." : "一键导出整套资料";
}
