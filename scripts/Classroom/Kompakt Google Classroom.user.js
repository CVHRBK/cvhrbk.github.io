// ==UserScript==
// @name         Kompakt Google Classroom
// @description  Gömmer "rubriker" och andra paneller som tar plats ovanför klassrummen. Fyller också ut fönstret i den mån det går och skapar ett kompakt läge.
// @namespace    https://cvhrbk.github.io/script.html
// @version      1.0.0
// @author       CV med hjälp av Gemini
// @match        https://classroom.google.com/*
// @icon         https://raw.githubusercontent.com/CVHRBK/cvhrbk.github.io/refs/heads/main/bilder/scripts/icons/CR.png
// @updateURL    https://github.com/CVHRBK/cvhrbk.github.io/raw/refs/heads/main/scripts/IST/Kompakt%20Google%20Classroom.user.js
// @downloadURL  https://github.com/CVHRBK/cvhrbk.github.io/raw/refs/heads/main/scripts/IST/Kompakt%20Google%20Classroom.user.js
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(function() {
    'use strict';

    const STORAGE_KEY = 'gc_kompakt_mode';
    let isCompact = localStorage.getItem(STORAGE_KEY) === 'true';

    // --- 1. SCOPED CSS STYLES ---
    const css = `
        /* --- ALWAYS HIDE UNWANTED HEADER PANELS ON OVERVIEW PAGE --- */
        [data-container-type="1"] .SYd3U,
        .dxDXsf:has([data-container-type="2"]),
        .dxDXsf:has([data-container-type="3"]) {
            display: none !important;
        }

        /* --- STRETCH HEADER CONTAINER & JUSTIFY RIGHT --- */
        .boTgJf {
            display: flex !important;
            width: 100% !important;
            max-width: 100% !important;
            align-items: center !important;
            justify-content: space-between !important;
            box-sizing: border-box !important;
        }

        /* --- FAR-RIGHT WRAPPER POSITIONING --- */
        .kompakt-wrapper {
            margin-left: auto !important;
            margin-right: 10px !important;
            display: inline-flex !important;
            align-items: center !important;
            flex-shrink: 0 !important;
        }

        /* --- WIDEN MAIN OVERVIEW CONTAINERS (ONLY IN KOMPAKT) --- */
        body.kompakt-active main .dxDXsf,
        body.kompakt-active main .QN7cze,
        body.kompakt-active main .T9UoTd {
            max-width: 100% !important;
            width: 100% !important;
        }

        body.kompakt-active main .T9UoTd > :has([data-role="container"]),
        body.kompakt-active main .T9UoTd > [data-role="container"] {
            -moz-box-flex: 1 !important;
            flex: 1 1 100% !important;
            max-width: 100% !important;
        }

        /* --- CARD HEIGHT COMPRESSION (ONLY IN KOMPAKT) --- */
        body.kompakt-active main li.gHz6xd,
        body.kompakt-active main .gHz6xd,
        body.kompakt-active main ol > li:has(a[href*="/c/"]) {
            height: 9.8rem !important;
            overflow: hidden !important;
            transition: height 0.2s ease-in-out;
        }

        /* --- RESTORE DROPDOWN MENUS AND DIALOGS --- */
        body.kompakt-active [role="menu"] li,
        body.kompakt-active li[role="menuitem"],
        body.kompakt-active .aqdrmf-rymPhb-ibnC6b,
        body.kompakt-active [role="dialog"] {
            height: auto !important;
            max-height: none !important;
            overflow: visible !important;
        }

        /* --- BUTTON STYLING --- */
        .kompakt-btn {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            height: 36px !important;
            padding: 0 16px !important;
            border-radius: 18px !important;
            border: 1px solid #dadce0 !important;
            background-color: #ffffff !important;
            color: #5f6368 !important;
            font-family: "Google Sans", Roboto, Arial, sans-serif !important;
            font-size: 14px !important;
            font-weight: 500 !important;
            cursor: pointer !important;
            white-space: nowrap !important;
            outline: none !important;
            user-select: none !important;
            transition: background-color 0.2s, color 0.2s, border-color 0.2s !important;
        }

        .kompakt-btn:hover {
            background-color: #f1f3f4 !important;
            color: #202124 !important;
        }

        .kompakt-btn.active {
            background-color: #e8f0fe !important;
            color: #1967d2 !important;
            border-color: #d2e3fc !important;
        }

        .kompakt-btn .kompakt-icon-box {
            display: inline-flex !important;
            align-items: center !important;
            margin-right: 6px !important;
        }

        .kompakt-btn .google-symbols {
            font-size: 18px !important;
            vertical-align: middle !important;
        }
    `;

    function injectCSS() {
        if (document.getElementById('gc-kompakt-styles')) return;
        const style = document.createElement('style');
        style.id = 'gc-kompakt-styles';
        style.textContent = css;
        (document.head || document.documentElement || document.body).appendChild(style);
    }

    // --- 2. HEADER LOCATOR & STRICT VALIDATION ---
    function getHeaderContainer() {
        const path = window.location.pathname;

        // Hard exclusion: If URL indicates subpages, bail out instantly
        if (path.includes('/c/') || path.includes('/w/') || path.includes('/a/') || path.includes('/t/') || path.includes('/s/')) {
            return null;
        }

        // Target the specific outer .boTgJf container holding the views tablist
        const container = document.querySelector('.boTgJf');
        if (container && container.querySelector('[role="tablist"]')) {
            return container;
        }

        return null;
    }

    // --- 3. STATE ENGINE ---
    function applyState() {
        if (!document.body) return;

        const container = getHeaderContainer();
        const shouldBeActive = isCompact && container !== null;

        document.body.classList.toggle('kompakt-active', shouldBeActive);

        const btn = document.getElementById('kompakt-toggle-btn');
        const iconEl = document.getElementById('kompakt-icon-symbol');

        if (btn) {
            btn.classList.toggle('active', isCompact);
            btn.setAttribute('aria-expanded', isCompact ? 'false' : 'true');
        }

        if (iconEl) {
            const targetIcon = isCompact ? 'collapse_content' : 'expand_content';
            if (iconEl.textContent !== targetIcon) {
                iconEl.textContent = targetIcon;
            }
        }
    }

    function toggleKompakt(e) {
        e.preventDefault();
        e.stopPropagation();
        isCompact = !isCompact;
        localStorage.setItem(STORAGE_KEY, isCompact);
        applyState();
    }

    // --- 4. CLEANUP ENGINE ---
    function cleanup() {
        if (document.body) {
            document.body.classList.remove('kompakt-active');
        }

        const existingBtn = document.getElementById('kompakt-toggle-btn');
        if (existingBtn) {
            const wrapper = existingBtn.closest('.kompakt-wrapper');
            if (wrapper) wrapper.remove();
            else existingBtn.remove();
        }
    }

    // --- 5. MAIN CONTROLLER ---
    function processPage() {
        const container = getHeaderContainer();

        if (!container) {
            cleanup();
            return;
        }

        injectCSS();

        const existingBtn = document.getElementById('kompakt-toggle-btn');

        if (existingBtn) {
            if (container.contains(existingBtn)) {
                applyState();
                return;
            }
            cleanup();
        }

        // Inject toggle button inside the .boTgJf container
        const wrapper = document.createElement('div');
        wrapper.className = 'VfPpkd-dgl2Hf-ppHlrf-sM5MNb kompakt-wrapper';
        wrapper.setAttribute('data-is-touch-wrapper', 'true');

        const btn = document.createElement('button');
        btn.id = 'kompakt-toggle-btn';
        btn.type = 'button';
        btn.className = `kompakt-btn ${isCompact ? 'active' : ''}`;
        btn.setAttribute('aria-label', 'Toggle Kompakt view');

        const iconBox = document.createElement('span');
        iconBox.className = 'kompakt-icon-box';

        const iconSymbol = document.createElement('i');
        iconSymbol.id = 'kompakt-icon-symbol';
        iconSymbol.className = 'quRWN-Bz112c google-symbols notranslate';
        iconSymbol.setAttribute('aria-hidden', 'true');
        iconSymbol.textContent = isCompact ? 'collapse_content' : 'expand_content';

        iconBox.appendChild(iconSymbol);

        const textLabel = document.createElement('span');
        textLabel.textContent = 'Kompakt';

        btn.appendChild(iconBox);
        btn.appendChild(textLabel);

        btn.addEventListener('click', toggleKompakt);
        wrapper.appendChild(btn);

        // Append as a direct child of .boTgJf
        container.appendChild(wrapper);
        applyState();
    }

    // Run interval and click observers for dynamic SPA rendering
    setInterval(processPage, 300);

    document.addEventListener('click', () => {
        setTimeout(processPage, 100);
        setTimeout(processPage, 300);
    });

    processPage();
})();
