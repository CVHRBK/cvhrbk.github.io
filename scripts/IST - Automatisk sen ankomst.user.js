// ==UserScript==
// @name         IST - Automatisk sen ankomst
// @description  Ställer automatiskt in +15 min på "Sen ankomst/Ogiltig", eller valfri tid eller aktuell tid via inställningar (⚙️).
// @version      1.0.1
// @author       CVHRBK med hjälp av Gemini
// @namespace    https://github.com/CVHRBK/cvhrbk.github.io/
// @match        https://*.ist.com/teacher/shell/*
// @icon         https://raw.githubusercontent.com/CVHRBK/cvhrbk.github.io/refs/heads/main/bilder/scripts/IST.png
// @grant        none
// @updateURL    https://github.com/CVHRBK/cvhrbk.github.io/raw/refs/heads/main/scripts/IST%20-%20Automatisk%20sen%20ankomst.user.js
// @downloadURL  https://github.com/CVHRBK/cvhrbk.github.io/raw/refs/heads/main/scripts/IST%20-%20Automatisk%20sen%20ankomst.user.js
// ==/UserScript==

(function () {
    'use strict';

    const STORAGE_KEY_MODE = 'ist_absence_mode';
    const STORAGE_KEY_MINS = 'ist_absence_minutes';

    const lockedRows = new WeakSet();
    let initialLoadComplete = false;
    let isInitialized = false;

    function getSettings() {
        return {
            mode: localStorage.getItem(STORAGE_KEY_MODE) || 'fixed',
            minutes: parseInt(localStorage.getItem(STORAGE_KEY_MINS) || '15', 10)
        };
    }

    function saveSettings(mode, minutes) {
        localStorage.setItem(STORAGE_KEY_MODE, mode);
        localStorage.setItem(STORAGE_KEY_MINS, minutes.toString());
    }

    function fixTextSpacing() {
        const spanElements = document.querySelectorAll('.v-snack__content span, .v-toolbar__title span');
        spanElements.forEach(span => {
            if (span.textContent && /av\d+/.test(span.textContent)) {
                span.textContent = span.textContent.replace(/av(\d+)/g, 'av $1');
            }
        });
    }

    function addMinutesToTime(timeStr, minsToAdd) {
        if (!timeStr) return null;
        const digits = timeStr.replace(/\D/g, '');
        if (digits.length !== 4) return null;

        let hours = parseInt(digits.slice(0, 2), 10);
        let minutes = parseInt(digits.slice(2, 4), 10);

        minutes += minsToAdd;
        hours += Math.floor(minutes / 60);
        minutes = minutes % 60;
        hours = hours % 24;

        const formattedHours = String(hours).padStart(2, '0');
        const formattedMinutes = String(minutes).padStart(2, '0');

        return {
            raw: `${formattedHours}${formattedMinutes}`,
            formatted: `${formattedHours}:${formattedMinutes}`
        };
    }

    function getCurrentClampedTime(minTimeStr, maxTimeStr) {
        const now = new Date();
        let currentTotalMins = now.getHours() * 60 + now.getMinutes();

        if (minTimeStr) {
            const digits = minTimeStr.replace(/\D/g, '');
            if (digits.length === 4) {
                const minH = parseInt(digits.slice(0, 2), 10);
                const minM = parseInt(digits.slice(2, 4), 10);
                const minTotalMins = minH * 60 + minM + 1;
                if (currentTotalMins < minTotalMins) {
                    currentTotalMins = minTotalMins;
                }
            }
        }

        if (maxTimeStr) {
            const digits = maxTimeStr.replace(/\D/g, '');
            if (digits.length === 4) {
                const maxH = parseInt(digits.slice(0, 2), 10);
                const maxM = parseInt(digits.slice(2, 4), 10);
                const maxTotalMins = maxH * 60 + maxM;
                if (currentTotalMins > maxTotalMins) {
                    currentTotalMins = maxTotalMins;
                }
            }
        }

        const hours = Math.floor(currentTotalMins / 60) % 24;
        const minutes = currentTotalMins % 60;

        const formattedHours = String(hours).padStart(2, '0');
        const formattedMinutes = String(minutes).padStart(2, '0');

        return {
            raw: `${formattedHours}${formattedMinutes}`,
            formatted: `${formattedHours}:${formattedMinutes}`
        };
    }

    function getLessonTimeRange() {
        const timeHeaderEl = document.querySelector('.align-self-start.font-weight-medium');
        if (!timeHeaderEl) return { start: null, end: null };

        const text = timeHeaderEl.textContent.trim();
        const match = text.match(/(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})/);

        return {
            start: match ? match[1] : null,
            end: match ? match[2] : null
        };
    }

    function updateInputValue(inputEl, newTimeObj) {
        if (!inputEl) return;

        const nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        nativeInputValueSetter.call(inputEl, newTimeObj ? newTimeObj.formatted : '');

        if (newTimeObj) {
            inputEl.setAttribute('data-mask-raw-value', newTimeObj.raw);
            inputEl.dataset.istAutoSetTime = newTimeObj.formatted;
        } else {
            inputEl.removeAttribute('data-mask-raw-value');
            delete inputEl.dataset.istAutoSetTime;
        }

        ['input', 'change', 'blur'].forEach(eventType => {
            inputEl.dispatchEvent(new Event(eventType, { bubbles: true }));
        });
    }

    function checkAndApplyTime() {
        const rows = document.querySelectorAll('tr');

        rows.forEach(row => {
            const selectionText = row.querySelector('.v-select__selection');
            const startTimeInput = row.querySelector('input[data-test-id^="absence-start-time"]');
            const endTimeInput = row.querySelector('input[data-test-id^="absence-end-time"]');

            if (!startTimeInput || !endTimeInput) return;

            const text = selectionText ? selectionText.textContent.trim() : '';
            const isLateArrival = text.includes('Sen ankomst/Ogiltig');

            if (isLateArrival) {
                if (!initialLoadComplete) {
                    lockedRows.add(row);
                    return;
                }

                if (lockedRows.has(row)) return;

                if (endTimeInput.dataset.istAutoSetTime && endTimeInput.value === endTimeInput.dataset.istAutoSetTime) {
                    lockedRows.add(row);
                    return;
                }

                lockedRows.add(row);

                const settings = getSettings();
                let newTime = null;

                if (settings.mode === 'current') {
                    const lessonTimes = getLessonTimeRange();
                    newTime = getCurrentClampedTime(lessonTimes.start, lessonTimes.end);
                } else {
                    const startTimeValue = startTimeInput.value.replace(/\D/g, '') || startTimeInput.getAttribute('data-mask-raw-value');
                    newTime = addMinutesToTime(startTimeValue, settings.minutes);
                }

                if (newTime) {
                    updateInputValue(endTimeInput, newTime);
                }
            } else {
                if (lockedRows.has(row)) {
                    lockedRows.delete(row);
                    delete endTimeInput.dataset.istAutoSetTime;
                }
            }
        });
    }

    function injectSettingsUI() {
        const headers = document.querySelectorAll('th');
        let targetHeader = null;

        headers.forEach(th => {
            if (th.getAttribute('aria-label') === 'Frånvaroorsak' || th.textContent.includes('Frånvaroorsak')) {
                targetHeader = th;
            }
        });

        if (targetHeader && !targetHeader.querySelector('.ist-settings-btn')) {
            const btn = document.createElement('button');
            btn.className = 'ist-settings-btn';
            btn.innerHTML = '⚙️';
            btn.title = 'Inställningar för automatisk frånvarotid';
            btn.style.cssText = 'background:none; border:none; cursor:pointer; margin-left:6px; font-size:18px; vertical-align:middle;';
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                openSettingsModal();
            });

            const span = targetHeader.querySelector('span') || targetHeader;
            span.appendChild(btn);
        }
    }

    function openSettingsModal() {
        if (document.getElementById('ist-settings-modal')) return;

        const settings = getSettings();

        const modalOverlay = document.createElement('div');
        modalOverlay.id = 'ist-settings-modal';
        modalOverlay.style.cssText = `
            position: fixed; top: 0; left: 0; width: 100vw; height: 100vh;
            background: rgba(0,0,0,0.4); display: flex; align-items: center; justify-content: center;
            z-index: 99999; font-family: Roboto, sans-serif;
        `;

        modalOverlay.innerHTML = `
            <div style="background: #fff; padding: 24px; border-radius: 8px; width: 380px; box-shadow: 0 4px 12px rgba(0,0,0,0.15);">
                <h3 style="margin-top:0; margin-bottom: 16px; font-size: 18px; color: #333;">Inställningar för "Sen ankomst"</h3>

                <div style="margin-bottom: 16px;">
                    <label style="display: block; cursor: pointer;">
                        <input type="radio" name="ist_mode" value="current" ${settings.mode === 'current' ? 'checked' : ''}>
                        Nuvarande klockslag (inom lektionstid)
                    </label>
                    <br>
                    <label style="display: block; margin-bottom: 16px; cursor: pointer;">
                        <input type="radio" name="ist_mode" value="fixed" ${settings.mode === 'fixed' ? 'checked' : ''}>
                        Fast tilläggstid <input type="number" id="ist_mins_input" value="${settings.minutes}" min="1" max="180" style="width: 15%; padding: 4px; box-sizing: border-box; border: 1px solid #ccc; border-radius: 2px;"> (minuter)
                    </label>
                </div>

                <div style="display: flex; justify-content: flex-end; gap: 8px;">
                    <button id="ist-cancel-btn" style="padding: 8px 16px; border: 1px solid #ccc; background: #f5f5f5; border-radius: 4px; cursor: pointer;">Avbryt</button>
                    <button id="ist-save-btn" style="padding: 8px 16px; border: none; background: #1976d2; color: #fff; border-radius: 4px; cursor: pointer;">Spara</button>
                </div>
            </div>
        `;

        document.body.appendChild(modalOverlay);

        modalOverlay.querySelector('#ist-cancel-btn').addEventListener('click', () => {
            modalOverlay.remove();
        });

        modalOverlay.querySelector('#ist-save-btn').addEventListener('click', () => {
            const selectedMode = modalOverlay.querySelector('input[name="ist_mode"]:checked').value;
            const minutesVal = parseInt(modalOverlay.querySelector('#ist_mins_input').value, 10) || 15;

            saveSettings(selectedMode, minutesVal);
            modalOverlay.remove();
        });
    }

    /**
     * Resets load states when navigating between views internally
     */
    function handleRouteReset() {
        initialLoadComplete = false;
        isInitialized = false;
    }

    // Intercept SPA History state pushes
    const originalPushState = history.pushState;
    history.pushState = function () {
        originalPushState.apply(this, arguments);
        handleRouteReset();
    };

    const originalReplaceState = history.replaceState;
    history.replaceState = function () {
        originalReplaceState.apply(this, arguments);
        handleRouteReset();
    };

    window.addEventListener('popstate', handleRouteReset);

    /**
     * Polls the DOM for the header container, handles initial row locking, then enables editing
     */
    function waitForElementAndStart() {
        const target = document.querySelector('.text-subtitle-1');

        if (target) {
            if (!isInitialized) {
                isInitialized = true;
                initialLoadComplete = false;

                // Lock existing table rows on the newly navigated view
                checkAndApplyTime();

                // Allow 600ms grace period for SPA content rendering to settle before accepting new user inputs
                setTimeout(() => {
                    initialLoadComplete = true;
                }, 600);
            }

            injectSettingsUI();
            checkAndApplyTime();
            fixTextSpacing();
        } else {
            // Reset initialization tracker if target element left DOM
            if (isInitialized) {
                handleRouteReset();
            }
        }
    }

    setInterval(waitForElementAndStart, 300);
})();
