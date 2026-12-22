// No accounts or remote endpoints. Only use the server if it explicitly built this page.
const payload = JSON.parse(document.getElementById("payload").textContent);
const { byId, order } = buildIndex(payload.groups, payload.first);
const mode = payload.mode;
const shared = mode !== "file";
const $ = (id) => document.getElementById(id);
const storeKey = "lexicon-local-2:" + mode;
let persistent = true,
  connected = false,
  initialized = false;
function readLocal() {
  try {
    return JSON.parse(localStorage.getItem(storeKey)) || {};
  } catch {
    persistent = false;
    return {};
  }
}
const local = readLocal(),
  records = Object.create(null);
function mergeRecords(src) {
  let n = 0;
  for (const [id, p] of Object.entries(src || {})) {
    if (!validEntry(p) || id.length > 96 || !/^[a-zé]+(?:[ -][a-zé]+)*$/.test(id)) continue;
    const m = mergeEntry(records[id], p);
    if (JSON.stringify(m) !== JSON.stringify(records[id])) {
      records[id] = m;
      n++;
    }
  }
  return n;
}
mergeRecords(local.records);
const prefs = {
  category: "全部",
  book: "全部",
  accent: "us",
  rate: 1,
  current: null,
  trail: [],
  ...local.prefs,
};
if (!Array.isArray(prefs.trail)) prefs.trail = [];
let busy = false,
  again = false,
  timer,
  dirty = new Set(Object.keys(records));
function label() {
  $("syncLabel").textContent = shared
    ? connected
      ? mode === "lan"
        ? "局域网同步"
        : "电脑存储"
      : "暂存本机"
    : persistent
      ? "本机存储"
      : "临时会话";
  $("dataBtn").classList.toggle("warn", !persistent || (shared && !connected));
}
function save() {
  try {
    localStorage.setItem(storeKey, JSON.stringify({ prefs, records }));
    persistent = true;
  } catch {
    persistent = false;
  }
  label();
}
function changed(id, record) {
  records[id] = record;
  dirty.add(id);
  save();
  scheduleSync();
}
function scheduleSync() {
  if (!shared) return;
  clearTimeout(timer);
  timer = setTimeout(sync, 70);
}
async function sync() {
  if (!shared) {
    label();
    return;
  }
  if (busy) {
    again = true;
    return;
  }
  busy = true;
  const batch = Object.fromEntries([...dirty].map((k) => [k, records[k]]));
  const controller = new AbortController(),
    deadline = setTimeout(() => controller.abort(), 4000);
  try {
    const opts = dirty.size
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(batch),
        }
      : {};
    const res = await fetch("/progress", { ...opts, cache: "no-store", signal: controller.signal });
    if (!res.ok) throw Error("sync " + res.status);
    const ans = await res.json();
    if (!ans.records) throw Error("bad response");
    for (const id of Object.keys(batch)) if (records[id] === batch[id]) dirty.delete(id);
    const delta = mergeRecords(ans.records);
    connected = true;
    save();
    if (delta && initialized) refreshRemote();
  } catch {
    connected = false;
    label();
  } finally {
    clearTimeout(deadline);
    busy = false;
    if (again) {
      again = false;
      scheduleSync();
    }
  }
}
function download() {
  const data = JSON.stringify(
    { format: "lexicon-local", version: 2, exported: new Date().toISOString(), records },
    null,
    2,
  );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type: "application/json" }));
  a.download = "Lexicon-" + dayKey(Date.now()) + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
async function importBackup(file) {
  if (!file) return;
  try {
    if (file.size > 5000000) throw Error("备份文件过大");
    const raw = JSON.parse(await file.text());
    const data = raw.format === "lexicon-local" && raw.version === 2 ? raw.records : raw.progress;
    if (
      !data ||
      typeof data !== "object" ||
      Array.isArray(data) ||
      Object.entries(data).some(
        ([id, x]) => !validEntry(x) || id.length > 96 || !/^[a-zé]+(?:[ -][a-zé]+)*$/.test(id),
      )
    )
      throw Error("不是有效的 Lexicon 进度文件");
    if (!confirm("合并 " + Object.keys(data).length + " 条记录？同一单词保留较新的学习决定。"))
      return;
    const delta = mergeRecords(data);
    Object.keys(records).forEach((id) => dirty.add(id));
    save();
    scheduleSync();
    if (state.page === "learn" && records[prefs.current]?.status !== "seen") pickNew();
    $("modal").close();
    render();
    toast("已合并 " + delta + " 条记录");
  } catch (e) {
    alert(e instanceof SyntaxError ? "文件不是可读取的 JSON。" : e.message);
  }
}
function flush() {
  if (shared && dirty.size > 0 && dirty.size <= 180) {
    const batch = Object.fromEntries([...dirty].map((k) => [k, records[k]]));
    fetch("/progress", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(batch),
      keepalive: true,
    }).catch(() => {});
  }
}
window.addEventListener("pagehide", flush);
window.addEventListener("storage", (e) => {
  if (e.key === storeKey && e.newValue && mergeRecords(readLocal().records)) {
    save();
    if (initialized) refreshRemote();
  }
});
