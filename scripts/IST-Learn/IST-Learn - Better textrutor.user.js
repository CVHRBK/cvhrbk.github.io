// ==UserScript==
// @name         IST Lärande - Bättre textrutor
// @description  Gör textrutor större för omdömen och uppgifter samt gör de dynamiska efter mängden text.
// @version      1.0.0
// @author       CVHRBK med hjälp av ChatGPT
// @namespace    https://cvhrbk.github.io/script.html
// @match        https://*.ist.com/teacher/units/*
// @icon         https://raw.githubusercontent.com/CVHRBK/cvhrbk.github.io/refs/heads/main/bilder/scripts/icons/IST.learn.png
// @grant        none
// @updateURL    https://github.com/CVHRBK/cvhrbk.github.io/raw/refs/heads/main/scripts/IST-lLearn/IST-Learn%20-%20Better%20textrutor.user.js
// @downloadURL  https://github.com/CVHRBK/cvhrbk.github.io/raw/refs/heads/main/scripts/IST-lLearn/IST-Learn%20-%20Better%20textrutor.user.js
// ==/UserScript==

(function() {
    'use strict';

    // --- Detect SPA navigation ---
    (function hookHistory() {
        const _push = history.pushState;
        history.pushState = function() {
            const res = _push.apply(this, arguments);
            window.dispatchEvent(new Event('locationchange'));
            return res;
        };
        const _replace = history.replaceState;
        history.replaceState = function() {
            const res = _replace.apply(this, arguments);
            window.dispatchEvent(new Event('locationchange'));
            return res;
        };
        window.addEventListener('popstate', () => window.dispatchEvent(new Event('locationchange')));
    })();

    // --- Wait for a selector ---
    function waitForElement(selector, timeout = 10000) {
        return new Promise((resolve, reject) => {
            const el = document.querySelector(selector);
            if (el) return resolve(el);

            const observer = new MutationObserver(() => {
                const found = document.querySelector(selector);
                if (found) {
                    observer.disconnect();
                    resolve(found);
                }
            });

            observer.observe(document.body, { childList: true, subtree: true });
            setTimeout(() => {
                observer.disconnect();
                reject(new Error("Timeout waiting for " + selector));
            }, timeout);
        });
    }

    // --- Auto-expand textarea function ---
    function makeAutoExpand(textarea) {
        if (textarea.dataset.autoExpanded) return; // prevent double-binding
        textarea.dataset.autoExpanded = "true";

        textarea.style.resize = "none";
        textarea.style.overflowY = "hidden";
        textarea.style.minHeight = "180px";
        textarea.style.transition = "height 0.1s ease-out";

        const resize = () => {
            textarea.style.height = "auto"; // reset height
            const maxHeight = window.innerHeight * 0.75; // 75% of viewport
            textarea.style.height = Math.min(textarea.scrollHeight, maxHeight) + "px";
        };

        // Trigger on input
        textarea.addEventListener("input", resize);

        // Trigger on viewport resize
        window.addEventListener("resize", resize);

        // Initial sizing
        resize();
    }

    // --- Apply to all relevant textareas ---
    function applyToTextareas() {
        const selector = `textarea[ng-model="selectedEvaluation.studentEvaluationComment"],textarea[ng-model="commonRemark"]`;
        document.querySelectorAll(selector).forEach(makeAutoExpand);
    }

    // --- Setup ---
    function run() {
        waitForElement(`textarea[ng-model="selectedEvaluation.studentEvaluationComment"]`)
            .then(() => {
                applyToTextareas();
            })
            .catch(() => {});
    }

    window.addEventListener('locationchange', run);
    window.addEventListener('load', run);
    document.addEventListener('DOMContentLoaded', run);
    setInterval(run, 500); // fallback for SPA content loading

})();
