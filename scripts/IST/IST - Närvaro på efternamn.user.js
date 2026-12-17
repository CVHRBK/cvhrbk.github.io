// ==UserScript==
// @name         IST - Närvaro på efternamn
// @description  Låter dig sortera elevlistan efter efternamn med hjälp av databasen från "IST - Snabbare Elevuppgifter".
// @version      1.0.0
// @author       CVHRBK med hjälp av Gemini
// @namespace    https://cvhrbk.github.io/script.html
// @match        https://*.ist.com/teacher/shell/*
// @icon         https://raw.githubusercontent.com/CVHRBK/cvhrbk.github.io/refs/heads/main/bilder/scripts/icons/IST.png
// @grant        none
// @updateURL    https://github.com/CVHRBK/cvhrbk.github.io/raw/refs/heads/main/scripts/IST/IST%20-%20N%C3%A4rvaro%20p%C3%A5%20efternamn.user.js
// @downloadURL  https://github.com/CVHRBK/cvhrbk.github.io/raw/refs/heads/main/scripts/IST/IST%20-%20N%C3%A4rvaro%20p%C3%A5%20efternamn.user.js
// ==/UserScript==

(function() {
    'use strict';

    const STORAGE_KEY = "tm_student_db_v7";
    const SORT_PREF_KEY = "tm_sort_by_lastname";

    // Sort state for the current view: 0 = none, 1 = last name asc, 2 = last name desc, 3 = date asc
    let currentSortState = 0;

    function loadDB() {
        try {
            return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{"groups":{}}');
        } catch (e) {
            return { groups: {} };
        }
    }

    function normalize(t) {
        return (t || "").trim();
    }

    function getSortByLastName() {
        return localStorage.getItem(SORT_PREF_KEY) === "true";
    }

    function setSortByLastName(val) {
        localStorage.setItem(SORT_PREF_KEY, val ? "true" : "false");
    }

    function getCurrentGroupTitle() {
        const groupEl = document.querySelector(".text-subtitle-1.font-weight-bold.d-flex.flex-wrap .pr-2");
        if (!groupEl) return null;

        const text = normalize(groupEl.textContent);
        // Format: "Long_name, Group_title"
        const parts = text.split(",");
        if (parts.length > 1) {
            return normalize(parts.slice(1).join(","));
        }
        return text;
    }

    function getStudentIDFromRow(row) {
        const a = row.querySelector("a[href*='/students/']");
        if (!a) return null;
        const href = a.getAttribute("href");
        const parts = href.split("/students/");
        if (parts.length !== 2) return null;
        return parts[1].split("/")[0].split("?")[0];
    }

    function getStudentLastName(row, groupName, db) {
        const studentID = getStudentIDFromRow(row);
        if (studentID && db.groups) {
            // 1. Try exact group match first
            if (groupName && db.groups[groupName] && Array.isArray(db.groups[groupName].students)) {
                const found = db.groups[groupName].students.find(s => s.studentID === studentID);
                if (found && found.last) return found.last;
            }
            // 2. Fallback: search all groups in DB by studentID
            for (const g of Object.keys(db.groups)) {
                const students = db.groups[g]?.students || [];
                const found = students.find(s => s.studentID === studentID);
                if (found && found.last) return found.last;
            }
        }

        // 3. Fallback if student isn't in DB yet: take the last word of the displayed name
        const nameEl = row.querySelector(".subtitle-2.font-weight-bold.text--primary");
        if (nameEl) {
            const nameParts = normalize(nameEl.textContent).split(/\s+/);
            return nameParts.length > 1 ? nameParts[nameParts.length - 1] : nameParts[0];
        }
        return "";
    }

    function getStudentDate(row) {
        const dateEl = row.querySelector(".text--secondary");
        return dateEl ? normalize(dateEl.textContent) : "";
    }

    function isTargetPage() {
        const header = findElevHeader();
        const absenceSwitch = document.querySelector("tbody tr td input[data-test-id='absence-switch-null'], tbody tr td input[aria-label='Frånvaro?']");
        const nameCell = document.querySelector("tbody tr .subtitle-2.font-weight-bold.text--primary");
        return Boolean(header && absenceSwitch && nameCell);
    }

    function findElevHeader() {
        const headers = document.querySelectorAll("th[role='columnheader'].sortable");
        for (const th of headers) {
            const span = th.querySelector("span");
            if (span && normalize(span.textContent) === "Elev") {
                return th;
            }
        }
        return null;
    }

    function updateHeaderVisuals(th, state) {
        const icon = th.querySelector(".v-data-table-header__icon");
        th.classList.remove("active", "asc", "desc");

        if (state === 1) {
            // Last name ascending
            th.classList.add("active", "asc");
            th.setAttribute("aria-sort", "ascending");
            th.setAttribute("aria-label", "Elev (efternamn): Sorterat stigande. Aktivera för sortering fallande.");
            if (icon) icon.textContent = "arrow_upward";
        } else if (state === 2) {
            // Last name descending
            th.classList.add("active", "desc");
            th.setAttribute("aria-sort", "descending");
            th.setAttribute("aria-label", "Elev (efternamn): Sorterat fallande. Aktivera för sortering efter datum.");
            if (icon) icon.textContent = "arrow_downward";
        } else if (state === 3) {
            // Date ascending
            th.classList.add("active", "asc");
            th.setAttribute("aria-sort", "ascending");
            th.setAttribute("aria-label", "Elev (datum): Sorterat stigande. Aktivera för sortering efter efternamn.");
            if (icon) icon.textContent = "arrow_upward";
        }
    }

    function sortTable(th, state) {
        const table = th.closest("table");
        const tbody = table ? table.querySelector("tbody") : document.querySelector("tbody");
        if (!tbody) return;

        const rows = Array.from(tbody.querySelectorAll("tr"));
        if (!rows.length) return;

        const db = loadDB();
        const groupName = getCurrentGroupTitle();

        rows.sort((rowA, rowB) => {
            if (state === 1 || state === 2) {
                const lastA = getStudentLastName(rowA, groupName, db);
                const lastB = getStudentLastName(rowB, groupName, db);
                const cmp = lastA.localeCompare(lastB, "sv");
                return state === 1 ? cmp : -cmp;
            } else if (state === 3) {
                const dateA = getStudentDate(rowA);
                const dateB = getStudentDate(rowB);
                return dateA.localeCompare(dateB, "sv");
            }
            return 0;
        });

        rows.forEach(row => tbody.appendChild(row));
        updateHeaderVisuals(th, state);
    }

    function closeAllMenus() {
        document.querySelectorAll(".tm-sort-settings-menu").forEach(m => m.remove());
    }

    function createSettingsButton(th) {
        if (th.querySelector(".tm-sort-settings-btn")) return;

        // Ensure header can anchor the popup menu
        if (getComputedStyle(th).position === "static") {
            th.style.position = "relative";
        }

        const btn = document.createElement("span");
        btn.className = "tm-sort-settings-btn";
        btn.textContent = "⚙️";
        btn.title = "Sorteringsinställningar";
        Object.assign(btn.style, {
            cursor: "pointer",
            marginLeft: "6px",
            fontSize: "14px",
            userSelect: "none",
            display: "inline-block",
            verticalAlign: "middle"
        });

        btn.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();

            const existing = th.querySelector(".tm-sort-settings-menu");
            if (existing) {
                existing.remove();
                return;
            }

            closeAllMenus();

            const menu = document.createElement("div");
            menu.className = "tm-sort-settings-menu";
            Object.assign(menu.style, {
                position: "absolute",
                top: "5px",
                left: "85px",
                zIndex: "9999",
                background: "#fff",
                border: "1px solid #ccc",
                borderRadius: "4px",
                padding: "8px 12px",
                boxShadow: "0 2px 8px rgba(0,0,0,0.18)",
                whiteSpace: "nowrap",
                fontWeight: "normal",
                fontSize: "13px",
                color: "#333"
            });

            menu.addEventListener("click", (ev) => ev.stopPropagation());

            const label = document.createElement("label");
            Object.assign(label.style, {
                display: "flex",
                alignItems: "center",
                gap: "6px",
                cursor: "pointer",
                margin: "0"
            });

            const checkbox = document.createElement("input");
            checkbox.type = "checkbox";
            checkbox.checked = getSortByLastName();
            checkbox.style.cursor = "pointer";

            checkbox.addEventListener("change", () => {
                setSortByLastName(checkbox.checked);
                currentSortState = 0;
            });

            const text = document.createTextNode("Sortera på efternamn");
            label.appendChild(checkbox);
            label.appendChild(text);
            menu.appendChild(label);

            th.appendChild(menu);
        });

        th.appendChild(btn);
    }

    function attachHeaderInterceptor(th) {
        if (th.getAttribute("data-tm-sort-hooked") === "true") return;
        th.setAttribute("data-tm-sort-hooked", "true");

        th.addEventListener("click", (e) => {
            // Ignore clicks inside our settings button or menu
            if (e.target.closest(".tm-sort-settings-btn") || e.target.closest(".tm-sort-settings-menu")) {
                return;
            }

            if (!getSortByLastName()) {
                currentSortState = 0;
                return; // Let Vuetify sort normally by first name
            }

            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();

            // Cycle: 1 (Last name asc) -> 2 (Last name desc) -> 3 (Date asc) -> 1
            currentSortState = (currentSortState % 3) + 1;
            sortTable(th, currentSortState);
        }, true); // Capture phase to intercept before Vuetify's handler
    }

    document.addEventListener("click", (e) => {
        if (!e.target.closest(".tm-sort-settings-btn") && !e.target.closest(".tm-sort-settings-menu")) {
            closeAllMenus();
        }
    });

    function run() {
        if (!isTargetPage()) return;

        const th = findElevHeader();
        if (!th) return;

        createSettingsButton(th);
        attachHeaderInterceptor(th);
    }

    new MutationObserver(run).observe(document.body, { childList: true, subtree: true });
    window.addEventListener("load", run);
})();
