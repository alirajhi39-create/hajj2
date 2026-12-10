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
  Object.assign(iframe.style, { position: "fixed", right: "0", bottom: "0", width: "0", height: "0", border: "0", visibility: "hidden" });
  document.body.appendChild(iframe);

  const styles = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]')).map((n) => n.outerHTML).join("\n");
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${opts.title ?? ""}</title>${styles}
<style>
  @page { size: A4 ${opts.landscape ? "landscape" : "portrait"}; margin: 10mm; }
  html, body { background: #fff !important; margin: 0; }
  * { animation: none !important; transition: none !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  img { mix-blend-mode: normal !important; }
  .no-print { display: none !important; }
  table { page-break-inside: auto; } tr { page-break-inside: avoid; }
</style></head><body><div dir="rtl" style="padding:0 2mm">${node.outerHTML}</div></body></html>`;

  const doc = iframe.contentDocument!;
  doc.open(); doc.write(html); doc.close();

  const go = () => {
    const w = iframe.contentWindow!;
    const imgs = Array.from(doc.images);
    Promise.all(imgs.map((im) => (im.complete ? Promise.resolve() : new Promise((r) => { im.onload = im.onerror = () => r(null); }))))
      .then(() => Promise.race([doc.fonts ? doc.fonts.ready.then(() => undefined) : Promise.resolve(), new Promise<void>((r) => setTimeout(r, 2000))]))
      .then(() => {
        setTimeout(() => {
          w.focus();
          w.print();
          setTimeout(() => iframe.remove(), 60_000);
        }, 150);
      });
  };
  if (doc.readyState === "complete") go(); else iframe.onload = go;
}
