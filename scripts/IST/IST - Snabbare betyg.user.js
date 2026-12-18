// ==UserScript==
// @name         IST - Snabbare betyg
// @description  Skapar lite snabbare knappar för att halvera klickandet vid betygsättningen.
// @version      1.0.0
// @author       CVHRBK med hjälp av Gemini
// @namespace    https://cvhrbk.github.io/script.html
// @match        https://*.ist.com/teacher/shell/*
// @icon         https://raw.githubusercontent.com/CVHRBK/cvhrbk.github.io/refs/heads/main/bilder/scripts/icons/IST.png
// @grant        none
// @updateURL    https://github.com/CVHRBK/cvhrbk.github.io/raw/refs/heads/main/scripts/IST/IST%20-%20Snabbare%20betyg.user.js
// @updateURL    https://github.com/CVHRBK/cvhrbk.github.io/raw/refs/heads/main/scripts/IST/IST%20-%20Snabbare%20betyg.user.js
// ==/UserScript==

(function() {
    'use strict';

    const gradeColors = {
        'A': '#4CAF50', 'B': '#8BC34A', 'C': '#CDDC39',
        'D': '#FFEB3B', 'E': '#FFC107', 'F': '#FF9800', '-': '#F44336'
    };

    const MASTER_GRADES = ['A', 'B', 'C', 'D', 'E', 'F', '-'];

    let enhancedStyleElement = null;
    let lastIndicesKey = "";

    function getCssRules(indices) {
        let hideRules = '';
        let lockRules = '';

        if (indices.hide.length > 0) {
            const selectors = indices.hide.flatMap(idx => [
                `.v-data-table table thead tr th:nth-child(${idx})`,
                `.v-data-table table tbody tr td:nth-child(${idx})`
            ]).join(',\n            ');

            hideRules = `
            /* Hide target columns explicitly */
            ${selectors} {
                display: none !important;
            }
            `;
        }

        if (indices.lock.length > 0) {
            const selectors = indices.lock.flatMap(idx => [
                `.v-data-table table thead tr th:nth-child(${idx})`,
                `.v-data-table table tbody tr td:nth-child(${idx})`
            ]).join(',\n            ');

            lockRules = `
            /* Lock target name column width*/
            ${selectors} {
                width: 120px !important;
                min-width: 120px !important;
                max-width: 120px !important;
            }
            `;
        }

        return `
            /* Step 1: Permanently hide change logs and "Sparar..." tickers */
            .v-data-table tbody td .text-caption,
            .v-data-table tbody td .row.mx-0.mb-0 + * {
                display: none !important;
            }

            ${hideRules}
            ${lockRules}

            /* Step 4: RESPONSIVE PHANTOM COLUMN */
            .v-data-table table th:last-child,
            .v-data-table table td:last-child {
                width: 380px !important;
                min-width: 380px !important;
                padding-right: calc(65vw - 300px) !important;
                box-sizing: border-box !important;
            }

            /* Step 5: Convert the table cell layout into an aligned side-by-side flex block */
            .enhanced-cell-wrapper {
                display: inline-flex !important;
                align-items: center !important;
                width: 360px !important;
                gap: 10px !important;
                justify-content: flex-start !important;
                border-bottom: none !important;
            }

            /* Enforce fixed dimension specs on native select wrapper */
            .enhanced-cell-wrapper .v-input {
                max-width: 70px !important;
                min-width: 70px !important;
                margin-top: 0 !important;
                padding-top: 0 !important;
            }
        `;
    }

    function injectStyles(indices) {
        const key = JSON.stringify(indices);
        if (key === lastIndicesKey && enhancedStyleElement) return;

        lastIndicesKey = key;
        const rules = getCssRules(indices);

        if (!enhancedStyleElement) {
            enhancedStyleElement = document.createElement('style');
            enhancedStyleElement.id = 'ist-enhanced-gradebook-styles';
            document.head.appendChild(enhancedStyleElement);
        }
        enhancedStyleElement.textContent = rules;
    }

    function removeStyles() {
        if (enhancedStyleElement) {
            enhancedStyleElement.remove();
            enhancedStyleElement = null;
            lastIndicesKey = "";
        }
    }

    function processGradebook() {
        const confirmButton = Array.from(document.querySelectorAll('button.v-btn')).find(btn => {
            return btn.textContent.includes('Bekräfta betyg');
        });

        if (!confirmButton) {
            removeStyles();
            return;
        }

        const table = document.querySelector('.v-data-table table');
        const cells = document.querySelectorAll('.v-data-table tbody tr td:last-child');
        const headers = table ? Array.from(table.querySelectorAll('thead tr th')) : [];

        if (!table || cells.length === 0 || headers.length === 0) return;

        // --- Find Column Indices using safe Text & Aria-Label analysis ---
        const indices = { hide: [], lock: [] };
        headers.forEach((th, index) => {
            const text = th.textContent.trim().toLowerCase();
            const ariaLabel = (th.getAttribute('aria-label') || '').toLowerCase();
            const cssIndex = index + 1;

            const isFirstName = text.includes('förnamn') || ariaLabel.includes('förnamn');
            const isLastName = text.includes('efternamn') || ariaLabel.includes('efternamn');
            const isBirthday = text.includes('födelsedag') || ariaLabel.includes('födelsedag');
            const isClass = text.includes('klass') || ariaLabel.includes('klass');
            const isCourseOnly = (text.includes('kurs') && !text.includes('betyg')) ||
                                 (ariaLabel.includes('kurs') && !ariaLabel.includes('betyg'));

            if (isBirthday || isClass || isCourseOnly) {
                indices.hide.push(cssIndex);
            } else if (isFirstName || isLastName) {
                indices.lock.push(cssIndex);
            }
        });

        injectStyles(indices);

        // --- 1) Append Course Name to Subtitle Box ---
        const subtitleDiv = document.querySelector('.text-subtitle-1.font-weight-bold');
        const courseNameDiv = document.querySelector('.d-print-none.text-cursor');
        if (subtitleDiv && courseNameDiv && !subtitleDiv.dataset.enhanced) {
            const courseText = courseNameDiv.textContent.trim();
            if (courseText && !subtitleDiv.textContent.includes(courseText)) {
                subtitleDiv.textContent = `${subtitleDiv.textContent.trim()} - ${courseText}`;
                subtitleDiv.dataset.enhanced = "true";
            }
        }

        // --- 2) Update Last Header Label ---
        const lastHeader = table.querySelector('thead tr th:last-child span');
        if (lastHeader && lastHeader.textContent !== 'Betyg') {
            lastHeader.textContent = 'Betyg';
        }

        // --- 3) Cell-Anchored Loop ---
        cells.forEach((cell) => {
            const inputEl = cell.querySelector('.v-input:not(.v-input--checkbox)');
            if (!inputEl) return;

            if (!cell.classList.contains('enhanced-cell-wrapper')) {
                cell.classList.add('enhanced-cell-wrapper');
            }

            // Real-time Selected Grade Evaluator
            const hiddenInput = cell.querySelector('input[type="hidden"]');
            const selectionDiv = cell.querySelector('.v-select__selection--comma');
            let currentGrade = "";

            if (selectionDiv) {
                currentGrade = selectionDiv.textContent.trim();
            } else if (hiddenInput && hiddenInput.value) {
                currentGrade = hiddenInput.value.trim();
            }

            // --- STRICT OPTION INTERSECTION ---
            let allowedGrades = MASTER_GRADES;
            const vueInstance = inputEl.__vue__;

            if (vueInstance && Array.isArray(vueInstance.items) && vueInstance.items.length > 0) {
                const structuralItems = vueInstance.items
                    .map(item => {
                        return (typeof item === 'object' && item !== null) ? (item.text || item.value) : item;
                    })
                    .map(g => g ? g.toString().trim() : '');

                allowedGrades = MASTER_GRADES.filter(grade => structuralItems.includes(grade));
            }

            let btnGroup = cell.querySelector('.custom-grade-btn-group');

            // Rebuild if layout options or filtering parameters don't match the row's required list
            if (btnGroup) {
                const currentButtons = Array.from(btnGroup.querySelectorAll('.grade-action-btn')).map(b => b.dataset.gradeValue);
                if (JSON.stringify(currentButtons) !== JSON.stringify(allowedGrades)) {
                    btnGroup.remove();
                    btnGroup = null;
                }
            }

            if (!btnGroup) {
                btnGroup = document.createElement('div');
                btnGroup.className = 'custom-grade-btn-group';
                btnGroup.style.cssText = `
                    display: inline-flex !important;
                    border-radius: 4px !important;
                    overflow: hidden !important;
                    border: 1px solid #ccc !important;
                    width: 260px !important;
                    min-width: 260px !important;
                    height: 32px !important;
                `;

                allowedGrades.forEach(grade => {
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.textContent = grade;
                    btn.className = 'grade-action-btn';
                    btn.dataset.gradeValue = grade;
                    btn.style.cssText = `
                        border: none !important;
                        flex: 1 !important;
                        font-weight: bold !important;
                        cursor: pointer !important;
                        transition: all 0.15s ease !important;
                        outline: none !important;
                        background-color: #ffffff !important;
                        padding: 0 !important;
                        line-height: 32px !important;
                    `;

                    btn.onmouseenter = () => {
                        if (btn.style.backgroundColor === 'rgb(255, 255, 255)' || btn.style.backgroundColor === '#ffffff') {
                            btn.style.backgroundColor = '#f0f0f0';
                        }
                    };
                    btn.onmouseleave = () => {
                        if (btn.style.backgroundColor === 'rgb(240, 240, 240)') {
                            btn.style.backgroundColor = '#ffffff';
                        }
                    };

                    btn.onclick = (e) => {
                        e.preventDefault();
                        e.stopPropagation();

                        const targetCell = btn.closest('td');

                        // --- MULTI-CLICK PREVENTER ---
                        // Evaluate current state right at the millisecond of click
                        let freshCurrentGrade = "";
                        const liveSelection = targetCell ? targetCell.querySelector('.v-select__selection--comma') : null;
                        const liveHidden = targetCell ? targetCell.querySelector('input[type="hidden"]') : null;

                        if (liveSelection) freshCurrentGrade = liveSelection.textContent.trim();
                        else if (liveHidden && liveHidden.value) freshCurrentGrade = liveHidden.value.trim();

                        // If the button clicked is already the active grade, drop the execution right here
                        if (freshCurrentGrade === grade) {
                            return;
                        }

                        const targetInputZone = targetCell ? targetCell.querySelector('.v-input:not(.v-input--checkbox)') : null;
                        if (!targetInputZone) return;

                        const targetVue = targetInputZone.__vue__;
                        if (targetVue) {
                            const rawItems = targetVue.items || [];
                            const matchedItem = rawItems.find(item => {
                                const val = (typeof item === 'object' && item !== null) ? (item.value || item.text) : item;
                                return val && val.toString().trim() === grade;
                            }) || grade;

                            if (typeof targetVue.selectItem === 'function') {
                                targetVue.selectItem(matchedItem);
                            } else if (typeof targetVue.setValue === 'function') {
                                targetVue.setValue(grade);
                            } else {
                                targetVue.internalValue = grade;
                            }

                            if (typeof targetVue.onChange === 'function') {
                                targetVue.onChange(grade);
                            }

                            const inputNative = targetInputZone.querySelector('input');
                            if (inputNative) {
                                inputNative.value = grade;
                                inputNative.dispatchEvent(new Event('change', { bubbles: true }));
                                inputNative.dispatchEvent(new Event('input', { bubbles: true }));
                            }
                        }
                    };

                    btnGroup.appendChild(btn);
                });

                cell.insertBefore(btnGroup, cell.firstChild);
            }

            // --- Dynamic Coloring Engine ---
            const firstAllowedGrade = allowedGrades[0];
            const actionButtons = btnGroup.querySelectorAll('.grade-action-btn');

            actionButtons.forEach(btn => {
                const btnGrade = btn.dataset.gradeValue;
                const targetActiveColor = (btnGrade === firstAllowedGrade) ? '#4CAF50' : (gradeColors[btnGrade] || '#4CAF50');

                if (currentGrade !== "" && btnGrade === currentGrade) {
                    btn.style.backgroundColor = targetActiveColor;
                    btn.style.setProperty('background-color', targetActiveColor, 'important');
                    btn.style.color = '#ffffff';
                } else {
                    btn.style.backgroundColor = '#ffffff';
                    btn.style.setProperty('background-color', '#ffffff', 'important');
                    btn.style.color = targetActiveColor;
                }
            });
        });
    }

    let timeoutId = null;
    const observer = new MutationObserver(() => {
        clearTimeout(timeoutId);
        timeoutId = setTimeout(processGradebook, 30);
    });
    observer.observe(document.body, { childList: true, subtree: true });

    setInterval(processGradebook, 300);

    window.addEventListener('popstate', () => setTimeout(processGradebook, 100));
    window.addEventListener('click', () => setTimeout(processGradebook, 50));

    processGradebook();
})();
