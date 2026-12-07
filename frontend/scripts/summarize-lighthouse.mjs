// Reads every lighthouse-results/*.json and prints one table: scores and the three speed numbers.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = new URL("../lighthouse-results/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const files = readdirSync(dir).filter((file) => file.endsWith(".json")).sort();

const score = (report, id) => Math.round((report.categories[id]?.score ?? 0) * 100);
const ms = (report, id) => Math.round(report.audits[id]?.numericValue ?? 0);
const cls = (report) => (report.audits["cumulative-layout-shift"]?.numericValue ?? 0).toFixed(3);

const rows = files.map((file) => {
  const report = JSON.parse(readFileSync(join(dir, file), "utf8"));
  return {
    page: file.replace(/^lh-|\.json$/g, ""),
    perf: score(report, "performance"),
    a11y: score(report, "accessibility"),
    bestPractices: score(report, "best-practices"),
    seo: score(report, "seo"),
    LCPs: (ms(report, "largest-contentful-paint") / 1000).toFixed(2),
    CLS: cls(report),
    TBTms: ms(report, "total-blocking-time"),
  };
});

console.table(rows);
const failing = rows.filter((row) => row.perf < 85 || row.a11y < 95 || row.bestPractices < 95 || row.seo < 95);
console.log(failing.length ? `Below target: ${failing.map((row) => row.page).join(", ")}` : "Every page meets the targets.");