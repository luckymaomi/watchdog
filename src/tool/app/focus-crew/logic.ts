import type * as XlsxRuntime from "xlsx-js-style";

import type {
    FocusCrewCategory,
    FocusCrewCategoryConfigEntry,
    FocusCrewCategoryTotals,
    FocusCrewCollectResult,
    FocusCrewHighlightResult,
    FocusCrewJsonRow,
    FocusCrewLogicApi,
    FocusCrewWorkbook,
    FocusCrewWorksheet,
    FocusSheetInfo
} from "./models";

export function createFocusCrewLogic(XLSX: typeof XlsxRuntime): FocusCrewLogicApi {
    const CATEGORY_CONFIG: Record<FocusCrewCategory, FocusCrewCategoryConfigEntry> = {
        '重点关注': { priority: 1, color: 'F6DADF', label: '重点' },
        '一般关注': { priority: 2, color: 'E4E0F1', label: '一般' },
        '预防性关注': { priority: 3, color: '5b84f9', label: '预防' },
        '三新人员（不上会）': { priority: 4, color: '65c53f', label: '三新' }
    };

    function normalizeText(value: unknown): string {
        return String(value ?? '').trim();
    }

    function stripExistingTags(value: unknown): string {
        return normalizeText(value).replace(/\[[^\]]*\]/g, '').trim();
    }

    function matchKey(value: unknown): string {
        return stripExistingTags(value).replace(/[\s\u3000]+/g, '');
    }

    function findHeaderRow(rows: FocusCrewJsonRow[]): number {
        for (let rowIndex = 0; rowIndex < Math.min(rows.length, 20); rowIndex++) {
            const row = rows[rowIndex];
            if (!Array.isArray(row)) continue;
            const texts = row.map(cell => normalizeText(cell));
            const hasType = texts.some(text => text.includes('人员类别'));
            const hasLevel = texts.some(text => text.includes('管控等级'));
            const hasName = texts.some(text => text.includes('姓名'));
            if (hasType && hasLevel && hasName) {
                return rowIndex;
            }
        }
        return -1;
    }

    function findColumn(columns: string[], matcher: (text: string) => boolean): number {
        return columns.findIndex(column => matcher(normalizeText(column)));
    }

    function mapRowCategory(personType: unknown, controlLevel: unknown): FocusCrewCategory | null {
        const typeText = normalizeText(personType).replace(/\s+/g, '');
        const levelText = normalizeText(controlLevel).replace(/\s+/g, '');

        if (!typeText && !levelText) return null;
        if (typeText.includes('退出')) return null;
        if (typeText.includes('三新')) return '三新人员（不上会）';
        if (levelText.includes('高度关注')) return '重点关注';
        if (levelText.includes('一般关注')) return '一般关注';
        if (levelText.includes('预防')) return '预防性关注';
        if (levelText.includes('新进机长') || levelText.includes('新进副驾驶')) {
            return '三新人员（不上会）';
        }
        return null;
    }

    function parseFocusWorkbook(workbook: FocusCrewWorkbook): FocusSheetInfo[] {
        const focusSheets: FocusSheetInfo[] = [];

        workbook.SheetNames.forEach(sheetName => {
            const sheet = workbook.Sheets[sheetName];
            const rows = XLSX.utils.sheet_to_json<FocusCrewJsonRow>(sheet, { header: 1, raw: false });
            const headerRowIndex = findHeaderRow(rows);
            if (headerRowIndex < 0) return;

            const headerRow = rows[headerRowIndex] || [];
            const columns = headerRow.map((cell, index) => cell ? String(cell) : '列' + (index + 1));
            const typeCol = findColumn(columns, text => text.includes('人员类别'));
            const levelCol = findColumn(columns, text => text.includes('管控等级'));
            const nameCol = findColumn(columns, text => text.includes('姓名'));
            if (typeCol < 0 || levelCol < 0 || nameCol < 0) return;

            focusSheets.push({
                name: sheetName,
                columns,
                data: rows,
                headerRowIndex,
                typeCol,
                levelCol,
                nameCol
            });
        });

        return focusSheets;
    }

    function collectFocusData(focusSheets: FocusSheetInfo[]): FocusCrewCollectResult {
        const focusData: Record<string, FocusCrewCategory[]> = {};
        let skippedExitedCount = 0;
        let unmappedCount = 0;

        focusSheets.forEach(sheetInfo => {
            for (let rowIndex = sheetInfo.headerRowIndex + 1; rowIndex < sheetInfo.data.length; rowIndex++) {
                const row = sheetInfo.data[rowIndex];
                if (!Array.isArray(row) || row.length === 0) continue;

                const rawName = row[sheetInfo.nameCol];
                const key = matchKey(rawName);
                if (!key) continue;

                const personType = row[sheetInfo.typeCol];
                const controlLevel = row[sheetInfo.levelCol];
                const typeText = normalizeText(personType).replace(/\s+/g, '');
                if (typeText.includes('退出')) {
                    skippedExitedCount++;
                    continue;
                }

                const category = mapRowCategory(personType, controlLevel);
                if (!category) {
                    unmappedCount++;
                    continue;
                }

                focusData[key] = focusData[key] || [];
                focusData[key].push(category);
            }
        });

        return {
            focusData,
            focusNames: Object.keys(focusData),
            skippedExitedCount,
            unmappedCount
        };
    }

    function uniqueCategoriesForName(focusData: Record<string, FocusCrewCategory[]>, nameKey: string): FocusCrewCategory[] {
        return Array.from(new Set(focusData[nameKey] || []))
            .sort((left, right) => CATEGORY_CONFIG[left].priority - CATEGORY_CONFIG[right].priority);
    }

    function createHighlightedCell(value: unknown, categories: FocusCrewCategory[]) {
        const topCategory = categories[0];
        const labels = categories.map(category => '[' + CATEGORY_CONFIG[category].label + ']').join('');

        return {
            v: matchKey(value) + labels,
            t: 's',
            s: {
                fill: { patternType: 'solid', fgColor: { rgb: CATEGORY_CONFIG[topCategory].color } },
                alignment: { horizontal: 'left', vertical: 'center' },
                border: {
                    top: { style: 'thin', color: { rgb: '000000' } },
                    bottom: { style: 'thin', color: { rgb: '000000' } },
                    left: { style: 'thin', color: { rgb: '000000' } },
                    right: { style: 'thin', color: { rgb: '000000' } }
                }
            }
        };
    }

    function buildHighlightedWorkbook(
        scheduleWorkbook: FocusCrewWorkbook,
        scheduleNameCol: number,
        focusData: Record<string, FocusCrewCategory[]>
    ): FocusCrewHighlightResult {
        const resultWorkbook = XLSX.utils.book_new();
        const matchedCategories: FocusCrewCategoryTotals = {};
        const sheetMatchCounts: Record<string, number> = {};

        scheduleWorkbook.SheetNames.forEach(sheetName => {
            const sourceSheet = scheduleWorkbook.Sheets[sheetName];
            const range = XLSX.utils.decode_range(sourceSheet['!ref'] || 'A1');
            const newSheet: FocusCrewWorksheet = {};
            let matchCount = 0;

            for (let rowIndex = 0; rowIndex <= range.e.r; rowIndex++) {
                for (let colIndex = 0; colIndex <= range.e.c; colIndex++) {
                    const addr = XLSX.utils.encode_cell({ r: rowIndex, c: colIndex });
                    const sourceCell = sourceSheet[addr];
                    if (!sourceCell) continue;

                    const nameKey = rowIndex > 0 && colIndex === scheduleNameCol
                        ? matchKey(sourceCell.v)
                        : '';
                    const categories = nameKey ? uniqueCategoriesForName(focusData, nameKey) : [];

                    if (categories.length > 0) {
                        newSheet[addr] = createHighlightedCell(sourceCell.v, categories);
                        matchCount++;
                        categories.forEach(category => {
                            matchedCategories[category] = (matchedCategories[category] || 0) + 1;
                        });
                    } else {
                        newSheet[addr] = {
                            v: sourceCell.v,
                            t: sourceCell.t || 's',
                            s: sourceCell.s || {}
                        };
                    }
                }
            }

            newSheet['!ref'] = sourceSheet['!ref'];
            if (sourceSheet['!cols']) newSheet['!cols'] = sourceSheet['!cols'];
            if (sourceSheet['!rows']) newSheet['!rows'] = sourceSheet['!rows'];

            XLSX.utils.book_append_sheet(resultWorkbook, newSheet, sheetName);
            sheetMatchCounts[sheetName] = matchCount;
        });

        return {
            workbook: resultWorkbook,
            matchedCategories,
            sheetMatchCounts
        };
    }

    return {
        CATEGORY_CONFIG,
        mapRowCategory,
        parseFocusWorkbook,
        collectFocusData,
        buildHighlightedWorkbook
    };
}
