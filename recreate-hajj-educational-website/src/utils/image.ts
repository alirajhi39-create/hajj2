function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { res(img); setTimeout(() => URL.revokeObjectURL(url), 1000); };
    img.onerror = rej;
    img.src = url;
  });
}

/** Trim white margins, clean background, scale to fit; returns a data URL. */
function render(img: HTMLImageElement, maxW: number, maxH: number, type: string, q: number, ink = true) {
  // 1) find ink bounding box on a working canvas
  const W = Math.min(img.naturalWidth, 1200);
  const H = Math.round((img.naturalHeight / img.naturalWidth) * W);
  const w = document.createElement("canvas"); w.width = W; w.height = H;
  const wc = w.getContext("2d")!;
  wc.fillStyle = "#fff"; wc.fillRect(0, 0, W, H); wc.drawImage(img, 0, 0, W, H);
  const data = wc.getImageData(0, 0, W, H);
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    const g = data.data[i] * 0.3 + data.data[i + 1] * 0.59 + data.data[i + 2] * 0.11;
    if (g < 170) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 <= x0 || y1 <= y0) { x0 = 0; y0 = 0; x1 = W - 1; y1 = H - 1; }
  const pad = 6; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(W - 1, x1 + pad); y1 = Math.min(H - 1, y1 + pad);
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
  const s = Math.min(1, maxW / cw, maxH / ch);
  // 2) draw cropped + scaled, convert to clean ink on white
  const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(cw * s)); c.height = Math.max(1, Math.round(ch * s));
  const cc = c.getContext("2d")!;
  cc.fillStyle = "#fff"; cc.fillRect(0, 0, c.width, c.height);
  cc.drawImage(w, x0, y0, cw, ch, 0, 0, c.width, c.height);
  if (ink) {
    const d = cc.getImageData(0, 0, c.width, c.height);
    for (let i = 0; i < d.data.length; i += 4) {
      const g = d.data[i] * 0.3 + d.data[i + 1] * 0.59 + d.data[i + 2] * 0.11;
      const v = g > 185 ? 255 : Math.round(g * 0.45); // white paper → pure white, strokes → dark
      d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
    }
    cc.putImageData(d, 0, 0);
  }
  return c.toDataURL(type, q);
}

/** Returns a nice local version + a tiny version (≤ ~3KB) that can be sent to student devices. */
export async function prepareSignature(file: File): Promise<{ full: string; small: string }> {
  const img = await loadImage(file);
  const full = render(img, 600, 220, "image/png", 1);
  let small = "";
  for (const [mw, mh] of [[280, 90], [230, 75], [190, 62], [150, 50]]) {
    for (const q of [0.6, 0.45, 0.3]) {
      let d = render(img, mw, mh, "image/webp", q);
      if (!d.startsWith("data:image/webp")) d = render(img, mw, mh, "image/jpeg", q);
      small = d;
      if (d.length <= 3200) return { full, small };
    }
  }
  return { full, small: small.length <= 3600 ? small : "" };
}
