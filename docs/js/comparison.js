const comparisonFiles = { old: null, new: null };
let comparisonWorkbook = { old: null, new: null };
let comparisonRows = { old: [], new: [] };
let comparisonResultRows = [];
let comparisonGridApi = null;
let comparisonGridElement = null;
let comparisonMatchColumns = [];
let comparisonNumericColumns = [];
let comparisonDisplayedColumns = [];
let comparisonSelectionsInitialized = false;
let comparisonDisplayColumnsInitialized = false;
const defaultComparisonMatchColumns = new Set(["regdate", "artd1", "reg"]);
const defaultComparisonNumericColumns = new Set(["number"]);
const defaultComparisonDisplayColumns = new Set([
    "status", "regdate", "number", "reg", "name1", "name2", "nation1",
    "country", "phone", "artd1", "artd2", "artds", "argr1", "details"
]);
let partnerActivityColumn = "";
let partnerDateColumn = "";
let partnerReportText = "";
let comparisonHasRun = false;

function loadComparisonFile(side, input) {
    const reportColumnControls = document.getElementById("partnerReportColumnControls");
    reportColumnControls.style.display = "none";
    document.getElementById("comparisonDisplayColumnControls").style.display = "none";

    if (!input.files.length) {
        comparisonFiles[side] = null;
        comparisonWorkbook[side] = null;
        comparisonRows[side] = [];
        comparisonSelectionsInitialized = false;
        comparisonDisplayColumnsInitialized = false;
        comparisonMatchColumns = [];
        comparisonNumericColumns = [];
        comparisonDisplayedColumns = [];
        const sheetSelect = document.getElementById(
            "comparisonSheet" + (side === "old" ? "Old" : "New")
        );
        sheetSelect.innerHTML = "";
        sheetSelect.dataset.hasMultipleSheets = "false";
        sheetSelect.style.display = "none";
        resetComparisonResults();
        renderComparisonColumnSelectors();
        return;
    }

    resetComparisonResults();
    const file = input.files[0];
    const sheetSelect = document.getElementById(
        "comparisonSheet" + (side === "old" ? "Old" : "New")
    );
    sheetSelect.innerHTML = "";
    sheetSelect.dataset.hasMultipleSheets = "false";
    sheetSelect.style.display = "none";
    const loading = document.getElementById("comparisonLoading");
    loading.style.display = "block";

    const reader = new FileReader();
    reader.onload = function (event) {
        try {
            let workbook;
            if (file.name.toLowerCase().endsWith(".csv")) {
                workbook = XLSX.read(event.target.result, { type: "string" });
            } else {
                workbook = XLSX.read(event.target.result, { type: "array" });
            }

            comparisonFiles[side] = file;
            comparisonWorkbook[side] = workbook;
            populateComparisonSheets(side, workbook);
            refreshComparisonSheet(side);
        } catch (error) {
            console.error(error);
            alert("Could not read " + file.name);
        } finally {
            loading.style.display = "none";
        }
    };

    if (file.name.toLowerCase().endsWith(".csv")) {
        reader.readAsText(file);
    } else {
        reader.readAsArrayBuffer(file);
    }
}

function populateComparisonSheets(side, workbook) {
    const select = document.getElementById("comparisonSheet" + (side === "old" ? "Old" : "New"));
    select.innerHTML = workbook.SheetNames.map(name =>
        '<option value="' + escapeComparisonHtml(name) + '">' + escapeComparisonHtml(name) + '</option>'
    ).join("");
    select.dataset.hasMultipleSheets = String(workbook.SheetNames.length > 1);
    select.style.display = isComparisonAdvancedEnabled() && workbook.SheetNames.length > 1
        ? "block"
        : "none";
}

function isComparisonAdvancedEnabled() {
    return document.getElementById("comparisonAdvancedToggle").checked;
}

function toggleComparisonAdvancedSettings(toggle) {
    document.getElementById("comparisonAdvancedSettings").style.display =
        toggle.checked ? "block" : "none";

    document.querySelectorAll(".comparison-sheet-select").forEach(select => {
        select.style.display = toggle.checked && select.dataset.hasMultipleSheets === "true"
            ? "block"
            : "none";
    });
}

function refreshComparisonSheet(side) {
    const workbook = comparisonWorkbook[side];
    if (!workbook) return;

    resetComparisonResults();
    const select = document.getElementById("comparisonSheet" + (side === "old" ? "Old" : "New"));
    const sheetName = select.value || workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];

    comparisonRows[side] = sheet
        ? XLSX.utils.sheet_to_json(sheet, { defval: "", raw: false })
        : [];
    normalizeComparisonRegdateValues(comparisonRows[side]);

    renderComparisonColumnSelectors();
}

function normalizeComparisonRegdateValues(rows) {
    rows.forEach(row => {
        const column = Object.keys(row).find(key => key.toLowerCase() === "regdate");
        if (!column || !normalizeComparisonValue(row[column]).trim()) return;
        row[column] = formatPartnerDate(row[column], "iso");
    });
}

function compareSpreadsheets() {
    if (!comparisonFiles.old || !comparisonFiles.new) {
        alert("Please select both spreadsheets.");
        return;
    }

    if (!comparisonMatchColumns.length) {
        alert("Select at least one column to match rows.");
        return;
    }

    if (!comparisonNumericColumns.length) {
        alert("Select at least one numeric column to monitor for changes.");
        return;
    }

    const oldMap = createComparisonRowMap(comparisonRows.old, comparisonMatchColumns);
    const newMap = createComparisonRowMap(comparisonRows.new, comparisonMatchColumns);
    const oldOccurrences = new Map();
    const results = [];

    comparisonRows.old.forEach((oldRow, oldIndex) => {
        const key = createComparisonKey(oldRow, comparisonMatchColumns);
        const occurrence = oldOccurrences.get(key) || 0;
        oldOccurrences.set(key, occurrence + 1);
        const match = (newMap.get(key) || [])[occurrence];

        if (!match) {
            results.push(createComparisonResult("Removed", oldRow, oldIndex, null));
            return;
        }

        const changedColumns = getChangedComparisonColumns(
            oldRow,
            match.row,
            comparisonNumericColumns
        );
        if (!changedColumns.length) {
            results.push(createComparisonResult("Unchanged", oldRow, oldIndex, match.index));
            return;
        }

        const details = changedColumns.map(column =>
            column + " changed from " + normalizeComparisonValue(oldRow[column]) +
            " to " + normalizeComparisonValue(match.row[column])
        ).join("; ");

        results.push({
            ...oldRow,
            _comparisonNewRow: match.row,
            Status: "Modified",
            "Old row": String(oldIndex + 1),
            "New row": String(match.index + 1),
            "Changed columns": changedColumns.join(", "),
            Details: details
        });
    });

    const newOccurrences = new Map();
    comparisonRows.new.forEach((newRow, newIndex) => {
        const key = createComparisonKey(newRow, comparisonMatchColumns);
        const occurrence = newOccurrences.get(key) || 0;
        newOccurrences.set(key, occurrence + 1);
        if (occurrence >= (oldMap.get(key) || []).length) {
            results.push(createComparisonResult("Added", newRow, null, newIndex));
        }
    });

    comparisonResultRows = results;
    comparisonHasRun = true;
    renderComparisonTable();
    generatePartnerReport();
}

function renderComparisonTable() {
    const section = document.getElementById("comparisonTableSection");
    const columns = getComparisonTableDataColumns();
    const displayedColumns = new Set(comparisonDisplayedColumns);
    section.style.display = "block";
    const gridElement = document.getElementById("comparisonGrid");
    const columnDefs = [
        { field: "Status", minWidth: 120, hide: !displayedColumns.has("Status") },
        ...columns.map(column => {
            const columnDef = { field: column, minWidth: 120 };
            columnDef.hide = !displayedColumns.has(column);
            if (column.toLowerCase() === "regdate") {
                columnDef.cellDataType = "dateString";
                columnDef.filter = "agDateColumnFilter";
                columnDef.valueFormatter = params => formatComparisonTableDate(params.value);
            }
            return columnDef;
        }),
        {
            field: "Details",
            minWidth: 280,
            flex: 2,
            hide: !displayedColumns.has("Details")
        }
    ];
    const rowData = comparisonResultRows.map(row => ({
        Status: row.Status,
        ...Object.fromEntries(columns.map(column => [column, row[column]])),
        Details: row.Details || ""
    }));
    const gridOptions = {
        theme: agGrid.themeQuartz,
        columnDefs,
        rowData,
        defaultColDef: {
            sortable: true,
            filter: true,
            resizable: true,
            floatingFilter: true
        },
        getRowStyle: params => ({
            Added: { backgroundColor: "#d2f0da" },
            Removed: { backgroundColor: "#f8d6d6" },
            Modified: { backgroundColor: "#fff6d9" }
        }[params.data.Status])
    };

    if (comparisonGridApi && comparisonGridElement !== gridElement) {
        comparisonGridApi.destroy();
        comparisonGridApi = null;
    }

    if (!comparisonGridApi) {
        comparisonGridApi = agGrid.createGrid(gridElement, gridOptions);
        comparisonGridElement = gridElement;
    } else {
        comparisonGridApi.setGridOption("columnDefs", columnDefs);
        comparisonGridApi.setGridOption("rowData", rowData);
    }
}

function resizeComparisonGrid(details) {
    if (details.open && comparisonGridApi) comparisonGridApi.sizeColumnsToFit();
}

function renderComparisonColumnSelectors() {
    const reportColumnControls = document.getElementById("partnerReportColumnControls");
    const displayColumnControls = document.getElementById("comparisonDisplayColumnControls");
    if (!comparisonWorkbook.old || !comparisonWorkbook.new) {
        reportColumnControls.style.display = "none";
        displayColumnControls.style.display = "none";
        return;
    }

    const matchContainer = document.getElementById("comparisonMatchColumns");
    const numericContainer = document.getElementById("comparisonNumericColumns");
    const oldColumns = getComparisonColumns(comparisonRows.old);
    const newColumns = new Set(getComparisonColumns(comparisonRows.new));
    const commonColumns = oldColumns.filter(column => newColumns.has(column));

    if (!comparisonSelectionsInitialized) {
        comparisonMatchColumns = commonColumns.filter(column =>
            defaultComparisonMatchColumns.has(column.toLowerCase())
        );
        comparisonNumericColumns = commonColumns.filter(column =>
            defaultComparisonNumericColumns.has(column.toLowerCase())
        );
        comparisonSelectionsInitialized = true;
    } else {
        comparisonMatchColumns = comparisonMatchColumns.filter(column => commonColumns.includes(column));
        comparisonNumericColumns = comparisonNumericColumns.filter(column => commonColumns.includes(column));
    }

    matchContainer.innerHTML = renderComparisonColumnCheckboxes(
        commonColumns,
        comparisonMatchColumns,
        "comparison-match-column"
    );
    numericContainer.innerHTML = renderComparisonColumnCheckboxes(
        commonColumns,
        comparisonNumericColumns,
        "comparison-numeric-column"
    );
    populatePartnerReportColumns(commonColumns);
    reportColumnControls.style.display = commonColumns.length ? "" : "none";

    const tableColumns = getComparisonTableColumns();
    if (!comparisonDisplayColumnsInitialized) {
        comparisonDisplayedColumns = getDefaultComparisonDisplayColumns(tableColumns);
        comparisonDisplayColumnsInitialized = true;
    } else {
        const retainedColumns = comparisonDisplayedColumns.filter(column =>
            tableColumns.includes(column)
        );
        comparisonDisplayedColumns = retainedColumns.length
            ? retainedColumns
            : getDefaultComparisonDisplayColumns(tableColumns);
    }
    renderComparisonDisplayColumnCheckboxes(tableColumns);
    displayColumnControls.style.display = "";
}

function getDefaultComparisonDisplayColumns(columns) {
    const defaults = columns.filter(column =>
        defaultComparisonDisplayColumns.has(column.toLowerCase())
    );
    const hasPreferredDataColumn = defaults.some(column =>
        !["status", "details"].includes(column.toLowerCase())
    );
    return hasPreferredDataColumn ? defaults : columns;
}

function renderComparisonDisplayColumnCheckboxes(columns) {
    const list = document.getElementById("comparisonDisplayColumnList");
    list.innerHTML = columns.map(column => `
        <label class="comparison-display-column-item"
            style="display:flex; align-items:center; gap:8px; margin-bottom:6px;">
            <input type="checkbox" class="comparison-display-column"
                value="${escapeComparisonAttribute(column)}"
                ${comparisonDisplayedColumns.includes(column) ? "checked" : ""}
                onchange="updateComparisonDisplayedColumns()">
            <span>${escapeComparisonHtml(column)}</span>
        </label>
    `).join("");
}

function updateComparisonDisplayedColumns() {
    comparisonDisplayedColumns = Array.from(
        document.querySelectorAll(".comparison-display-column:checked")
    ).map(input => input.value);
    if (comparisonHasRun) renderComparisonTable();
}

function filterComparisonDisplayColumns() {
    const value = document.getElementById("comparisonDisplayColumnSearch").value.toLowerCase();
    document.querySelectorAll(".comparison-display-column-item").forEach(item => {
        item.style.display = item.innerText.toLowerCase().includes(value) ? "flex" : "none";
    });
}

function selectComparisonDisplayColumns(state) {
    document.querySelectorAll(".comparison-display-column").forEach(input => {
        input.checked = state;
    });
    updateComparisonDisplayedColumns();
}

function populatePartnerReportColumns(columns) {
    const activitySelect = document.getElementById("partnerActivityColumn");
    const dateSelect = document.getElementById("partnerDateColumn");
    partnerActivityColumn = getAvailableColumn(columns, partnerActivityColumn, "ARTD1");
    partnerDateColumn = getAvailableColumn(columns, partnerDateColumn, "REGDATE");

    activitySelect.innerHTML = renderComparisonOptions(columns);
    dateSelect.innerHTML = renderComparisonOptions(columns);
    activitySelect.value = partnerActivityColumn;
    dateSelect.value = partnerDateColumn;
    activitySelect.disabled = !columns.length;
    dateSelect.disabled = !columns.length;
}

function getAvailableColumn(columns, current, preferred) {
    if (columns.includes(current)) return current;
    return columns.find(column => column.toLowerCase() === preferred.toLowerCase()) ||
        columns[0] ||
        "";
}

function renderComparisonOptions(columns) {
    return columns.map(column =>
        '<option value="' + escapeComparisonAttribute(column) + '">' +
        escapeComparisonHtml(column) + '</option>'
    ).join("");
}

function getComparisonColumns(rows) {
    const columns = new Set();
    rows.forEach(row => Object.keys(row).forEach(column => columns.add(column)));
    return Array.from(columns);
}

function getComparisonTableDataColumns() {
    return getComparisonColumns([...comparisonRows.old, ...comparisonRows.new]).filter(column =>
        !["Status", "Details", "Old row", "New row", "Changed columns"].includes(column)
    );
}

function getComparisonTableColumns() {
    return ["Status", ...getComparisonTableDataColumns(), "Details"];
}

function renderComparisonColumnCheckboxes(columns, selectedColumns, className) {
    if (!columns.length) return "No common columns were found.";

    return columns.map(column => `
        <label style="display:flex; align-items:center; gap:8px; margin-bottom:6px;">
            <input type="checkbox" class="${className}" value="${escapeComparisonAttribute(column)}"
                ${selectedColumns.includes(column) ? "checked" : ""}
                onchange="updateComparisonColumnSelections()">
            <span>${escapeComparisonHtml(column)}</span>
        </label>
    `).join("");
}

function updateComparisonColumnSelections() {
    comparisonMatchColumns = Array.from(
        document.querySelectorAll(".comparison-match-column:checked")
    ).map(input => input.value);
    comparisonNumericColumns = Array.from(
        document.querySelectorAll(".comparison-numeric-column:checked")
    ).map(input => input.value);
    resetComparisonResults();
}

function updatePartnerReportColumns() {
    partnerActivityColumn = document.getElementById("partnerActivityColumn").value;
    partnerDateColumn = document.getElementById("partnerDateColumn").value;
    if (comparisonHasRun) generatePartnerReport();
}

function resetComparisonResults() {
    comparisonHasRun = false;
    comparisonResultRows = [];
    partnerReportText = "";
    const comparisonTable = document.getElementById("comparisonTableSection");
    if (comparisonTable) comparisonTable.style.display = "none";
    const comparisonTableDetails = document.getElementById("comparisonTableDetails");
    if (comparisonTableDetails) comparisonTableDetails.open = false;
    const partnerReport = document.getElementById("partnerReportSection");
    if (partnerReport) partnerReport.style.display = "none";
    const partnerReportDetails = document.getElementById("partnerReportDetails");
    if (partnerReportDetails) partnerReportDetails.open = false;
    const reportTextDetails = document.getElementById("partnerReportTextDetails");
    if (reportTextDetails) reportTextDetails.open = false;
    const reportText = document.getElementById("partnerReportText");
    if (reportText) reportText.value = "";
    const reportPreview = document.getElementById("partnerReportPreview");
    if (reportPreview) reportPreview.innerHTML = "";
}

function createComparisonRowMap(rows, columns) {
    const map = new Map();
    rows.forEach((row, index) => {
        const key = createComparisonKey(row, columns);
        if (!map.has(key)) map.set(key, []);
        map.get(key).push({ row, index });
    });
    return map;
}

function createComparisonKey(row, columns) {
    return JSON.stringify(columns.map(column => normalizeComparisonValue(row[column]).trim()));
}

function createComparisonResult(status, row, oldIndex, newIndex) {
    return {
        ...row,
        Status: status,
        "Old row": oldIndex === null ? "-" : String(oldIndex + 1),
        "New row": newIndex === null ? "-" : String(newIndex + 1)
    };
}

function getChangedComparisonColumns(oldRow, newRow, columns) {
    return columns.filter(column =>
        normalizeNumericComparisonValue(oldRow[column]) !==
        normalizeNumericComparisonValue(newRow[column])
    );
}

function normalizeComparisonValue(value) {
    if (value === null || value === undefined) return "";
    return String(value);
}

function normalizeNumericComparisonValue(value) {
    const normalized = normalizeComparisonValue(value).trim();
    if (!normalized) return "";
    const number = Number(normalized);
    return Number.isFinite(number) ? String(number) : normalized;
}

function generatePartnerReport() {
    const section = document.getElementById("partnerReportSection");
    const reportText = document.getElementById("partnerReportText");
    const reportPreview = document.getElementById("partnerReportPreview");

    if (!comparisonHasRun) return;
    section.style.display = "block";

    if (!partnerActivityColumn || !partnerDateColumn) {
        partnerReportText = "Choose activity and date columns to build the update.";
        reportText.value = partnerReportText;
        reportPreview.innerHTML = renderPlainPartnerReportPreview(partnerReportText);
        return;
    }

    const dateGroups = new Map();

    comparisonResultRows.filter(row => row.Status !== "Unchanged").forEach(row => {
        const activity = normalizeComparisonValue(row[partnerActivityColumn]) || "Activity not specified";
        const heading = activity + ":";
        const date = formatPartnerDate(row[partnerDateColumn], "weekday");

        if (!dateGroups.has(date)) dateGroups.set(date, new Map());
        const activityGroups = dateGroups.get(date);
        if (!activityGroups.has(heading)) activityGroups.set(heading, []);
        activityGroups.get(heading).push({
            status: row.Status,
            text: buildPartnerChangeLine(row)
        });
    });

    if (!dateGroups.size) {
        partnerReportText = [
            "Dear partners,",
            "",
            "Please note the following activity changes:",
            "",
            "There are no changes to report.",
            "",
            "Thank you for updating the bookings accordingly.",
            "",
            "Best regards,"
        ].join("\n");
        reportPreview.innerHTML = renderPlainPartnerReportPreview(partnerReportText);
    } else {
        const dateSections = Array.from(dateGroups, ([date, activityGroups]) => ({
            date,
            activities: Array.from(activityGroups, ([heading, lines]) => ({ heading, lines }))
        }));
        const changes = dateSections.map(({ date, activities }) =>
            date + "\n\n" + activities.map(({ heading, lines }) =>
                heading + "\n\n" + lines.map(line => "- " + line.text).join("\n")
            ).join("\n\n")
        );

        partnerReportText = [
            "Dear partners,",
            "",
            "Please note the following activity changes:",
            "",
            changes.join("\n\n"),
            "",
            "Thank you for updating the bookings accordingly.",
            "",
            "Best regards,",
            "[Name]"
        ].join("\n");
        reportPreview.innerHTML = renderColoredPartnerReportPreview(dateSections);
    }

    reportText.value = partnerReportText;
}

function renderPlainPartnerReportPreview(text) {
    return '<pre class="mb-0" style="font-family:inherit; white-space:pre-wrap;">' +
        escapeComparisonHtml(text) +
        "</pre>";
}

function renderColoredPartnerReportPreview(dateSections) {
    const statusStyles = {
        Added: "background-color:#d2f0da; border-left:4px solid #1eb446;",
        Removed: "background-color:#f8d6d6; border-left:4px solid #dd3333;",
        Modified: "background-color:#fff6d9; border-left:4px solid #d5aa00;"
    };
    const activitySections = dateSections.map(({ date, activities }) =>
        '<div style="margin:0 0 12pt;"><p style="font-weight:700; margin:0 0 8pt;">' +
        escapeComparisonHtml(date) +
        "</p>" +
        activities.map(({ heading, lines }) =>
            '<div style="margin:0 0 12pt;"><p style="font-weight:600; margin:0 0 8pt;">' +
            escapeComparisonHtml(heading) +
            "</p>" +
            '<ul style="margin:0; padding-left:20pt;">' +
            lines.map(line =>
                '<li aria-label="' +
                escapeComparisonAttribute(line.status) +
                ' change" style="' + statusStyles[line.status] +
                " padding:4pt 6pt; margin:0 0 4pt; border-radius:3pt;\">" +
                escapeComparisonHtml(line.text) +
                "</li>"
            ).join("") +
            "</ul></div>"
        ).join("") +
        "</div>"
    ).join("");

    return '<div style="font-family:\'Trebuchet MS\',Arial,sans-serif; font-size:11pt; color:#212529;">' +
        '<p style="margin:0 0 11pt;">Dear partners,</p>' +
        '<p style="margin:0 0 11pt;">Please note the following activity changes:</p>' +
        activitySections +
        '<p style="margin:0 0 11pt;">Thank you for updating the bookings accordingly.</p>' +
        '<p style="margin:0;">Best regards,<br>[Name]</p></div>';
}

function buildPartnerChangeLine(row) {
    const reportRow = row._comparisonNewRow || row;
    const registration = getPartnerRowValue(reportRow, "reg") || "-";
    const name = getPartnerRowValue(reportRow, "name1") || "-";
    const number = getPartnerRowValue(reportRow, "NUMBER") || "-";
    const changeStatus = row.Status === "Modified" ? "changed" : row.Status.toLowerCase();
    const line = registration + " - " + name + " - " + number + " - " + changeStatus;
    if (row.Status !== "Modified" || !row.Details) return line;

    const detail = row.Details.split("; ").map(change =>
        change.replace(/^.+? changed from /, "changed from ")
    ).join("; ");
    return line + " (" + detail + ")";
}

function getPartnerRowValue(row, preferredColumn) {
    const column = Object.keys(row).find(key =>
        key.toLowerCase() === preferredColumn.toLowerCase()
    );
    return column ? normalizeComparisonValue(row[column]).trim() : "";
}

function formatPartnerDate(value, format) {
    const text = normalizeComparisonValue(value).trim();
    if (!text) return "DATE NOT SPECIFIED";

    const date = parsePartnerDate(text);
    if (!date) return format === "weekday" ? text.toUpperCase() : text;

    if (format === "iso") {
        const year = String(date.getUTCFullYear()).padStart(4, "0");
        const month = String(date.getUTCMonth() + 1).padStart(2, "0");
        const day = String(date.getUTCDate()).padStart(2, "0");
        return year + "-" + month + "-" + day;
    }

    const parts = new Intl.DateTimeFormat("en-GB", {
        weekday: "long",
        day: "numeric",
        month: "long",
        timeZone: "UTC"
    }).formatToParts(date);
    const part = type => parts.find(item => item.type === type)?.value || "";
    return (part("weekday") + " \u2013 " + part("day") + " " + part("month")).toUpperCase();
}

function formatComparisonTableDate(value) {
    const text = normalizeComparisonValue(value).trim();
    if (!text) return "";

    const date = parsePartnerDate(text);
    if (!date) return text;

    const month = new Intl.DateTimeFormat("en", {
        month: "short",
        timeZone: "UTC"
    }).format(date);
    return date.getUTCDate() + "-" + month + "-" + date.getUTCFullYear();
}

function parsePartnerDate(text) {
    let year;
    let month;
    let day;
    let match = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);

    if (match) {
        year = Number(match[1]);
        month = Number(match[2]);
        day = Number(match[3]);
    } else {
        match = text.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})(?:\D|$)/);
        if (match) {
            const first = Number(match[1]);
            const second = Number(match[2]);
            month = first;
            day = second;
            if (first > 12) {
                day = first;
                month = second;
            }
            year = Number(match[3]);
            if (year < 100) year += year < 50 ? 2000 : 1900;
        } else {
            const parsed = new Date(text);
            if (Number.isNaN(parsed.getTime())) return null;
            year = parsed.getFullYear();
            month = parsed.getMonth() + 1;
            day = parsed.getDate();
        }
    }

    const date = new Date(Date.UTC(year, month - 1, day));
    if (
        date.getUTCFullYear() !== year ||
        date.getUTCMonth() !== month - 1 ||
        date.getUTCDate() !== day
    ) {
        return null;
    }
    return date;
}

async function copyPartnerReport() {
    if (!partnerReportText) {
        alert("Write the changes before copying the update.");
        return;
    }

    try {
        if (navigator.clipboard.write && typeof ClipboardItem !== "undefined") {
            const preview = document.getElementById("partnerReportPreview");
            const html = '<html><body style="font-family:\'Trebuchet MS\',Arial,sans-serif; font-size:11pt;">' +
                preview.innerHTML +
                "</body></html>";
            const item = new ClipboardItem({
                "text/plain": new Blob([partnerReportText], { type: "text/plain" }),
                "text/html": new Blob([html], { type: "text/html" })
            });
            await navigator.clipboard.write([item]);
            alert("Formatted email draft copied.");
            return;
        }

        await navigator.clipboard.writeText(partnerReportText);
        alert("Email draft copied as plain text; paragraph formatting may not be preserved.");
    } catch (error) {
        console.error(error);
        alert("Could not copy the email draft. You can select and copy the plain-text version below.");
    }
}

function escapeComparisonHtml(value) {
    return String(value)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;");
}

function escapeComparisonAttribute(value) {
    return escapeComparisonHtml(value).replaceAll('"', "&quot;");
}

