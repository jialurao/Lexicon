// A word's spelling, not the order of its file, identifies its progress.
const DAY = 86400000,
  intervals = [1, 3, 7, 14, 30, 60];
const readable = { new: "未学", seen: "已浏览", learning: "复习中", known: "已认识" };
const dayKey = (ms) => {
  const d = new Date(ms);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].join("-");
};
function buildIndex(groups, firstWords) {
  const byId = new Map(),
    order = [];
  for (const g of groups)
    for (const w of g.words) {
      const id = w.word;
      const search = [
        w.word,
        w.zh,
        w.en,
        w.note,
        w.phrase,
        g.topic,
        w.parts.flat().join(" "),
        w.contrast.join(" "),
        (w.additional || []).flat().join(" "),
        (w.extraContrasts || []).flat().join(" "),
      ]
        .join(" ")
        .toLowerCase();
      byId.set(id, { ...w, id, search, g });
    }
  const seen = new Set();
  const push = (w) => {
    if (w && byId.has(w) && !seen.has(w)) {
      seen.add(w);
      order.push(byId.get(w));
    }
  };
  firstWords.forEach(push);
  // Interleave groups so one comparison does not immediately give away the next prompt.
  for (let j = 0; j < Math.max(...groups.map((g) => g.words.length)); j++)
    for (const g of groups) push(g.words[j]?.word);
  return { byId, order };
}
function assess(old, status, now = Date.now(), score = null) {
  const prev = old || { status: "seen", first: now, reviews: 0, stage: 0, due: 0, updated: 0 };
  const stage = score === true ? Math.min(5, prev.stage + 1) : 0;
  return {
    ...prev,
    status,
    stage,
    updated: Math.max(prev.updated + 1, now),
    due: status === "learning" ? now + intervals[stage] * DAY : 0,
    reviews: prev.reviews + (score === null ? 0 : 1),
  };
}
function validEntry(x) {
  return (
    x &&
    ["known", "learning", "seen"].includes(x.status) &&
    ["first", "updated", "stage", "reviews", "due"].every(
      (k) => Number.isSafeInteger(x[k]) && x[k] >= 0,
    ) &&
    x.stage <= 5 &&
    x.first > 0 &&
    x.first <= x.updated &&
    x.updated <= Date.now() + DAY &&
    x.due < 9e14 &&
    x.reviews <= 1000000 &&
    (x.status !== "learning" || x.due > 0)
  );
}
function cleanEntry(x) {
  return Object.fromEntries(
    ["status", "first", "updated", "stage", "reviews", "due"].map((k) => [k, x[k]]),
  );
}
// Merely browsing on a second device must not clear an explicit decision.
function mergeEntry(x, y) {
  if (!x) return cleanEntry(y);
  const win =
    (x.status === "seen") !== (y.status === "seen")
      ? x.status === "seen"
        ? y
        : x
      : y.updated > x.updated
        ? y
        : x;
  return {
    ...cleanEntry(win),
    first: Math.min(x.first, y.first),
    reviews: Math.max(x.reviews, y.reviews),
  };
}
function isDue(r, now = Date.now()) {
  return r?.status === "learning" && r.due <= now;
}
if (typeof module !== "undefined")
  module.exports = { assess, validEntry, mergeEntry, isDue, buildIndex, DAY, intervals };
