// ==UserScript==
// @name         IST - Närvaro på efternamn
// @description  Låter dig sortera elevlistan efter efternamn med hjälp av databasen från "IST - Snabbare Elevuppgifter".
// @version      1.1.0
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
    const SORT_STATE_KEY = "tm_sort_state";

    let lastAutoSortedKey = "";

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

    function getSavedSortState() {
        const val = parseInt(localStorage.getItem(SORT_STATE_KEY) || "1", 10);
        return [1, 2, 3].includes(val) ? val : 1;
    }

    function setSavedSortState(state) {
        localStorage.setItem(SORT_STATE_KEY, String(state));
    }

    function getCurrentGroupTitle() {
        const groupEl = document.querySelector(".text-subtitle-1.font-weight-bold.d-flex.flex-wrap .pr-2");
        if (!groupEl) return null;

        const text = normalize(groupEl.textContent);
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

    function getStudentFromDB(row, groupName, db) {
        const studentID = getStudentIDFromRow(row);
        if (studentID && db.groups) {
            if (groupName && db.groups[groupName] && Array.isArray(db.groups[groupName].students)) {
                const found = db.groups[groupName].students.find(s => s.studentID === studentID);
                if (found) return found;
            }
            for (const g of Object.keys(db.groups)) {
                const students = db.groups[g]?.students || [];
                const found = students.find(s => s.studentID === studentID);
                if (found) return found;
            }
        }
        return null;
    }

    function getStudentFirstName(row, groupName, db) {
        const found = getStudentFromDB(row, groupName, db);
        if (found && found.first) return found.first;

        const nameEl = row.querySelector(".subtitle-2.font-weight-bold.text--primary");
        return nameEl ? normalize(nameEl.textContent) : "";
    }

    function getStudentLastName(row, groupName, db) {
        const found = getStudentFromDB(row, groupName, db);
        if (found && found.last) return found.last;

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

    function updateHeaderVisuals(th, state, byLastName) {
        const icon = th.querySelector(".v-data-table-header__icon");
        th.classList.remove("active", "asc", "desc");
        const modeLabel = byLastName ? "efternamn" : "förnamn";

        if (state === 1) {
            th.classList.add("active", "asc");
            th.setAttribute("aria-sort", "ascending");
            th.setAttribute("aria-label", `Elev (${modeLabel}): Sorterat stigande. Aktivera för sortering fallande.`);
            if (icon) icon.textContent = "arrow_upward";
        } else if (state === 2) {
            th.classList.add("active", "desc");
            th.setAttribute("aria-sort", "descending");
            th.setAttribute("aria-label", `Elev (${modeLabel}): Sorterat fallande. Aktivera för sortering efter datum.`);
            if (icon) icon.textContent = "arrow_downward";
        } else if (state === 3) {
            th.classList.add("active", "asc");
            th.setAttribute("aria-sort", "ascending");
            th.setAttribute("aria-label", `Elev (datum): Sorterat stigande. Aktivera för sortering efter ${modeLabel}.`);
            if (icon) icon.textContent = "arrow_upward";
        }
    }

    function sortTable(th, state, byLastName = getSortByLastName()) {
        const table = th.closest("table");
        const tbody = table ? table.querySelector("tbody") : document.querySelector("tbody");
        if (!tbody) return;

        const rows = Array.from(tbody.querySelectorAll("tr"));
        if (!rows.length) return;

        const db = loadDB();
        const groupName = getCurrentGroupTitle();

        rows.sort((rowA, rowB) => {
            if (state === 1 || state === 2) {
                const nameA = byLastName
                    ? getStudentLastName(rowA, groupName, db)
                    : getStudentFirstName(rowA, groupName, db);
                const nameB = byLastName
                    ? getStudentLastName(rowB, groupName, db)
                    : getStudentFirstName(rowB, groupName, db);
                const cmp = nameA.localeCompare(nameB, "sv");
                return state === 1 ? cmp : -cmp;
            } else if (state === 3) {
                const dateA = getStudentDate(rowA);
                const dateB = getStudentDate(rowB);
                return dateA.localeCompare(dateB, "sv");
            }
            return 0;
        });

        rows.forEach(row => tbody.appendChild(row));
        updateHeaderVisuals(th, state, byLastName);
    }

    function applySavedSort(th) {
        const savedState = getSavedSortState();
        sortTable(th, savedState, getSortByLastName());
    }

    function closeAllMenus() {
        document.querySelectorAll(".tm-sort-settings-menu").forEach(m => m.remove());
    }

    function createSettingsButton(th) {
        if (th.querySelector(".tm-sort-settings-btn")) return;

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
            fontSize: "18px",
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
                sortTable(th, getSavedSortState(), checkbox.checked);
                lastAutoSortedKey = `${location.pathname}|${getCurrentGroupTitle() || ""}`;
            });

            const text = document.createTextNode("Sortera efter efternamn");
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
            if (e.target.closest(".tm-sort-settings-btn") || e.target.closest(".tm-sort-settings-menu")) {
                return;
            }

            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();

            const nextState = (getSavedSortState() % 3) + 1;
            setSavedSortState(nextState);
            sortTable(th, nextState, getSortByLastName());
        }, true);
    }

    document.addEventListener("click", (e) => {
        if (!e.target.closest(".tm-sort-settings-btn") && !e.target.closest(".tm-sort-settings-menu")) {
            closeAllMenus();
        }
    });

    function run() {
        if (!isTargetPage()) {
            lastAutoSortedKey = "";
            return;
        }

        const th = findElevHeader();
        if (!th) return;

        createSettingsButton(th);
        attachHeaderInterceptor(th);

        const currentKey = `${location.pathname}|${getCurrentGroupTitle() || ""}`;
        if (currentKey !== lastAutoSortedKey) {
            lastAutoSortedKey = currentKey;
            applySavedSort(th);
            // Re-apply shortly after in case Vuetify finishes rendering/re-sorting the table
            setTimeout(() => {
                const currentTh = findElevHeader();
                if (currentTh && isTargetPage()) applySavedSort(currentTh);
            }, 150);
            setTimeout(() => {
                const currentTh = findElevHeader();
                if (currentTh && isTargetPage()) applySavedSort(currentTh);
            }, 500);
        }
    }

    new MutationObserver(run).observe(document.body, { childList: true, subtree: true });
    window.addEventListener("load", run);
})();
