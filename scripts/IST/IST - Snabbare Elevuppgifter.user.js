// ==UserScript==
// @name         IST - Snabbare "Elevuppgifter"
// @description  Låter dig navigera bland "Elevuppgifter" lite snabbare, t.ex. i närvaro, studieplan, etc. genom en lista eller med piltangenter.
// @version      1.0.0
// @author       CVHRBK med hjälp av ChatGPT och Gemini
// @namespace    https://cvhrbk.github.io/script.html
// @match        https://*.ist.com/teacher/shell/*
// @icon         https://raw.githubusercontent.com/CVHRBK/cvhrbk.github.io/refs/heads/main/bilder/scripts/icons/IST.png
// @grant        none
// @updateURL    https://github.com/CVHRBK/cvhrbk.github.io/raw/refs/heads/main/scripts/IST/IST%20-%20Snabbare%20elevuppgifter.user.js
// @downloadURL  https://github.com/CVHRBK/cvhrbk.github.io/raw/refs/heads/main/scripts/IST/IST%20-%20Snabbare%20elevuppgifter.user.js
// ==/UserScript==

(function() {
    'use strict';

    const STORAGE_KEY = "tm_student_db_v7";
    const STUDENT_KEY = "tm_selected_student";
    const GROUP_KEY = "tm_selected_group";
    const GROUP_EXPLICIT_KEY = "tm_group_user_selected";
    const SCHOOL_YEAR_KEY = "tm_db_school_year";

    function loadDB() { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{"groups":{}}'); }
    function saveDB(db) { localStorage.setItem(STORAGE_KEY, JSON.stringify(db)); }
    function clearDB() {
        const db = loadDB();
        db.groups = {};
        saveDB(db);
        localStorage.removeItem(GROUP_KEY);
        localStorage.removeItem(GROUP_EXPLICIT_KEY);
        localStorage.removeItem(STUDENT_KEY);
    }

    function getCurrentSchoolYear() {
        const now = new Date();
        const year = now.getFullYear();
        const month = now.getMonth(); // 0 = Jan, ..., 7 = Aug
        return month >= 7 ? year : year - 1;
    }

    function resetDBIfNewSchoolYear() {
        const currentSchoolYear = String(getCurrentSchoolYear());
        const savedSchoolYear = localStorage.getItem(SCHOOL_YEAR_KEY);

        if (savedSchoolYear !== currentSchoolYear) {
            clearDB();
            localStorage.setItem(SCHOOL_YEAR_KEY, currentSchoolYear);
        }
    }

    function normalize(t) { return (t || "").trim(); }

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

    function scrape() {
        const wrapper = document.querySelector(".v-data-table__wrapper");
        if (!wrapper) return;

        const groupEl = document.querySelector(".v-select__selection");
        if (!groupEl) return;

        const group = normalize(groupEl.textContent);
        if (group === "Alla elever" || group === "Alla grupper") return;

        const { first, last } = findColumnIndexes(wrapper);
        if (first === null || last === null) return;

        const db = loadDB();
        if (!db.groups[group]) db.groups[group] = { students: [] };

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
            }
        });

        db.groups[group].students.sort((a, b) => a.first.localeCompare(b.first, "sv"));
        saveDB(db);
    }

    function getCurrentShellID() {
        // Extracts the shell ID directly from: /teacher/shell/{shellID}/...
        const parts = location.pathname.split("/");
        const shellIndex = parts.indexOf("shell");
        if (shellIndex !== -1 && parts.length > shellIndex + 1) {
            return parts[shellIndex + 1];
        }
        return "";
    }

    function getStudentID() {
        const parts = location.pathname.split("/");
        return parts.length >= 7 ? parts[parts.length - 1] : localStorage.getItem(STUDENT_KEY) || "";
    }

    function getSubpage() {
        const tab = document.querySelector("a.v-tab--active");
        if (tab) {
            const parts = tab.getAttribute("href").split("/students/");
            if (parts[1]) return parts[1].split("/")[0];
        }
        const p = location.pathname.split("/");
        const studentsIndex = p.indexOf("students");
        if (studentsIndex !== -1 && p.length > studentsIndex + 1) {
            return p[studentsIndex + 1];
        }
        return "";
    }

    function navigateSmooth(targetStudentID) {
        const currentShellID = getCurrentShellID();
        const sub = getSubpage();

        if (!currentShellID || !targetStudentID) return;

        // Path structure: /teacher/shell/{shellID}/students/{subpage}/{studentID}
        const url = `/teacher/shell/${currentShellID}/students/${sub ? sub + '/' : ''}${targetStudentID}`;

        // Single clean trigger mechanism for Chrome SPA router compatibility
        const link = document.createElement("a");
        link.href = url;
        link.style.display = "none";
        document.body.appendChild(link);

        // Dispatch synthetic click event
        const clickEvent = new MouseEvent("click", {
            bubbles: true,
            cancelable: true,
            view: window
        });
        link.dispatchEvent(clickEvent);
        link.remove();
    }

    function createNameDropdown(nameEl) {
        const select = document.createElement("select");
        select.className = "tm-student-select";

        Object.assign(select.style, {
            border: "1px solid lightgrey",
            borderRadius: "4px",
            padding: "2px 6px",
            height: "28px",
            fontSize: "16px",
            appearance: "auto",
            WebkitAppearance: "auto",
            MozAppearance: "auto"
        });

        nameEl.replaceWith(select);
        return select;
    }

    function createGroupDropdown(groupP) {
        groupP.innerHTML = "";
        groupP.style.paddingTop = "6px";

        const select = document.createElement("select");
        select.className = "tm-group-select";

        Object.assign(select.style, {
            border: "1px solid lightgrey",
            borderRadius: "4px",
            padding: "2px 6px",
            height: "24px",
            fontSize: "14px",
            appearance: "auto",
            WebkitAppearance: "auto",
            MozAppearance: "auto"
        });

        groupP.appendChild(select);

        const clear = document.createElement("span");
        clear.textContent = "🔄";
        clear.style.cursor = "pointer";
        clear.style.marginLeft = "6px";
        clear.title = "Rensa allt och börja om från början.";

        clear.onclick = () => {
            clearDB();
            const shellID = getCurrentShellID();
            location.href = `/teacher/shell/${shellID}/students`;
        };

        groupP.appendChild(clear);
        return select;
    }

    function updateName(select, group, forceNeutral = false) {
        const db = loadDB();
        select.innerHTML = "";
        if (!db.groups[group]) return;

        const groups = Object.keys(db.groups);
        const hasMultipleGroups = groups.length > 1;

        if (hasMultipleGroups) {
            const neutral = document.createElement("option");
            neutral.value = "";
            neutral.textContent = "–";
            select.appendChild(neutral);
        }

        const current = getStudentID();
        let matched = false;

        db.groups[group].students.forEach(s => {
            const o = document.createElement("option");
            o.value = s.studentID;
            o.textContent = s.first + " " + s.last;

            if (!forceNeutral && s.studentID === current) {
                o.selected = true;
                matched = true;
            }

            select.appendChild(o);
        });

        if (hasMultipleGroups && (forceNeutral || !matched)) {
            select.selectedIndex = 0;
        }
    }

    function updateGroups(groupSelect, nameSelect) {
        const db = loadDB();
        groupSelect.innerHTML = "";

        const groups = Object.keys(db.groups);
        if (!groups.length) return;

        let storedGroup = localStorage.getItem(GROUP_KEY);
        const isUserSelected = localStorage.getItem(GROUP_EXPLICIT_KEY) === "true";
        const currentStudent = getStudentID();

        let selected = "";

        if (isUserSelected && storedGroup && groups.includes(storedGroup)) {
            selected = storedGroup;
        } else {
            const detectedGroup = groups.find(g =>
                db.groups[g].students.some(s => s.studentID === currentStudent)
            );
            if (detectedGroup) {
                selected = detectedGroup;
            } else if (storedGroup && groups.includes(storedGroup)) {
                selected = storedGroup;
            } else {
                selected = groups[0];
            }
        }

        groups.forEach(g => {
            const o = document.createElement("option");
            o.value = g;
            o.textContent = g;
            groupSelect.appendChild(o);
        });

        groupSelect.value = selected;
        localStorage.setItem(GROUP_KEY, selected);

        updateName(nameSelect, selected, false);

        groupSelect.onchange = () => {
            const newGroup = groupSelect.value;
            localStorage.setItem(GROUP_KEY, newGroup);
            localStorage.setItem(GROUP_EXPLICIT_KEY, "true");
            updateName(nameSelect, newGroup, true);
        };
    }

    function attachNavigation(select) {
        select.addEventListener("change", () => {
            const studentID = select.value;
            if (!studentID) return;

            const db = loadDB();
            const group = localStorage.getItem(GROUP_KEY);

            if (!db.groups[group]) return;

            const student = db.groups[group].students.find(s => s.studentID === studentID);
            if (!student) return;

            localStorage.setItem(STUDENT_KEY, studentID);
            navigateSmooth(studentID);
        });
    }

    document.addEventListener("keydown", (e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;

        const activeEl = document.activeElement;
        if (activeEl && (activeEl.tagName === "INPUT" || activeEl.tagName === "TEXTAREA" || activeEl.isContentEditable)) {
            return;
        }

        const nameSelect = document.querySelector("select.tm-student-select");
        if (!nameSelect) return;

        const dir = e.key === "ArrowRight" ? 1 : -1;
        let newIndex = nameSelect.selectedIndex + dir;

        newIndex = Math.min(Math.max(newIndex, 0), nameSelect.options.length - 1);

        if (nameSelect.options[newIndex] && nameSelect.options[newIndex].value === "") {
            newIndex += dir;
            newIndex = Math.min(Math.max(newIndex, 0), nameSelect.options.length - 1);
        }

        if (newIndex === nameSelect.selectedIndex || !nameSelect.options[newIndex].value) return;

        nameSelect.selectedIndex = newIndex;
        nameSelect.dispatchEvent(new Event("change"));

        e.preventDefault();
    });

    function handle() {
        const container = document.querySelector("div.ml-2");
        if (!container || container.getAttribute("data-tm-processed") === "true") return;

        const nameEl = container.querySelector(".subtitle-1");
        const groupP = container.querySelector(".body-2");

        if (!nameEl) return;

        container.setAttribute("data-tm-processed", "true");

        const nameSelect = createNameDropdown(nameEl);
        attachNavigation(nameSelect);

        if (groupP) {
            const groupSelect = createGroupDropdown(groupP);
            updateGroups(groupSelect, nameSelect);
        }
    }

    function run() {
        const title = document.querySelector(".v-toolbar__title");
        if (!title) return;

        const t = normalize(title.textContent);

        if (t === "Mina elever") scrape();
        if (t === "Elevuppgifter") handle();
    }

    resetDBIfNewSchoolYear();
    new MutationObserver(run).observe(document.body, { childList: true, subtree: true });
    window.addEventListener("load", run);

})();
