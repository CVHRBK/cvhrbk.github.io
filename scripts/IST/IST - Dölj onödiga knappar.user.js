// ==UserScript==
// @name         IST - Dölj onödiga knappar
// @description  Låter en dölja onödiga knappar i sidofältet som man inte behöver/använder
// @version      1.0.0
// @author       CVHRBK med hjälp av ChatGPT och Gemini
// @namespace    https://cvhrbk.github.io/script.html
// @match        https://*.ist.com/teacher/shell/*
// @icon         https://raw.githubusercontent.com/CVHRBK/cvhrbk.github.io/refs/heads/main/bilder/scripts/icons/IST.png
// @grant        none
// @updateURL    https://github.com/CVHRBK/cvhrbk.github.io/raw/refs/heads/main/scripts/IST/IST%20-%20D%C3%B6lj%20on%C3%B6diga%20knappar.user.js
// @downloadURL  https://github.com/CVHRBK/cvhrbk.github.io/raw/refs/heads/main/scripts/IST/IST%20-%20D%C3%B6lj%20on%C3%B6diga%20knappar.user.js
// ==/UserScript==

(function() {
    'use strict';

    const STORAGE_KEY = 'sidebar_hidden_items_config_v1';
    const AUTO_COLLAPSE_KEY = 'sidebar_auto_collapse_v1';

    // Default relative paths/hrefs to hide on initial install
    const DEFAULT_HIDDEN_HREFS = [
        '/teacher/shell/chats',
        '/teacher/shell/feed'
    ];

    let hasPerformedAutoCollapse = false;

    // --- Local Storage Helpers ---
    function getSavedHiddenHrefs() {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored) {
            try { return JSON.parse(stored); } catch (e) {}
        }
        return null; // First-time user
    }

    function saveHiddenHrefs(hrefArray) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(hrefArray));
    }

    function isHrefHidden(href) {
        const saved = getSavedHiddenHrefs();
        if (saved !== null) {
            return saved.includes(href);
        }
        return DEFAULT_HIDDEN_HREFS.includes(href);
    }

    function getAutoCollapseSetting() {
        return localStorage.getItem(AUTO_COLLAPSE_KEY) === 'true';
    }

    function setAutoCollapseSetting(value) {
        localStorage.setItem(AUTO_COLLAPSE_KEY, value ? 'true' : 'false');
    }

    // --- Gather Current Sidebar Items in Visual Order ---
    function getSidebarItemsInOrder() {
        const navLinks = document.querySelectorAll('.v-list--nav a.v-list-item');
        const items = [];

        navLinks.forEach(link => {
            const href = link.getAttribute('href');
            const titleEl = link.querySelector('.v-list-item__title');
            const titleText = titleEl ? titleEl.textContent.trim() : href;

            if (href) {
                items.push({ href, titleText });
            }
        });

        return items;
    }

    // --- Main Hiding Logic ---
    function applySidebarFilter() {
        const navLinks = document.querySelectorAll('.v-list--nav a.v-list-item');

        navLinks.forEach(link => {
            const href = link.getAttribute('href');
            if (href) {
                if (isHrefHidden(href)) {
                    if (link.style.display !== 'none') {
                        link.style.display = 'none';
                    }
                } else {
                    if (link.style.display === 'none') {
                        link.style.display = '';
                    }
                }
            }
        });
    }

    // --- Handle Auto Collapse on Load ---
    function handleAutoCollapse() {
        if (hasPerformedAutoCollapse) return;

        if (getAutoCollapseSetting()) {
            const hamburgerBtn = document.querySelector('button.hamburger[aria-label="Dölj"]');
            if (hamburgerBtn) {
                hamburgerBtn.click();
                hasPerformedAutoCollapse = true;
            }
        }
    }

    // --- Inject/Manage Gear Button Visibility ---
    function manageGearButton() {
        // Only show gear when sidebar is expanded (aria-label="Dölj")
        const expandedHamburger = document.querySelector('button.hamburger[aria-label="Dölj"]');
        const gearBtn = document.querySelector('#sidebar-gear-btn');

        if (!expandedHamburger) {
            // Sidebar is collapsed (Utöka) or hamburger not found -> Remove gear & close menu
            if (gearBtn) gearBtn.remove();
            const existingMenu = document.querySelector('#sidebar-settings-menu');
            if (existingMenu) existingMenu.remove();
            return;
        }

        // Sidebar is expanded -> ensure gear is injected next to hamburger
        if (expandedHamburger && !gearBtn) {
            const newGearBtn = document.createElement('button');
            newGearBtn.id = 'sidebar-gear-btn';
            newGearBtn.type = 'button';
            newGearBtn.title = 'Inställningar för att dölja saker i sidopanelen';
            newGearBtn.innerHTML = '⚙️';
            newGearBtn.style.cssText = `
                background: transparent;
                border: none;
                font-size: 12px;
                cursor: pointer;
                margin-right: 4px;
                padding: 4px;
                line-height: 1;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                transition: transform 0.2s ease;
            `;

            newGearBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                toggleSettingsDropdown(newGearBtn);
            });

            expandedHamburger.insertAdjacentElement('beforebegin', newGearBtn);
        }
    }

    // --- Settings Dropdown UI ---
    function toggleSettingsDropdown(gearBtn) {
        let menu = document.querySelector('#sidebar-settings-menu');
        if (menu) {
            menu.remove();
            return;
        }

        const sidebarItems = getSidebarItemsInOrder();

        menu = document.createElement('div');
        menu.id = 'sidebar-settings-menu';

        const rect = gearBtn.getBoundingClientRect();

        menu.style.cssText = `
            position: fixed;
            top: ${rect.bottom + 6}px;
            left: ${Math.max(10, rect.left - 10)}px;
            z-index: 999999;
            background: #ffffff;
            border: 1px solid #ccc;
            border-radius: 8px;
            box-shadow: 0 4px 14px rgba(0,0,0,0.2);
            padding: 10px;
            max-width: 290px;
            max-height: 420px;
            overflow-y: auto;
            font-family: inherit;
            font-size: 13px;
            color: #333;
        `;

        let html = `<div style="font-weight: bold; margin-bottom: 8px; border-bottom: 1px solid #eee; padding-bottom: 4px;">Dölj följande från sidopanelen:</div>`;
        html += `<div style="display:flex; flex-direction:column; gap:8px;">`;

        if (sidebarItems.length === 0) {
            html += `<div style="color:#777; font-style:italic;">Inga menyval hittades.</div>`;
        } else {
            sidebarItems.forEach(({ href, titleText }) => {
                const checked = isHrefHidden(href);
                const strikeStyle = checked ? 'text-decoration: line-through; color: #999;' : '';

                html += `
                    <label style="display:flex; align-items:center; gap:8px; cursor:pointer; user-select:none;">
                        <input type="checkbox" class="sidebar-item-checkbox" data-href="${encodeURIComponent(href)}" ${checked ? 'checked' : ''} />
                        <span class="sidebar-item-label" style="${strikeStyle}">${titleText}</span>
                    </label>
                `;
            });
        }

        html += `</div>`;

        // Section for extra options (Auto collapse) separated by line
        const autoCollapseChecked = getAutoCollapseSetting();
        html += `
            <div style="margin-top: 10px; padding-top: 8px; border-top: 1px solid #eee;">
                <label style="display:flex; align-items:center; gap:8px; cursor:pointer; user-select:none; font-weight: 500;">
                    <input type="checkbox" id="sidebar-auto-collapse-cb" ${autoCollapseChecked ? 'checked' : ''} />
                    <span>Kollapsa sidopanel automatiskt</span>
                </label>
            </div>
        `;

        menu.innerHTML = html;

        document.body.appendChild(menu);

        // Stop clicks inside menu from bubbling up
        menu.addEventListener('click', (e) => e.stopPropagation());

        // Close menu on click outside
        const closeOnClickOutside = (e) => {
            if (!menu.contains(e.target) && e.target !== gearBtn) {
                menu.remove();
                document.removeEventListener('click', closeOnClickOutside);
            }
        };
        setTimeout(() => document.addEventListener('click', closeOnClickOutside), 10);

        // Bind sidebar item checkbox toggles
        menu.querySelectorAll('.sidebar-item-checkbox').forEach(checkbox => {
            checkbox.addEventListener('change', (e) => {
                const label = e.target.nextElementSibling;
                if (e.target.checked) {
                    label.style.textDecoration = 'line-through';
                    label.style.color = '#999';
                } else {
                    label.style.textDecoration = 'none';
                    label.style.color = '';
                }

                const activeHiddenHrefs = [];
                menu.querySelectorAll('.sidebar-item-checkbox').forEach(cb => {
                    if (cb.checked) {
                        const href = decodeURIComponent(cb.getAttribute('data-href'));
                        activeHiddenHrefs.push(href);
                    }
                });

                saveHiddenHrefs(activeHiddenHrefs);
                applySidebarFilter();
            });
        });

        // Bind auto-collapse option checkbox
        const autoCollapseCb = menu.querySelector('#sidebar-auto-collapse-cb');
        if (autoCollapseCb) {
            autoCollapseCb.addEventListener('change', (e) => {
                setAutoCollapseSetting(e.target.checked);
            });
        }
    }

    // --- Main Observer Loop ---
    function run() {
        applySidebarFilter();
        manageGearButton();
        handleAutoCollapse();
    }

    // Initial run
    run();

    // DOM Observer
    const observer = new MutationObserver(run);
    observer.observe(document.body, { childList: true, subtree: true });

})();
