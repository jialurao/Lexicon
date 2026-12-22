function pickNew(history = true) {
  const id = getNew()[0]?.id || null;
  if (history && prefs.current && prefs.current !== id)
    prefs.trail = [...prefs.trail.slice(-99), prefs.current];
  prefs.current = id;
  if (id) changed(id, assess(null, "seen"));
  else save();
}
function navigate(name) {
  state.page = name;
  state.review = null;
  state.revealed = false;
  state.early = false;
  state.session.clear();
  render();
  window.scrollTo(0, 0);
}
function refreshRemote() {
  if (state.page === "library") {
    renderList();
    updateNav();
  } else render();
}
function action(name) {
  switch (name) {
    case "next":
      if (getNew().length) {
        pickNew();
        render();
        window.scrollTo(0, 0);
      }
      break;
    case "prev": {
      const prior = prefs.trail.pop();
      if (!byId.has(prior)) break;
      prefs.current = prior;
      save();
      render();
      window.scrollTo(0, 0);
      break;
    }
    case "settings":
      settings();
      break;
    case "close":
      $("modal").close();
      break;
    case "more":
      state.limit += 60;
      renderList();
      break;
    case "reveal":
      state.revealed = true;
      render();
      window.scrollTo(0, 0);
      break;
    case "early":
      state.early = true;
      state.review = null;
      state.session.clear();
      render();
      break;
    case "export":
      download();
      break;
    case "import":
      $("fileInput").click();
      break;
    case "sync":
      sync().then(() => {
        if ($("syncInfo"))
          $("syncInfo").firstChild.textContent = connected
            ? "已连接本地服务。"
            : "本地服务未连接。";
      });
      break;
    case "back":
      state.details.pop();
      viewDetail(state.details.at(-1), true);
      break;
  }
}
function mark(id, value) {
  if (!id || !byId.has(id)) return;
  if (value === status(id)) {
    toast(value === "learning" ? "已在复习队列中" : "已标记为认识");
    return;
  }
  changed(id, assess(records[id], value));
  toast(value === "learning" ? "已加入复习，明天再见" : "已标记为认识");
  if ($("modal").open) {
    const y = $("modal").scrollTop;
    viewDetail(id, true);
    $("modal").scrollTop = y;
  }
  refreshRemote();
}
function grade(remember) {
  const id = state.review;
  if (!id || !state.revealed || status(id) !== "learning") return;
  const p = assess(records[id], "learning", Date.now(), remember);
  changed(id, p);
  state.session.add(id);
  state.review = null;
  state.revealed = false;
  render();
  window.scrollTo(0, 0);
  toast("下次复习 · " + dateStr(p.due));
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b || b.disabled || !initialized) return;
  const d = b.dataset;
  if (d.page) navigate(d.page);
  if (d.act) action(d.act);
  if (d.say) say(d.say, d.accent);
  if (d.detail) viewDetail(d.detail, $("modal").open);
  if (d.mark) mark(d.id, d.mark);
  if (d.grade) grade(d.grade === "ok");
});
document.addEventListener("change", (e) => {
  const t = e.target;
  if (["book", "cat"].includes(t.id)) {
    prefs[t.id === "book" ? "book" : "category"] = t.value;
    prefs.trail = [];
    if (!byId.has(prefs.current) || !isMatch(byId.get(prefs.current))) pickNew(false);
    save();
    render();
  }
  if (t.id === "status") {
    state.filter = t.value;
    state.limit = 60;
    renderList();
  }
  if (t.id === "fileInput") {
    const f = t.files[0];
    t.value = "";
    importBackup(f);
  }
});
document.addEventListener("keydown", (e) => {
  if (
    !initialized ||
    e.repeat ||
    e.ctrlKey ||
    e.altKey ||
    e.metaKey ||
    $("modal").open ||
    e.target.matches("input,select,textarea")
  )
    return;
  const key = e.key.toLowerCase();
  if (key === " " && e.target.closest("button")) return;
  if (key === "s" && ["learn", "review"].includes(state.page)) {
    say(state.page === "learn" ? prefs.current : state.review);
    return;
  }
  if (state.page === "review" && key === " " && !state.revealed && state.review) {
    e.preventDefault();
    action("reveal");
  }
  if (state.page !== "learn") return;
  if (["n", " "].includes(key)) {
    e.preventDefault();
    action("next");
  }
  if (key === "p") action("prev");
  if (key === "1") mark(prefs.current, "known");
  if (key === "2") mark(prefs.current, "learning");
});
async function init() {
  if (!cats.includes(prefs.category)) prefs.category = "全部";
  if (!books.includes(prefs.book)) prefs.book = "全部";
  prefs.trail = prefs.trail.filter((id) => byId.has(id));
  if (shared) $("app").textContent = "正在读取本地进度…";
  await sync();
  // On a new device reopen the latest browsed card, without spending another new word.
  if (!byId.has(prefs.current) || !isMatch(byId.get(prefs.current))) {
    const recent = recordsList()
      .filter(isMatch)
      .sort((a, b) => records[b.id].updated - records[a.id].updated)[0];
    if (recent && status(recent.id) === "seen") prefs.current = recent.id;
    else pickNew(false);
  }
  initialized = true;
  save();
  render();
  if (!persistent) toast("浏览器限制了本地保存，请导出进度");
  if (shared) {
    setInterval(() => {
      if (document.visibilityState === "visible") sync();
    }, 12000);
    window.addEventListener("online", sync);
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      if (shared) sync();
      updateNav();
      if (state.page === "review" && !state.revealed) perReview();
    } else flush();
  });
}
init();
