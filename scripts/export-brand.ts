import { writeFileSync } from "node:fs";
import sharp from "sharp";
import { brandName, inscription, layouts, monogram } from "../components/brand/art";

// Regenerate the portable outlined print artwork and Next.js icons from the same paths.
async function exportBrand() {
  for (const [tone, [ink,gold,rose]] of Object.entries({
    light: ["#241c19","#936626","#96544a"], dark: ["#fff6e9","#edca8c","#e7a899"],
  })) {
    for (const [name, layout] of Object.entries(layouts)) {
      if (name === "favicon") continue;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${layout.box}" role="img"><title>${brandName}</title><g transform="${layout.mark || "translate(0)"}"><path fill="${gold}" fill-rule="evenodd" d="${monogram.initial}"/><path fill="${rose}" d="${monogram.curve}"/></g>${layout.type ? `<g transform="${layout.type}"><path fill="${ink}" fill-rule="evenodd" d="${inscription.ritu}"/><path fill="none" stroke="${ink}" stroke-width="1.85" stroke-linejoin="round" d="${inscription.glam}"/><path fill="none" stroke="${gold}" stroke-width="1.35" d="${inscription.rules}"/></g>` : ""}</svg>`;
      writeFileSync(`public/brand/${name}-${tone}.svg`,svg);
    }
  }
  const icon = (app:boolean) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><title>${brandName}</title><rect width="100" height="100" rx="${app?0:18}" fill="#251b19"/><g transform="${app?"translate(10 10) scale(.8)":"translate(2 2) scale(.96)"}" stroke-width="${app?0:1.7}" stroke-linejoin="round"><path fill="#f3d59d" stroke="#f3d59d" fill-rule="evenodd" d="${monogram.initial}"/><path fill="#f1b6a8" stroke="#f1b6a8" d="${monogram.curve}"/></g></svg>`;
  writeFileSync("app/icon.svg",icon(false));
  for (const size of [180,192,512]) {
    await sharp(Buffer.from(icon(true)),{density:600}).resize(size,size).png()
      .toFile(size===180?"app/apple-icon.png":`public/brand/icon-${size}.png`);
  }
}
void exportBrand();
