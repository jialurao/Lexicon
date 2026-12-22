let player;
function say(id, accent = prefs.accent, speed = prefs.rate) {
  const w = byId.get(id);
  if (!w) return;
  if (player) player.pause();
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  const voice = w.audio?.[accent];
  const fallback = () => {
    if (!("speechSynthesis" in window)) {
      toast("此浏览器暂时无法播放发音");
      return;
    }
    const u = new SpeechSynthesisUtterance(id);
    u.lang = accent === "gb" ? "en-GB" : "en-US";
    const localEnglish = speechSynthesis
      .getVoices()
      .filter((v) => v.localService && /^en[-_]/i.test(v.lang));
    const localVoice = localEnglish.find((v) => v.lang === u.lang) || localEnglish[0];
    if (!localVoice) {
      toast("无本地英语语音，请为该词补充音频");
      return;
    }
    u.voice = localVoice;
    u.rate = speed;
    u.onerror = () => toast("设备没有可用的发音服务");
    speechSynthesis.speak(u);
  };
  if (!voice) {
    fallback();
    return;
  }
  const audio = new Audio(voice);
  player = audio;
  audio.playbackRate = speed;
  const indicators = [...document.querySelectorAll("[data-say]")].filter(
    (x) => x.dataset.say === id && x.dataset.accent === accent,
  );
  const done = () => indicators.forEach((x) => x.classList.remove("playing"));
  audio.onplaying = () => indicators.forEach((x) => x.classList.add("playing"));
  audio.onpause = audio.onended = done;
  audio.play().catch((e) => {
    done();
    if (e.name !== "AbortError") fallback();
  });
}
function settings() {
  openDialog(
    "学习设置与数据",
    `
  <div class="settings">
  <h3>发音</h3>
  <div class="pair"><label for="accent">默认口音</label><select id="accent"><option value="us">美音</option><option value="gb">英音</option></select></div>
  <div class="pair"><label for="rate">播放速度</label><select id="rate"><option value="1">正常</option><option value="0.8">0.8 ×</option><option value="0.65">0.65 ×</option></select></div>
  <hr><h3>进度与备份</h3><p>${mode === "file" ? "本页在当前浏览器中保存。换设备或移动文件前请先导出进度。" : mode === "lan" ? "本次学习记录由同一台电脑和局域网设备共享。只在可信的私人网络使用。" : "学习记录保存在电脑项目目录中的 local-data 文件夹内。"}${persistent ? "" : " 当前浏览器限制了持久存储，请及时导出。"}</p>
  ${shared ? '<p id="syncInfo">' + (connected ? "已连接本地服务。" : "本地服务未连接，将在恢复后重试。") + ' <button class="link" data-act="sync">立即同步</button></p>' : ""}
  <div class="actions"><button class="btn" data-act="export">${ico("download-2")} 导出进度</button><button class="btn" data-act="import">${ico("upload-2")} 导入进度</button></div>
  ${mode === "lan" ? '<hr><h3>手机扫码打开</h3><div id="qr"></div><p class="center">' + esc(location.origin) + "</p><p>手机和电脑请使用同一网络，保持服务窗口打开。同网段中能访问该地址的设备均可读写学习进度。</p>" : ""}
  <hr><h3>学习方法</h3><p>初次加入复习后，明天再见。回想后点“记得”，间隔依次延长到 3、7、14、30、60 天。点“忘了”就从 1 天重新开始。查看词库或对照词不会消耗新词。</p>
  <p class="keyboard">N 或空格切换新词，P 回看，S 朗读，1 标记认识，2 加入复习。复习页按空格揭晓。</p>
  <hr><h3>词库说明</h3><p>${order.length} 个主词 · ${payload.groups.length} 个辨析组。按当前义项学习，同组中既有近义词，也有容易混淆的相关表达。“词源形式”保留历史拼写，不一定与现代词形逐字相接。“语境对照”用于没有严格反义词或更适合对比两种情境的词。GRE8000 与 Magoosh 标记词目交集，两者有重叠。</p>
  <p>发音由本地合成语音预制。音标以美音为主，语速和发音可能与词典录音略有不同。</p>
  <details><summary>资料出处与许可</summary><pre>${esc(JSON.parse($("credits").textContent))}</pre></details></div>`,
    false,
  );
  $("accent").value = prefs.accent;
  $("rate").value = String(prefs.rate);
  $("accent").onchange = (e) => {
    prefs.accent = e.target.value;
    save();
  };
  $("rate").onchange = (e) => {
    prefs.rate = Number(e.target.value);
    save();
  };
  if ($("qr")) {
    const q = qrcode(0, "M");
    q.addData(location.origin + "/");
    q.make();
    $("qr").innerHTML = q.createImgTag(5, 18, "局域网网址二维码");
  }
}
