// ==UserScript==
// @name         IST - Elevlistor (bättre)
// @description  Skapar en fil (PDF, DOCX eller ODT) med rutor (eller linjer) med elevernas namn i första kolumnen och övriga kolumner tomma. Antalet du anger är antalet tomma kolumner (namnkolumn läggs till automatiskt).
// @version      1.0.0
// @author       CV med hjälp av ChatGPT och Gemeni
// @namespace    https://cvhrbk.github.io/script.html
// @match        https://*.ist.com/teacher/shell/*
// @icon         https://raw.githubusercontent.com/CVHRBK/cvhrbk.github.io/refs/heads/main/bilder/scripts/icons/IST.png
// @grant        none
// @updateURL    https://github.com/CVHRBK/cvhrbk.github.io/raw/refs/heads/main/scripts/IST/IST%20-%20Elevlistor-bättre.user.js
// @downloadURL  https://github.com/CVHRBK/cvhrbk.github.io/raw/refs/heads/main/scripts/IST/IST%20-%20Elevlistor-bättre.user.js
// ==/UserScript==

(function() {
    'use strict';

    // ---------- Utilities ----------
    const waitForElm = (selector, timeoutMs = 15000) => new Promise((resolve, reject) => {
        const existing = document.querySelector(selector);
        if (existing) return resolve(existing);
        const obs = new MutationObserver(() => {
            const el = document.querySelector(selector);
            if (el) { obs.disconnect(); resolve(el); }
        });
        obs.observe(document.documentElement || document.body, { childList: true, subtree: true });
        if (timeoutMs) setTimeout(() => { obs.disconnect(); reject(new Error(`Timeout waiting for ${selector}`)); }, timeoutMs);
    });

    const whenDomReady = () => document.readyState === 'complete' || document.readyState === 'interactive'
    ? Promise.resolve()
    : new Promise(res => document.addEventListener('DOMContentLoaded', res, { once: true }));

    let delayedMergeScheduled = false;

    function scheduleSecondMergeCheck() {
        if (delayedMergeScheduled) return;
        delayedMergeScheduled = true;
        setTimeout(() => {
            delayedMergeScheduled = false;
            insertOrMergeCvhRbkMenu();
        }, 2000);
    }

    // ---------- Page check ----------
    async function isOnMinaEleverPage() {
        try {
            // Wait a bit in case SPA navigation is still rendering
            await waitForElm('div.v-toolbar__title.text-h6.pl-0.font-weight-medium', 5000);
            const titleDiv = document.querySelector('div.v-toolbar__title.text-h6.pl-0.font-weight-medium');
            return titleDiv?.textContent.trim() === 'Mina elever';
        } catch (e) {
            return false;
        }
    }

    // ---------- Scraper ----------
    function scrapeStudents() {
        const wrapper = document.querySelector('.v-data-table__wrapper');
        if (!wrapper) return null;
        const rows = wrapper.querySelectorAll('tbody tr');
        const headers = wrapper.querySelectorAll('thead tr:first-child th');
        let idxFirst = 1, idxLast = 2;
        headers.forEach((th, idx) => {
            const t = th.textContent.trim().toLowerCase();
            if (t.includes("förnamn")) idxFirst = idx;
            if (t.includes("efternamn")) idxLast = idx;
        });
        const students = [];
        rows.forEach((row) => {
            const tds = row.querySelectorAll('td');
            if (!tds.length) return;
            const first = tds[idxFirst]?.textContent.trim() || "";
            const last = tds[idxLast]?.textContent.trim() || "";
            if (first || last) students.push(`${first} ${last}`.trim());
        });
        return students;
    }

    function getClassTitle() {
        const titleDiv = document.querySelector('div.v-select__selection.v-select__selection--comma');
        return titleDiv ? titleDiv.textContent.trim() : "Elever";
    }

    // ---------- PDF/DOCX ----------
    async function ensureJsPdf() {
        if (window.jspdf && window.jspdf.jsPDF) return window.jspdf;
        const urls = [
            'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js',
            'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'
        ];
        for (const url of urls) {
            try {
                await new Promise((res, rej) => {
                    const s = document.createElement('script'); s.src = url; s.async = true;
                    s.onload = () => window.jspdf?.jsPDF ? res() : rej();
                    s.onerror = rej; document.head.appendChild(s);
                });
                if (window.jspdf?.jsPDF) return window.jspdf;
            } catch {}
        }
        throw new Error('Could not load jsPDF');
    }

    async function ensureDocx() {
        if (window.docx) return window.docx;
        return new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = 'https://cdn.jsdelivr.net/npm/docx@8.5.0/build/index.umd.js';
            s.onload = () => resolve(window.docx);
            s.onerror = reject;
            document.head.appendChild(s);
        });
    }

    async function createPdfGrid(students, title, numCols, useLinesOnly) {
        const { jsPDF } = window.jspdf;
        const pdf = new jsPDF({ unit: "pt", format: "a4" });
        const pageW = pdf.internal.pageSize.getWidth(), pageH = pdf.internal.pageSize.getHeight();
        const margin = 24, cellH = 24;
        const colWidths = [150, ...Array(numCols-1).fill((pageW - margin*2 - 150)/(numCols-1))];
        let y = margin;

        const drawRowBorders = (startX, currentY, widths) => {
            if (useLinesOnly) {
                pdf.line(startX, currentY + cellH, startX + widths.reduce((a, b) => a + b, 0), currentY + cellH);
            } else {
                let currentX = startX;
                widths.forEach(w => {
                    pdf.rect(currentX, currentY, w, cellH);
                    currentX += w;
                });
            }
        };

        pdf.setFont("helvetica", "bold"); pdf.setFontSize(12);
        // Title row
        let x = margin;
        drawRowBorders(x, y, colWidths);
        pdf.text(title, x + 4, y + 16);
        y += cellH;

        pdf.setFont("helvetica", "normal"); pdf.setFontSize(10);
        students.forEach((name, i) => {
            if (y + cellH > pageH - margin) {
                pdf.addPage(); y = margin; x = margin;
                drawRowBorders(x, y, colWidths);
                y += cellH;
            }
            x = margin;
            drawRowBorders(x, y, colWidths);
            pdf.text(`${i+1}. ${name}`, x + 4, y + 16);
            y += cellH;
        });

        const suffix = useLinesOnly ? "Linjer" : "Rutor";
        pdf.save(`${title}_${suffix}.pdf`);
    }

    async function createDocxGrid(students, title, numCols, useLinesOnly, isOdt = false) {
        const { Document, Packer, Paragraph, Table, TableRow, TableCell, WidthType, TextRun, TableLayoutType, BorderStyle } = window.docx;

        // Total printable width for A4 with 567 DXA (~1 cm) margins is ~10,774 DXA
        const totalTableWidthDXA = 10774;
        const nameColWidthDXA = 3000; // Fixed width for student name column
        const remainingWidth = totalTableWidthDXA - nameColWidthDXA;
        const emptyColWidthDXA = Math.floor(remainingWidth / (numCols - 1));

        // Array of column widths in DXA
        const colWidths = [nameColWidthDXA, ...Array(numCols - 1).fill(emptyColWidthDXA)];

        const lineBorders = useLinesOnly ? {
            top: { style: BorderStyle.NONE, size: 0, color: "auto" },
            bottom: { style: BorderStyle.SINGLE, size: 4, color: "000000" },
            left: { style: BorderStyle.NONE, size: 0, color: "auto" },
            right: { style: BorderStyle.NONE, size: 0, color: "auto" }
        } : undefined;

        // Helper to build cells with explicit DXA widths and padding
        const buildCells = (firstColText, isHeader = false) => {
            return colWidths.map((width, idx) => {
                const isFirst = idx === 0;
                return new TableCell({
                    width: { size: width, type: WidthType.DXA },
                    borders: lineBorders,
                    margins: { top: 120, bottom: 120, left: 140, right: 140 }, // Generous padding for Pages/Docs
                    children: [
                        new Paragraph({
                            children: [
                                new TextRun({
                                    text: isFirst ? firstColText : "",
                                    bold: isHeader && isFirst
                                })
                            ]
                        })
                    ]
                });
            });
        };

        const rows = [];

        // Header Row
        rows.push(new TableRow({
            children: buildCells(title, true),
            cantSplit: true
        }));

        // Student Rows
        students.forEach((name, i) => {
            rows.push(new TableRow({
                children: buildCells(`${i + 1}. ${name}`, false),
                cantSplit: true
            }));
        });

        const tableOptions = {
            rows,
            width: { size: totalTableWidthDXA, type: WidthType.DXA }, // Explicit total width instead of PERCENTAGE
            layout: TableLayoutType.FIXED,
            columnWidths: colWidths // Generates the <w:tblGrid> required by Pages/Docs
        };

        if (useLinesOnly) {
            tableOptions.borders = {
                top: { style: BorderStyle.NONE, size: 0, color: "auto" },
                bottom: { style: BorderStyle.NONE, size: 0, color: "auto" },
                left: { style: BorderStyle.NONE, size: 0, color: "auto" },
                right: { style: BorderStyle.NONE, size: 0, color: "auto" },
                insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: "000000" },
                insideVertical: { style: BorderStyle.NONE, size: 0, color: "auto" }
            };
        }

        const table = new Table(tableOptions);

        const doc = new Document({
            sections: [{
                properties: {
                    page: {
                        margin: { top: 567, right: 567, bottom: 567, left: 567 }
                    }
                },
                children: [table]
            }]
        });

        const blob = await Packer.toBlob(doc);

        const finalBlob = isOdt ? new Blob([blob], { type: "application/vnd.oasis.opendocument.text" }) : blob;
        const extension = isOdt ? "odt" : "docx";
        const suffix = useLinesOnly ? "Linjer" : "Rutor";

        const url = URL.createObjectURL(finalBlob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${title}_${suffix}.${extension}`;
        a.click();
        URL.revokeObjectURL(url);
    }

    // ---------- Popup ----------
    function showPopup(defaultCols = 10) {
        if (document.getElementById("cvhrbk-popup")) return;

        // Load saved settings from localStorage or fall back to defaults
        const STORAGE_KEY = "cvhrbk_list_generator_settings";
        let savedSettings = { numCols: defaultCols, useLinesOnly: false, format: "PDF" };
        try {
            const stored = localStorage.getItem(STORAGE_KEY);
            if (stored) savedSettings = { ...savedSettings, ...JSON.parse(stored) };
        } catch (e) {
            console.warn("Could not load saved settings from localStorage", e);
        }

        const overlay = document.createElement("div"); overlay.id = "cvhrbk-popup";
        Object.assign(overlay.style, { position: "fixed", top: 0, left: 0, width: "100%", height: "100%", background: "rgba(0,0,0,0.5)", display: "flex", justifyContent: "center", alignItems: "center", zIndex: 2147483648 });
        const box = document.createElement("div");
        Object.assign(box.style, { background: "white", padding: "20px", borderRadius: "10px", minWidth: "260px", display: "flex", flexDirection: "column", gap: "16px", boxShadow: "0 4px 16px rgba(0,0,0,0.2)", fontFamily: "Roboto, sans-serif" });

        // Columns input
        const colDiv = document.createElement("div"); colDiv.style.display = "flex"; colDiv.style.alignItems = "center"; colDiv.style.gap = "8px";
        const colLabel = document.createElement("span"); colLabel.textContent = "Antal tomma kolumner:"; colDiv.appendChild(colLabel);
        const input = document.createElement("input"); input.type = "number"; input.min = "1"; input.max = "30";
        input.value = savedSettings.useLinesOnly ? 1 : savedSettings.numCols;
        input.dataset.previousValue = savedSettings.numCols; // Store true non-line column choice
        Object.assign(input.style, { width: "60px", padding: "4px 6px", border: "1px solid #ccc", borderRadius: "4px" });

        if (savedSettings.useLinesOnly) {
            input.disabled = true;
            input.style.backgroundColor = "#f0f0f0";
            input.style.cursor = "not-allowed";
        }
        colDiv.appendChild(input); box.appendChild(colDiv);

        // Lines checkbox
        const linesDiv = document.createElement("div"); linesDiv.style.display = "flex"; linesDiv.style.alignItems = "center"; linesDiv.style.gap = "8px";
        const linesCheckbox = document.createElement("input"); linesCheckbox.type = "checkbox"; linesCheckbox.id = "cvhrbk-lines-checkbox";
        linesCheckbox.checked = savedSettings.useLinesOnly;
        const linesLabel = document.createElement("label"); linesLabel.htmlFor = "cvhrbk-lines-checkbox"; linesLabel.textContent = "Linjer istället för rutor";
        linesDiv.appendChild(linesCheckbox); linesDiv.appendChild(linesLabel); box.appendChild(linesDiv);

        // Toggle logic for lines checkbox
        linesCheckbox.addEventListener("change", () => {
            if (linesCheckbox.checked) {
                input.dataset.previousValue = input.value; // Save current grid column count
                input.value = 1;
                input.disabled = true;
                input.style.backgroundColor = "#f0f0f0";
                input.style.cursor = "not-allowed";
            } else {
                input.value = input.dataset.previousValue || defaultCols;
                input.disabled = false;
                input.style.backgroundColor = "";
                input.style.cursor = "";
            }
        });

        // Format selection dropdown
        const formatDiv = document.createElement("div"); formatDiv.style.display = "flex"; formatDiv.style.alignItems = "center"; formatDiv.style.gap = "8px";
        const formatLabel = document.createElement("span"); formatLabel.textContent = "Format:"; formatDiv.appendChild(formatLabel);
        const formatSel = document.createElement("select");
        ["PDF", "DOCX", "ODT"].forEach(fmt => {
            const opt = document.createElement("option");
            opt.value = fmt;
            opt.textContent = fmt;
            if (fmt === savedSettings.format) opt.selected = true;
            formatSel.appendChild(opt);
        });
        Object.assign(formatSel.style, { padding: "4px 6px", border: "1px solid #ccc", borderRadius: "4px" }); formatDiv.appendChild(formatSel); box.appendChild(formatDiv);

        // Buttons
        const buttons = document.createElement("div"); Object.assign(buttons.style, { display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "12px" });
        const cancelBtn = document.createElement('button'); cancelBtn.textContent = "Avbryt";
        Object.assign(cancelBtn.style, { padding: "6px 12px", border: "1px solid #888", borderRadius: "4px", background: "#f0f0f0", cursor: "pointer" });
        cancelBtn.onmouseenter = () => cancelBtn.style.background = "#e0e0e0"; cancelBtn.onmouseleave = () => cancelBtn.style.background = "#f0f0f0";
        cancelBtn.onclick = () => document.body.removeChild(overlay); buttons.appendChild(cancelBtn);

        const okBtn = document.createElement('button'); okBtn.textContent = "Spara";
        Object.assign(okBtn.style, { padding: "6px 12px", border: "1px solid #555", borderRadius: "4px", background: "#4CAF50", color: "white", cursor: "pointer" });
        okBtn.onmouseenter = () => okBtn.style.background = "#45A049"; okBtn.onmouseleave = () => okBtn.style.background = "#4CAF50";

        okBtn.onclick = async () => {
            const useLinesOnly = linesCheckbox.checked;
            const numEmptyCols = useLinesOnly ? 1 : (parseInt(input.value, 10) || defaultCols);
            const storedColValue = useLinesOnly ? (parseInt(input.dataset.previousValue, 10) || defaultCols) : numEmptyCols;
            const numCols = numEmptyCols + 1; // 1 extra column for student names
            const format = formatSel.value;

            // Save current selections to localStorage
            try {
                localStorage.setItem(STORAGE_KEY, JSON.stringify({
                    numCols: storedColValue,
                    useLinesOnly,
                    format
                }));
            } catch (e) {
                console.warn("Could not save settings to localStorage", e);
            }

            const students = scrapeStudents();
            if (!students) { alert("Kunde inte hitta elever."); return; }
            const classTitle = getClassTitle();
            document.body.removeChild(overlay);

            if (format === "PDF") { await ensureJsPdf(); await createPdfGrid(students, classTitle, numCols, useLinesOnly); }
            else if (format === "DOCX") { await ensureDocx(); await createDocxGrid(students, classTitle, numCols, useLinesOnly, false); }
            else if (format === "ODT") { await ensureDocx(); await createDocxGrid(students, classTitle, numCols, useLinesOnly, true); }
        };

        buttons.appendChild(okBtn);
        box.appendChild(buttons); overlay.appendChild(box); document.body.appendChild(overlay);
        input.focus();

        overlay.addEventListener("keydown", e => { if (e.key === "Escape") document.body.removeChild(overlay); else if (e.key === "Enter") okBtn.click(); });
        const focusable = [input, linesCheckbox, formatSel, cancelBtn, okBtn]; let index = 0;
        overlay.addEventListener("keydown", e => { if (e.key === "Tab") { e.preventDefault(); index = e.shiftKey ? (index - 1 + focusable.length) % focusable.length : (index + 1) % focusable.length; focusable[index].focus(); } });
    }

    // ---------- R-Menu Button + Merge ----------
    async function insertOrMergeCvhRbkMenu(){
        const container = await waitForElm('div.pa-3.d-flex > div:last-child');
        if(!container) return;
        let btn = document.getElementById('cvhrbk-menu-btn');
        if(!btn){
            btn=document.createElement('button'); btn.id='cvhrbk-menu-btn'; btn.type='button';
            btn.className='d-print-none mr-2 v-btn v-btn--icon v-btn--round theme--light v-size--default primary--text';
            btn.style.position='relative'; btn.title='Bättre listor';
            btn.innerHTML=`<span class="v-btn__content">
                <svg width="24" height="24" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg" stroke-width="4"><defs><style>.a{fill:none;stroke:#007E94;stroke-linecap:round;stroke-linejoin:round}</style></defs><path class="a" d="M14.75 5.5v37M5.5 14.75h37m-18.5 0V42.5m9.25-27.75V42.5M14.75 24H42.5m-27.75 9.25H42.5"/><rect class="a" x="5.5" y="5.5" width="37" height="37" rx="2"/></svg></span>`;
            const menu=document.createElement('div'); menu.id='cvhrbk-menu'; menu.className='v-list d-print-none v-sheet theme--light v-list--dense';
            Object.assign(menu.style,{position:'absolute',top:'100%',right:'0px',marginTop:'0px',display:'none',minWidth:'200px',zIndex:2147483647,boxShadow:'rgba(0,0,0,0.2) 0px 2px 0px',borderRadius:'0px',background:'white',textAlign:'left'});
            btn.appendChild(menu);
            btn.addEventListener('click',()=>{menu.style.display=menu.style.display==='block'?'none':'block';});
            document.addEventListener('click',e=>{if(!btn.contains(e.target)) menu.style.display='none';});
            container.appendChild(btn);
        }
        const menuDiv=btn.querySelector('#cvhrbk-menu');
        const newItemId='cvhrbk-menu-item-pdf';
        if(!menuDiv.querySelector('#'+newItemId)){
            const item=document.createElement('div'); item.id=newItemId; item.className='v-list-item v-list-item--link theme--light';
            item.style.cursor='pointer';
            item.style.textTransform = 'none';
            item.innerHTML='Grupplista med rutor (bättre)';
            item.onclick=()=>showPopup(10);
            menuDiv.appendChild(item);
        }
    }

    // ---------- Observe SPA changes ----------
    function observePageChanges() {
        let scheduled = false;
        const observer = new MutationObserver(async () => {
            if (!scheduled) {
                scheduled = true;
                requestAnimationFrame(async () => {
                    const onPage = await isOnMinaEleverPage();
                    if(onPage) insertOrMergeCvhRbkMenu();
                    scheduleSecondMergeCheck();
                    scheduled = false;
                });
            }
        });
        observer.observe(document.body, { childList: true, subtree: true });
    }

    // ---------- Main SPA-safe Init ----------
    let activated = false;

    async function checkAndActivate() {
        if (activated) return;
        if (await isOnMinaEleverPage()) {
            activated = true;
            insertOrMergeCvhRbkMenu();
            scheduleSecondMergeCheck();
            observePageChanges();
        }
    }

    whenDomReady().then(() => {
        // 1. Try immediately
        checkAndActivate();

        // 2. Watch for the page content to appear (the SPA "navigation")
        const spaObserver = new MutationObserver(checkAndActivate);
        spaObserver.observe(document.body, { childList: true, subtree: true });
    });

})();
