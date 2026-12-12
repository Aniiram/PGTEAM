let dataCache = [];
let selectedColumns = [];
let csvEmailText = "";

// AG GRID
let gridApi = null;

const columnsToSelect = [
    "REGDATE",
    "NUMBER",
    "reg",
    "name1",
    "name2",
    "nation1",
    "country",
    "phone",
    "ARTD1",
    "ARTD2",
    "ARTDS",
    "ARGR1"
];

const gridOptions = {
    theme: agGrid.themeQuartz,
    columnDefs: [],
    rowData: [],
    defaultColDef: {
        sortable: true,
        filter: true,
        resizable: true,
        floatingFilter: true
    }
};

// -------------------------
// 1. INITIALIZE GRID
// -------------------------
function initializeGrid() {

    const gridDiv = document.getElementById("myGrid5");

    if (!gridDiv) {
        console.error("Grid div not found");
        return;
    }

    gridApi = agGrid.createGrid(gridDiv, gridOptions);

    console.log("AG Grid initialized");
}

// -------------------------
// 2. ENTRY POINT (BUTTON)
// -------------------------
function parseCSV() {
    const fileInput = document.getElementById("csvFile");
    const loader = document.getElementById("loading");

    if (!fileInput || !fileInput.files.length) {
        alert("Please select a file");
        return;
    }

    loader.style.display = "block";

    const file = fileInput.files[0];
    loadFile(file);
}

// -------------------------
// 3. FILE READER
// -------------------------
function loadFile(file) {
    const reader = new FileReader();

    reader.onload = function (e) {
        Papa.parse(e.target.result, {
            header: true,
            skipEmptyLines: true,

            complete: async function (results) {
                dataCache = results.data;

                const columns = getColumns(dataCache);

                // default: start with preselected columns (or all)
                selectedColumns = columns.filter(c =>
                    columnsToSelect.includes(c)
                );

                await renderColumnSelector(columns, selectedColumns);
                renderGrid(); // 🚀 AUTO RENDER
                initializeCsvEmailDraft(columns);

                document.getElementById("loading").style.display = "none";
            }
        });
    };

    reader.readAsText(file);
}

// -------------------------
// 4. GET COLUMNS (like pandas)
// -------------------------
function getColumns(data) {
    return data.length ? Object.keys(data[0]) : [];
}

function getSelectedColumns() {

    return Array.from(
        document.querySelectorAll(
            "#columnList input[type='checkbox']:checked"
        )
    ).map(cb => cb.value);
}

// -------------------------
// 5. RENDER SELECTED COLUMNS
// -------------------------
async function renderColumnSelector(columns, preselected = []) {
    const container = document.getElementById("columnSelector");

    const template = await loadTemplate("templates/columnSelector.html");
    container.innerHTML = template;

    const list = document.getElementById("columnList");

    list.innerHTML = columns.map(col => {
        const isChecked = preselected.includes(col);

        return `
            <label class="column-item" style="display:flex; align-items:center; gap:8px;">
                <input
                    type="checkbox"
                    value="${col}"
                    ${isChecked ? "checked" : ""}
                    onchange="updateSelectedColumns()"
                >
                <span>${col}</span>
            </label>
        `;
    }).join("");
}

async function loadTemplate(path) {
    const res = await fetch(path);
    return await res.text();
}

function toggleColumns() {
    const list = document.getElementById("columnList");

    if (!list) return;

    list.style.display = (!list.style.display || list.style.display === "none")
        ? "block"
        : "none";
}

function selectAllColumns(state) {
    const checkboxes = document.querySelectorAll("#columnList input[type='checkbox']");

    checkboxes.forEach(cb => cb.checked = state);

    updateSelectedColumns();
}

function filterColumns() {
    const value = document.getElementById("columnSearch").value.toLowerCase();
    const rows = document.querySelectorAll("#columnList .column-item");

    rows.forEach(row => {
        const text = row.innerText.toLowerCase();
        row.style.display = text.includes(value) ? "flex" : "none";
    });
}

function updateSelectedColumns() {
    selectedColumns = getSelectedColumns();
    renderGrid();
}

// -------------------------
// 6. RENDER GRID
// -------------------------
function renderGrid() {

    if (!gridApi) {
        initializeGrid();
    }

    const columnDefs = selectedColumns.map(col => ({
        field: col,
        headerName: col
    }));

    const rowData = buildFilteredRows();

    gridApi.setGridOption("columnDefs", columnDefs);
    gridApi.setGridOption("rowData", rowData);
}

function exportCSV() {
    gridApi.exportDataAsCsv();
}

function buildFilteredRows() {

    const selectedColumns = getSelectedColumns();

    return dataCache.map(row => {

        const filteredRow = {};

        selectedColumns.forEach(col => {
            filteredRow[col] = row[col];
        });

        return filteredRow;
    });
}

function initializeCsvEmailDraft(columns) {
    const section = document.getElementById("csvEmailSection");
    if (!section) return;

    const activityColumn = findCsvEmailColumn(columns, [
        "ARTD1", "ACTIVITY", "ACTIVITY NAME", "EVENT"
    ]);
    const dateColumn = findCsvEmailColumn(columns, [
        "REGDATE", "DATE", "ACTIVITY DATE", "EVENT DATE"
    ]);
    const preferredLineColumns = ["reg", "name1", "NUMBER"]
        .map(name => findCsvEmailColumn(columns, [name]))
        .filter(Boolean);

    const lineColumns = preferredLineColumns.length
        ? preferredLineColumns
        : columns.filter(column => column !== activityColumn && column !== dateColumn);
    const defaultLineColumns = lineColumns.length ? lineColumns : columns;

    populateCsvEmailSelect("csvEmailActivityColumn", columns, activityColumn, "No activity column");
    populateCsvEmailSelect("csvEmailDateColumn", columns, dateColumn, "No date column");
    const rowTemplate = document.getElementById("csvEmailRowTemplate");
    rowTemplate.value = defaultLineColumns.map(column => `{${column}}`).join(" - ");
    rowTemplate.setSelectionRange(rowTemplate.value.length, rowTemplate.value.length);
    document.getElementById("csvEmailDetails").open = false;
    document.getElementById("csvEmailTextDetails").open = false;
    renderCsvEmailColumnPicker(columns);
    section.style.display = "block";
    updateCsvEmailDraft();
}

function findCsvEmailColumn(columns, preferredNames) {
    return columns.find(column =>
        preferredNames.some(name => name.toLowerCase() === column.toLowerCase())
    ) || "";
}

function populateCsvEmailSelect(id, columns, selectedColumn, emptyLabel) {
    const select = document.getElementById(id);
    select.replaceChildren();

    const emptyOption = document.createElement("option");
    emptyOption.value = "";
    emptyOption.textContent = emptyLabel;
    select.append(emptyOption);

    columns.forEach(column => {
        const option = document.createElement("option");
        option.value = column;
        option.textContent = column;
        select.append(option);
    });

    select.value = selectedColumn;
}

function renderCsvEmailColumnPicker(columns) {
    const columnList = document.getElementById("csvEmailColumnList");
    columnList.replaceChildren();
    document.getElementById("csvEmailColumnSearch").value = "";
    document.getElementById("csvEmailFieldPicker").open = false;

    columns.forEach(column => {
        const fieldButton = document.createElement("button");
        fieldButton.className = "btn btn-outline-secondary btn-sm csv-email-column-item";
        fieldButton.type = "button";
        fieldButton.textContent = `{${column}}`;
        fieldButton.setAttribute("aria-label", `Add ${column} to activity line`);
        fieldButton.addEventListener("click", () => insertCsvEmailColumnToken(column));
        columnList.append(fieldButton);
    });
}

function filterCsvEmailColumnOptions() {
    const query = document.getElementById("csvEmailColumnSearch").value.toLowerCase();
    document.querySelectorAll("#csvEmailColumnList .csv-email-column-item").forEach(button => {
        button.style.display = button.textContent.toLowerCase().includes(query) ? "" : "none";
    });
}

function insertCsvEmailColumnToken(column) {
    const template = document.getElementById("csvEmailRowTemplate");
    const start = template.selectionStart;
    const end = template.selectionEnd;
    const appending = start === end && end === template.value.length && template.value.trim();
    template.setRangeText((appending ? " - " : "") + `{${column}}`, start, end, "end");
    template.focus();
    updateCsvEmailDraft();
}

function updateCsvEmailDraft() {
    const template = document.getElementById("csvEmailRowTemplate");
    const preview = document.getElementById("csvEmailPreview");
    const textArea = document.getElementById("csvEmailText");
    const copyButton = document.getElementById("csvEmailCopyButton");
    if (!template || !preview || !textArea || !copyButton) return;

    copyButton.disabled = !template.value.trim();

    if (!template.value.trim()) {
        csvEmailText = "Enter an activity line template to build the email.";
        textArea.value = csvEmailText;
        preview.innerHTML = renderCsvEmailPlainPreview(csvEmailText);
        return;
    }

    const activityColumn = document.getElementById("csvEmailActivityColumn").value;
    const dateColumn = document.getElementById("csvEmailDateColumn").value;
    const dateGroups = new Map();

    dataCache.forEach(row => {
        const date = dateColumn
            ? formatPartnerDate(row[dateColumn], "weekday")
            : "DATE NOT SPECIFIED";
        const activity = (activityColumn ? String(row[activityColumn] ?? "").trim() : "") ||
            "Activity not specified";
        const heading = activity + ":";
        const line = template.value.replace(/\{([^{}]+)\}/g, (_, column) =>
            Object.prototype.hasOwnProperty.call(row, column)
                ? String(row[column] ?? "")
                : `{${column}}`
        );

        if (!dateGroups.has(date)) dateGroups.set(date, new Map());
        const activityGroups = dateGroups.get(date);
        if (!activityGroups.has(heading)) activityGroups.set(heading, []);
        activityGroups.get(heading).push(line);
    });

    const dateSections = Array.from(dateGroups, ([date, activityGroups]) => ({
        date,
        activities: Array.from(activityGroups, ([heading, lines]) => ({ heading, lines }))
    }));
    const changes = dateSections.map(({ date, activities }) =>
        date + "\n\n" + activities.map(({ heading, lines }) =>
            heading + "\n\n" + lines.map(line => "- " + line).join("\n")
        ).join("\n\n")
    );

    csvEmailText = [
        "Dear partners,",
        "",
        "Please note the following activities:",
        "",
        changes.length ? changes.join("\n\n") : "There are no activities to report.",
        "",
        "Thank you for reviewing the bookings accordingly.",
        "",
        "Best regards,",
        "[Name]"
    ].join("\n");
    textArea.value = csvEmailText;
    preview.innerHTML = renderCsvEmailPreview(dateSections);
}

function renderCsvEmailPreview(dateSections) {
    const activitySections = dateSections.map(({ date, activities }) =>
        '<div style="margin:0 0 12pt;"><p style="font-weight:700; margin:0 0 8pt;">' +
        escapeCsvEmailHtml(date) +
        "</p>" +
        activities.map(({ heading, lines }) =>
            '<div style="margin:0 0 12pt;"><p style="font-weight:600; margin:0 0 8pt;">' +
            escapeCsvEmailHtml(heading) +
            "</p>" +
            '<ul style="margin:0; padding-left:20pt;">' +
            lines.map(line =>
                '<li style="padding:4pt 6pt; margin:0 0 4pt;">' +
                escapeCsvEmailHtml(line) +
                "</li>"
            ).join("") +
            "</ul></div>"
        ).join("") +
        "</div>"
    ).join("");

    return '<div style="font-family:\'Trebuchet MS\',Arial,sans-serif; font-size:11pt; color:#212529;">' +
        '<p style="margin:0 0 11pt;">Dear partners,</p>' +
        '<p style="margin:0 0 11pt;">Please note the following activities:</p>' +
        (activitySections || '<p style="margin:0 0 11pt;">There are no activities to report.</p>') +
        '<p style="margin:0 0 11pt;">Thank you for reviewing the bookings accordingly.</p>' +
        '<p style="margin:0;">Best regards,<br>[Name]</p></div>';
}

function renderCsvEmailPlainPreview(text) {
    return '<pre class="mb-0" style="font-family:inherit; white-space:pre-wrap;">' +
        escapeCsvEmailHtml(text) +
        "</pre>";
}

function escapeCsvEmailHtml(value) {
    return String(value)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#39;");
}

async function copyCsvEmailDraft() {
    if (!csvEmailText || !document.getElementById("csvEmailRowTemplate").value.trim()) {
        alert("Enter an activity line template before copying the email draft.");
        return;
    }

    try {
        const clipboard = navigator.clipboard;
        if (clipboard && clipboard.write && typeof ClipboardItem !== "undefined") {
            const preview = document.getElementById("csvEmailPreview");
            const html = '<html><body style="font-family:\'Trebuchet MS\',Arial,sans-serif; font-size:11pt;">' +
                preview.innerHTML +
                "</body></html>";
            const item = new ClipboardItem({
                "text/plain": new Blob([csvEmailText], { type: "text/plain" }),
                "text/html": new Blob([html], { type: "text/html" })
            });
            await clipboard.write([item]);
            alert("Formatted email draft copied.");
            return;
        }

        if (!clipboard) throw new Error("Clipboard API is unavailable");
        await clipboard.writeText(csvEmailText);
        alert("Email draft copied as plain text; paragraph formatting may not be preserved.");
    } catch (error) {
        console.error(error);
        alert("Could not copy the email draft. You can select and copy the plain-text version below.");
    }
}