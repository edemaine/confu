// Run after the static build. An empty forecast window is valid.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2] ?? "dist";
const announced = new Set();
const predicted = new Set();
const pages = new Set();
for (const name of ["all", "conferences", "submissions", "predictions"]) {
  const text = readFileSync(join(root, "ical", "feeds", name + ".ics"), "utf8");
  const lines = text.replaceAll("\r\n ", "").split("\r\n");
  assert.ok(lines.includes("END:VCALENDAR"), name);
  for (const block of lines.join("\n").split("BEGIN:VEVENT\n").slice(1)) {
    const uid = block.match(/^UID:(.+)$/m)?.[1];
    assert.ok(uid, name);
    if (name === "predictions") {
      assert.match(uid, /@predictions\.confu\.org$/);
      assert.ok(!announced.has(uid) && !predicted.has(uid), uid);
      assert.match(block, /^STATUS:TENTATIVE$/m);
      assert.match(block, /^SUMMARY:\[(Predicted|Possible extension)\] /m);
      assert.match(block, /^DTSTART;VALUE=DATE:\d{8}$/m);
      assert.match(block, /Estimated timing · .* ± (1 week|[236] weeks)\\n/);
      assert.match(block, /(Deadline|Start date) window · /);
      const url = new URL(block.match(/^URL:(.+)$/m)[1]);
      const [series, edition] = url.pathname.split("/").filter(Boolean).slice(-2);
      assert.ok(series && edition, url.href);
      const page = join(root, series, edition, "index.html");
      const gap = block.match(/median historical gap of \d+ days?/);
      if (!pages.has(page) || gap) {
        const html = readFileSync(page, "utf8");
        assert.ok(html.includes('id="edition-title"'), url.href);
        assert.ok(html.includes('class="prediction-info"'), url.href);
        if (gap) {
          assert.ok(html.includes(gap[0]), url.href);
          assert.ok(html.includes(" → ") && block.includes(" → "), url.href);
        }
        pages.add(page);
      }
      predicted.add(uid);
    } else {
      assert.doesNotMatch(uid, /@predictions\.confu\.org$/);
      if (name === "all") announced.add(uid);
      else assert.ok(announced.has(uid), uid);
    }
  }
}
console.log(
  `Checked ${announced.size} announced dates and ${predicted.size} predictions across ${pages.size} edition pages.`,
);
