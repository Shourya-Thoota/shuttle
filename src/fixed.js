import editorial from "../filters/editorial.json" with { type: "json" };
import vendors from "../filters/vendor-domains.json" with { type: "json" };

export const fixed = [...editorial];
for (const [category, domains] of Object.entries(vendors)) {
  for (let start = 0; start < domains.length; start += 250) {
    fixed.push({ category, domains: domains.slice(start, start + 250) });
  }
}
