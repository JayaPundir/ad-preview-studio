/**
 * Ad Preview Studio — PDF Export Utility
 * Uses html2canvas + jsPDF loaded from CDN
 * Call: AdPDF.export(stageName, pageTitle, badgeText)
 */

window.AdPDF = (function() {

  // ── Load scripts dynamically ──────────────────────────────────────────
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      if (document.querySelector(`script[src="${src}"]`)) { resolve(); return; }
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  async function ensureLibs() {
    await loadScript('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js');
    await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
  }

  // ── Colour palette ────────────────────────────────────────────────────
  const C = {
    bg:       [7,   7,  14],
    s1:       [14,  14, 28],
    s2:       [19,  19, 32],
    accent:   [99, 102, 241],
    accent2:  [129,140, 248],
    text:     [228,228,240],
    text2:    [144,144,176],
    text3:    [85,  85, 106],
    white:    [255,255,255],
    green:    [16, 185, 129],
    border:   [255,255,255],   // used at low alpha
  };

  function rgb(arr) { return `rgb(${arr.join(',')})`; }

  // ── Platform badge colours ────────────────────────────────────────────
  const PLATFORM_COLORS = {
    'META':       { bg:[24,119,242],  label:'facebook · instagram' },
    'INSTAGRAM':  { bg:[193,53,132],  label:'instagram' },
    'GOOGLE':     { bg:[66,133,244],  label:'google search' },
    'YOUTUBE':    { bg:[255,0,0],     label:'youtube' },
    'DISPLAY':    { bg:[16,185,129],  label:'google display' },
  };

  // ── Utility helpers ───────────────────────────────────────────────────
  function hex(arr) {
    return '#' + arr.map(v => v.toString(16).padStart(2,'0')).join('');
  }

  function addPageChrome(doc, W, H, pageTitle, badgeText, variantInfo, pageNum, totalPages) {
    // Full dark background
    doc.setFillColor(...C.bg);
    doc.rect(0, 0, W, H, 'F');

    // ── Top bar ──
    const barH = 14;
    doc.setFillColor(...C.s1);
    doc.rect(0, 0, W, barH, 'F');
    // subtle bottom border on bar
    doc.setDrawColor(255,255,255, 0.08*255);
    doc.setLineWidth(0.2);
    doc.line(0, barH, W, barH);

    // Gem icon
    doc.setFillColor(...C.accent);
    doc.roundedRect(6, 3.5, 7, 7, 1, 1, 'F');
    doc.setTextColor(...C.text);
    doc.setFontSize(5);
    doc.setFont('helvetica','bold');
    doc.text('✦', 9.5, 8.8, {align:'center'});

    // Studio name
    doc.setFontSize(7.5);
    doc.setFont('helvetica','bold');
    doc.setTextColor(...C.text);
    doc.text('Ad Preview Studio', 16, 9);

    // Page title (middle)
    doc.setFontSize(7);
    doc.setFont('helvetica','normal');
    doc.setTextColor(...C.text2);
    doc.text(pageTitle, W/2, 9, {align:'center'});

    // Platform badge (right)
    const pc = PLATFORM_COLORS[badgeText] || { bg:C.accent, label: badgeText.toLowerCase() };
    const badgeW = 22, badgeX = W - badgeW - 6;
    doc.setFillColor(...pc.bg);
    doc.roundedRect(badgeX, 4, badgeW, 6, 1, 1, 'F');
    doc.setTextColor(...C.white);
    doc.setFontSize(5.5);
    doc.setFont('helvetica','bold');
    doc.text(badgeText, badgeX + badgeW/2, 8.2, {align:'center'});

    // ── Bottom bar ──
    const footerY = H - 9;
    doc.setFillColor(...C.s1);
    doc.rect(0, footerY, W, 9, 'F');
    doc.setLineWidth(0.2);
    doc.setDrawColor(...C.s2);
    doc.line(0, footerY, W, footerY);

    // Variant info (left)
    doc.setFontSize(6);
    doc.setFont('helvetica','normal');
    doc.setTextColor(...C.text3);
    doc.text(variantInfo, 8, H - 3.5);

    // Page number (right)
    doc.text(`${pageNum} / ${totalPages}`, W - 8, H - 3.5, {align:'right'});

    // Timestamp (centre)
    const now = new Date();
    const ts = now.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}) +
               '  ' + now.toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit'});
    doc.text(ts, W/2, H - 3.5, {align:'center'});
  }

  // ── Capture a single device-wrap element ─────────────────────────────
  async function captureElement(el) {
    // Temporarily make it fully visible
    const prev = { position: el.style.position, overflow: el.style.overflow };
    el.style.overflow = 'visible';

    const canvas = await html2canvas(el, {
      scale: 2,
      useCORS: true,
      allowTaint: true,
      backgroundColor: null,
      logging: false,
      scrollX: 0,
      scrollY: 0,
    });

    el.style.position = prev.position;
    el.style.overflow = prev.overflow;
    return canvas;
  }

  // ── Draw canvas image centred in available area ───────────────────────
  function drawCanvasInArea(doc, canvas, x, y, availW, availH) {
    const imgData = canvas.toDataURL('image/png');
    const ratio = canvas.width / canvas.height;
    const areaRatio = availW / availH;

    let drawW, drawH;
    if (ratio > areaRatio) {
      drawW = availW;
      drawH = availW / ratio;
    } else {
      drawH = availH;
      drawW = availH * ratio;
    }

    const cx = x + (availW - drawW) / 2;
    const cy = y + (availH - drawH) / 2;
    doc.addImage(imgData, 'PNG', cx, cy, drawW, drawH);
    return { w: drawW, h: drawH, cx, cy };
  }

  // ── Section heading on page ───────────────────────────────────────────
  function drawSectionHeading(doc, text, y, W) {
    doc.setFontSize(7);
    doc.setFont('helvetica','bold');
    doc.setTextColor(...C.accent2);
    doc.text(text.toUpperCase(), 10, y);
    doc.setDrawColor(...C.accent);
    doc.setLineWidth(0.3);
    doc.line(10, y + 1.5, W - 10, y + 1.5);
  }

  // ── Device label pill ─────────────────────────────────────────────────
  function drawDeviceLabel(doc, text, x, y) {
    doc.setFontSize(6);
    doc.setFont('helvetica','normal');
    doc.setTextColor(...C.text3);
    doc.text(text.toUpperCase(), x, y, {align:'center'});
  }

  // ── Summary spec table ────────────────────────────────────────────────
  function drawSpecTable(doc, specs, x, y, W) {
    const rowH = 5.5, colW = (W - 20) / 2;
    let col = 0, rowY = y;
    doc.setFontSize(6);

    specs.forEach((spec, i) => {
      const cx = x + col * (colW + 4);
      // pill bg
      doc.setFillColor(...C.s2);
      doc.roundedRect(cx, rowY - 3.5, colW, 5, 1, 1, 'F');
      doc.setDrawColor(...C.border[0], C.border[1], C.border[2], 18);
      doc.roundedRect(cx, rowY - 3.5, colW, 5, 1, 1, 'S');
      // label
      doc.setTextColor(...C.text3);
      doc.text(spec.label + '  ', cx + 3, rowY, {});
      // value
      doc.setTextColor(...C.accent2);
      const labelW = doc.getTextWidth(spec.label + '  ');
      doc.text(spec.value, cx + 3 + labelW, rowY);

      col++;
      if (col >= 2) { col = 0; rowY += rowH; }
    });

    return rowY + (col > 0 ? rowH : 0);
  }

  // ── Cover page ────────────────────────────────────────────────────────
  function buildCoverPage(doc, W, H, pageTitle, badgeText, brandName, copyLines) {
    doc.setFillColor(...C.bg);
    doc.rect(0, 0, W, H, 'F');

    // accent stripe
    doc.setFillColor(...C.accent);
    doc.rect(0, 0, 3, H, 'F');

    // big title
    doc.setFont('helvetica','bold');
    doc.setFontSize(22);
    doc.setTextColor(...C.text);
    doc.text('Ad Preview', W/2, H*0.3, {align:'center'});

    doc.setFontSize(13);
    doc.setTextColor(...C.accent2);
    doc.text(pageTitle, W/2, H*0.3 + 12, {align:'center'});

    // platform badge large
    const pc = PLATFORM_COLORS[badgeText] || { bg:C.accent };
    doc.setFillColor(...pc.bg);
    doc.roundedRect(W/2 - 20, H*0.3 + 18, 40, 9, 2, 2, 'F');
    doc.setTextColor(...C.white);
    doc.setFontSize(7);
    doc.setFont('helvetica','bold');
    doc.text(badgeText, W/2, H*0.3 + 24, {align:'center'});

    // divider
    doc.setDrawColor(...C.accent);
    doc.setLineWidth(0.4);
    doc.line(W*0.2, H*0.5, W*0.8, H*0.5);

    // copy summary
    doc.setFont('helvetica','bold');
    doc.setFontSize(8);
    doc.setTextColor(...C.text2);
    doc.text('Ad Copy Summary', W/2, H*0.52, {align:'center'});

    doc.setFont('helvetica','normal');
    doc.setFontSize(7);
    doc.setTextColor(...C.text3);
    let cy = H*0.55;
    copyLines.forEach(line => {
      if (!line.trim()) return;
      const wrapped = doc.splitTextToSize(line, W * 0.7);
      doc.text(wrapped, W/2, cy, {align:'center'});
      cy += wrapped.length * 5 + 2;
    });

    // brand name
    if (brandName) {
      doc.setFont('helvetica','bold');
      doc.setFontSize(8);
      doc.setTextColor(...C.accent2);
      doc.text(brandName, W/2, H*0.82, {align:'center'});
    }

    // footer
    doc.setFillColor(...C.s1);
    doc.rect(0, H - 10, W, 10, 'F');
    doc.setFontSize(6);
    doc.setFont('helvetica','normal');
    doc.setTextColor(...C.text3);
    const ts = new Date().toLocaleDateString('en-US',{weekday:'long',year:'numeric',month:'long',day:'numeric'});
    doc.text('Generated by Ad Preview Studio  ·  ' + ts, W/2, H - 4, {align:'center'});
  }

  // ── MAIN EXPORT FUNCTION ──────────────────────────────────────────────
  async function exportPDF(options) {
    const {
      stageId = 'stage',
      pageTitle = 'Ad Preview',
      badgeText = 'META',
      brandName = '',
      copyLines = [],
      specs = [],
      filename = 'ad-preview.pdf',
    } = options;

    // Show loading state
    const btn = document.getElementById('pdfBtn');
    if (btn) { btn.textContent = '⏳ Generating PDF…'; btn.disabled = true; }
    showToastGlobal('Generating PDF — please wait…');

    try {
      await ensureLibs();
      const { jsPDF } = window.jspdf;

      const W = 210, H = 297; // A4 portrait mm
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

      const stage = document.getElementById(stageId);
      if (!stage) throw new Error('Stage not found');

      // Collect all device-wrap elements
      const deviceWraps = stage.querySelectorAll('.device-wrap');
      const totalFrames = deviceWraps.length;

      // ── PAGE 1: Cover ──
      const brandInput = document.getElementById('brandName');
      const brandVal = (brandInput && brandInput.value) || brandName;
      buildCoverPage(doc, W, H, pageTitle, badgeText, brandVal, copyLines);

      // ── Subsequent pages: one device per page ──
      const topBarH = 14, footerH = 9;
      const contentY = topBarH + 4;
      const contentH = H - topBarH - footerH - 8;
      const contentX = 10;
      const contentW = W - 20;

      for (let i = 0; i < deviceWraps.length; i++) {
        const wrap = deviceWraps[i];
        const labelEl = wrap.querySelector('.device-label');
        const labelText = labelEl ? labelEl.textContent.trim() : `Device ${i+1}`;

        doc.addPage();

        // Chrome
        addPageChrome(doc, W, H, pageTitle, badgeText,
          `${labelText}  ·  Variation ${(typeof varIdx !== 'undefined' ? varIdx+1 : 1)}`,
          i + 2, totalFrames + 1);

        // Specs strip on first content page
        let usedY = contentY;
        if (i === 0 && specs.length > 0) {
          drawSectionHeading(doc, 'Ad Specifications', usedY, W);
          usedY += 5;
          usedY = drawSpecTable(doc, specs, contentX, usedY, W);
          usedY += 4;
        }

        // Section heading
        drawSectionHeading(doc, labelText, usedY, W);
        usedY += 6;

        // Draw device label
        drawDeviceLabel(doc, labelText, W/2, usedY + 4);
        usedY += 8;

        // Available area for image
        const availH = H - usedY - footerH - 4;

        try {
          const canvas = await captureElement(wrap);
          drawCanvasInArea(doc, canvas, contentX, usedY, contentW, availH);
        } catch(e) {
          doc.setTextColor(...C.text3);
          doc.setFontSize(8);
          doc.text('Preview could not be captured', W/2, usedY + availH/2, {align:'center'});
        }
      }

      // ── Extra: copy summary page if copyLines provided ──
      if (copyLines.filter(l=>l.trim()).length > 0) {
        doc.addPage();
        addPageChrome(doc, W, H, pageTitle, badgeText, 'Copy Summary', totalFrames + 2, totalFrames + 2);

        let cy = topBarH + 10;
        drawSectionHeading(doc, 'Ad Copy Summary', cy, W);
        cy += 8;

        copyLines.forEach((line, idx) => {
          if (!line.trim()) return;
          // label
          doc.setFontSize(6.5);
          doc.setFont('helvetica','bold');
          doc.setTextColor(...C.accent2);
          doc.text(`#${idx+1}`, contentX, cy);
          // text
          doc.setFont('helvetica','normal');
          doc.setTextColor(...C.text2);
          const wrapped = doc.splitTextToSize(line, contentW - 12);
          doc.text(wrapped, contentX + 8, cy);
          cy += wrapped.length * 5 + 3;

          // separator
          doc.setDrawColor(...C.s2);
          doc.setLineWidth(0.2);
          doc.line(contentX, cy, W - contentX, cy);
          cy += 3;

          if (cy > H - footerH - 10) {
            doc.addPage();
            addPageChrome(doc, W, H, pageTitle, badgeText, 'Copy Summary (cont.)', '…', totalFrames + 2);
            cy = topBarH + 10;
          }
        });
      }

      doc.save(filename);

      if (btn) { btn.textContent = '↓ Download PDF'; btn.disabled = false; }
      showToastGlobal('PDF downloaded successfully ✓');

    } catch (err) {
      console.error('PDF export error:', err);
      if (btn) { btn.textContent = '↓ Download PDF'; btn.disabled = false; }
      showToastGlobal('PDF export failed — try a different browser');
    }
  }

  // ── Global toast helper (works even if page uses different toast ID) ──
  function showToastGlobal(msg) {
    const t = document.getElementById('toast');
    const m = document.getElementById('toastMsg');
    if (t && m) {
      m.textContent = msg;
      t.classList.add('show');
      setTimeout(() => t.classList.remove('show'), 3000);
    }
  }

  return { export: exportPDF };
})();
