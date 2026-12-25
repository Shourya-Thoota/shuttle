// The bent edge of the glass. A displacement map moves the pixels behind a rounded shape
// towards its centre near the rim, as a thick lens does. Browsers that cannot use a filter
// behind an element keep the plain blur from glass.css.
import { useEffect, useState } from "react";

/** Red moves pixels sideways and green moves them up or down. 128 leaves them in place. */
function lensMap(w: number, h: number, radius: number, rim: number) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!, image = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const px = x + 0.5 - w / 2, py = y + 0.5 - h / 2;
      const qx = Math.max(Math.abs(px) - (w / 2 - radius), 0), qy = Math.max(Math.abs(py) - (h / 2 - radius), 0);
      const flat = !qx && !qy, corner = Math.hypot(qx, qy);
      const inside = flat ? Math.min(w / 2 - Math.abs(px), h / 2 - Math.abs(py)) : radius - corner;
      const bend = inside < 0 || inside > rim ? 0 : (1 - inside / rim) ** 2.4;
      const at = (y * w + x) * 4;
      image.data[at] = 128 - 127 * bend * (corner ? (qx / corner) * Math.sign(px) : 0);
      image.data[at + 1] = 128 - 127 * bend * (corner ? (qy / corner) * Math.sign(py) : 0);
      image.data[at + 2] = 128;
      image.data[at + 3] = 255;
    }
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL();
}

const ns = "http://www.w3.org/2000/svg";
const make = (name: string, attributes: Record<string, string | number>) => {
  const el = document.createElementNS(ns, name);
  for (const [k, v] of Object.entries(attributes)) el.setAttribute(k, String(v));
  return el;
};
let count = 0;

/** Give one fixed element the lens edge. Use it for a few pieces only, because each one costs a filter pass. */
export function useLiquid<T extends HTMLElement>(rim = 18, strength = 34) {
  const [el, ref] = useState<T | null>(null);
  useEffect(() => {
    if (!el || !/Chrome\//.test(navigator.userAgent)) return;
    const id = "lens" + ++count, svg = make("svg", { width: 0, height: 0, "aria-hidden": "true" });
    svg.style.position = "absolute";
    document.body.append(svg);
    let was = "";
    const draw = () => {
      const w = el.offsetWidth, h = el.offsetHeight;
      if (!w || !h || was === w + "x" + h) return;
      was = w + "x" + h;
      const radius = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, w / 2, h / 2);
      const filter = make("filter", { id, x: 0, y: 0, width: w, height: h, filterUnits: "userSpaceOnUse", primitiveUnits: "userSpaceOnUse", "color-interpolation-filters": "sRGB" });
      const map = lensMap(w, h, el.classList.contains("round") ? Math.min(w, h) / 2 : radius, Math.min(rim, h / 2));
      filter.append(
        make("feImage", { href: map, x: 0, y: 0, width: w, height: h, result: "map" }),
        make("feGaussianBlur", { in: "SourceGraphic", stdDeviation: 1.6, result: "soft" }),
        make("feDisplacementMap", { in: "soft", in2: "map", scale: strength, xChannelSelector: "R", yChannelSelector: "G" }),
      );
      svg.replaceChildren(filter);
      el.style.setProperty("--lens", `url(#${id})`);
    };
    const watch = new ResizeObserver(draw);
    watch.observe(el);
    return () => {
      watch.disconnect();
      svg.remove();
      el.style.removeProperty("--lens");
    };
  }, [el]);
  return ref;
}
