// ==UserScript==
// @name         IST Lärande - Dölj avslutade stödinsatser
// @description  Döljer automatiskt avslutade stödinsatser och skapar en grön knapp för att  visa dolda stödinsatser bredvid "Skapa stödinsats"
// @version      1.0.0
// @author       CVHRBK med hjälp av ChatGPT
// @namespace    https://cvhrbk.github.io/script.html
// @match        https://*.ist.com/teacher/units/*
// @icon         https://raw.githubusercontent.com/CVHRBK/cvhrbk.github.io/refs/heads/main/bilder/scripts/icons/IST.learn.png
// @grant        none
// @updateURL    https://github.com/CVHRBK/cvhrbk.github.io/raw/refs/heads/main/scripts/IST-Learn/IST-Learn%20-%20Hide%20avslutade%20insatser.user.js
// @downloadURL  https://github.com/CVHRBK/cvhrbk.github.io/raw/refs/heads/main/scripts/IST-Learn/IST-Learn%20-%20Hide%20avslutade%20insatser.user.js

// ==/UserScript==

(function () {
    'use strict';

    (function hookHistory() {
        const _push = history.pushState;
        history.pushState = function () {
            const res = _push.apply(this, arguments);
            window.dispatchEvent(new Event('locationchange'));
            return res;
        };
        const _replace = history.replaceState;
        history.replaceState = function () {
            const res = _replace.apply(this, arguments);
            window.dispatchEvent(new Event('locationchange'));
            return res;
        };
        window.addEventListener('popstate', () => window.dispatchEvent(new Event('locationchange')));
    })();

    function waitForElement(selector, timeout = 100000) {
        return new Promise((resolve, reject) => {
            const found = document.querySelector(selector);
            if (found) return resolve(found);

            const observer = new MutationObserver(() => {
                const el = document.querySelector(selector);
                if (el) {
                    observer.disconnect();
                    resolve(el);
                }
            });

            observer.observe(document.body, { childList: true, subtree: true });

            setTimeout(() => {
                observer.disconnect();
                reject(new Error("Timeout waiting for " + selector));
            }, timeout);
        });
    }1

    function getFinishedPanels() {
        return [...document.querySelectorAll('.panel.panel-default.ng-scope')].filter(panel => {
            const badge = panel.querySelector('a.btn.btn-success.btn-sm span.ng-binding');
            return badge && badge.textContent.trim() === "A";
        });
    }

    let hidden = true;
    let toggleBtn = null;

    function updateButtonState() {
        if (!toggleBtn) return;

        if (hidden) {
            toggleBtn.className = "btn btn-lg btn-success";
            toggleBtn.innerHTML = `
                <i class="fa fa-eye fa-lg" aria-hidden="true"></i>
                <span>Visa alla</span>
            `;
        } else {
            toggleBtn.className = "btn btn-lg btn-success";
            toggleBtn.innerHTML = `
                <i class="fa fa-eye-slash fa-lg" aria-hidden="true"></i>
                <span>Dölj avslutade</span>
            `;
        }
    }

    function applyPanelVisibility() {
        const panels = getFinishedPanels();
        panels.forEach(p => {
            p.style.display = hidden ? "none" : "";
        });
    }

    function toggleFinished() {
        hidden = !hidden;
        applyPanelVisibility();
        updateButtonState();
    }

    function insertButton() {
        const original = document.querySelector('button[ng-click="showCreateAdjustmentModal()"]');
        if (!original) return;
        if (original.dataset.enhanced) return;
        original.dataset.enhanced = "true";

        toggleBtn = document.createElement('button');
        toggleBtn.type = "button";
        toggleBtn.style.marginLeft = "6px";

        toggleBtn.addEventListener("click", toggleFinished);

        updateButtonState();

        original.parentElement.insertBefore(toggleBtn, original.nextSibling);

        applyPanelVisibility();
    }

    function run() {
        waitForElement('button[ng-click="showCreateAdjustmentModal()"]')
            .then(insertButton)
            .catch(() => {});
    }

    window.addEventListener('locationchange', run);
    window.addEventListener('load', run);
    document.addEventListener('DOMContentLoaded', run);
    setInterval(run, 500);
})();
