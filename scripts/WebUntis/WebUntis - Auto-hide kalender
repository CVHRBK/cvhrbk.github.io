// ==UserScript==
// @name         WebUntis - Dölj kalendergrejen till höger
// @description  Döljer kalendergrejen till höger automatiskt så att den inte tar upp en himmla massa plats i onödan.
// @version      1.0.0
// @author       CVHRBK med hjälp av ChatGPT
// @namespace    https://cvhrbk.github.io/script.html
// @match        https://*.webuntis.com/*
// @icon         https://raw.githubusercontent.com/CVHRBK/cvhrbk.github.io/refs/heads/main/bilder/scripts/icons/untis.png
// @grant        none
// @updateURL    https://github.com/CVHRBK/cvhrbk.github.io/raw/refs/heads/main/scripts/WebUntis/WebUntis%20-%20Auto-hide%20kalender.user.js
// @downloadURL  https://github.com/CVHRBK/cvhrbk.github.io/raw/refs/heads/main/scripts/WebUntis/WebUntis%20-%20Auto-hide%20kalender.user.js
// ==/UserScript==

(function() {
    'use strict';

    // Function to check and collapse the sidebar
    function collapseSidebar() {
        // Find the sidebar and toggle button
        const sidebar = document.getElementById('collapsible-sidebar');
        const toggleButton = document.getElementById('sidebar-container-arrow');

        // Ensure both elements are present
        if (sidebar && toggleButton) {
            // Check if the sidebar is already collapsed
            if (!sidebar.classList.contains('collapsed')) {
                // Simulate a click on the toggle button to collapse the sidebar
                toggleButton.click();
            }
        }
    }

    // Run the function once on load
    window.addEventListener('load', collapseSidebar);

    // Set up a MutationObserver to monitor for sidebar changes in case of dynamic loading
    const observer = new MutationObserver(collapseSidebar);
    observer.observe(document.body, { childList: true, subtree: true });

})();
