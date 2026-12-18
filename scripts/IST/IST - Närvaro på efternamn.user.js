// ==UserScript==
// @name         IST - Närvaro på efternamn
// @description  Låter dig sortera elever i närvarorapporteringen efter efternamn. Smyger även in ett mellanslag efter "av" i "7 av31 elever"
// @version      1.2.1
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
    const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

    let lastAutoSortedKey = "";

    function loadDB() {
        try {
            return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{"groups":{}}');
        } catch (e) {
            return { groups: {} };
        }
    }

    function saveDB(db) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    }

    function pruneOldDBEntries() {
        const db = loadDB();
        if (!db.groups || typeof db.groups !== "object") return;

        const now = Date.now();
        let changed = false;

        for (const groupName of Object.keys(db.groups)) {
            const group = db.groups[groupName];
            if (!group || typeof group !== "object") continue;

            if (!group.lastSeen) {
                group.lastSeen = now;
                changed = true;
            } else if (now - group.lastSeen > ONE_YEAR_MS) {
                delete db.groups[groupName];
                changed = true;
            }
        }

        if (changed) saveDB(db);
    }

    function touchGroupLastSeen(groupName) {
        if (!groupName) return;
        const db = loadDB();
        if (db.groups && db.groups[groupName]) {
            db.groups[groupName].lastSeen = Date.now();
            saveDB(db);
        }
    }

    function normalize(t) {
        return (t || "").trim();
    }

    // --- Scraping logic from base script (makes this script standalone) ---
    function findColumnIndexes(wrapper) {
        const headers = wrapper.querySelectorAll("thead th");
        let first = null, last = null;
        headers.forEach((th, i) => {
            const txt = normalize(th.textContent).toLowerCase();
            if (txt.includes("förnamn")) first = i;
            if (txt.includes("efternamn")) last = i;
        });
        return { first, last };
    }

    function scrapeMinaElever() {
        const wrapper = document.querySelector(".v-data-table__wrapper");
        if (!wrapper) return;

        const groupEl = document.querySelector(".v-select__selection");
        if (!groupEl) return;

        const group = normalize(groupEl.textContent);
        if (group === "Alla elever" || group === "Alla grupper") return;

        const { first, last } = findColumnIndexes(wrapper);
        if (first === null || last === null) return;

        const db = loadDB();
        if (!db.groups[group]) db.groups[group] = { students: [], lastSeen: Date.now() };
        let changed = false;

        wrapper.querySelectorAll("tbody tr").forEach(row => {
            const tds = row.querySelectorAll("td");
            if (!tds.length) return;

            const a = row.querySelector("a[href*='/students/']");
            if (!a) return;

            const href = a.getAttribute("href");
            const parts = href.split("/students/");
            if (parts.length !== 2) return;

            const shellID = parts[0].split("/").pop();
            const studentID = parts[1].split("/").pop();

            const firstName = normalize(tds[first].textContent);
            const lastName = normalize(tds[last].textContent);

            if (!db.groups[group].students.find(s => s.studentID === studentID)) {
                db.groups[group].students.push({ first: firstName, last: lastName, shellID, studentID });
                changed = true;
            }
        });

        db.groups[group].lastSeen = Date.now();
        if (changed) {
            db.groups[group].students.sort((a, b) => a.first.localeCompare(b.first, "sv"));
        }
        saveDB(db);
    }
    // ----------------------------------------------------------------------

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

    function findMatchingGroupName() {
    const groupEl = document.querySelector(".text-subtitle-1.font-weight-bold.d-flex.flex-wrap .pr-2");
    if (!groupEl) return null;

    const text = normalize(groupEl.textContent);
    const db = loadDB();
    const savedGroups = db.groups ? Object.keys(db.groups) : [];

    // 1. Exact match on full text
    if (savedGroups.includes(text)) return text;

    // 2. Try every comma-separated suffix from last comma to first
    // (Handles "Long_name, middle, Group_title" as well as group names that contain a comma)
    const parts = text.split(",");
    for (let i = parts.length - 1; i >= 1; i--) {
        const candidate = normalize(parts.slice(i).join(","));
        if (savedGroups.includes(candidate)) return candidate;
    }

    // 3. Fallback if not found in DB: return text after the last comma
    if (parts.length > 1) {
        return normalize(parts[parts.length - 1]);
    }
    return text;
}

function getCurrentGroupTitle() {
    return findMatchingGroupName();
}

function doesGroupExistInDB(groupName) {
    if (!groupName) return false;
    const db = loadDB();
    return Boolean(db.groups && db.groups[groupName]);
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

    function fixAbsenceCountTypo() {
        const spans = document.querySelectorAll(".v-toolbar__title.text-subtitle-1.text--primary span");
        spans.forEach(span => {
            const text = span.textContent;
            if (text && /\bav(\d+)/.test(text)) {
                span.textContent = text.replace(/\bav(\d+)/, "av $1");
            }
        });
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

    function createOrUpdateSettingsButton(th) {
        const groupName = getCurrentGroupTitle();
        const groupExists = doesGroupExistInDB(groupName);
        const stateTag = groupExists ? "ok" : "missing";

        let btn = th.querySelector(".tm-sort-settings-btn");
        if (btn && btn.getAttribute("data-tm-group-state") === stateTag) {
            return;
        }
        if (btn) {
            btn.remove();
            closeAllMenus();
        }

        if (getComputedStyle(th).position === "static") {
            th.style.position = "relative";
        }

        btn = document.createElement("span");
        btn.className = "tm-sort-settings-btn";
        btn.setAttribute("data-tm-group-state", stateTag);

        if (groupExists) {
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
        } else {
            btn.textContent = "⚠️ grupp saknas";
            btn.title = "Gruppen saknas i databasen";
            Object.assign(btn.style, {
                cursor: "pointer",
                marginLeft: "6px",
                fontSize: "12px",
                fontWeight: "normal",
                color: "#b45309",
                userSelect: "none",
                display: "inline-block",
                verticalAlign: "middle",
                whiteSpace: "nowrap"
            });
        }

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
                whiteSpace: groupExists ? "nowrap" : "normal",
                maxWidth: groupExists ? "none" : "260px",
                fontWeight: "normal",
                fontSize: "13px",
                color: "#333"
            });

            menu.addEventListener("click", (ev) => ev.stopPropagation());

            if (groupExists) {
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
            } else {
                const msg = document.createElement("div");
                msg.textContent = "För att kunna sortera på efternamn måste man först titta på elevlistan i Mina Elever.";
                menu.appendChild(msg);
            }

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
        // Scrape student database when viewing "Mina elever"
        const title = document.querySelector(".v-toolbar__title");
        if (title && normalize(title.textContent) === "Mina elever") {
            scrapeMinaElever();
        }

        fixAbsenceCountTypo();

        if (!isTargetPage()) {
            lastAutoSortedKey = "";
            return;
        }

        const th = findElevHeader();
        if (!th) return;

        createOrUpdateSettingsButton(th);
        attachHeaderInterceptor(th);

        const groupName = getCurrentGroupTitle();
        const currentKey = `${location.pathname}|${groupName || ""}`;
        if (currentKey !== lastAutoSortedKey) {
            lastAutoSortedKey = currentKey;
            touchGroupLastSeen(groupName);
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

    pruneOldDBEntries();
    new MutationObserver(run).observe(document.body, { childList: true, subtree: true });
    window.addEventListener("load", run);
})();
