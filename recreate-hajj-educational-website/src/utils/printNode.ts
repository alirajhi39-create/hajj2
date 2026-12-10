/**
 * Print a DOM node in an isolated hidden iframe (static snapshot).
 * Avoids browser freezes caused by live re-renders, polling, animations and blend modes on the main page.
 */
export function printNode(node: HTMLElement, opts: { landscape?: boolean; title?: string } = {}) {
  const old = document.getElementById("print-frame");
  if (old) old.remove();
  const iframe = document.createElement("iframe");
  iframe.id = "print-frame";
  iframe.setAttribute("aria-hidden", "true");
  // Printable width of A4 at 96dpi with 10mm margins: landscape 277mm ≈ 1047px, portrait 190mm ≈ 718px
  const pageW = opts.landscape ? 1047 : 718;
  Object.assign(iframe.style, { position: "fixed", left: "-20000px", top: "0", width: `${pageW}px`, height: "1200px", border: "0", opacity: "0", pointerEvents: "none" });
  document.body.appendChild(iframe);

  const styles = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]')).map((n) => n.outerHTML).join("\n");
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${opts.title ?? ""}</title>${styles}
<style>
  @page { size: A4 ${opts.landscape ? "landscape" : "portrait"}; margin: 10mm; }
  html, body { background: #fff !important; margin: 0; padding: 0; width: ${pageW}px; overflow: visible !important; }
  #pw { width: ${pageW}px; box-sizing: border-box; overflow: visible; transform-origin: top right; }
  #pw > * { max-width: none !important; width: 100% !important; margin: 0 !important; }
  table { width: 100% !important; border-collapse: collapse; }
  th, td { word-break: break-word; overflow-wrap: anywhere; }
  * { animation: none !important; transition: none !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  img { mix-blend-mode: normal !important; }
  .no-print { display: none !important; }
  table { page-break-inside: auto; } tr { page-break-inside: avoid; }
</style></head><body><div id="pw" dir="rtl">${node.outerHTML}</div></body></html>`;

  const doc = iframe.contentDocument!;
  doc.open(); doc.write(html); doc.close();

  const go = () => {
    const w = iframe.contentWindow!;
    const imgs = Array.from(doc.images);
    Promise.all(imgs.map((im) => (im.complete ? Promise.resolve() : new Promise((r) => { im.onload = im.onerror = () => r(null); }))))
      .then(() => Promise.race([doc.fonts ? doc.fonts.ready.then(() => undefined) : Promise.resolve(), new Promise<void>((r) => setTimeout(r, 2000))]))
      .then(() => {
        // shrink to fit if anything (e.g. a wide table) is still wider than the page
        const pw = doc.getElementById("pw") as HTMLElement | null;
        if (pw) {
          const content = Math.max(pw.scrollWidth, ...Array.from(pw.querySelectorAll("table")).map((t) => (t as HTMLElement).scrollWidth));
          if (content > pageW + 2) {
            const z = pageW / content;
            pw.style.width = `${content}px`;
            (pw.style as CSSStyleDeclaration & { zoom: string }).zoom = String(z);
          }
        }
        setTimeout(() => {
          w.focus();
          w.print();
          setTimeout(() => iframe.remove(), 60_000);
        }, 150);
      });
  };
  if (doc.readyState === "complete") go(); else iframe.onload = go;
}
