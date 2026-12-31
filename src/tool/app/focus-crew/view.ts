import type {
    FocusCrewCategory,
    FocusCrewCategoryConfigEntry,
    FocusCrewCategoryTotals,
    FocusCrewJsonRow,
    FocusSheetInfo
} from "./models";

export function renderFocusSheets(container: HTMLElement, focusSheets: FocusSheetInfo[]) {
    let html = '';

    focusSheets.forEach((sheetInfo, sheetIdx) => {
        html += '<div class="sheet-config">';
        html += '<div class="sheet-config-title">' + sheetInfo.name;
        html += '<span class="badge badge-1">管控总表</span>';
        html += '</div>';

        html += '<div class="config-row">';
        html += '<div class="config-item"><label>人员类别列:</label><span>' + escapeHtml(sheetInfo.columns[sheetInfo.typeCol]) + '</span></div>';
        html += '<div class="config-item"><label>管控等级列:</label><span>' + escapeHtml(sheetInfo.columns[sheetInfo.levelCol]) + '</span></div>';
        html += '<div class="config-item"><label>姓名列:</label><span>' + escapeHtml(sheetInfo.columns[sheetInfo.nameCol]) + '</span></div>';
        html += '</div>';

        html += '<div class="preview-wrapper"><table class="preview-table">';
        html += '<thead><tr>';
        sheetInfo.columns.forEach((col, i) => {
            html += '<th title="列索引:' + i + '">' + escapeHtml(col) + '</th>';
        });
        html += '</tr></thead><tbody>';

        const previewRows = sheetInfo.data.slice(sheetInfo.headerRowIndex + 1, sheetInfo.headerRowIndex + 6);
        previewRows.forEach(row => {
            html += '<tr>';
            sheetInfo.columns.forEach((_, i) => {
                const val = row[i] !== undefined && row[i] !== null ? String(row[i]) : '';
                const display = val.length > 20 ? val.substring(0, 20) + '...' : val;
                html += '<td title="' + escapeAttr(val) + '">' + escapeHtml(display) + '</td>';
            });
            html += '</tr>';
        });

        html += '</tbody></table></div>';
        html += '<input type="hidden" id="focusSheetReady_' + sheetIdx + '" value="1">';
        html += '</div>';
    });

    container.innerHTML = html;
}

export function renderPreview(table: HTMLTableElement, columns: string[], rows: FocusCrewJsonRow[]): void {
    let html = '<thead><tr>';
    columns.forEach((col, i) => {
        html += '<th title="列索引:' + i + '">' + escapeHtml(col) + '</th>';
    });
    html += '</tr></thead><tbody>';
    rows.forEach(row => {
        html += '<tr>';
        columns.forEach((_, i) => {
            const val = row[i] !== undefined && row[i] !== null ? String(row[i]) : '';
            const display = val.length > 20 ? val.substring(0, 20) + '...' : val;
            html += '<td title="' + escapeAttr(val) + '">' + escapeHtml(display) + '</td>';
        });
        html += '</tr>';
    });
    html += '</tbody>';
    table.innerHTML = html;
}

export function renderSelectors(idSelect: HTMLSelectElement, nameSelect: HTMLSelectElement, columns: string[]): void {
    idSelect.innerHTML = '<option value="">请选择...</option>';
    nameSelect.innerHTML = '<option value="">请选择...</option>';

    columns.forEach((col, i) => {
        const opt = '<option value="' + i + '">' + escapeHtml(col) + '</option>';
        idSelect.innerHTML += opt;
        nameSelect.innerHTML += opt;
    });

    columns.forEach((col, i) => {
        if (col.includes('员工号') || col === '员工号') {
            idSelect.value = String(i);
        }
        if (col.includes('姓名') || col === '姓名') {
            nameSelect.value = String(i);
        }
    });
}

export function displayStats(
    statsDiv: HTMLElement,
    totalFocus: number,
    matchedCategories: FocusCrewCategoryTotals,
    categoryConfig: Record<FocusCrewCategory, FocusCrewCategoryConfigEntry>,
    extra?: { skippedExitedCount?: number; unmappedCount?: number }
) {
    statsDiv.style.display = 'block';

    let html = '<div class="stats-item">重点人员总数: <span class="stats-num">' + totalFocus + '</span></div>';

    const sortedCategories = Object.keys(matchedCategories).sort((a, b) => {
        return categoryConfig[a as FocusCrewCategory].priority - categoryConfig[b as FocusCrewCategory].priority;
    });

    for (const cat of sortedCategories) {
        const category = cat as FocusCrewCategory;
        const label = categoryConfig[category].label;
        const count = matchedCategories[category];
        html += '<div class="stats-item">' + label + ': <span class="stats-num">' + count + '</span></div>';
    }

    if (extra?.skippedExitedCount) {
        html += '<div class="stats-item">已跳过退出人员: <span class="stats-num">' + extra.skippedExitedCount + '</span></div>';
    }
    if (extra?.unmappedCount) {
        html += '<div class="stats-item">未映射类别行: <span class="stats-num">' + extra.unmappedCount + '</span></div>';
    }

    statsDiv.innerHTML = html;
}

function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function escapeAttr(value: string): string {
    return escapeHtml(value).replace(/\n/g, ' ');
}
