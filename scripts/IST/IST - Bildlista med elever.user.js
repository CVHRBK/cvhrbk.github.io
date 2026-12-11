// ==UserScript==
// @name         IST - Bildlista med elever
// @description  Skapar en bildlista med för- och/eller efternamn i ett anpassningsbart rutnät (max 6x6).
// @version      1.0.0
// @author       CVHRBK med hjälp av Gemini
// @namespace    https://github.com/CVHRBK/cvhrbk.github.io/
// @match        https://*.ist.com/teacher/shell/*
// @icon         https://raw.githubusercontent.com/CVHRBK/cvhrbk.github.io/refs/heads/main/bilder/scripts/icons/IST.png
// @grant        none
// @updateURL    https://github.com/CVHRBK/cvhrbk.github.io/raw/refs/heads/main/scripts/IST/IST%20-%20Bildlista%20med%20elever.user.js
// @downloadURL  https://github.com/CVHRBK/cvhrbk.github.io/raw/refs/heads/main/scripts/IST/IST%20-%20Bildlista%20med%20elever.user.js
// ==/UserScript==

(function () {
    'use strict';

    // ---------- Preferences Management ----------
    const PREFS_KEY = 'cvhrbk_bildlista_user_prefs';

    function getPrefs() {
        try {
            const saved = localStorage.getItem(PREFS_KEY);
            if (saved) {
                return Object.assign({ cols: 5, rows: 5, namingStyle: 'full' }, JSON.parse(saved));
            }
        } catch {}
        return { cols: 5, rows: 5, namingStyle: 'full' };
    }

    function savePrefs(prefs) {
        try {
            localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
        } catch {}
    }

    // ---------- Utilities ----------
    const whenDomReady = () =>
        document.readyState === 'complete' || document.readyState === 'interactive'
            ? Promise.resolve()
            : new Promise(res => document.addEventListener('DOMContentLoaded', res, { once: true }));

    const waitForElm = (selector, timeoutMs = 15000) => new Promise((resolve, reject) => {
        const existing = document.querySelector(selector);
        if (existing) return resolve(existing);

        const obs = new MutationObserver(() => {
            const el = document.querySelector(selector);
            if (el) { obs.disconnect(); resolve(el); }
        });

        obs.observe(document.body, { childList: true, subtree: true });

        if (timeoutMs) {
            setTimeout(() => { obs.disconnect(); reject(); }, timeoutMs);
        }
    });

    let delayedMergeScheduled = false;

    function scheduleSecondMergeCheck() {
        if (delayedMergeScheduled) return;
        delayedMergeScheduled = true;
        setTimeout(() => {
            delayedMergeScheduled = false;
            insertOrMergeCvhRbkMenu();
            scheduleSecondMergeCheck();
        }, 2000);
    }

    // ---------- Page check ----------
    async function isOnMinaEleverPage() {
        try {
            const titleEl = await waitForElm(
                'div.v-toolbar__title.text-h6.pl-0.font-weight-medium',
                5000
            );
            return titleEl.textContent.trim() === 'Mina elever';
        } catch {
            return false;
        }
    }

    // ---------- Loading Overlay for Generation Phase ----------
    function createGenerationOverlay() {
        let box = document.getElementById("tm-gen-textbox");
        if (!box) {
            box = document.createElement("div");
            box.id = "tm-gen-textbox";
            Object.assign(box.style,{
                position:"fixed",
                top:"50%",
                left:"50%",
                transform:"translate(-50%, -50%)",
                backgroundColor:"coral",
                color:"black",
                padding:"20px 30px",
                fontSize:"20px",
                fontWeight:"bold",
                borderRadius:"8px",
                boxShadow:"0 4px 12px rgba(0,0,0,0.4)",
                zIndex:2147483647,
                display:"none",
                opacity:0,
                transition:"opacity 0.3s ease",
                fontFamily:"sans-serif",
                textAlign:"center"
            });
            document.body.appendChild(box);
        }
        return box;
    }

    function hideGenerationOverlay() {
        const box = document.getElementById("tm-gen-textbox");
        if (box) {
            box.style.opacity = 0;
            setTimeout(()=>{ if(box) box.style.display="none"; },300);
        }
    }

    // ---------- Smooth Scroll ----------
    async function scrollPageSmoothly() {
        const step=100, delay=80, pauseAtBottom=1000;
        let current=window.scrollY, maxScroll=document.documentElement.scrollHeight-window.innerHeight;
        while(current<maxScroll){current=Math.min(current+step,maxScroll);window.scrollTo({top:current,behavior:'smooth'}); await new Promise(r=>setTimeout(r,delay));}
        await new Promise(r=>setTimeout(r,pauseAtBottom));
        while(current>0){current=Math.max(current-step,0);window.scrollTo({top:current,behavior:'smooth'}); await new Promise(r=>setTimeout(r,delay));}
    }

    // ---------- jsPDF Loader ----------
    async function ensureJsPdf() {
        if(window.jspdf && window.jspdf.jsPDF) return window.jspdf;
        const urls=['https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js','https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'];
        for(const url of urls){
            try{
                await new Promise((res,rej)=>{
                    const s=document.createElement('script'); s.src=url; s.async=true;
                    s.onload=()=>window.jspdf?.jsPDF?res():rej(); s.onerror=rej; document.head.appendChild(s);
                });
                if(window.jspdf?.jsPDF) return window.jspdf;
            }catch{}
        }
        throw new Error('Could not load jsPDF');
    }

    // ---------- Scraping ----------
    const extractUrlFromCssUrl = cssUrl => { if(!cssUrl) return null; const m=cssUrl.match(/url\(["']?(.*?)["']?\)/); return m?m[1]:null; };
    const fetchToDataUrl = async url => { if(!url) return null; if(url.startsWith('data:')) return url; try{ const res=await fetch(url,{credentials:'same-origin'}); const blob=await res.blob(); return await new Promise((resolve,reject)=>{const r=new FileReader(); r.onload=()=>resolve(r.result); r.onerror=reject; r.readAsDataURL(blob);}); }catch{return null;}};
    const normalizeText = s => (s||'').replace(/\s+/g,' ').trim().toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'');
    const extractHeaderText = th => (th.textContent||'').trim();
    const getHeaderRow = wrapper => { const rows=Array.from(wrapper.querySelectorAll('thead tr')); if(!rows.length) return null; return rows.reduce((best,r)=>(r.querySelectorAll('th').length>(best?.querySelectorAll('th').length||0)?r:best), null); };
    const findHeaderIndexes = wrapper => { const headerRow=getHeaderRow(wrapper); if(!headerRow) return {first:null,last:null}; const headers=Array.from(headerRow.querySelectorAll('th')).map((th,idx)=>({idx,norm:normalizeText(extractHeaderText(th))})); const first=headers.find(h=>h.norm.includes('fornamn')); const last=headers.find(h=>h.norm.includes('efternamn')); return {first:first?.idx??null,last:last?.idx??null}; };
    async function scrapeStudents() {
        const wrapper=document.querySelector('.v-data-table__wrapper');
        if(!wrapper) return null;
        const titleDiv=document.querySelector('div.v-select__selection.v-select__selection--comma');
        const title=titleDiv?titleDiv.textContent.trim():'Students';
        const rows=Array.from(wrapper.querySelectorAll('tbody tr'));
        const {first:idxFirst,last:idxLast}=findHeaderIndexes(wrapper);
        const students=[];
        for(const row of rows){
            const tds=row.querySelectorAll('td'); if(!tds.length) continue;
            const tdImg=tds[0]; const tdFirst=tds[idxFirst??1]; const tdLast=tds[idxLast??2]; if(!tdFirst||!tdLast) continue;
            let imgUrl=null; const bgEl=tdImg?.querySelector('.v-image__image')||tdImg; const bgStyle=bgEl?.style?.backgroundImage||bgEl?.getAttribute?.('style'); if(bgStyle) imgUrl=extractUrlFromCssUrl(bgStyle);
            if(!imgUrl){const imgTag=tdImg?.querySelector('img'); if(imgTag) imgUrl=imgTag.src;}
            const imgData=imgUrl?await fetchToDataUrl(imgUrl):null;
            students.push({image:imgData,firstName:tdFirst.textContent.trim(),lastName:tdLast.textContent.trim()});
        }
        return {title,students};
    }

    // ---------- PDF Generation ----------
    async function createPdfAndDownload(title, students, prefs){
        const {jsPDF}=window.jspdf;
        const pdf=new jsPDF({unit:'pt', format:'a4', orientation: 'p'});
        const pageW=pdf.internal.pageSize.getWidth(), pageH=pdf.internal.pageSize.getHeight();

        const margin=36;
        const cols=Math.min(6, Math.max(1, parseInt(prefs.cols, 10) || 5));
        const rows=Math.min(6, Math.max(1, parseInt(prefs.rows, 10) || 5));

        // Horizontal spacing setup
        let gutterX = 50;
        if (cols > 4) gutterX = 50;
        if (cols > 5) gutterX = 36;

        let imgW = (pageW - margin * 2 - (cols - 1) * gutterX) / cols;
        if (imgW > 75) imgW = 75;
        if (cols === 5) imgW = 67; // Match original style
        let imgH = imgW * (100 / 67); // Height scales perfectly with width proportions

        const nameFS = 10;
        const lineH = nameFS + 2;
        const paddingBelowImage = 10;
        const isShortName = prefs.namingStyle === 'initial';
        const textHeight = paddingBelowImage + (isShortName ? lineH : lineH * 2);

        // Dynamic Vertical Space Calculation & Edge-Case Auto-Scaling
        const titleAreaH = 16;
        const startY0 = margin + titleAreaH;
        const availableHeight = pageH - startY0 - margin;

        // Calculate maximum allowed image height to guarantee rows fit the page height
        const minGutterY = 8;
        const maxTotalImgH = availableHeight - (rows * textHeight) - ((rows > 1) ? (rows - 1) * minGutterY : 0);
        const maxImgHPerRow = maxTotalImgH / rows;

        // If the calculated max allowed height is smaller than current imgH, scale image down proportionally
        if (imgH > maxImgHPerRow) {
            const scale = maxImgHPerRow / imgH;
            imgH = maxImgHPerRow;
            imgW = imgW * scale; // Automatically scales down to fit exactly on one page
        }

        // Exact height of a single student block (Image + Text spacing)
        const elementBoxH = imgH + textHeight;

        // Calculate the final vertical gutter to distribute remaining space evenly
        let gutterY = 0;
        if (rows > 1) {
            gutterY = (availableHeight - (rows * elementBoxH)) / (rows - 1);
            if (gutterY < 0) gutterY = 0;
        }

        const drawTitle=()=>{
            pdf.setFontSize(16);
            pdf.setFont('helvetica','bold');
            const tW=pdf.getTextWidth(title);
            pdf.text(title,(pageW-tW)/2,margin-6);
            pdf.setFontSize(nameFS);
            pdf.setFont('helvetica','normal');
        };

        const totalGridW=cols*imgW+(cols-1)*gutterX;
        const startX=margin+Math.max(0,((pageW-margin*2)-totalGridW)/2);

        drawTitle();
        let col=0, row=0;

        function fmt(dataUrl){
            if(!dataUrl)return 'PNG';
            if(dataUrl.startsWith('data:image/png')) return 'PNG';
            if(dataUrl.startsWith('data:image/jpeg')||dataUrl.startsWith('data:image/jpg')) return 'JPEG';
            return 'PNG';
        }

        for(const s of students){
            if(row >= rows){
                pdf.addPage();
                drawTitle();
                col=0;
                row=0;
            }

            const x=startX+col*(imgW+gutterX);
            const y=startY0+row*(elementBoxH+gutterY);

            if(s.image) pdf.addImage(s.image,fmt(s.image),x,y,imgW,imgH);

            if (isShortName) {
                const initial = s.lastName ? " " + s.lastName.trim().charAt(0) + "." : "";
                const shortName = `${s.firstName}${initial}`;
                const nameWidth = pdf.getTextWidth(shortName);
                pdf.text(shortName, x + (imgW - nameWidth)/2, y + imgH + paddingBelowImage);
            } else {
                const firstNameWidth = pdf.getTextWidth(s.firstName);
                const lastNameWidth = pdf.getTextWidth(s.lastName);
                pdf.text(s.firstName, x + (imgW - firstNameWidth)/2, y + imgH + paddingBelowImage);
                pdf.text(s.lastName, x + (imgW - lastNameWidth)/2, y + imgH + paddingBelowImage + lineH);
            }

            col++;
            if(col >= cols){
                col=0;
                row++;
            }
        }
        pdf.save(title.replace(/\s+/g,'_')+'.pdf');
    }

    // ---------- Custom Popup Dialog & Background Processing Controller ----------
    function openSettingsAndPreload() {
        if(document.getElementById("cvhrbk-popup")) return;

        // 1. Instantly start scrolling & caching images in the background
        const scrollPromise = scrollPageSmoothly();

        // 2. Open the user settings modal and trap it inside a promise
        const settingsPromise = new Promise((resolve, reject) => {
            const currentPrefs = getPrefs();
            const overlay = document.createElement("div"); overlay.id="cvhrbk-popup";
            Object.assign(overlay.style,{position:"fixed",top:0,left:0,width:"100%",height:"100%",background:"rgba(0,0,0,0.5)",display:"flex",justifyContent:"center",alignItems:"center",zIndex:2147483648});

            const box = document.createElement("div");
            Object.assign(box.style,{background:"white",padding:"20px",borderRadius:"10px",minWidth:"280px",display:"flex",flexDirection:"column",gap:"14px",boxShadow:"0 4px 16px rgba(0,0,0,0.2)",fontFamily:"sans-serif",fontSize:"14px",color:"#333"});

            const pTitle = document.createElement("div"); pTitle.textContent = "Inställningar för bildlista"; pTitle.style.fontWeight = "bold"; box.appendChild(pTitle);
            const pSubTitle = document.createElement("div"); pSubTitle.textContent = "Sorteringen blir samma som IST-listan."; pSubTitle.style.fontStyle = "italic"; box.appendChild(pSubTitle);

            // Columns setup
            const colDiv=document.createElement("div"); Object.assign(colDiv.style, {display:"flex", justifyContent:"space-between", alignItems:"center"});
            const colLabel=document.createElement("span"); colLabel.textContent="Antal kolumner (1-6):"; colDiv.appendChild(colLabel);
            const colInput=document.createElement("input"); colInput.type="number"; colInput.min="1"; colInput.max="6"; colInput.value=currentPrefs.cols;
            Object.assign(colInput.style,{width:"50px",padding:"4px",border:"1px solid #ccc",borderRadius:"4px"}); colDiv.appendChild(colInput); box.appendChild(colDiv);

            // Rows setup
            const rowDiv=document.createElement("div"); Object.assign(rowDiv.style, {display:"flex", justifyContent:"space-between", alignItems:"center"});
            const rowLabel=document.createElement("span"); rowLabel.textContent="Antal rader (1-6):"; rowDiv.appendChild(rowLabel);
            const rowInput=document.createElement("input"); rowInput.type="number"; rowInput.min="1"; rowInput.max="6"; rowInput.value=currentPrefs.rows;
            Object.assign(rowInput.style,{width:"50px",padding:"4px",border:"1px solid #ccc",borderRadius:"4px"}); rowDiv.appendChild(rowInput); box.appendChild(rowDiv);

            // Dynamic Capacity Counter
            const countInfo = document.createElement("div"); countInfo.style.fontSize = "12px"; countInfo.style.color = "#666"; countInfo.style.fontStyle = "italic"; box.appendChild(countInfo);
            const updateCapacityCount = () => {
                const c = Math.min(6, Math.max(1, parseInt(colInput.value, 10) || 1));
                const r = Math.min(6, Math.max(1, parseInt(rowInput.value, 10) || 1));
                countInfo.textContent = `Elever per sida: ${c * r} (Max 36)`;
            };
            colInput.addEventListener("input", updateCapacityCount);
            rowInput.addEventListener("input", updateCapacityCount);
            updateCapacityCount();

            // Name Formatting setup
            const nameDiv = document.createElement("div"); Object.assign(nameDiv.style, {display:"flex", alignItems:"center", gap:"8px", marginTop:"4px"});
            const nameCheckbox = document.createElement("input"); nameCheckbox.type="checkbox"; nameCheckbox.id="cvhrbk-short-name"; nameCheckbox.checked = currentPrefs.namingStyle === 'initial';
            const nameLabel = document.createElement("label"); nameLabel.htmlFor="cvhrbk-short-name"; nameLabel.textContent="Visa endast förnamn och initial";
            nameDiv.appendChild(nameCheckbox); nameDiv.appendChild(nameLabel); box.appendChild(nameDiv);

            // Buttons Action bar
            const buttons=document.createElement("div"); Object.assign(buttons.style,{display:"flex",justifyContent:"flex-end",gap:"10px",marginTop:"10px"});
            const cancelBtn=document.createElement('button'); cancelBtn.textContent="Avbryt";
            Object.assign(cancelBtn.style,{padding:"6px 12px",border:"1px solid #888",borderRadius:"4px",background:"#f0f0f0",cursor:"pointer"});
            cancelBtn.onclick=() => {
                document.body.removeChild(overlay);
                reject("User cancelled configuration.");
            };
            buttons.appendChild(cancelBtn);

            const okBtn=document.createElement('button'); okBtn.textContent="Spara";
            Object.assign(okBtn.style,{padding:"6px 12px",border:"1px solid #555",borderRadius:"4px",background:"#4CAF50",color:"white",cursor:"pointer"});
            okBtn.onclick=() => {
                const savedPrefs = {
                    cols: Math.min(6, Math.max(1, parseInt(colInput.value, 10) || 5)),
                    rows: Math.min(6, Math.max(1, parseInt(rowInput.value, 10) || 5)),
                    namingStyle: nameCheckbox.checked ? 'initial' : 'full'
                };
                savePrefs(savedPrefs);
                document.body.removeChild(overlay);
                resolve(savedPrefs); // Fulfill settings configuration
            };
            buttons.appendChild(okBtn); box.appendChild(buttons); overlay.appendChild(box); document.body.appendChild(overlay);

            colInput.focus();

            const closeOnCancel = e => { if(e.key==="Escape") cancelBtn.click(); else if(e.key==="Enter") okBtn.click(); };
            overlay.addEventListener("keydown", closeOnCancel);

            const focusable=[colInput,rowInput,nameCheckbox,cancelBtn,okBtn]; let index=0;
            overlay.addEventListener("keydown",e=>{if(e.key==="Tab"){e.preventDefault();index=e.shiftKey?(index-1+focusable.length)%focusable.length:(index+1)%focusable.length;focusable[index].focus();}});
        });

        // 3. Execution gate: Wait for BOTH scrolling and settings interaction to finish
        Promise.all([scrollPromise, settingsPromise])
            .then(async ([_, savedPrefs]) => {
                // Both are done! Start processing.
                await ensureJsPdf();
                const data = await scrapeStudents();
                if(data) {
                    await createPdfAndDownload(data.title, data.students, savedPrefs);
                }
                hideGenerationOverlay();
            })
            .catch((err) => {
                console.log("PDF generation halted or cancelled:", err);
                hideGenerationOverlay();
            });
    }

    // ---------- CVHRBK Menu ----------
    async function insertOrMergeCvhRbkMenu() {
        try {
            const container = await waitForElm('div.pa-3.d-flex > div:last-child');
            if (!container) return;

            let btn = document.getElementById('cvhrbk-menu-btn');
            if (!btn) {
                btn=document.createElement('button'); btn.id='cvhrbk-menu-btn'; btn.type='button';
                btn.className='d-print-none mr-2 v-btn v-btn--icon v-btn--round theme--light v-size--default primary--text';
                btn.style.position='relative'; btn.title='Bättre alternativ';
                btn.innerHTML=`<span class="v-btn__content">
                <svg width="24" height="24" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg" stroke-width="4"><defs><style>.a{fill:none;stroke:#007E94;stroke-linecap:round;stroke-linejoin:round}</style></defs><path class="a" d="M14.75 5.5v37M5.5 14.75h37m-18.5 0V42.5m9.25-27.75V42.5M14.75 24H42.5m-27.75 9.25H42.5"/><rect class="a" x="5.5" y="5.5" width="37" height="37" rx="2"/></svg>`;

                const menu=document.createElement('div'); menu.id='cvhrbk-menu'; menu.className='v-list d-print-none v-sheet theme--light v-list--dense';
                Object.assign(menu.style,{position:'absolute',top:'100%',right:'0px',marginTop:'0px',display:'none',minWidth:'200px',zIndex:2147483647,boxShadow:'rgba(0,0,0,0.2) 0px 2px 0px',borderRadius:'0px',background:'white',textAlign:'left'});
                btn.appendChild(menu);

                btn.addEventListener('click',()=>{menu.style.display=menu.style.display==='block'?'none':'block';});
                document.addEventListener('click',e=>{if(!btn.contains(e.target)) menu.style.display='none';});
                container.appendChild(btn);
            }

            const menuDiv = btn.querySelector('#cvhrbk-menu');
            const newItemId = 'cvhrbk-menu-item-bildlista';
            if(!menuDiv.querySelector('#'+newItemId)){
                const item = document.createElement('div'); item.id = newItemId; item.className='v-list-item v-list-item--link theme--light';
                item.style.cursor='pointer'; item.style.textTransform='none'; item.textContent='Bildlista med namn';
                item.addEventListener('click', () => {
                    openSettingsAndPreload();
                });
                menuDiv.appendChild(item);
            }
        } catch {}
    }

    function observePageChanges() {
        let scheduled=false;
        const observer=new MutationObserver(()=>{
            if(!scheduled){
                scheduled=true;
                requestAnimationFrame(()=>{
                    insertOrMergeCvhRbkMenu();
                    scheduleSecondMergeCheck();
                    scheduled=false;
                });
            }
        });
        observer.observe(document.body,{childList:true,subtree:true});
    }

    // ---------- Main SPA-safe ----------
    let activated = false;

    async function checkAndActivate() {
        if (activated) return;
        if (await isOnMinaEleverPage()) {
            activated = true;
            insertOrMergeCvhRbkMenu();
            scheduleSecondMergeCheck();
            observePageChanges();
        }
    }

    whenDomReady().then(()=>{
        checkAndActivate();
        const spaObserver = new MutationObserver(checkAndActivate);
        spaObserver.observe(document.body, { childList:true, subtree:true });
    });

})();
