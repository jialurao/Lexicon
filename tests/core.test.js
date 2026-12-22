const assert = require("node:assert/strict");
const { assess, isDue, validEntry, mergeEntry, DAY, buildIndex } = require("../web/core.js");
const t = Date.now() - DAY * 100;
const fresh = assess(null, "seen", t);
const a = assess(fresh, "learning", t + 100);
assert.equal(isDue(a, t + DAY), false);
assert.equal(isDue(a, t + 100 + DAY), true);
assert.equal(mergeEntry(a, assess(null, "seen", t + 500)).status, "learning");
assert.equal(mergeEntry(fresh, a).first, t);
assert.equal(mergeEntry(a, assess(fresh, "known", t + 300)).status, "known");
let r = a;
for (const gap of [3, 7, 14, 30, 60, 60]) {
  r = assess(r, "learning", t + 1000, true);
  assert.equal(r.due, t + 1000 + gap * DAY);
}
const reset = assess(r, "learning", t + 2000, false);
assert.equal(reset.stage, 0);
assert.equal(reset.reviews, 7);
assert.equal(reset.due, t + 2000 + DAY);
assert.equal(validEntry(reset), true);
assert.equal(validEntry({ ...reset, stage: 8 }), false);
assert.equal(validEntry({ ...reset, due: 0 }), false);
const word = (word) => ({ word, parts: [["foo", "bar"]], contrast: ["low", "低"] });
const idx = buildIndex(
  [{ words: ["a", "b"].map(word) }, { words: ["c", "d"].map(word) }],
  ["c", "c", "removed"],
);
assert.deepEqual(
  idx.order.map((w) => w.id),
  ["c", "a", "b", "d"],
);
console.log("JS scheduling, merging, order and validation passed.");
