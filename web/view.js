const chars = LEXICON_ICONS;
const ico = (k) =>
  '<i aria-hidden="true">' + String.fromCodePoint(parseInt(chars[k] || "eb7d", 16)) + "</i>";
const esc = (x) =>
  String(x ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
const state = {
  page: "learn",
  review: null,
  revealed: false,
  early: false,
  session: new Set(),
  q: "",
  filter: "all",
  limit: 60,
  details: [],
};
const pages = {
  learn: ["book-open", "学新词"],
  review: ["history", "复习"],
  library: ["stack", "词库"],
  stats: ["bar-chart-2", "进度"],
};
const cats = ["全部", "学术", "政经", "论述", "通识"];
const books = ["全部", ...new Set(order.flatMap((w) => w.tags))];
const catLabel = {
  全部: "综合",
  学术: "学术研究",
  论述: "写作论证",
  政经: "政治经济",
  通识: "进阶通识",
};
const status = (id) => records[id]?.status || "new";
const nfmt = (n) => n.toLocaleString("en-US");
const isMatch = (w) =>
  (prefs.category === "全部" || w.g.category === prefs.category) &&
  (prefs.book === "全部" || w.tags.includes(prefs.book));
const getNew = () => order.filter((w) => isMatch(w) && !records[w.id]);
const recordsList = () => order.filter((w) => records[w.id]);
const due = () =>
  order.filter((w) => isDue(records[w.id])).sort((a, b) => records[a.id].due - records[b.id].due);
const dateStr = (ms) =>
  new Date(ms).toLocaleDateString("zh-CN", { month: "short", day: "numeric" });
const stringOption = (k, name, chosen) =>
  '<option value="' +
  esc(k) +
  '" ' +
  (k === chosen ? "selected" : "") +
  ">" +
  esc(name) +
  "</option>";
let toastTimer;
function toast(s) {
  $("toast").textContent = s;
  $("toast").classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").classList.remove("on"), 2400);
}
function updateNav() {
  const count = due().length;
  $("nav").innerHTML = Object.entries(pages)
    .map(
      ([k, [ic, name]]) =>
        `<button data-page="${k}" ${state.page === k ? 'aria-current="page"' : ""}>${ico(ic)}<span>${name}</span>${k === "review" && count > 0 ? "<b>" + count + "</b>" : ""}</button>`,
    )
    .join("");
}
function openDialog(title, html, wide = true) {
  const m = $("modal");
  $("dialogTitle").textContent = title;
  $("modalBody").innerHTML = html;
  m.classList.toggle("wide", wide);
  if (!m.open) m.showModal();
  m.scrollTop = 0;
}
function sound(w) {
  return `<div class="phon"><span class="ipa" title="美式音标">/${esc(w.ipa)}/</span><div class="voices">${["us", "gb"].map((ac) => `<button data-say="${w.id}" data-accent="${ac}" aria-label="朗读 ${w.id} ${ac === "us" ? "美音" : "英音"}">${ico("volume-up")}${ac === "us" ? "美" : "英"}</button>`).join("")}</div></div>`;
}
function topWord(w, blind = false) {
  const p = records[w.id],
    tag = p?.status;
  return `<div class="wordtop"><div class="tagrow"><span class="topic">${esc(catLabel[w.g.category] || w.g.category)}</span>${blind ? "" : esc(w.g.topic)} <span class="status">${tag === "learning" ? ico("time") + " 复习中" : tag === "known" ? ico("check") + " 已认识" : ""}</span></div>
    <h1 class="word ${w.word.length > 12 ? "long" : ""}" lang="en">${esc(w.word)}</h1>${sound(w)}</div>`;
}
function compare(w) {
  const m = w.g.words.filter((x) => x.word !== w.word);
  const list = [...(w.additional || []), ...m.map((x) => [x.word, x.zh, x.phrase])];
  return `<section class="syn"><h2>${ico("exchange")}近义与易混辨析</h2>${w.g.distinction ? '<p class="distinction">' + esc(w.g.distinction) + "</p>" : ""}<div class="rel">${list
    .map(([term, z, phrase]) => {
      const target = byId.has(term) ? ' data-detail="' + term + '"' : "";
      const tag = target ? "button" : "div";
      return `<${tag} class="synrow"${target}><span class="synword"><strong lang="en">${esc(term)}</strong>${target ? ico("arrow-right-s") : ""}</span><span class="synzh">${esc(z)}</span><span class="phrase" lang="en">${esc(phrase)}</span></${tag}>`;
    })
    .join("")}</div>
  <div class="ant"><h2>${ico("contrast-2")}${w.kind === "opposite" ? "反义词" : w.kind === "context" ? "语境对照" : "反义与语境对照"}</h2>${[w.contrast, ...(w.extraContrasts || [])].map(([a, b]) => `<div class="antline">${byId.has(a) ? '<button class="link" data-detail="' + a + '">' + esc(a) + "</button>" : "<strong>" + esc(a) + "</strong>"}<span>${esc(b)}</span></div>`).join("")}</div>
  </section>`;
}
function card(w) {
  const rootMode =
    w.parts.length === 1
      ? "整词来源"
      : w.parts
            .map((p) => p[0])
            .join("")
            .toLowerCase() === w.id
        ? "构词拆解"
        : "词源形式";
  const parts = w.parts
    .map(
      ([f, m]) =>
        `<div class="piece"><strong lang="en">${esc(f)}</strong><span>${esc(m)}</span></div>`,
    )
    .join('<span class="plus">+</span>');
  const first = w.zh.split("，");
  return `<article class="card"><div class="primary">${topWord(w)}
    <section class="definition"><div><em lang="en">${esc(w.g.pos)}</em><b>${esc(first.shift())}</b>${first.length ? "<span>，" + esc(first.join("，")) + "</span>" : ""}</div>
      <p lang="en">${esc(w.en)}</p><div class="usage">${ico("book-mark")}<span lang="en">${esc(w.phrase)}</span></div></section>
    <section class="roots"><h2>${ico("node-tree")}词根与词源 <small>${rootMode}</small></h2><div class="parts ${w.parts.length > 3 ? "many" : ""}">${parts}</div>
      ${w.note ? '<p class="note">' + esc(w.note) + "</p>" : ""}</section>
    <section class="example"><h2>${ico("chat-quote")}语境例句</h2><p lang="en">${highlight(w.example[0], w.word)}</p><p class="sub">${esc(w.example[1])}</p></section>
  </div>${compare(w)}</article>`;
}
function highlight(sentence, word) {
  const stem = word.length < 5 ? word : word.replace(/(?:e|y)$/, "");
  const i = sentence.toLowerCase().search(new RegExp("\\b" + stem));
  if (i < 0) return esc(sentence);
  const len = sentence.slice(i + stem.length).match(/^[a-zé]*/i)[0].length + stem.length;
  return (
    esc(sentence.slice(0, i)) +
    "<mark>" +
    esc(sentence.slice(i, i + len)) +
    "</mark>" +
    esc(sentence.slice(i + len))
  );
}
function empty(title, body, button = "") {
  return `<div class="panel empty">${ico("checkbox-circle")}<h2>${title}</h2><p>${body}</p>${button}</div>`;
}
function markButtons(w) {
  const st = status(w.id);
  return `<button data-mark="learning" data-id="${w.id}" aria-pressed="${st === "learning"}" class="btn review">${ico(st === "learning" ? "bookmark-fill" : "bookmark")}${st === "learning" ? "已加复习" : "加入复习"}</button>
    <button data-mark="known" data-id="${w.id}" aria-pressed="${st === "known"}" class="btn">${ico(st === "known" ? "checkbox-circle-fill" : "check")}已认识</button>`;
}
function learn() {
  const left = getNew().length,
    w = byId.get(prefs.current),
    done = recordsList().length;
  const today = recordsList().filter(
    (x) => dayKey(records[x.id].first) === dayKey(Date.now()),
  ).length;
  $("app").innerHTML = `<div class="studyTop">
    <div class="filters"><select aria-label="选择主题" id="cat">${cats.map((c) => stringOption(c, catLabel[c], prefs.category)).join("")}</select>
    <select aria-label="筛选词书" id="book">${books.map((c) => stringOption(c, c === "全部" ? "全部词库" : c === "原版" ? "初版精选" : c, prefs.book)).join("")}</select></div>
    <div class="meter"><div><span>今日新词 <b>${today}</b></span><span>已浏览 <b>${nfmt(done)}</b> / ${nfmt(order.length)}</span></div><div class="track"><b style="width:${(100 * done) / order.length}%"></b></div></div>
    </div>
    ${w ? card(w) : empty("当前范围已学完", "你可以切换主题、查看词库，或继续巩固已学词汇。", '<button class="btn main" data-page="review">去复习</button>')}`;
  $("controls").innerHTML = `<div class="wrap row">
    <button class="prev" data-act="prev" ${prefs.trail.length ? "" : "disabled"} aria-label="上一词">${ico("history")}<span>上一词</span></button>
    <span class="spacer"></span>
    ${w ? markButtons(w) : ""}
    <button class="btn main" data-act="next" ${left ? "" : "disabled"} title="当前范围剩余 ${left} 个新词">${left ? "下一个新词" : "已学完"} <kbd>N</kbd></button>
    </div>`;
}
function perReview() {
  const queue = due(),
    now = Date.now(),
    all = order
      .filter((w) => status(w.id) === "learning")
      .sort((a, b) => records[a.id].due - records[b.id].due);
  if (state.early && queue.length) state.early = false;
  const available = state.early ? all.filter((w) => !state.session.has(w.id)) : queue;
  if (!available.some((w) => w.id === state.review)) {
    state.review = available[0]?.id || null;
    state.revealed = false;
  }
  const w = byId.get(state.review);
  const intro = `<div class="heading"><h1>${state.early ? "提前复习" : "间隔复习"}</h1><span>${available.length} 词待复习 · 队列共 ${all.length} 词</span></div>`;
  $("controls").innerHTML = "";
  if (!w) {
    const next = all[0];
    const msg = next
      ? "下次复习在 " +
        new Date(records[next.id].due).toLocaleString("zh-CN", {
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }) +
        "。"
      : "学习时点“加入复习”，明天就能在这里回想词义。";
    $("app").innerHTML =
      intro +
      empty(
        state.early ? "本轮复习完成" : "当前没有到期词",
        msg,
        `<div class="actions">${next ? '<button class="btn" data-act="early">提前复习</button>' : ""}<button class="btn main" data-page="learn">学新词</button></div>`,
      );
    return;
  }
  if (!state.revealed) {
    $("app").innerHTML =
      intro +
      `<div class="panel recall">${topWord(w, true)}<p>想一想它的意思和常用搭配。</p><button class="btn main" data-act="reveal">${ico("eye")} 查看答案</button></div>`;
    return;
  }
  const gap = intervals[Math.min(records[w.id].stage + 1, 5)];
  $("app").innerHTML = intro + card(w);
  $("controls").innerHTML =
    `<div class="wrap row"><span class="spacer"></span><button class="btn" data-grade="again">忘了 · 明天</button><button class="btn main" data-grade="ok">记得 · ${gap} 天后</button></div>`;
}
function listRow(w) {
  return `<button class="item" data-detail="${w.id}"><strong lang="en">${esc(w.id)}</strong><span>${esc(w.zh)}</span><small>${readable[status(w.id)]}</small>${ico("arrow-right-s")}</button>`;
}
function library() {
  $("app").innerHTML = `<div class="heading"><h1>词库</h1><span id="found"></span></div>
  <div class="searchbar"><label>${ico("search")}<input id="q" autocomplete="off" type="search" aria-label="搜索词库" placeholder="搜单词、中文、搭配或词根" value="${esc(state.q)}"></label>
  <select id="status" aria-label="学习状态">${Object.entries({ all: "全部状态", ...readable })
    .map(([k, n]) => stringOption(k, n, state.filter))
    .join("")}</select></div>
  <div class="panel list" id="results"></div>`;
  $("q").oninput = () => {
    state.q = $("q").value;
    state.limit = 60;
    renderList();
  };
  renderList();
}
function renderList() {
  const q = state.q.toLowerCase().trim();
  const list = order.filter(
    (w) => (state.filter === "all" || status(w.id) === state.filter) && w.search.includes(q),
  );
  list.sort(
    (a, b) =>
      Number(b.id === q) - Number(a.id === q) ||
      Number(b.id.startsWith(q)) - Number(a.id.startsWith(q)) ||
      a.id.localeCompare(b.id),
  );
  $("found").textContent = nfmt(list.length) + " 个词条";
  $("results").innerHTML =
    (list.slice(0, state.limit).map(listRow).join("") ||
      '<p class="blank">没有匹配的词条，请尝试其他关键词。</p>') +
    (list.length > state.limit ? '<button class="more" data-act="more">显示更多</button>' : "");
}
function stats() {
  const a = recordsList();
  const metrics = [
    ["已浏览", a.length],
    ["已认识", a.filter((w) => status(w.id) === "known").length],
    ["复习中", a.filter((w) => status(w.id) === "learning").length],
    ["复习次数", a.reduce((n, w) => n + records[w.id].reviews, 0)],
  ];
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - 6 + i);
    return [d, a.filter((w) => dayKey(records[w.id].first) === dayKey(d)).length];
  });
  const max = Math.max(1, ...days.map((d) => d[1]));
  $("app").innerHTML =
    `<div class="heading"><h1>学习进度</h1><button class="btn" data-act="export">${ico("download-2")}导出进度</button></div>
  <div class="metrics">${metrics.map(([t, v]) => '<div class="panel">' + t + "<b>" + v + "</b></div>").join("")}</div>
  <div class="columns"><div class="panel chart"><h2>最近七天的新词</h2><div class="bars">${days.map(([d, c]) => `<div>${c}<b style="height:${Math.max(2, (108 * c) / max)}px"></b>${d.getMonth() + 1}/${d.getDate()}</div>`).join("")}</div></div>
  <div class="panel chart"><h2>各主题已浏览</h2>${[...new Set(order.map((w) => w.g.category))]
    .map((c) => {
      const all = order.filter((w) => c === w.g.category),
        num = all.filter((w) => records[w.id]).length;
      return `<div class="catrow"><span>${esc(catLabel[c] || c)}</span><div class="track"><b style="width:${(100 * num) / all.length}%"></b></div><span>${num} / ${all.length}</span></div>`;
    })
    .join("")}</div></div>
  <h2 class="recent">最近学习</h2><div class="panel list">${
    a
      .sort((x, y) => records[y.id].updated - records[x.id].updated)
      .slice(0, 10)
      .map(listRow)
      .join("") || '<p class="blank">尚无学习记录</p>'
  }</div>`;
}
function viewDetail(id, chain = false) {
  const w = byId.get(id);
  if (!w) return;
  if (!chain) state.details = [];
  if (state.details.at(-1) !== id) state.details.push(id);
  openDialog(
    "词库 · " + w.word,
    card(w) +
      `<div class="detailbar">${state.details.length > 1 ? '<button data-act="back" class="btn">返回</button>' : ""}${markButtons(w)}</div>`,
  );
}
function render() {
  updateNav();
  $("controls").innerHTML = "";
  ({ learn, review: perReview, library, stats })[state.page]();
  document.body.classList.toggle("hasBar", !!$("controls").innerHTML);
}
