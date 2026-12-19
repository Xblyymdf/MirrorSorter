/* 新版界面逻辑 │ 左栏结构（导航 / 内容源 / 左下角个人+设置）+ 全屏设置视图
   全部走真实后端 API（与旧版共用同一个 app.py 与同一份 data.db） */
(function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.prototype.slice.call(document.querySelectorAll(s));
  const esc = (s) => String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  // 图标统一走 index.html 里的 sprite，一套画法（16 网格 / 1.5 描边 / 跟随 currentColor）
  const ic = (n, cls) => '<svg class="ic' + (cls ? " " + cls : "") + '" aria-hidden="true">' +
    '<use href="#i-' + n + '"/></svg>';
  // 封面图加载失败(防盗链/过期/404): 别留一个空图位 —— 给卡片补 .text 当文字帖排版
  // (见 style.css .card.text), 正文顶上来, 缩略图那一列整个去掉。
  window.msImgFail = function (img) {
    const card = img && img.closest ? img.closest(".card") : null;
    if (card) card.classList.add("text");
    if (img && img.parentNode) img.parentNode.removeChild(img);
  };

  // v0.4.65: 封面只在实际进入视口时才挂 src；离屏卡片只保留 16:9 占位框。
  // 不能用原生 loading=lazy 顶替：WebView2 会提前拉视口外一大段图，几百张封面
  // 一起加载/解码，从设置返回信息流时就会卡一下。这里让 IntersectionObserver
  // 盯着所有 img[data-src]，进入视口才赋值；看不见的封面暂缓渲染。
  const lazyCovers = new WeakSet();
  let lazyCoverIO = null;
  if ("IntersectionObserver" in window) {
    lazyCoverIO = new IntersectionObserver(function (entries, obs) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        const img = en.target;
        obs.unobserve(img);
        lazyCovers.delete(img);
        lazyCoverLoad(img);
      });
    }, { root: null, rootMargin: "0px", threshold: 0.01 });
  }
  function lazyCoverLoad(img) {
    if (!img || img.getAttribute("src")) return;
    const src = img.getAttribute("data-src");
    if (src) img.src = src;
  }
  function watchLazyCovers(root) {
    if (!root) return;
    let imgs = [];
    if (root.nodeType === 1 && root.matches && root.matches("img[data-src]")) imgs.push(root);
    if (root.querySelectorAll) imgs = imgs.concat(Array.prototype.slice.call(root.querySelectorAll("img[data-src]:not([src])")));
    imgs.forEach(function (img) {
      if (lazyCovers.has(img)) return;
      if (!lazyCoverIO) { lazyCoverLoad(img); return; }   // 没有 IO 的旧 WebView：全加载，保底能看
      lazyCovers.add(img);
      lazyCoverIO.observe(img);
    });
  }
  function unwatchLazyCovers(root) {
    if (!root || !lazyCoverIO) return;
    const imgs = [];
    if (root.nodeType === 1 && root.matches && root.matches("img[data-src]")) imgs.push(root);
    if (root.querySelectorAll) Array.prototype.push.apply(imgs, root.querySelectorAll("img[data-src]"));
    imgs.forEach(function (img) { lazyCovers.delete(img); lazyCoverIO.unobserve(img); });
  }
  function bindLazyCoverRoot(sel) {
    const root = $(sel);
    if (!root || !window.MutationObserver) return;
    watchLazyCovers(root);
    new MutationObserver(function (muts) {
      muts.forEach(function (m) {
        Array.prototype.forEach.call(m.addedNodes, function (n) {
          if (n.nodeType === 1) watchLazyCovers(n);
        });
        Array.prototype.forEach.call(m.removedNodes, function (n) {
          if (n.nodeType === 1) unwatchLazyCovers(n);
        });
      });
    }).observe(root, { childList: true, subtree: true });
  }
  bindLazyCoverRoot("#list");
  bindLazyCoverRoot("#liveBody");

  async function api(path, opt) {
    const o = Object.assign({ headers: { "Content-Type": "application/json" } }, opt || {});
    const r = await fetch(path, o);
    const ct = r.headers.get("Content-Type") || "";
    return ct.indexOf("json") >= 0 ? r.json() : { ok: r.ok };
  }
  // 写操作统一走这里：失败一律提示（成功不提示，见 toast 的约定）
  async function save(path, body, label) {
    try {
      const r = await api(path, { method: "POST", body: JSON.stringify(body || {}) });
      // 后端拒绝（{ok:false, error}）也算失败 —— 原来只看网络异常，参数不全这类会被当成功继续走
      if (r && r.ok === false) {
        toast((label || "操作") + "失败：" + (r.error || "服务端拒绝"), true);
        return null;
      }
      return r;
    } catch (e) { toast((label || "操作") + "失败：" + e, true); return null; }
  }
  // 操作成功一律静默；只有失败 / 消费提醒 / 未实现占位才弹（warn=true）
  function toast(msg, warn) {
    if (!warn) return;
    const d = document.createElement("div");
    d.className = "toast";
    d.textContent = msg;
    $("#toastWrap").appendChild(d);
    setTimeout(() => d.remove(), 3200);
  }
  function fmt(n) {
    n = Number(n) || 0;
    if (n >= 1e8) return (n / 1e8).toFixed(1) + "亿";
    if (n >= 1e4) return (n / 1e4).toFixed(1) + "万";
    return String(n);
  }
  function dur(s) {
    s = Math.floor(Number(s) || 0);
    if (!s) return "";
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    const p = (v) => String(v).padStart(2, "0");
    return (h ? h + ":" + p(m) : String(m)) + ":" + p(x);
  }
  function ago(ts) {
    if (!ts) return "";
    const s = Math.max(0, Math.floor(Date.now() / 1000 - ts));
    if (s < 3600) return Math.max(1, Math.floor(s / 60)) + "分钟前";
    if (s < 86400) return Math.floor(s / 3600) + "小时前";
    return Math.floor(s / 86400) + "天前";
  }
  // 强调色派生：从十六进制算半透明变体和两个「能当文字/能托白字」的版本写进 CSS 变量，
  // 换强调色时整套界面跟着走（不用 color-mix：老 Android WebView 不支持）
  function rgbTriple(hex) {
    const m = String(hex || "").replace("#", "");
    const s = m.length === 3 ? m.split("").map((c) => c + c).join("") : m;
    if (!/^[0-9a-f]{6}$/i.test(s)) return null;
    const n = parseInt(s, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgba(hex, a) {
    const t = rgbTriple(hex);
    if (!t) return "rgba(251,114,153," + a + ")";
    return "rgba(" + t[0] + "," + t[1] + "," + t[2] + "," + a + ")";
  }
  function mix(hexA, hexB, t) {
    const a = rgbTriple(hexA), b = rgbTriple(hexB);
    if (!a || !b) return hexA;
    return "#" + a.map((v, i) => Math.round(v * (1 - t) + b[i] * t).toString(16).padStart(2, "0")).join("");
  }
  // 信号色上的字：终末地的黄底只写墨字。用户自选强调色时按对比度在墨/纸之间取更清楚的一边。
  function accentOn(hex) {
    const t = rgbTriple(hex);
    if (!t) return "#161616";
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const lum = 0.2126 * f(t[0]) + 0.7152 * f(t[1]) + 0.0722 * f(t[2]);
    const cInk = (lum + 0.05) / (0.0095 + 0.05);
    const cPaper = (0.90 + 0.05) / (lum + 0.05);
    return cInk >= cPaper ? "#161616" : "#f4f4f2";
  }
  /* ---------- 链接跳转统一出口（和旧版 openExternal 走同一条路） ----------
     桌面壳(pywebview)里交给壳：open_in_app → 按「信息以新窗口形式打开」开悬浮窗，
     关掉就是标签栏右边多一个标签页；普通浏览器 / 安卓壳 → window.open。
     ⚠️ 壳里绝不能退回 window.open：pywebview 在 OPEN_EXTERNAL_LINKS_IN_BROWSER=False 时
     把 window.open 当成"在当前 WebView 里导航"(on_new_window_request → load_url)，主界面
     会被目标网页整页顶掉，点返回只能重新加载 index.html —— 信息流、滚动位置全丢。 */
  function shellBridge() {
    const a = window.pywebview && window.pywebview.api;
    return (a && typeof a.open_in_app === "function") ? a : null;
  }
  // window.chrome.webview 只在内嵌 WebView2 壳里有，普通浏览器没有 —— 用它判「桥还没注入」
  const inShellWebview = () => !!(window.chrome && window.chrome.webview);
  const shellQueue = [];
  function deliverOpen(url, title) {
    const api = shellBridge();
    if (!api) { window.open(url, "_blank", "noopener"); return; }   // 纯浏览器/安卓壳
    Promise.resolve(api.open_in_app(url, title || "")).then(function (r) {
      if (r !== "ok") toast("打不开这个链接", true);   // 壳里打不开也不许 window.open 顶掉界面
    }).catch(function () { toast("打不开这个链接", true); });
  }
  // AI 下发浏览器指令(打开网页/搜索) → 主窗口新标签页。
  // 壳里必须走桥, 不能 window.open(会把信息流页面顶掉, 见上一条注释)。
  const browserQueue = [];
  function openBrowserTab(url, title) {
    if (!url) return;
    const api = shellBridge();
    if (api) {
      Promise.resolve(api.open_in_app(url, title || "", "tab")).then(function (r) {
        if (r !== "ok") toast("打不开这个链接", true);
      }).catch(function () { toast("打不开这个链接", true); });
      return;
    }
    if (inShellWebview()) { browserQueue.push([url, title || ""]); return; }
    window.open(url, "_blank", "noopener");
  }
  window.addEventListener("pywebviewready", function () {
    while (browserQueue.length) {
      const q = browserQueue.shift();
      openBrowserTab(q[0], q[1]);
    }
  });
  function openExternal(url, title) {
    if (!url) return;
    if (shellBridge()) { deliverOpen(url, title); return; }
    if (inShellWebview()) { shellQueue.push([url, title]); return; }   // 桥未就绪: 排队, 等 ready 再开
    window.open(url, "_blank", "noopener");
  }
  window.addEventListener("pywebviewready", function () {
    while (shellQueue.length) { const q = shellQueue.shift(); deliverOpen(q[0], q[1]); }
  });

  /* ---------- 外部网页拖入 → 内置浏览器新标签（v0.4.27dsk） ----------
     从外部浏览器把地址栏 / 标签页 / 链接拖进窗口: 是 http(s) 链接就开一个新标签页。
     v0.4.27: **认不出链接也一律 preventDefault** —— 旧实现只要漏一次, 内核就把首页
     导航到拖进来的网页(用户实测: 信息流被顶掉)。文件/纯文本只给提示, 绝不导航。
     页面自己发起的拖拽(dragstart)不接管; 普通浏览器里完全不接管。 */
  const dropQueue = [];
  let dropInternal = false;
  document.addEventListener("dragstart", function () { dropInternal = true; }, true);
  document.addEventListener("dragend", function () {
    setTimeout(function () { dropInternal = false; }, 0);
  }, true);
  function dropOpenWith(api, url) {
    Promise.resolve(api.open_in_app(url, "", "tab")).then(function (r) {
      if (r !== "ok") toast("打不开这个链接", true);
    }).catch(function () { toast("打不开这个链接", true); });
  }
  function dropDeliver(url) {
    const api = shellBridge();
    if (api) { dropOpenWith(api, url); return; }
    dropQueue.push(url);   // 只可能是壳里(普通浏览器 dropTargetOk 已整体放行)
  }
  window.addEventListener("pywebviewready", function () {
    while (dropQueue.length) {
      const api = shellBridge(), u = dropQueue.shift();
      if (!api) { dropQueue.unshift(u); break; }
      dropOpenWith(api, u);
    }
  });
  function dropStrictUrl(s) {
    s = String(s == null ? "" : s).replace(/\u0000/g, "").trim();
    if (!s) return "";
    const lines = s.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const v = lines[i].trim();
      if (v && v.charAt(0) !== "#" && /^https?:\/\/\S+$/i.test(v)) return v;
    }
    return "";
  }
  function dropFromHtml(h) {
    try {
      const m = /href\s*=\s*["']([^"']+)["']/i.exec(String(h || ""));
      if (m && /^https?:\/\/\S+$/i.test(m[1])) return m[1];
    } catch (e) { /* 读不到就算了 */ }
    return "";
  }
  function dropTypes(dt) {
    try { return Array.prototype.slice.call(dt.types || []); } catch (e) { return []; }
  }
  function dropPick(dt) {
    if (!dt) return "";
    const types = dropTypes(dt);
    const order = ["text/uri-list", "text/x-moz-url", "URL", "text/plain"];
    for (let i = 0; i < order.length; i++) {
      if (types.length && types.indexOf(order[i]) < 0) continue;
      let v = "";
      try { v = dt.getData(order[i]); } catch (e) { continue; }
      const u = dropStrictUrl(v) || dropFromHtml(v);
      if (u) return u;
    }
    if (types.indexOf("text/html") >= 0) {
      try { return dropFromHtml(dt.getData("text/html")); } catch (e) { /* 忽略 */ }
    }
    return "";
  }
  /* 部分内核对外部拖拽在 drop 时 getData 读不到, 但 items 里仍有字符串 */
  function dropAsyncPick(dt, done) {
    let answered = false, left = 0;
    let items = [];
    function answer(u) { if (!answered) { answered = true; done(u || ""); } }
    try { items = Array.prototype.slice.call((dt && dt.items) || []); } catch (e) { items = []; }
    for (let i = 0; i < items.length; i++) {
      const it = items[i], kind = String(it.kind || ""), ty = String(it.type || "");
      if (kind !== "string") continue;
      if (!/^text\//i.test(ty) && ty !== "URL") continue;
      left++;
      try {
        it.getAsString(function (s) {
          const u = dropStrictUrl(s) || dropFromHtml(s);
          if (u) { answer(u); return; }
          if (--left <= 0) answer("");
        });
      } catch (e) { if (--left <= 0) answer(""); }
    }
    if (!left) answer("");
  }
  function dropMiss(types) {
    const api = shellBridge();
    if (!api || typeof api.drop_miss !== "function") return;
    try { api.drop_miss(String(types || "").slice(0, 200)); } catch (e) { /* 忽略 */ }
  }
  function dropEditable(el) {
    for (let t = el; t && t.nodeType === 1; t = t.parentNode) {
      const n = t.nodeName;
      if (n === "INPUT" || n === "TEXTAREA" || n === "SELECT") return true;
      const ce = t.getAttribute && t.getAttribute("contenteditable");
      if (ce === "" || ce === "true" || ce === "plaintext-only") return true;
    }
    return false;
  }
  function dropTargetOk(e) {
    if (!shellBridge() && !inShellWebview()) return false;   // 普通浏览器: 不接管
    if (!e.dataTransfer) return false;
    if (dropEditable(e.target)) return false;                // 输入框里拖字交给页面
    return true;                                             // 其余(含文件)一律由壳接管
  }
  document.addEventListener("dragover", function (e) {
    if (!dropTargetOk(e)) return;
    e.preventDefault();
    try { e.dataTransfer.dropEffect = "copy"; } catch (err) { /* 忽略 */ }
  }, true);
  document.addEventListener("drop", function (e) {
    if (!dropTargetOk(e)) return;
    const wasInternal = dropInternal;
    dropInternal = false;
    const dt = e.dataTransfer;
    const u = dropPick(dt);
    if (!u && wasInternal) return;                           // 页面内拖拽: 交还给页面
    e.preventDefault();
    e.stopPropagation();
    if (u) { dropDeliver(u); return; }
    const types = dropTypes(dt);
    dropAsyncPick(dt, function (u2) {
      if (u2) { dropDeliver(u2); return; }
      dropMiss(types.join("|"));
      toast("拖入的内容里没有网页链接", true);
    });
  }, true);


  /* ================= 自动更新  /* ================= 自动更新（仅 Windows 桌面版 exe） ================= */
  let updBusy = false, updTimer = null, updAutoTried = false;
  function updSize(n) {
    n = Number(n) || 0;
    if (n >= 1048576) return (n / 1048576).toFixed(1) + " MB";
    if (n >= 1024) return Math.round(n / 1024) + " KB";
    return n + " B";
  }
  function updStopPoll() { if (updTimer) { clearInterval(updTimer); updTimer = null; } }
  function updBody(html) { const b = $("#modal .mbody"); if (b) b.innerHTML = html; }

  // 左栏「检测更新」入口上的红点: 发现新版本时常亮, 更新/手动检查无新版时消失
  function updDot(on) {
    const btn = $("#btnCheckUpdate");
    if (!btn || typeof btn.querySelector !== "function") return;
    let d = btn.querySelector(".updDot");
    if (on && !d) {
      d = document.createElement("span");
      d.className = "updDot";
      d.title = "有可用更新";
      btn.appendChild(d);
    } else if (!on && d) d.remove();
  }
  async function updCheck(opts) {
    const auto = !!(opts && opts.auto);   // 启动时静默检查: 没更新/失败都不弹窗
    if (updBusy) return;
    updBusy = true;
    const btn = $("#btnCheckUpdate");
    if (btn) btn.disabled = true;
    if (!auto) openModal("检测更新", "<p>正在检查程序与模型更新…</p>", []);
    let exe = null, mdl = null;
    const errs = [];
    try {
      const d = await api("/api/update/check");
      if (d && d.ok !== false) exe = d;
      else if (d && d.error) errs.push("程序：" + d.error);
    } catch (e) { errs.push("程序：" + String((e && e.message) || e)); }
    try {
      const m = await api("/api/model/check");
      if (m && m.ok !== false) mdl = m;
      else if (m && m.error) errs.push("模型：" + m.error);
    } catch (e) { errs.push("模型：" + String((e && e.message) || e)); }
    updBusy = false;
    if (btn) btn.disabled = false;
    const hasExe = !!(exe && exe.has_update);
    const hasMdl = !!(mdl && mdl.has_update);
    if (hasExe || hasMdl) updDot(true);
    if (auto && !hasExe && !hasMdl) return;   // 启动自检: 没有更新就安静退场
    if (!hasExe && !hasMdl) {
      updDot(false);
      if (!exe && !mdl) {
        openModal("检测更新", "<p>检查更新失败。</p>" +
          (errs.length ? '<p class="tip">' + esc(errs.join("；")) + "</p>" : ""),
          [{ t: "知道了", fn: closeModal }]);
        return;
      }
      const parts = [];
      if (exe) parts.push("程序 v" + (exe.current || "—"));
      if (mdl) parts.push("模型 " + (mdl.current || "未安装") +
        (mdl.message ? "（" + mdl.message + "）" : ""));
      openModal("检测更新", "<p>" + esc(parts.join("、")) + "，均为最新。</p>" +
        (errs.length ? '<p class="tip">' + esc(errs.join("；")) + "</p>" : ""),
        [{ t: "知道了", fn: closeModal }]);
      return;
    }
    let body = "";
    if (hasExe) {
      const notes = String(exe.notes || "").trim();
      body += "<p>程序：v" + esc(exe.current) + " → <b>v" + esc(exe.latest) + "</b>" +
        (exe.size ? "（" + esc(updSize(exe.size)) + "）" : "") + "</p>" +
        (notes ? '<div class="updNotes">' + esc(notes) + "</div>" : "");
    }
    if (hasMdl) {
      const notes = String(mdl.notes || "").trim();
      body += "<p>模型：" + esc(mdl.current || "未安装") + " → <b>" + esc(mdl.latest) + "</b>" +
        (mdl.size ? "（" + esc(updSize(mdl.size)) + "）" : "") + "</p>" +
        (notes ? '<div class="updNotes">' + esc(notes) + "</div>" : "");
    }
    body += '<p class="tip">程序更新会下载 exe，校验后自动重启；模型更新只替换模型文件，设置与数据都保留。</p>';
    if (errs.length) body += '<p class="tip">' + esc(errs.join("；")) + "</p>";
    const btns = [{ t: "稍后", fn: closeModal }];
    if (hasExe) btns.push({ t: "更新程序", fn: () => updDownload(exe) });
    if (hasMdl) btns.push({ t: "更新模型", fn: () => mdlDownload(mdl) });
    if (hasExe && hasMdl) btns.push({ t: "都更新", fn: () => updBoth(exe, mdl) });
    openModal("发现更新", body, btns);
  }

  async function updDownload(d) {
    if (updBusy) return;
    updBusy = true;
    updStopPoll();
    openModal("更新到 v" + esc(d.latest),
      "<p>正在下载更新包…</p>" +
      '<div class="updBar"><i id="updBarFill"></i></div>' +
      '<div class="updMeta"><span id="updPct">0%</span><span id="updBytes"></span></div>' +
      '<p class="tip">下载期间此窗口会保持打开，完成后自动重启。</p>',
      [], { locked: true });
    const paint = (st) => {
      const total = Number(st.total) || 0, got = Number(st.received) || 0;
      const pct = total ? Math.min(100, Math.round(got * 100 / total)) : 0;
      const fill = $("#updBarFill"), p = $("#updPct"), b = $("#updBytes");
      if (fill) fill.style.width = pct + "%";
      if (p) p.textContent = total ? pct + "%" : "下载中";
      if (b) b.textContent = updSize(got) + (total ? " / " + updSize(total) : "");
    };
    const fail = (msg) => {
      updStopPoll();
      updBusy = false;
      openModal("更新失败", "<p>" + esc(String(msg)) + "</p>", [{ t: "关闭", fn: closeModal }]);
    };
    try {
      const r = await api("/api/update/download", { method: "POST", body: "{}" });
      if (!r || r.ok === false) throw new Error((r && r.error) || "开始下载失败");
    } catch (e) {
      fail((e && e.message) || e);
      return;
    }
    updTimer = setInterval(async () => {
      let st;
      try { st = await api("/api/update/progress"); } catch (e) { return; }   // 单次失败不算失败
      if (!st || st.ok === false) return;
      paint(st);
      if (st.phase === "error") { fail(st.error || "下载失败"); return; }
      if (st.phase !== "ready") return;
      updStopPoll();
      const a = shellBridge();
      if (!a || typeof a.install_update !== "function") {
        fail("当前窗口不支持自动安装，请手动下载更新包。");
        return;
      }
      updBody("<p>下载完成，正在关闭程序并安装…</p>" +
        '<p class="tip">安装包：' + esc(st.path || "") + "</p>" +
        '<p class="tip">程序会自动重启，请稍候。</p>');
      try {
        const rr = await a.install_update();
        if (rr !== "ok") { fail(String(rr || "安装失败").replace(/^err:/, "")); return; }
        updBody("<p>更新已就绪，正在重启…</p>" +
          '<p class="tip">如果没有自动打开，请手动双击程序。</p>');
        updDot(false);
        updBusy = false;
      } catch (e) {
        fail(String(e));
      }
    }, 500);
  }

  function mdlDownload(d, silent) {
    if (updBusy) return Promise.resolve(false);
    return new Promise((resolve) => {
      updBusy = true;
      updStopPoll();
      openModal("更新模型 " + esc(d.latest || ""),
        "<p>正在下载模型文件" + (d.size ? "（约 " + esc(updSize(d.size)) + "）" : "") + "…</p>" +
        '<div class="updBar"><i id="updBarFill"></i></div>' +
        '<div class="updMeta"><span id="updPct">0%</span><span id="updBytes"></span></div>' +
        '<p class="tip">下载完成后会校验 SHA256 并原子替换；期间请保持程序打开。</p>',
        [], { locked: true });
      const paint = (st) => {
        const total = Number(st.total) || 0, got = Number(st.received) || 0;
        const pct = total ? Math.min(100, Math.round(got * 100 / total)) : 0;
        const fill = $("#updBarFill"), p = $("#updPct"), b = $("#updBytes");
        if (fill) fill.style.width = pct + "%";
        if (p) p.textContent = total ? pct + "%" : "下载中";
        if (b) b.textContent = updSize(got) + (total ? " / " + updSize(total) : "") +
          (st.file ? " │ " + st.file : "");
      };
      let settled = false;
      const done = (ok, msg) => {
        if (settled) return;
        settled = true;
        updStopPoll();
        updBusy = false;
        resolve(!!ok);
        if (silent) return;
        if (ok) {
          openModal("模型已更新", "<p>模型 <b>" + esc(d.latest || "") + "</b> 已安装并加载。</p>" +
            '<p class="tip">已经打开的B站页面要刷新一次，新的批量和上下文参数才会生效。</p>',
            [{ t: "知道了", fn: closeModal }]);
          try { loadMachine(); } catch (e) {}
        } else {
          openModal("模型更新失败", "<p>" + esc(String(msg || "下载失败")) + "</p>",
            [{ t: "关闭", fn: closeModal }]);
        }
      };
      (async () => {
        try {
          const r = await api("/api/model/download", { method: "POST", body: "{}" });
          if (!r || r.ok === false) throw new Error((r && r.error) || "开始下载失败");
        } catch (e) { done(false, (e && e.message) || e); return; }
        updTimer = setInterval(async () => {
          let st;
          try { st = await api("/api/model/progress"); } catch (e) { return; }
          if (!st || st.ok === false) return;
          paint(st);
          if (st.phase === "error") { done(false, st.error || "下载失败"); return; }
          if (st.phase !== "ready") return;
          try { await api("/api/model/reload", { method: "POST", body: "{}" }); } catch (e) {}
          done(true);
        }, 500);
      })();
    });
  }
  async function updBoth(exe, mdl) {
    const ok = await mdlDownload(mdl, true);
    if (!ok) return;
    updDownload(exe);
  }

  function updWireShell() {
    const a = shellBridge();
    if (!a || typeof a.shell_info !== "function") return;
    try {
      Promise.resolve(a.shell_info()).then(function (info) {
        const btn = $("#btnCheckUpdate");
        if (btn && info && info.self_update) {
          btn.hidden = false;
          btn.onclick = function () { updCheck(); };
          // 每次打开软件只自动检查一次: 有新版 → 弹「发现更新」并给按钮加红点
          if (!updAutoTried) {
            updAutoTried = true;
            if (typeof setTimeout === "function") {
              setTimeout(function () { updCheck({ auto: true }); }, 1500);
            }
          }
        }
        // 后台自启 / 关闭到托盘只有 Windows 桌面壳做得到: 浏览器打开或安卓上不显示这两行,
        // 否则用户点了没反应(比没有这个开关更让人困惑)。
        if (info && info.tray) {
          ["#autostartFld", "#closeToTrayFld"].forEach(function (s) {
            const el = document.querySelector(s);
            if (el) el.hidden = false;
          });
        }
      }).catch(function () {});
    } catch (e) { /* 桥还没就绪：等 pywebviewready 再来一次 */ }
  }
  updWireShell();
  window.addEventListener("pywebviewready", updWireShell);
  // 打开原文 = 记历史（/api/click）+ 交给统一出口（新窗口 / 新标签页）
  function openItem(key, url, title) {
    // 记历史是附带动作，失败不打断「打开原文」本身
    if (key) api("/api/click", { method: "POST", body: JSON.stringify({ key: key }) }).catch(function () {});
    if (url) openExternal(url, title);
  }
  // v0.4.67: 阅读面板停用；卡片任意空白/标题/封面点击都直接打开原文（内置浏览器标签或壳的新窗口）。
  function openCardItem(card) {
    if (!card) return;
    const key = card.dataset.key || "";
    const tt = card.querySelector("h3 .t");
    if (key) markRead(key);
    closeCardMore();
    openItem(key, card.dataset.url || "", tt ? tt.textContent : "");
  }

  /* ================= 界面偏好 ================= */
  const PREF_KEY = "ms-new-prefs";
  const prefs = Object.assign(
    { theme: "dark", accent: "#FFFA00", layout: "single", cover: "xl",
      leftW: 238, rightW: 235, le: false, re: false,
      bgHex: "", bgDepth: 0, font: "medium", reason: "hide", statOpen: true,
      // v0.4.71 信息流背景（水晶硬盘阵列）：透明度 % / 起伏度 %（v0.4.87 用户要求：默认透明度 10、起伏 100）
      bgOpacity: 10, bgWave: 100,
      // 信息来源是否跟随强调色(用户要求, 默认关闭): "1" 时 B站/贴吧/小黑盒/直播 的来源标识
      // 统一走 --accent-ink, 关着就各用各的品牌色。存成字符串, 和 seg 按钮的 data-srcacc 对齐。
      srcacc: "0",
    // 聊天里改设置前的思考强度: off / low / mid / high(默认中)
    effort: "mid",
    // v0.4.59 阅读优先布局(默认) / 经典三栏; AI 抽屉默认收起; 专注模式; 侧栏浮层展开态
    ui: "reader", aiOpen: false, railOpen: false, focus: false },
    JSON.parse(localStorage.getItem(PREF_KEY) || "{}")
  );
  // 阅读优先 = 56px 图标轨 + 无边框阅读流 + AI 抽屉; "classic" 回到原三栏工作台(灰度开关)
  function readerUI() { return prefs.ui !== "classic"; }
  const savePrefs = () => localStorage.setItem(PREF_KEY, JSON.stringify(prefs));
  // v0.4.60 终末地风格重置：旧版的默认粉统一迁到「信号黄」。只动仍停留在旧默认值的存档
  // （用户自己挑的颜色与自定义色保留）；不在这里创建 PREF_KEY —— 首次启动还要从服务端恢复主题。
  if (!localStorage.getItem("ms-new-prefs-ef")) {
    try {
      if (localStorage.getItem(PREF_KEY) && prefs.accent === "#fb7299") {
        prefs.accent = "#FFFA00";
        localStorage.setItem(PREF_KEY, JSON.stringify(prefs));
      }
      localStorage.setItem("ms-new-prefs-ef", "1");
    } catch (e) {}
  }
  // 推荐理由默认关闭（用户要求）。只改默认值对老存档没用 —— 存档里明明写着 "show"，
  // 所以做一次性迁移：这一版第一次跑起来就把它关掉并写回；之后用户自己改，跟着存档走。
  if (!localStorage.getItem("ms-new-prefs-reason-off")) {
    prefs.reason = "hide";
    try {
      localStorage.setItem("ms-new-prefs-reason-off", "1");
      localStorage.setItem(PREF_KEY, JSON.stringify(prefs));
    } catch (e) {}
  }
  // v0.4.73 背景改成参考图的斜向阶梯波浪后，旧默认 20% 起伏几乎看不出波浪：只把仍停在
  // 20% 的老存档抬到新默认 75%，用户自己调过的值保留。
  if (!localStorage.getItem("ms-new-prefs-bgwave-v2")) {
    try {
      if (prefs.bgWave === 20) prefs.bgWave = 75;
      localStorage.setItem("ms-new-prefs-bgwave-v2", "1");
      localStorage.setItem(PREF_KEY, JSON.stringify(prefs));
    } catch (e) {}
  }
  // v0.4.87(用户要求) 新默认值：背景起伏 100%、背景透明度 10%、封面特大、字体中。
  // 只迁仍停在旧默认值的存档；用户自己调过的值保留；一次性标记。
  if (!localStorage.getItem("ms-new-prefs-defaults-v3")) {
    try {
      if (prefs.bgWave === 75) prefs.bgWave = 100;
      if (prefs.bgOpacity === 90) prefs.bgOpacity = 10;
      if (prefs.cover === "m") prefs.cover = "xl";
      if (prefs.font === "small") prefs.font = "medium";
      localStorage.setItem("ms-new-prefs-defaults-v3", "1");
      localStorage.setItem(PREF_KEY, JSON.stringify(prefs));
    } catch (e) {}
  }
  // 界面状态（与之区分：prefs 是"设置"，这个是"你现在在哪"）。
  // 刷新前端/重新打开时要回到原处，而不是一律跳回信息流。
  const STATE_KEY = "ms-new-state";
  function loadState() {
    try { return JSON.parse(localStorage.getItem(STATE_KEY) || "{}") || {}; } catch (e) { return {}; }
  }
  function saveState() {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify({
        view: S.view, lastList: S.lastList, sort: S.sort, src: S.src, q: S.q,
        sec: (typeof currentSec === "function") ? currentSec() : "general",
      }));
    } catch (e) {}
  }
  const SEG_ROWS = [["#uiModeRow", "ui"], ["#themeRow", "theme"], ["#layoutRow", "layout"],
                    ["#coverRow", "cover"], ["#fontRow", "font"], ["#reasonRow", "reason"],
                    ["#srcAccentRow", "srcacc"]];
  const CUSTOM_ACCENT_KEY = "ms-new-custom-accent";
  // 终末地四档（黄 / 青柠 / 冰 / 琥珀）+ 四个数据工具备选；一支颜色只做填充，黄底写墨字。
  const ACCENTS = ["#FFFA00", "#B8FF3D", "#7DE6FF", "#FFB31F", "#4A9EFF", "#67C23A", "#22C3C3", "#8A94A6"];
  // 背景颜色家族：空串 = 标准（终末地纸白底）。选了颜色只作为纸面的轻微色相提示（低饱和），深度推明度。
  const BGS = [{ hex: "", name: "标准" }, { hex: "#f7f1e6", name: "米白" }, { hex: "#eaf5f6", name: "淡青" },
               { hex: "#ecf6ee", name: "淡绿" }, { hex: "#f3f0fa", name: "淡紫" }, { hex: "#f9eff3", name: "淡粉" }];
  const BG_CUSTOM_KEY = "ms-new-custom-bg";
  function hexToHsl(hex) {
    const t = rgbTriple(hex);
    if (!t) return null;
    const r = t[0] / 255, g = t[1] / 255, b = t[2] / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let h = 0;
    if (d) {
      if (mx === r) h = ((g - b) / d) % 6;
      else if (mx === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h = Math.round(h * 60); if (h < 0) h += 360;
    }
    const l = (mx + mn) / 2;
    const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
    return { h: h, s: Math.round(s * 100) };
  }
  function hslToHex(h, s, l) {
    s /= 100; l /= 100;
    const k = (n) => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
    return "#" + [f(0), f(8), f(4)].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0")).join("");
  }
  // 深度 1（白天最亮）～ 10（黑夜最暗）。0 = 跟随界面模式（白天 1 / 黑夜 10）。
  const bgDepthNow = () => {
    const d = parseFloat(prefs.bgDepth);   // 0.5 一档 → 必须 parseFloat, parseInt 会把 3.5 截成 3
    if (d >= 1 && d <= 10) return d;
    return prefs.theme === "light" ? 1 : 10;
  };
  // 深度显示: 整数不带小数点(3), 半档保留一位(3.5)
  const fmtDepth = (d) => (Math.abs(d - Math.round(d)) < 1e-6
    ? String(Math.round(d)) : d.toFixed(1));
  // 终末地配色（v0.4.60）：纸 / 墨 / 一支信号色。默认底色是中性暖灰纸（#f4f4f2），
  // 深色是另一套完整的「墨面」（#191919 / #222），不是把浅色反相。自选背景色只当纸面的
  // 轻微色相提示（低饱和）；深度 1..10 继续推明度，跨过 6 换深色主题。
  const bgHslAt = (depth) => {
    const t = (depth - 1) / 9;
    const c = hexToHsl(prefs.bgHex);
    const h = c ? c.h : 60;
    const s1 = c ? Math.min(14, Math.round(c.s * 0.22)) : 8;
    const s2 = c ? Math.min(4, Math.round(c.s * 0.08)) : 0;
    return { h: h, s: Math.round(s1 + (s2 - s1) * t), t: t };
  };
  function applyBg() {
    const el = document.documentElement;
    const { h, s, t } = bgHslAt(bgDepthNow());
    const set = (k, a, b) => el.style.setProperty(k, "hsl(" + h + ", " + s + "%, " +
      (Math.round((a + (b - a) * t) * 10) / 10) + "%)");
    set("--bg", 95.3, 9.8); set("--panel", 100, 13.3);
    set("--card", 100, 13.3); set("--panel2", 88.6, 17.5);
    set("--hover", 91.5, 15.2); set("--line", 84.5, 20.8);
  }
  // v0.4.71 背景透明度 / 起伏度：透明度直接写 canvas 的 inline opacity（盖过 CSS 的主题默认值），
  // 起伏度由背景模块每帧读 prefs.bgWave；改了就让背景立刻重绘一次。
  function bgPct(v, d) { const n = parseInt(v, 10); return isFinite(n) ? Math.max(0, Math.min(100, n)) : d; }
  function applyBgField() {
    const cv = $("#bgField");
    if (!cv) return;
    cv.style.opacity = String(bgPct(prefs.bgOpacity, 10) / 100);
    if (cv._msxBg && cv._msxBg.refresh) cv._msxBg.refresh();
  }
  // 色卡预览跟着同一套纸面取色，避免色卡和实际底色差一档。
  function bgPreview(hex, t) {
    const c = hexToHsl(hex);
    if (!c) return hex;
    const s1 = Math.min(14, Math.round(c.s * 0.22)), s2 = Math.min(4, Math.round(c.s * 0.08));
    return hslToHex(c.h, Math.round(s1 + (s2 - s1) * t), Math.round((95.3 + (9.8 - 95.3) * t) * 10) / 10);
  }
  function renderBgRow() {
    const box = $("#bgRow");
    if (!box) return;
    const depth = bgDepthNow();
    // 拖动分割线时 applyPrefs 会被逐帧调用，色卡没变就别重建 DOM
    const key = depth + "|" + prefs.bgHex;
    if (box.dataset.key === key) return;
    box.dataset.key = key;
    const customs = (() => { try { return JSON.parse(localStorage.getItem(BG_CUSTOM_KEY) || "[]"); } catch (e) { return []; } })();
    const all = BGS.concat((Array.isArray(customs) ? customs : []).map((c) => ({ hex: c, name: c })));
    box.innerHTML = all.map((x) => {
      const preview = x.hex ? bgPreview(x.hex, (depth - 1) / 9) : "";
      return '<span class="sw ' + (prefs.bgHex === x.hex ? "on" : "") + '" data-hex="' + esc(x.hex) +
        '" title="' + esc(x.name) + '"' + (preview ? ' style="background:' + preview + '"' : "") + "></span>";
    }).join("");
  }

  // 大图模式的列数按**缩放后**的真实宽度算：宽窗五列（每 8 条一组，上面 3 大、下面 5 小），
  // 窄窗仍退回 3/2/1 列；分组只作用于信息流（历史/收藏保持五列等宽，不挂刷新）。
  // 原来的「字体=中 → 只剩两列」问题靠 JS 量宽度解决，这里继续保留。
  function applyListCols() {
    const el = $("#list");
    if (!el) return;
    closeCardMore();       // 版式 / 列数变了：先把点开的小卡浮层收掉（位置是按旧标题算的）
    clearActsStates();
    if (prefs.layout !== "big") {
      el.style.gridTemplateColumns = "";
      el.classList.remove("g5");
      syncGalleryGroups();
      resyncActsAfterLayout();
      return;
    }
    const w = el.clientWidth || 0;
    if (!w) return;   // 列表可能正被设置页盖住(display:none), 量不到就别乱设
    if (w >= 980) {
      el.style.gridTemplateColumns = "repeat(15,minmax(0,1fr))";
      el.classList.add("g5");
    } else {
      const n = w >= 640 ? 3 : w >= 420 ? 2 : 1;
      el.style.gridTemplateColumns = "repeat(" + n + ",minmax(0,1fr))";
      el.classList.remove("g5");
    }
    syncGalleryGroups();
    resyncActsAfterLayout();
  }

  // 画廊分组：每 8 条一组的头 3 条是大卡（g-top），后 5 条是小卡（g-bottom），
  // 刷新按钮长在每组第 3 张大卡自己的顶部留白条里（分组右上角）。这里只改类名/挂按钮，
  // 不改 #list 的直接子节点 —— 无限滚动、trim、预取、键盘选中都照旧。
  function syncGalleryGroups() {
    const list = $("#list");
    if (!list) return;
    const big = prefs.layout === "big";
    const grouped = big && list.classList.contains("g5") && S.view === "feed";
    list.classList.toggle("grouped", grouped);
    const cards = Array.prototype.slice.call(list.querySelectorAll(".card"));
    const targets = [];
    let pos = 0;
    cards.forEach((c) => {
      const hadMore = c.classList.contains("more-open");
      if (grouped && c.style.display !== "none") {
        const wasBottom = c.classList.contains("g-bottom");
        const top = (pos % 8) < 3;
        c.classList.toggle("g-top", top);
        c.classList.toggle("g-bottom", !top);
        // 重排后换了位置（小卡变大卡 / 大卡变小卡）：把点开的浮层收掉（位置是按旧标题算的）
        if (hadMore && wasBottom === top && c.classList.contains("more-open")) {
          c.classList.remove("more-open");
          const kb = c.querySelector(".cardKebab");
          if (kb) kb.setAttribute("aria-expanded", "false");
          clearCardSel(c);
          syncActsCard(c);
        }
        const gid = String(Math.floor(pos / 8));
        if (c.dataset.gid !== gid) c.dataset.gid = gid;
        if (pos % 8 === 2) targets.push(c);
        pos++;
        return;
      }
      c.classList.remove("g-top", "g-bottom");
      if (c.dataset.gid) delete c.dataset.gid;
      // 不再是分组卡（退出五列画廊 / 隐藏卡）：浮层收掉，别留着 .more-open
      if (hadMore) {
        c.classList.remove("more-open");
        const kb = c.querySelector(".cardKebab");
        if (kb) kb.setAttribute("aria-expanded", "false");
        clearCardSel(c);
        syncActsCard(c);
      }
    });
    // 对账：只保留目标卡上的刷新按钮；旧布局/隐藏卡上的残留清掉。
    Array.prototype.forEach.call(list.querySelectorAll(".gRefresh"), (b) => {
      if (!grouped || targets.indexOf(b.parentElement) < 0) b.remove();
    });
    if (!grouped) { fitAllActs(); return; }
    targets.forEach((c) => {
      if (c.querySelector(".gRefresh")) return;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "gRefresh";
      b.dataset.act = "refreshGroup";
      b.title = "刷新本组";
      b.innerHTML = ic("refresh", "xs") + "刷新本组";
      c.appendChild(b);
    });
    fitAllActs();
  }

  /* ---------- 竖式卡片动作条：锁原高，超出直接裁掉 ----------
     CSS 不再用 :hover / :focus-within / .sel / .more-open 直接展开动作条，
     而是统一看 .acts-open（由这里加、由这里收）。这样展开前能量到卡片原高，
     展开时标题下压、简介隐藏，但卡片高度不变；超过原高的内容被 .acts-frozen 裁掉，
     下面各行不会跟着跳动。 */
  const ACTS_FINE = !!(window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches);
  const ACTS_CLOSE_MS = 300;
  const actsFreeze = new WeakMap();   // card -> { timer }
  const ACTS_FIT_CACHE = new WeakMap(); // card -> 上次计算时的版式/宽度签名，避免重复量

  // v0.4.64: 宽动作条（头条 / 双栏 / 画廊）右半边原来空着。这里按「自然宽度」把
  // 次要按钮依次补进去，直到下一颗放不下为止；剩余按钮仍由「更多」展开。
  // 五列画廊分组的卡（大卡 g-top / 小卡 g-bottom）改成 ⋮ 浮层后不参与补位：
  // 补出来的 .fit-show 会和浮层的三列排布打架。
  function fitActsCard(card) {
    if (!card || !card.isConnected) return;
    const acts = card.querySelector(".acts");
    const list = card.parentElement;
    if (!acts || !list || list.id !== "list") return;
    const key = [
      prefs.ui, prefs.layout, list.className || "",
      card.classList.contains("hero") ? "h" : "",
      card.classList.contains("g-top") ? "t" : "",
      card.classList.contains("g-bottom") ? "b" : "",
      Math.round(acts.clientWidth),
    ].join("|");
    if (ACTS_FIT_CACHE.get(card) === key) return;
    ACTS_FIT_CACHE.set(card, key);
    const items = Array.prototype.slice.call(acts.querySelectorAll(".moreItem"));
    items.forEach((b) => b.classList.remove("fit-show"));
    card.classList.remove("acts-all");
    const kebabCard = list.classList.contains("big") && list.classList.contains("grouped") &&
      (card.classList.contains("g-top") || card.classList.contains("g-bottom"));
    const fullBar = card.classList.contains("hero") || list.classList.contains("big") || list.classList.contains("dual");
    if (!readerUI() || !ACTS_FINE || !fullBar || kebabCard ||
        card.classList.contains("dismissed") || card.style.display === "none") return;
    if (!acts.clientWidth || !items.length) return;
    const core = Array.prototype.slice.call(acts.querySelectorAll("button"))
      .filter((b) => !b.classList.contains("moreItem"));
    // 临时改成不伸缩、让候选按钮脱流，量的是字面宽度（不是被 flex 拉伸后的宽度）。
    acts.classList.add("acts-measuring");
    const prev = items.map((b) => ({ display: b.style.display, position: b.style.position, visibility: b.style.visibility, flex: b.style.flex }));
    items.forEach((b) => {
      b.style.display = "inline-flex"; b.style.position = "absolute";
      b.style.visibility = "hidden"; b.style.flex = "none";
    });
    const itemWidths = items.map((b) => b.getBoundingClientRect().width);
    items.forEach((b, i) => {
      b.style.display = prev[i].display; b.style.position = prev[i].position;
      b.style.visibility = prev[i].visibility; b.style.flex = prev[i].flex;
    });
    const coreWidths = core.map((b) => b.getBoundingClientRect().width);
    acts.classList.remove("acts-measuring");
    const cs = getComputedStyle(acts);
    const gap = parseFloat(cs.columnGap) || parseFloat(cs.gap) || 0;
    const avail = acts.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    let used = coreWidths.reduce((a, b) => a + b, 0) + Math.max(0, core.length - 1) * gap;
    let shown = 0;
    for (let i = 0; i < items.length; i++) {
      if (used + itemWidths[i] + gap > avail + 0.5) break;
      items[i].classList.add("fit-show");
      used += itemWidths[i] + gap;
      shown++;
    }
    if (shown === items.length) card.classList.add("acts-all");
  }
  function fitAllActs() {
    if (!readerUI()) return;
    const list = $("#list");
    if (!list || !list.clientWidth) return;
    Array.prototype.forEach.call(list.querySelectorAll(".card"), fitActsCard);
  }

  function actsEligible(card) {
    if (!ACTS_FINE || !card || !card.isConnected) return false;
    if (!readerUI() || card.classList.contains("dismissed") || card.style.display === "none") return false;
    const list = card.parentElement;
    if (!list || list.id !== "list" || list.classList.contains("hidden") || !list.clientWidth) return false;
    return card.classList.contains("hero") || list.classList.contains("big") || list.classList.contains("dual");
  }
  // v0.4.81: 五列画廊分组里每张卡（每组头 3 张大卡 g-top + 后 5 张小卡 g-bottom）的动作面板
  // 都改成点标题右侧 ⋮ 唤出的浮层（.more-open），不再跟着悬停 / 选中自动摊开，也不参与锁高流程
  // —— 浮层不占流，卡片高度不会变。
  // v0.4.83(用户要求): 大卡（g-top）也一起从悬停动作条改成 ⋮ 浮层。
  function isKebabCard(card) {
    const list = card && card.parentElement;
    return !!(list && list.id === "list" && list.classList.contains("big") &&
      list.classList.contains("grouped") &&
      (card.classList.contains("g-top") || card.classList.contains("g-bottom")));
  }
  function actsWant(card) {
    if (isKebabCard(card)) return false;
    return card.matches(":hover") || card.classList.contains("sel") ||
           card.classList.contains("more-open") || card.contains(document.activeElement);
  }
  function releaseActsCard(card) {
    const st = actsFreeze.get(card);
    if (st && st.timer) clearTimeout(st.timer);
    card.classList.remove("acts-open", "acts-frozen");
    card.style.height = "";
    actsFreeze.delete(card);
  }
  function syncActsCard(card) {
    if (!card) return;
    if (!actsEligible(card) || isKebabCard(card)) {
      if (actsFreeze.has(card)) releaseActsCard(card);
      else card.classList.remove("acts-open");
      return;
    }
    const want = actsWant(card);
    let st = actsFreeze.get(card);
    if (want) {
      if (st && st.timer) { clearTimeout(st.timer); st.timer = null; }
      if (!st) {
        // 必须用「本地 CSS 像素」的高度（getComputedStyle 的 used height）。
        // body 可能带「字体大小」的 CSS zoom：getBoundingClientRect() 给的是放大后的可视高，
        // 写回 style.height 后又被 zoom 放大一遍——连续悬停会把整行越撑越高（中/大字号）。
        const ch = parseFloat(getComputedStyle(card).height);
        const h = ch > 0 ? ch : (card.getBoundingClientRect().height / uiZoom());
        card.style.height = h + "px";
        card.classList.add("acts-frozen");
        st = { timer: null };
        actsFreeze.set(card, st);
      }
      card.classList.add("acts-open");
    } else {
      card.classList.remove("acts-open");
      if (st) {
        if (st.timer) clearTimeout(st.timer);
        st.timer = setTimeout(() => {
          const cur = actsFreeze.get(card);
          if (!cur) return;
          cur.timer = null;
          if (!actsEligible(card) || actsWant(card)) return;
          card.classList.remove("acts-frozen");
          card.style.height = "";
          actsFreeze.delete(card);
        }, ACTS_CLOSE_MS);
      }
    }
  }
  function clearActsStates() {
    const list = $("#list");
    if (!list) return;
    // v0.4.65: 开关设置时列表可能有几百张卡，别逐张遍历；只有开着/正在收动作条的卡才需要清状态。
    list.querySelectorAll(".card.acts-open, .card.acts-frozen").forEach((card) => {
      const st = actsFreeze.get(card);
      if (st && st.timer) clearTimeout(st.timer);
      card.classList.remove("acts-open", "acts-frozen");
      card.style.height = "";
      actsFreeze.delete(card);
    });
  }
  function resyncActsAfterLayout() {
    if (!ACTS_FINE) return;
    const list = $("#list");
    if (!list) return;
    const active = document.activeElement && document.activeElement.closest ? document.activeElement.closest(".card") : null;
    if (active && list.contains(active)) syncActsCard(active);
    $$("#list .card.sel, #list .card.more-open").forEach((c) => syncActsCard(c));
    const hovered = list.querySelector(".card:hover");
    if (hovered) syncActsCard(hovered);
  }
  (function bindActsEvents() {
    const list = $("#list");
    if (!list || !ACTS_FINE) return;
    const cardAt = (t) => (t && t.closest ? t.closest(".card") : null);
    const soon = (fn) => { if (window.requestAnimationFrame) requestAnimationFrame(fn); else setTimeout(fn, 0); };
    list.addEventListener("mouseover", (e) => {
      const card = cardAt(e.target);
      if (!card || (e.relatedTarget && card.contains(e.relatedTarget))) return;
      syncActsCard(card);
      soon(() => { if (card.isConnected) syncActsCard(card); });
    });
    list.addEventListener("mouseout", (e) => {
      const card = cardAt(e.target);
      if (!card || (e.relatedTarget && card.contains(e.relatedTarget))) return;
      soon(() => { if (card.isConnected) syncActsCard(card); });
    });
    list.addEventListener("focusin", (e) => {
      const card = cardAt(e.target);
      if (card) syncActsCard(card);
    });
    list.addEventListener("focusout", (e) => {
      const card = cardAt(e.target);
      if (card) soon(() => { if (card.isConnected) syncActsCard(card); });
    });
  })();

  // 设置页/筛选页 v0.3.1.52 起固定单栏（原来按宽度算多列、还要在中间画一条竖线），
  // 列数不再需要 JS 量 —— 量列数的函数和那条竖线的样式一起删了。

  function applyPrefs() {
    const html = document.documentElement;
    // 底色深度就是明暗轴（1 = 白天深度，10 = 黑夜深度），所以正文配色跟着深度走 ——
    // 否则在「黑夜」模式下把深度拉到 3 会得到浅底 + 浅字，什么都看不见。
    // 深度选「跟随模式」时由界面模式决定深度，两者不会打架。
    const dark = bgDepthNow() >= 6;
    html.setAttribute("data-theme", dark ? "dark" : "light");
    html.style.setProperty("--accent", prefs.accent);
    // 终末地：一支信号色只做填充。--signal-on 是压在上面的字色（黄底墨字，按对比度算）；
    // 旧的两个语义色（当文字 / 当实底）不再跟随强调色 —— 文字一律回到墨色，实底一律回到墨块。
    html.style.setProperty("--signal", prefs.accent);
    html.style.setProperty("--signal-on", accentOn(prefs.accent));
    html.style.setProperty("--accent-soft", rgba(prefs.accent, dark ? 0.14 : 0.12));
    html.style.setProperty("--accent-soft2", rgba(prefs.accent, dark ? 0.24 : 0.22));
    html.style.setProperty("--accent-ink", "var(--fg)");
    html.style.setProperty("--accent-strong", "#161616");
    html.style.setProperty("--thumbW", ({ s: 110, m: 156, l: 200, xl: 260 }[prefs.cover] || 260) + "px");
    // 信息来源跟不跟强调色: 整个开关就一个根属性, 样式表里按 html[data-srcacc="1"] 覆盖
    html.setAttribute("data-srcacc", prefs.srcacc === "1" ? "1" : "0");
    const reader = readerUI();
    html.setAttribute("data-ui", reader ? "reader" : "classic");
    const shell = $("#shell");
    shell.classList.toggle("le", !!prefs.le);
    shell.classList.toggle("re", !!prefs.re);
    // 收起 = 栏宽收到 0（分割线落到屏幕边缘当边框线），无动画
    html.style.setProperty("--leftW", (prefs.le ? 0 : prefs.leftW) + "px");
    html.style.setProperty("--rightW", (prefs.re ? 0 : prefs.rightW) + "px");
    const tr = $("#toggleRight");
    syncRailToggleLabel();
    tr.classList.toggle("collapsed", !!prefs.re);
    tr.title = (prefs.re ? "展开" : "收起") + "右栏";
    tr.setAttribute("aria-label", tr.title);
    // 阅读优先：AI 抽屉 / 浮层侧栏 / 专注模式（都只是 body 上的类，经典三栏不挂）
    document.body.classList.toggle("ai-open", reader && !!prefs.aiOpen);
    document.body.classList.toggle("rail-open", reader && !!prefs.railOpen && !prefs.focus);
    document.body.classList.toggle("focus-mode", reader && !!prefs.focus);
    const siBox = $("#searchInput");
    if (siBox) siBox.placeholder = reader ? "搜索，或直接说想看的（如：最近值得看的科技视频）" : "搜标题 / 作者 / 简介 / BV号…";
    const bAiTop = $("#btnAiDrawer");
    if (bAiTop) bAiTop.classList.toggle("on", reader && !!prefs.aiOpen);
    // 左栏「AI 聊天」不再点亮：它不是视图，右栏展开/收起本身就是反馈，
    // 和「信息流」同时高亮会看成两个选中项
    // 只改布局类，不能用 className 整体覆写（会把 hidden 等状态一起抹掉）
    const listEl = $("#list");
    // 阅读模式：舒适(single/dual) / 紧凑(compact) / 画廊(big)。旧存档的 single/dual 原样可用。
    const lay = ({ single: "single", dual: "dual", compact: "compact", big: "big" })[prefs.layout] || "single";
    listEl.classList.remove("single", "dual", "big", "compact");
    listEl.classList.add(lay);
    $$("#viewSwitch button").forEach((b) => {
      const l = b.dataset.layout;
      b.classList.toggle("on", l === "compact" ? lay === "compact" : l === "big" ? lay === "big" : (lay === "single" || lay === "dual"));
    });
    const fhEl = $("#feedHead"); if (fhEl) fhEl.dataset.layout = lay;
    decorateStream();
    syncFeedHead();
    if (_lastUi !== prefs.ui) {
      _lastUi = prefs.ui;
      setTimeout(function () { syncListTabs(); syncFeedHead(); decorateStream(); }, 0);
    }
    SEG_ROWS.forEach(([sel, key]) => {
      // 界面模式那一行显示的是「当前实际是深还是浅」——深度可能已经把它带过去了
      const val = key === "theme" ? (dark ? "dark" : "light") : prefs[key];
      $$(sel + " .seg").forEach((b) => b.classList.toggle("on", String(b.dataset[key]) === String(val)));
    });
    $$("#accentRow .sw").forEach((b) => b.classList.toggle("on", b.dataset.c === prefs.accent));
    applyBg();
    renderBgRow();
    const sl = $("#bgDepth");
    if (sl) {
      const d = parseFloat(prefs.bgDepth);
      sl.value = (d >= 1 && d <= 10) ? d : (prefs.theme === "light" ? 1 : 10);
      $("#bgDepthVal").textContent = (d >= 1 && d <= 10) ? fmtDepth(d)
        : ("跟随模式 │ " + (prefs.theme === "light" ? 1 : 10));
      paintRanges();   // 滑条填充段跟着值走
    }
    const bo = $("#bgOpacity"), bw = $("#bgWave");
    if (bo) bo.value = bgPct(prefs.bgOpacity, 10);
    if ($("#bgOpacityVal")) $("#bgOpacityVal").textContent = bgPct(prefs.bgOpacity, 10) + "%";
    if (bw) bw.value = bgPct(prefs.bgWave, 100);
    if ($("#bgWaveVal")) $("#bgWaveVal").textContent = bgPct(prefs.bgWave, 100) + "%";
    applyBgField();
    if (bo) paintRanges();
    // 字体大小 = 整界面缩放。100vh 在 zoom 下会被乘大，布局高度要除回来
    // （否则全屏时界面比视口高一截，侧栏底部永远滚不到）
    const z = prefs.font === "medium" ? 1.15 : prefs.font === "large" ? 1.3 : 1;
    document.body.style.zoom = z === 1 ? "" : String(z);
    html.style.setProperty("--ui-zoom", String(z));
    applyListCols();   // 缩放变了 → 大图模式的列数要重算
    listEl.classList.toggle("noreason", prefs.reason !== "show");
    applyStatCard();
    pushTheme();
  }
  // 今日状态卡的收放。收起来是「界面偏好」而不是「你现在在哪」，所以跟着 prefs 存，
  // 并且要由 applyPrefs 统一应用 —— 只写在点击处理里的话，刷新一次就自己展开了，
  // 用户会觉得上一次收起来白收了。
  function applyStatCard() {
    const body = $("#statBody"), btn = $("#metaToggle");
    if (!body || !btn) return;
    const open = prefs.statOpen !== false;
    body.hidden = !open;
    btn.classList.toggle("off", !open);
    const lbl = open ? "收起状态卡" : "展开状态卡";
    btn.title = lbl;
    btn.setAttribute("aria-label", lbl);
  }
  // 把当前主题/强调色推给服务端：桌面窗口壳与悬浮球读这份，页面重开也能恢复。
  // 拖动分割线会逐帧走 applyPrefs，这里必须合并请求，否则一拖动就是一串 POST。
  let pushTimer = null;
  function pushTheme() {
    if (!themeReady) return;
    if (pushTimer) return;
    pushTimer = setTimeout(function () { pushTimer = null; pushThemeNow(); }, 300);
  }
  function pushThemeNow() {
    const d = bgDepthNow();
    const { h, s, t } = bgHslAt(d);
    const dark = d >= 6;
    const L = (a, b) => Math.round((a + (b - a) * t) * 10) / 10;
    fetch("/api/floatball", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ theme: {
        accent: prefs.accent, light: !dark, accent_id: prefs.accent,
        // 窗口壳（标签栏/导航栏）跟着纸/墨走：激活标签的底 = 页面纸面（--bg），
        // 标签条再深一档；这样原生顶栏和网页顶栏连成一片，而不是蓝灰色贴在纸面上。
        bg: { bar: hslToHex(h, s, L(90, 4)), active: hslToHex(h, s, L(95.3, 9.8)),
              hover: hslToHex(h, s, L(92.5, 13.5)), fgon: dark ? "#ededed" : "#161616",
              fgoff: dark ? "#a3a3a3" : "#5c5c5c", sep: dark ? "#353535" : hslToHex(h, s, L(84.5, 20.8)) },
      } }),
    }).catch(function () {});
  }
  // 桌面壳内 WebView2 的 localStorage 与常用浏览器相互独立：壳内首次启动（本地无偏好）时
  // 从服务端设置恢复主题/强调色。恢复必须先于「把主题推回服务端」，否则开机那一下
  // 会把默认主题推上去，把要恢复的值盖掉。
  let themeReady = !!localStorage.getItem(PREF_KEY);
  (function restoreThemeFromServer() {
    if (themeReady) return;
    fetch("/api/ui_theme", { cache: "no-store" }).then((r) => r.json()).then((d) => {
      if (d && d.theme) {
        prefs.theme = d.theme;
        if (d.accent_hex) prefs.accent = d.accent_hex;
        savePrefs();
      }
    }).catch(function () {}).then(function () {
      themeReady = true;
      applyPrefs();
    });
  })();

  /* ================= 信息流 ================= */
  const S = { view: "feed", lastList: "feed", q: "", sort: "default", offset: 0, src: "",
              session: Math.random().toString(36).slice(2), liked: new Set(), cid: null,
              savedOn: new Set(), laterOn: new Set(), savedKind: "fav", selKey: "",
              loading: false, done: false, waiting: false, ctx: null, gen: null, emptyMsg: "",
              // 后端说"一条来源都没配好"时为 true —— 空态据此换成"去配来源"的卡，
              // 而不是一直显示"正在准备内容…"（那种情况下后端根本没有东西可抓）
              setupNeeded: false, failStreak: 0, pendingFeedReload: false,
              reqGen: 0 };

  // 直播卡片(v0.3.1.51)：字段语义和视频不同 —— views 是「人气」不是播放量，没有时长/弹幕/评论，
  // 时间显示的是「开播多久」。所以单独一套 markup，不硬塞进视频卡片那套标签里。
  function liveCardHTML(it) {
    const url = it.url || "";
    const online = it.online != null ? it.online : it.views;
    const follow = it.following || it.src === "关注";
    const stat = "人气 " + fmt(online) + (it.live_time ? " │ 开播 " + ago(it.live_time) : "");
    // 没封面就不画那个空图位(用户: 空图片显示太丑) —— 直播信息挪到正文那一列,
    // 卡片走文字帖那套排版(.card.text), 高度由文字撑。
    const thumb = it.cover
      ? '<div class="thumb" style="--ph:' + hueOf(it.key || it.title || "") + '" data-act="open" title="进直播间">' +
        '<img loading="lazy" decoding="async" referrerpolicy="no-referrer" data-src="' + esc(it.cover) + '" onload="this.classList.add(\'ok\')" onerror="msImgFail(this)">' +
        '<div class="dur live">直播中</div>' +
        '<div class="stats"><span>人气 ' + fmt(online) + "</span>" +
          (it.live_time ? "<span>开播 " + ago(it.live_time) + "</span>" : "") + "</div></div>"
      : "";
    return '<article class="card live' + (it.cover ? "" : " text") + '" data-key="' + esc(it.key) +
      '" data-author="' + esc(it.author) +
      '" data-plat="' + esc(it.platform || "B站直播") + '" data-url="' + esc(url) + '" data-bvid="">' +
      // 同上: 没有封面的直播间也给一块文字封面, 标题才能和别家卡片对齐
      (it.cover ? "" : '<div class="tpanel" data-act="open" title="进直播间"><div class="tq">' +
        esc(hasBody(it.desc) ? it.desc : (follow ? "关注的主播正在直播" : "直播推荐")) + "</div></div>") +
      '<h3><span class="pb live">直播中</span>' +
        (follow ? '<span class="pb follow">关注</span>' : "") +
        '<span class="t" data-act="open" title="' + esc(it.title) + '">' + esc(it.title) + "</span></h3>" +
      // 同上: 大图模式作者落在标题下方(强调色)。直播卡片原来把作者/分类放在 .col 那行 meta 里,
      // 而大图模式会把整行 meta 藏掉、封面也不是缩略图那种角标结构 —— 分类跟着作者一起挪到这行。
      (it.cover ? '<div class="byline"><span class="au">' + esc(it.author || "主播") + "</span>" +
        (it.tname ? '<span class="tn"> │ ' + esc(it.tname) + "</span>" : "") + "</div>" : "") +
      '<div class="media">' + thumb +
        '<div class="col"><div class="meta"><span class="au">' + esc(it.author || "主播") + "</span>" +
          (it.tname ? " │ " + esc(it.tname) : "") + "</div>" +
        (it.cover ? "" : '<div class="meta">' + stat + "</div>") +
        (hasBody(it.desc) ? '<div class="desc">' + esc(it.desc) + "</div>" : "") +
      "</div></div>" +
      // 大图模式那条带子(见 style.css): 直播间多半没有简介, 就写"关注的主播/直播推荐" ——
      // 人气/开播时间已经画在封面上了, 再抄一遍是重复。
      (it.cover ? '<div class="bdesc">' + (hasBody(it.desc) ? esc(it.desc)
        : (follow ? "关注的主播正在直播" : "直播推荐")) + "</div>" : "") +
      '<div class="acts">' +
        // v0.4.64: 可补位按钮按「最喜欢 → 其次」的阅读顺序排在主操作中间；
        // 宽条由 fitActs() 按真实宽度依次点亮，剩下的仍收在「更多」。
        '<button class="sec moreItem" data-act="like" data-label="喜欢" title="喜欢">' + ic("thumb-up") + "喜欢</button>" +
        '<button class="sec" data-act="dislike" data-label="不喜欢" title="不喜欢">' + ic("thumb-down") + "不喜欢</button>" +
        '<button class="sec" data-act="save" data-label="收藏" title="收藏">' + ic("star") + "收藏</button>" +
        '<button class="sec moreItem" data-act="later" data-label="稍后读" title="稍后读">' + ic("clock") + "稍后读</button>" +
        '<button class="sec" data-act="open" data-label="进直播间" title="进直播间">' + ic("play") + "进直播间</button>" +
        '<button class="sec moreItem" data-act="refresh" data-label="换一条" title="换一条">' + ic("shuffle") + "换一条</button>" +
        '<button class="sec moreItem" data-act="block" data-label="屏蔽作者" title="屏蔽作者">' + ic("ban") + "屏蔽作者</button>" +
        '<button class="sec moreBtn" data-act="more" data-label="更多" title="更多" aria-label="更多操作">' + ic("more") + "更多</button>" +
      "</div></article>";
  }
  function hasBody(t) {
    // 有的源简介就是一个 "-" 或 "…"(等于没内容): 文字卡里别留一行孤零零的破折号
    const s = String(t || "").trim();
    if (!s) return false;
    if (/^https?:\/\/\S+$/i.test(s)) return false;   // 裸链接不是简介, 别把它当正文铺在卡片里
    return !/^[-—–_.。…·,，、;；:：!！?？"“”'‘’()（）\[\]【】~\s]+$/.test(s);
  }
  function cardHTML(it) {
    if ((it.platform || "") === "B站直播" || it.is_live) return liveCardHTML(it);
    const plat = it.platform || "B站";
    const cls = plat === "贴吧" ? "tb" : plat === "小黑盒" ? "xhh" : "bili";
    const covers = (it.covers && it.covers.length) ? it.covers : (it.cover ? [it.cover] : []);
    const url = it.url || "";
    const bvid = (url.match(/BV[0-9A-Za-z]{8,12}/) || [])[0] || "";
    // v0.3.1.65 用户要求: 封面悬停试播时不要再冒出"打开原文"的提示条 —— 那是 title 原生
    // tooltip, 鼠标停在封面上等预览就一定会弹出来挡住画面。入口不变(点封面仍打开原文),
    // 只是不再有 title; 读屏用户靠 aria-label 拿到同样的说明。
    const openAttr = url ? ' data-act="open" aria-label="打开原文"' : "";
    // 文字帖(没有封面): 不画占位字、不留空图位 —— 直接铺正文(用户: 空图片位太丑)。
    // 封面图挂了也走同一套排版, 由 msImgFail() 给卡片补 .text。
    const hasCover = covers.length > 0;
    // v0.3.1.66(用户要求): ①「几天前」跟着 up 名走到同一行(大图模式的 .byline);
    // ②作者是我关注的人时, 在名字**前面**挂一个「关注的人」小标。
    // it.following 由后端 _annotate_following 打(设置里开了「关注的人强调」才会带),
    // 直播卡早就用自己的 .pb.follow, 这里管的是普通视频/帖子卡。
    const followed = !!it.following;
    const tmTxt = it.pubdate ? ago(it.pubdate) : "";
    const followBadge = followed
      ? '<span class="pf" data-follow="1" title="你关注的人发布">关注的人</span>' : "";
    const savedOn = !!(S.savedOn && S.savedOn.has(it.key));
    const laterOn = !!(S.laterOn && S.laterOn.has(it.key));
    const thumb = hasCover
      ? '<div class="thumb" style="--ph:' + hueOf(it.key || it.title || "") + '"' + openAttr + ">" + '<img loading="lazy" decoding="async" referrerpolicy="no-referrer" data-src="' +
        esc(covers[0]) + '" onload="this.classList.add(\'ok\')" onerror="msImgFail(this)">' +
        (it.duration_known && it.duration ? '<div class="dur">' + dur(it.duration) + "</div>" : "") +
        // v0.4.65: 封面数据条（替代 No. 编号牌）—— 播放量（播放图标+数字）/ 弹幕 / 评论 / 点赞，
        // 全部是真实字段；位置在封面下沿的黑色渐变上，时长右下角，和 B 站卡片一样。
        '<div class="stats">' +
        '<span title="播放量">' + ic("play", "xs") + fmt(it.views) + "</span>" +
        (it.danmaku != null ? "<span>弹 " + fmt(it.danmaku) + "</span>" : "") +
        (it.reply != null ? "<span>评 " + fmt(it.reply) + "</span>" : "") +
        (it.likes != null ? "<span>赞 " + fmt(it.likes) + "</span>" : "") + "</div></div>"
      : "";
    const body = hasBody(it.desc);
    const metaLine = esc(it.author || "用户") + " │ 播放 " + fmt(it.views) +
      (it.pubdate ? " │ " + ago(it.pubdate) : "");
    return '<article class="card' + (hasCover ? "" : " text") + (body ? "" : " nometa") +
      '" data-key="' + esc(it.key) +
      '" data-author="' + esc(it.author) +
      '" data-plat="' + esc(plat) + '" data-url="' + esc(url) + '" data-bvid="' + esc(bvid) + '">' +
      // 文字帖的「文字封面」: 大图模式下用正文开头填满封面那块位置, 让标题和带封面的
      // 卡片落在同一条视觉线上(用户: 纯文本的标题也要对齐), 又不留空图位(用户: 空图位太丑)。
      // 只在 #list.big 显示 —— 单栏/双栏里正文本来就在卡片里, 不再重复一遍。
      (hasCover ? "" : '<div class="tpanel"' + openAttr + '><div class="tq">' +
        esc(body ? it.desc : metaLine) + "</div></div>") +
      '<h3><span class="pb ' + cls + '">' + esc(plat) + '</span><span class="t"' + openAttr + ' title="' +
        esc(it.title) + '">' + esc(it.title) + "</span>" +
        // v0.4.81(用户要求): 五列小卡的标题右侧多一枚 ⋮ 按钮 —— 平时收着，点它才展开动作面板；
        // v0.4.83(用户要求): 五列画廊的大卡（g-top）同样用这枚 ⋮，不再走悬停动作条；
        // 其它版式由 CSS 隐藏这枚按钮，仍走原来的悬停动作条。
        '<button type="button" class="cardKebab" data-act="more" aria-label="更多操作" title="更多操作" aria-haspopup="true" aria-expanded="false">' + ic("kebab") + "</button></h3>" +
      // 大图模式的作者行(v0.3.1.64 用户要求): 作者名紧跟在标题下面, 用强调色。
      // 单栏/双栏不显示(那时作者本来就在正文那行的 meta 里); 封面图加载失败会被 msImgFail()
      // 补上 .text, 那种卡片同样靠 .col .meta 显示作者, 所以 CSS 里 .text 卡片会藏掉这行。
      (hasCover ? '<div class="byline">' + followBadge +
        '<span class="au">' + esc(it.author || "用户") + "</span>" +
        (tmTxt ? '<span class="tm"> │ ' + esc(tmTxt) + "</span>" : "") + "</div>" : "") +
      '<div class="media">' + thumb + '<div class="col">' +
        '<div class="meta">' + followBadge + '<span class="au">' + esc(it.author || "用户") + "</span> │ 播放 " +
          fmt(it.views) + (tmTxt ? " │ " + tmTxt : "") + "</div>" +
        (body ? '<div class="desc">' + esc(it.desc) + "</div>" : "") +
        (it.reason ? '<div class="reason">' + ic("bulb", "xs") + "<span>" + esc(it.reason) + "</span></div>" : "") +
      "</div></div>" +
      // 大图模式下动作行是小号浮层(悬停才出现), 不占位 —— 这条带子平时显示一行简介,
      // 没有简介就显示作者/播放/时间; 否则卡片底下会空出一条空带(v0.3.1.54 用户报的)。
      (hasCover ? '<div class="bdesc">' + (body ? esc(it.desc) : metaLine) + "</div>" : "") +
      '<div class="acts">' +
        // 打开原文 / 站内播放两个按钮已删除：点标题或缩略图就是打开原文，那两个按钮是重复入口
        // data-label 是给悬停浮层用的文字: 按钮本身只留图标(尺寸固定), 文字由 ::after 浮层显示,
        // 不改变按钮占位 —— 否则文字一撑宽就把右邻顶走, 鼠标横扫会跳过按钮(用户报的第二个问题)
        // v0.4.59: .moreItem = 收进「…」的次要操作(经典三栏下仍是原样常显); .moreBtn 只在阅读优先显示
        // v0.4.64: 可补位按钮（喜欢 / 稍后读 / 换一条 / 屏蔽作者）按阅读顺序插在主操作之间，
        // 宽条由 fitActs() 按实际宽度逐个补到放不下为止；小卡仍是四个主操作 + 更多。
        // v0.4.67: 阅读面板停用，原来的「站内阅读」按钮一并撤掉（点卡片就是直接打开原文）。
        '<button class="sec moreItem" data-act="like" data-label="喜欢" title="喜欢">' + ic("thumb-up") + "喜欢</button>" +
        '<button class="sec" data-act="dislike" data-label="不喜欢" title="不喜欢">' + ic("thumb-down") + "不喜欢</button>" +
        '<button class="sec' + (savedOn ? " on" : "") + '" data-act="save" data-label="收藏" title="收藏">' + ic("star") + "收藏</button>" +
        '<button class="sec moreItem' + (laterOn ? " on" : "") + '" data-act="later" data-label="稍后读" title="稍后读">' + ic("clock") + "稍后读</button>" +
        '<button class="sec" data-act="ask" data-label="问问 AI" title="问问 AI">' + ic("spark") + "问问 AI</button>" +
        '<button class="sec moreItem" data-act="refresh" data-label="换一条" title="换一条">' + ic("shuffle") + "换一条</button>" +
        '<button class="sec moreItem" data-act="block" data-label="屏蔽作者" title="屏蔽作者">' + ic("ban") + "屏蔽作者</button>" +
        '<button class="sec moreBtn" data-act="more" data-label="更多" title="更多" aria-label="更多操作">' + ic("more") + "更多</button>" +
      "</div></article>";
  }
  /* 空态：不再只丢一句"没有内容"。每一态都写清「现在是什么情况 + 下一步点哪里」。
     按钮统一带 data-empty-act，由 #list 的事件委托接住 —— 空态不是 .card，卡片那套委托接不到。 */
  const EMPTY_SPEC = {
    first:   { ic: "spark",   t: "先告诉它你想看什么", d: "选几个你感兴趣的领域，之后信息流就照这个口味收录。半分钟就能完成。", b: "开始设置", act: "intro" },
    waiting: { ic: "refresh", t: "正在准备内容", d: "池子还在补，通常十几秒。这段时间可以先调调口味或选来源。", b: "调整口味", act: "general" },
    stale:   { ic: "inbox",   t: "这里还没有内容", d: "按现在的设置没收到东西。先看看平台账号是不是没配好。", b: "检查平台账号", act: "sources" },
    history: { ic: "clock",   t: "还没有历史记录", d: "点开过的内容会存在这里，方便回头找。", b: "去信息流看看", act: "feed" },
    saved:   { ic: "star",    t: "还没有收藏", d: "卡片上的「收藏」会存到这里，只存本机，不同步到平台。", b: "去挑几条", act: "feed" },
  };
  function renderEmpty(kind, extra) {
    const s = EMPTY_SPEC[kind] || EMPTY_SPEC.stale;
    const isSearch = kind === "search";
    const title = isSearch ? "没搜到「" + (extra || "") + "」" : s.t;
    const desc = isSearch ? "换个词试试，或者清掉搜索看看现在这一池内容。" : s.d;
    const btn = isSearch ? "清空搜索" : s.b;
    const act = isSearch ? "clearq" : s.act;
    return '<div class="empty em">' + ic(s.ic) +
      '<b class="emTitle">' + esc(title) + "</b>" +
      '<span class="emDesc">' + esc(desc) + "</span>" +
      '<button type="button" class="emAct" data-empty-act="' + act + '">' + esc(btn) + "</button></div>";
  }
  function emptyKind() {
    if (S.q) return "search";
    if (S.view === "history") return "history";
    if (S.view === "saved") return "saved";
    return "stale";
  }
  // 空态里的按钮：一律"直达"，不让人自己找设置入口
  function onEmptyAct(act) {
    if (act === "intro") { openIntro(); return; }
    if (act === "clearq") {
      S.q = ""; const si = $("#searchInput"); if (si) si.value = "";
      S.offset = 0; S.done = false; restartFeed(); return;
    }
    if (act === "feed") { setView("feed"); return; }
    if (act === "refresh") { refreshFeed(); return; }
    goSettings(act);          // general / sources / ai …
  }
  // v0.4.38: 首页降权只算「真的被翻到」的卡片。旧口径是服务端一返回就计数,
  // 4 列布局下没滑到的半页也照样被降权。这里用 IntersectionObserver 看露出比例,
  // 过半才把 key 攒起来批量上报; 同一张卡(元素)只报一次。
  const viewSeen = new WeakSet();
  let viewQueue = [], viewTimer = null;
  function flushViewed() {
    viewTimer = null;
    const keys = viewQueue.splice(0, viewQueue.length);
    if (!keys.length || S.view !== "feed" || S.q || !S.session) return;
    api("/api/viewed", { method: "POST", body: JSON.stringify({ rid: S.session, keys: keys }) })
      .catch(function () {});
  }
  const viewObs = ("IntersectionObserver" in window) ? new IntersectionObserver(function (es) {
    let hit = false;
    for (const e of es) {
      if (!e.isIntersecting || e.intersectionRatio < 0.5) continue;
      const el = e.target;
      viewObs.unobserve(el);
      if (viewSeen.has(el)) continue;
      viewSeen.add(el);
      const k = el.dataset && el.dataset.key;
      if (k) { viewQueue.push(k); hit = true; }
    }
    if (hit && !viewTimer) viewTimer = setTimeout(flushViewed, 700);
  }, { threshold: [0.5] }) : null;

  function renderItems(items) {
    rememberItems(items);
    if (!items.length) {
      if (S.offset === 0) { $("#list").innerHTML = renderEmpty(emptyKind(), S.q); syncFeedHead(); }
      return;
    }
    const wrap = document.createElement("div");
    wrap.innerHTML = items.map(cardHTML).join("");
    const added = Array.prototype.slice.call(wrap.children);
    const list = $("#list");
    if (S.offset === 0) list.innerHTML = "";
    while (wrap.firstChild) list.appendChild(wrap.firstChild);
    // "一直刷下去"不能让 DOM 无限增长：超过上限就从最老的丢起。
    // 必须把丢掉的像素高度从 scrollTop 里扣掉，否则视口会往下跳。
    if (list.children.length > MAX_CARDS) {
      const gap = parseFloat(getComputedStyle(list).rowGap) || 0;
      let removed = 0;
      for (let i = 0; i < TRIM_CARDS && list.firstElementChild; i++) {
        const el = list.firstElementChild;
        removed += el.getBoundingClientRect().height + gap;
        el.remove();
      }
      list.scrollTop = Math.max(0, list.scrollTop - removed);
    }
    applySrcFilter();
    applyReadState();
    if (S.selKey) { const sc = cardByKey(S.selKey); if (sc) { sc.classList.add("sel"); syncActsCard(sc); } }
    if (viewObs && S.view === "feed" && !S.q) {
      // 只观察本次新增的卡: 旧卡早已 observe 过。每次翻页都扫全部卡片是白花的 O(n)。
      added.forEach(function (c) {
        if (c.classList && c.classList.contains("card")) viewObs.observe(c);
      });
    }
    // 首屏/重载时重新量一次宽度，窗口/字缩放变过也不会停在错误的列数。
    if (S.offset === 0) applyListCols();
  }
  async function loadFeed(refresh) {
    // v0.4.65: 设置 / 消息里绝不往隐藏的 #list 写数据（旧实现会在背后重刷，返回时对不上）。
    if (PANES[S.view]) return null;
    if (S.loading) return;
    S.loading = true;
    const myGen = S.reqGen;
    const stale = () => myGen !== S.reqGen;   // 界面已经不认这次请求了
    const isFeed = S.view === "feed";
    if (refresh || !isFeed) S.offset = 0;
    let d;
    try {
      if (S.view === "history") d = await api("/api/history");
      else if (S.view === "saved") d = await api("/api/saved?kind=" + encodeURIComponent(S.savedKind || "fav"));   // fav=收藏 / later=稍后读
      else {
        const p = [];
        if (S.q) p.push("q=" + encodeURIComponent(S.q), "sort=" + S.sort);
        else p.push("rid=" + S.session);
        if (refresh) p.push("refresh=1");
        // 平台筛选交给后端：前端只把别的平台藏起来时，"看不见的卡片"照样占着会话额度与 DOM，
        // 真正要看的那一路被稀释 → 快速滑动很快就没得看（用户报的那个等待）。
        if (S.src) p.push("plat=" + encodeURIComponent(S.src));
        // 一页取到后端允许的上限 50 条：多列布局下每屏条目数是单栏的好几倍，
        // 一页 30 条在四列下一屏就吃完了，垫不住快速滑动。
        p.push("offset=" + S.offset, "limit=50");
        d = await api((S.q ? "/api/search" : "/api/feed") + "?" + p.join("&"));
      }
      if (stale()) return null;                 // 过期响应：丢弃，别往已经变了的界面上追加
      if (Number.isInteger(d.gen)) S.gen = d.gen;
      const items = d.items || d.list || [];
      // 空响应 = 池子正在补（正常等待态）。两条铁律：
      //   ① 绝不清空已经刷出来的列表 —— 用户滑到池子边界时整屏内容消失是最刺眼的一种失败；
      //   ② 信息流永不"到底" —— 后端一直在补池，静默退避重试直到等到，界面上一句提示都不出。
      if (!items.length && isFeed && !S.q) {
        if (!document.querySelector("#list .card")) {
          if (S.src) S.emptyMsg = "「" + S.src + "」暂时没有可看的内容，正在继续找…";
          // 只有真的什么都没有（首次进入/清空后重收）才需要说明一句；
          // 具体说什么由触发方决定（清空信息池 → 「正在按当前设置重新收录…」）
          // 一次都没配好来源（没吧列表 / 没登录 / 从没抓过）时，"正在准备内容…"会一直转下去 ——
          // 后端根本没有东西可抓。这时换成一张能点走的卡：去配来源。
          // v0.4.59 阅读优先：骨架屏代替「正在准备内容…」（首次使用引导仍保留可点的空态卡）
          if (readerUI() && !S.setupNeeded) {
            $("#list").innerHTML = renderSkeleton(S.emptyMsg || "");
          } else {
            $("#list").innerHTML = S.emptyMsg
              ? '<div class="empty">' + ic("refresh") + "<span>" + esc(S.emptyMsg) + "</span></div>"
              : renderEmpty(S.setupNeeded ? "first" : "waiting");
          }
        }
        S.refillTries = (S.refillTries || 0) + 1;
        S.loading = false;
        S.waiting = true;      // 等下一轮再取，期间预取不重复触发
        loadStatus();          // 这里也要刷状态行，否则顶栏/内容源会停在「加载中…」
        // 重试间隔必须跟得上后端的补池节奏。池子补充期间服务端游标会间歇性吐空页
        // （实测连翻 14 页里有 9 页是空的，池子从 303 慢慢涨到 549），旧版靠 300~700ms
        // 的快速轮询把这些空档抹平，用户感觉不到。这里原来退避到 1.8s、连丢几次后放到 5s，
        // 同一个空档就变成用户眼里的"卡住" ——「不用等待」就是这么没的。
        // 现在与旧版同量级：构建中 700ms，其它 300ms；只在长时间仍无内容时才放宽，
        // 依然不设"放弃"，后台补到货就自动接上。
        if (S.refillTries === 3) {
          // 连续几次都取不到 = 池子尾部被"同作者配额"压住了（那批要等新的构建才分批放出）。
          // 只靠重试是不够的，得踢后端立刻去补一批新内容 —— 只踢一次，不刷屏。
          api("/api/feed?refresh=1&limit=1&rid=" + S.session).catch(function () {});
        }
        const waitMs = S.refillTries > 12 ? 1500 : (d.building ? 700 : 300);
        setTimeout(() => { S.waiting = false; loadFeed(false); }, waitMs);
        return d;
      }
      S.refillTries = 0;
      S.waiting = false;
      S.failStreak = 0;
      S.emptyMsg = "";          // 有内容了，清掉"正在重收"之类的说明
      if (S.view === "saved") {
        const set = (S.savedKind || "fav") === "later" ? S.laterOn : S.savedOn;
        items.forEach((it) => { if (it && it.key) set.add(it.key); });
      }
      renderItems(items);
      S.offset = Number.isInteger(d.next_offset) ? d.next_offset : S.offset + items.length;
      // 到底了没有：信息流是无限的（池子会一直补，绝不置 done，否则预取永久停住）；
      // 历史/收藏一次给全；搜索是一组**有限**结果 —— 后端 has_more 说没有、或这一页已经空，
      // 就得停，否则预取会拿着同一个 offset 反复要空页（实测过 3625 次请求）。
      S.done = !isFeed || (!!S.q && (!d.has_more || !items.length));
    } catch (e) {
      if (!stale()) {
        S.failStreak = (S.failStreak || 0) + 1;
        // 阅读优先：首屏失败给「重试」卡（不叠 toast）；已有内容时只在第一次失败提示一次，别刷屏
        if (readerUI() && !document.querySelector("#list .card")) $("#list").innerHTML = renderLoadError(String(e));
        else if (!readerUI() || S.failStreak === 1) toast("加载失败：" + e, true);
      }
    }
    if (!stale()) S.loading = false;            // 过期响应不负责交还 loading（新请求已经接手）
    // 必须在放开 loading 之后再判：否则 ensureBuffer 被自己的 loading 挡掉，
    // 一次只取一页就断链，快速滑动时余量永远补不满（改前就是这个问题）
    ensureBuffer();
    loadStatus();
    return d;
  }
  // 作废在途的信息流请求，然后立刻重取一屏。
  // 必须这么做：切换筛选/取消筛选/清空信息池时，如果正好有一次预取在飞，
  // 新请求会被 S.loading 挡掉，而在途的那次（用的是旧参数）随后把不属于当前筛选的内容追加进来
  // —— 表现就是"刚点完只看 B站，列表里还混着别的平台"。
  function restartFeed() {
    S.reqGen++;
    S.loading = false;
    S.offset = 0; S.done = false; S.waiting = false; S.refillTries = 0; S.failStreak = 0;
    if (S.view === "live") { loadLive(true); return; }   // 平台权重/筛选变了，直播页也跟着重取
    // v0.4.65: 在设置/消息里改了筛选，先不偷偷重刷隐藏的信息流；记下来，回到信息流再重取。
    if (PANES[S.view]) { S.pendingFeedReload = true; return; }
    S.pendingFeedReload = false;
    loadFeed(false);
  }

  // 内容源那一行显示什么：能动手解决的才提示，其余只说新鲜度
  function srcState(s) {
    const today = s.fetched_today ? "今日 " + fmt(s.fetched_today) + " 条" : "";
    const err = String(s.error || "");
    // v0.3.1.59: 浏览器窗口通道接通时先说"走窗口通道", 不报"被拦截" —— 否则用户拖完
    // 滑块、通道明明在用, 左栏还挂着 403, 会以为验证没生效(这就是原来那个"验证完也没用")。
    if (s.name === "贴吧" && s.browser_channel) {
      // 通道在用但窗口里也被拦(403)时别报"正常" —— 那时要重新验证, 而不是让用户等着
      const bad = /安全验证|403|wappass/.test(err);
      return { text: bad ? "窗口通道 │ 需重新验证" : ("窗口通道 │ " + (s.last_fetch ? "更新于 " + ago(s.last_fetch) : "待抓取")),
               warn: bad, verify: bad,
               tip: ("已验证的浏览器窗口在接管贴吧抓取（窗口闲置 30 分钟才会自动关闭，关掉后回落直连）\n"
                     + (err ? (bad ? "验证窗口自己也被拦了，点这一行重新拖一次滑块：" : "上次直连报错：") + err + " " : "")
                     + today).trim() };
    }
    if (err) {
      // 只写"抓取失败"用户不知道该怎么办(是没登录? 是网络? 是被封?), 常见的两类原因直接写在行上,
      // 完整报错留给悬停提示。贴吧 403 基本是百度安全验证拦出口 IP, 跟登录/cookie 没关系。
      const e = err;
      // v0.3.1.55: 被百度安全验证拦住时, 这一行变成"能动手救"的入口 —— 点一下打开
      // 验证窗口, 拖个滑块就恢复; 光提示"被拦截"等于让用户干等冷却。
      if (s.need_verify && s.name === "贴吧") {
        return { text: "点这里验证", warn: true, verify: true,
                 tip: "被百度安全验证拦住了 — 点这一行打开验证窗口，拖动滑块完成后自动重新抓取\n"
                      + (e + " " + today).trim() };
      }
      const short = /安全验证|风控|403|429/.test(e)
        ? (s.name === "贴吧" ? "被百度拦截" : "被限流")
        : /超时|timeout|连接|resolve|SSL|EOF|proxy/i.test(e) ? "网络不通" : "抓取失败";
      return { text: short, warn: true, tip: (e + " " + today).trim() };
    }
    if (s.name === "贴吧" && !s.bars) {
      return { text: "未配置吧列表", warn: true, goto: "sources",
               tip: "点这一行去「设置 → 平台账号」加入要看的贴吧" };
    }
    if (!s.last_fetch) return { text: "还没抓过", warn: true, tip: "点顶栏「刷新」试一次" };
    return { text: "更新于 " + ago(s.last_fetch), warn: false, tip: today };
  }
  async function loadStatus() {
    try {
      const d = await api("/api/status");
      const sm = d.summary || {};
      // 状态卡（左栏）：一个数一行，比原来挤在顶栏的一长串好读
      $("#stReceived").textContent = fmt(sm.received || 0) + " 条";
      $("#stFiltered").textContent = fmt(sm.filtered || 0) + " 条";
      $("#stCalls").textContent = fmt(sm.ai_calls || 0) + " 次";
      $("#stCost").textContent = "¥" + (sm.cost || 0);
      const warn = $("#metaWarn");
      warn.hidden = !!d.ai_on;
      warn.textContent = "AI 未配置 │ 按热度排序";
      S.aiOn = !!d.ai_on;          // 聊天改设置要走了模型才知道能不能"先想再改"
      S.setupNeeded = !d.configured;
      // 没配 AI 时右栏默认收起（用户要求）：一个发不出话的输入框占掉 1/3 屏宽，
      // 对新用户纯属噪声。只自动收一次 —— 之后用户自己拉开还是收起，跟着 prefs 走。
      if (!d.ai_on && !narrow() && !localStorage.getItem("ms-new-rail-auto")) {
        try { localStorage.setItem("ms-new-rail-auto", "1"); } catch (e) {}
        if (!prefs.re) { prefs.re = true; savePrefs(); applyPrefs(); }
      }
      paintChatHint(!d.ai_on);
      // 内容源那一行不必播报抓取器的内部状态（"未抓取/正常"是给运维看的，用户看不懂也不需要）：
      // 默认只安静地说"更新于多久前"，只有真要用户动手时才出警示色。
      (d.sources || []).forEach((s) => {
        const el = document.querySelector('.st[data-st="' + s.name + '"]');
        if (!el) return;
        const info = srcState(s);
        el.textContent = info.text;
        el.title = info.tip;
        el.classList.toggle("warn", !!info.warn);
        // 「点这里验证」: 这一行变成按钮(仍留在内容源行里), 点它打开百度验证窗口
        if (info.verify) el.dataset.verify = "1"; else delete el.dataset.verify;
        el.classList.toggle("verifiable", !!info.verify);
        // 需要"去某个设置面板"才能解决的提示（目前是贴吧吧列表），也做成可点
        if (info.goto) el.dataset.goto = info.goto; else delete el.dataset.goto;
        el.classList.toggle("goable", !!info.goto);
      });
    } catch (e) {}
  }
  let _srcApplied = "";
  function applySrcFilter() {
    // 没开平台筛选、上次也没开时整表跳过: 几百张卡逐个写 style.display 纯属浪费
    if (S.src || _srcApplied) {
      $$("#list .card").forEach((c) => {
        c.style.display = (!S.src || c.dataset.plat === S.src) ? "" : "none";
      });
    }
    _srcApplied = S.src;
    $$(".nav.src").forEach((b) => b.classList.toggle("on", b.dataset.src === S.src));
    const old = $("#srcChip");
    if (old) old.remove();
    if (S.src) {
      const chip = document.createElement("button");
      chip.id = "srcChip"; chip.className = "tb"; chip.title = "取消只看该平台";
      chip.innerHTML = "只看 " + esc(S.src) + ic("x", "xs");
      chip.onclick = () => {
        S.src = ""; applySrcFilter(); saveState();
        restartFeed();              // 取消筛选也要重取，否则流还是那一平台的
      };
      $("#listTools").appendChild(chip);
    }
    // 隐藏/显示卡片会改变每组的条数，分组标记和「刷新本组」按钮跟着重排。
    syncGalleryGroups();
  }
  // ---------- 预取：滑动时下方始终留着够看的余量 ----------
  // 用户要的是"一直刷下去不用等"，页脚已经彻底删掉，任何等待都不再提示。
  // 余量必须**按条目数**算，不能只看屏高：四列布局下同一屏高里的条目数是单栏的四倍，
  // 按屏高留的余量在四列下几眼就滑没了 —— 用户划快一点就撞到底。
  const PREFETCH_SCREENS = 4;    // 至少留着几屏高度
  const PREFETCH_ITEMS = 300;    // 且至少留着这么多条（覆盖任意列数；四列下一屏约 23 条，300 条 ≈ 13 屏）
  const MAX_CARDS = 600;         // 卡片 DOM 上限：一直刷下去也不能无限堆
  const TRIM_CARDS = 200;        // 超限时从最老的丢掉这么多张
  let prefetchTick = false, _aheadAt = 0;
  function aheadCount() {        // 视口下方还有多少张**看得见的**卡
    const el = $("#list");
    if (!el) return 0;
    // 必须排掉被平台筛选藏起来的卡片：display:none 的元素 offsetTop 是 0，
    // 会破坏"按 offsetTop 单调递增"这个前提，二分数出来的余量就是假的。
    const cards = Array.prototype.filter.call(el.querySelectorAll(".card"),
      (c) => c.style.display !== "none");
    const fold = el.scrollTop + el.clientHeight;
    let lo = 0, hi = cards.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cards[mid].offsetTop < fold) lo = mid + 1; else hi = mid;
    }
    return cards.length - lo;
  }
  function ensureBuffer() {
    // 搜索也走同一条预取：后端 /api/search 支持 offset，原来 S.q 直接 return 导致搜索只有一页
    if (S.view !== "feed" || S.done || S.loading || S.waiting) return;
    if ((S.failStreak || 0) >= 2) return;   // 连续失败先停自动预取，等用户点「重试」/刷新，别空转刷 toast
    const el = $("#list");
    if (!el || !el.clientHeight) return;
    const shortByHeight = el.scrollHeight - (el.scrollTop + el.clientHeight) < PREFETCH_SCREENS * el.clientHeight;
    if (shortByHeight) { loadFeed(false); return; }
    // aheadCount 要读 offsetTop(强制布局)并遍历全部卡片: 滚动时每帧都算会拖慢滚动,
    // 节流到 400ms 一次(它只是条数余量的第二道保险, 屏高余量已覆盖主要场景)。
    const now = Date.now();
    if (now - _aheadAt < 400) return;
    _aheadAt = now;
    if (aheadCount() < PREFETCH_ITEMS) loadFeed(false);
  }
  $("#list").addEventListener("scroll", () => {
    if (prefetchTick) return;                 // 每帧最多判一次，别在快速滑动时狂算
    prefetchTick = true;
    const run = () => { prefetchTick = false; ensureBuffer(); };
    if (window.requestAnimationFrame) requestAnimationFrame(run);
    // rAF 在后台标签页/掉帧时可能根本不执行 —— 那样旗子永远放不下来，
    // 后续滚动事件会被一条条吞掉，预取就此静默死掉（实测踩过）。用定时器兜底。
    setTimeout(run, 80);
  }, { passive: true });
  // 兜底巡检：无限滚动不该只依赖滚动事件。每隔一会儿看一眼缓冲够不够，
  // 不够就补 —— 这样即便滚动事件丢了、旗子被卡住，内容也照样接得上。
  setInterval(() => { if (S.view === "feed" && !S.done) ensureBuffer(); }, 1500);
  $("#list").addEventListener("click", async (e) => {
    const ea = e.target.closest("[data-empty-act]");
    if (ea) { onEmptyAct(ea.dataset.emptyAct); return; }
    const card = e.target.closest(".card");
    if (!card) return;
    const el = e.target.closest("[data-act]");
    const reader = readerUI();
    if (!el) {
      // 点在小卡浮层的空白处（按钮间隙 / 内边距）不算点卡片，别顺手把原文打开
      if (e.target.closest(".acts")) return;
      // v0.4.67: 点卡片任意空白 / 标题 / 封面都直接打开原文；不再弹站内阅读面板。
      if (reader && !e.target.closest("button")) openCardItem(card);
      return;
    }
    const key = card.dataset.key, act = el.dataset.act;
    if (act === "refreshGroup") { await refreshGalleryGroup(el); return; }
    // 动作面板（⋮ 浮层）里点了任一操作就收起浮层（再找 ⋮ 重新展开），同时撤掉选中态
    if (act !== "more" && el.closest(".acts") && isKebabCard(card) && card.classList.contains("more-open")) {
      // 刚拉出的一瞬间忽略点击：双击 ⋮ 时第二下会落在第一行按钮上（不能误触收藏 / 屏蔽）
      if (Date.now() - (card._menuAt || 0) < 200) { e.preventDefault(); return; }
      card.classList.remove("more-open");
      const kb = card.querySelector(".cardKebab");
      if (kb) kb.setAttribute("aria-expanded", "false");
      clearCardSel(card);
    }
    if (act === "more") {
      const open = !card.classList.contains("more-open");
      closeCardMore(card);
      card.classList.toggle("more-open", open);
      if (el.classList.contains("cardKebab")) el.setAttribute("aria-expanded", open ? "true" : "false");
      if (!open) {
        // v0.4.83(用户要求): 按 ⋮ 收回面板时一并取消这张卡的选中态（键盘选中的 .sel +
        // 按钮残留焦点带来的 :focus-within 高亮），不然高亮会一直留着。
        clearCardSel(card);
        syncActsCard(card);
        return;
      }
      // 面板是浮层：拉出后顶替标题那一块（标题文字/作者行/简介隐藏），贴在标题原位置展开，
      // 不占流、不顶卡片；卡片太矮时把面板往上收一点，保证整块留在卡片里。
      if (isKebabCard(card)) {
        const h3 = card.querySelector("h3"), acts = card.querySelector(".acts");
        if (h3 && acts) {
          // 先让面板按自然高度量一次（去掉 CSS 的 bottom:0 拉伸），再决定贴在哪
          acts.style.setProperty("bottom", "auto", "important");
          const ah = acts.offsetHeight || 0;
          acts.style.removeProperty("bottom");
          const top = Math.max(0, Math.min(Math.round(h3.offsetTop), Math.round(card.clientHeight - ah)));
          acts.style.setProperty("--menu-top", top + "px");
          card._menuAt = Date.now();
        }
      }
      syncActsCard(card);
      return;
    }
    if (act === "open") { openCardItem(card); return; }
    if (act === "refresh") {
      const r = await save("/api/feed/refresh", { key: key, q: S.q }, "换一条");
      if (!r) return;                                   // 已提示失败，不再叠一条
      if (r.ok && r.item) {
        rememberItem(r.item);
        card.outerHTML = cardHTML(r.item);
        applySrcFilter();
        applyReadState();
        if (reader && S.selKey === r.item.key) { const nc = cardByKey(r.item.key); if (nc) { nc.classList.add("sel"); syncActsCard(nc); } }
      }
      else toast("暂无可用内容替换", true);
      return;
    }
    if (act === "like") {
      const btn = el;
      const on = !S.liked.has(key);
      if (on) S.liked.add(key); else S.liked.delete(key);
      btn.classList.toggle("liked", on);
      // 写失败就把高亮退回去，不让界面替失败背书
      if (!(await save("/api/feedback", { key: key, action: on ? "like" : "undolike" }, "记录喜欢"))) {
        if (on) S.liked.delete(key); else S.liked.add(key);
        btn.classList.toggle("liked", !on);
      }
      return;
    }
    if (act === "dislike") {
      if (reader) { await readerDislike(card); return; }
      if (!(await save("/api/feedback", { key: key, action: "dislike" }, "记录不喜欢"))) return;
      card.remove();
      syncGalleryGroups();
      return;
    }
    if (act === "read" || act === "xread") { openCardItem(card); return; }   // 旧 DOM 兼容：同样直接打开原文
    if (act === "save") {
      const on = !(S.savedOn && S.savedOn.has(key));
      if (!(await save("/api/saved", { key: key, kind: "fav", remove: !on }, "收藏"))) return;
      syncSaveUI(key, on);
      return;
    }
    if (act === "later") {
      const on = !(S.laterOn && S.laterOn.has(key));
      if (!(await save("/api/saved", { key: key, kind: "later", remove: !on }, "稍后读"))) return;
      if (!S.laterOn) S.laterOn = new Set();
      if (on) S.laterOn.add(key); else S.laterOn.delete(key);
      el.classList.toggle("on", on);
      toast(on ? "已加入稍后读" : "已移出稍后读");
      return;
    }
    if (act === "block") {
      if (reader) { await readerBlock(card); return; }
      if (!(await save("/api/blacklist", { kind: "author", value: card.dataset.author }, "屏蔽作者"))) return;
      $$('.card[data-author="' + CSS.escape(card.dataset.author) + '"]').forEach((c) => c.remove());
      syncGalleryGroups();
      loadBlacklist();
      return;
    }
    if (act === "ask") {
      const t = (card.querySelector("h3 .t") || {}).textContent || "";
      if (reader) { askAiAbout(t, key); return; }
      S.ctx = { key: key, title: t };
      $("#ctxBar").classList.add("show");
      $("#ctxTitle").textContent = "正在针对：《" + S.ctx.title + "》";
      save("/api/chat/ctx", { cid: S.cid, key: S.ctx.key, title: S.ctx.title }, "设置上下文");
      if (narrow()) { document.body.classList.add("chatOpen"); }
      else { prefs.re = false; savePrefs(); applyPrefs(); }
      $("#chatInput").focus();
      return;
    }
  });

  /* ================= 中区顶栏 ================= */
  // 中间的内容视图表：不在表里的就是"列表视图"（信息流/历史/收藏）
  // 切走信息流时把它的 DOM 和分页状态存下来, 切回来原样贴回。
  // 否则每次"历史→信息流"都要清空重取, 用户要看着空列表等 —— 而这批内容其实还在手里。
  // （不影响"切视图必须清掉旧视图内容"那条: 存的是信息流自己的东西, 不是别的视图的。）
  // v0.4.65: 去设置 / 消息 / 直播时不再把整条信息流序列化成 innerHTML 再重建。
  // 列表 DOM 原地留着，只把 #list 隐藏；返回同一个列表时直接显示同一批节点，
  // 只补做一次版式校准。返回卡顿的大头就是「重建所有卡片 DOM + 同时解码所有封面」。
  let paneListKeep = null;   // 当前二级界面是从哪个列表进来的
  let paneListScroll = 0;    // 离开时列表滚到哪，返回同一列表时恢复

  const PANES = { settings: "viewSettings", msg: "viewMsg", live: "viewLive" };
  function setView(v) {
    const prev = S.view;
    const pane = PANES[v] || null;
    const inPane = !!pane;
    const prevPane = !!PANES[prev];
    const listEl = $("#list");
    const hasListCards = !!(listEl && listEl.querySelector(".card"));
    // 从列表第一次进入二级界面：记住是谁、滚到哪；列表内容不搬走也不重建。
    if (!prevPane) {
      paneListKeep = null;
      paneListScroll = 0;
      if (inPane && prev && !PANES[prev] && hasListCards) {
        paneListKeep = prev;
        paneListScroll = listEl.scrollTop;
      }
    }
    const backSameList = prevPane && !inPane && !!paneListKeep && paneListKeep === v;
    if (prevPane && !inPane && !backSameList) { paneListKeep = null; paneListScroll = 0; }
    clearActsStates();   // 清掉悬停动作条的锁高，但不动列表内容
    S.view = v;
    if (!inPane) {
      S.lastList = v;
      if (!backSameList) {   // 列表视图之间互切才清空重取；从二级界面回到同一列表时原地保留
        S.q = "";
        const si = $("#searchInput"); if (si) si.value = "";
        S.offset = 0;
        if (prev !== v) {
          // 换视图必须把列表清干净再画（跨视图时旧卡片不能残留，否则空响应时会看起来没跳转）。
          S.done = false; S.waiting = false; S.refillTries = 0;
          if (listEl) listEl.innerHTML = "";
        }
      }
    }
    // 中间是内容展示区：列表 / 设置 / 消息 都在这一层切换，不用浮层
    $$(".viewPane").forEach((p) => p.classList.toggle("show", p.id === pane));
    ["#listTools", "#list"].forEach((s) => $(s).classList.toggle("hidden", inPane));
    if (v !== prev) closeReaderPanel();
    // 二级界面：左上角收放开关换成「返回」（也不让它收侧栏）；设置时左栏被设置导航顶替
    document.body.classList.toggle("in-settings", v === "settings");
    // v0.4.80: 设置页的侧栏本来就是常驻停靠的；如果进来之前是「展开的浮层侧栏」（rail-open，
    // 带一层黑罩），这里把它收掉 —— 否则黑罩会留在设置页上，得再点一下屏幕才变亮。
    if (v === "settings" && prefs.railOpen) setRailOpen(false);
    $("#toggleLeft").style.display = inPane ? "none" : "";
    $("#toggleRight").style.display = inPane ? "none" : "";
    $("#btnBack").style.display = inPane ? "" : "none";
    $$(".nav[data-nav]").forEach((b) => b.classList.toggle("on", b.dataset.nav === v));
    $("#btnSettings").classList.toggle("on", v === "settings");
    // ★ 先切好 body.in-settings / 顶栏（会改变中区可用宽度），再让 syncFeedHead/decorateStream
    //   去量动作条宽度；反过来的话返回信息流时会先用"设置页的窄中区"量一遍、撤掉类后再量一遍，
    //   几百张卡片的 fitActsCard 缓存全部失效 —— 这就是返回时卡一下的根因（v0.4.65 实测）。
    syncListTabs();
    syncFeedHead();
    decorateStream();
    // 窄屏：切视图时把抽屉和聊天面板都收起来，否则它们会盖住刚切过去的视图
    if (narrow()) { document.body.classList.remove("drawer", "chatOpen"); syncRailToggleLabel(); }
    syncTabs();
    saveState();
    S.reqGen++;        // 切视图时作废在途请求，免得旧视图的数据追加到新视图上
    S.loading = false;
    // 点开消息 = 看过了: 先把角标清掉(不等 5 分钟那一轮刷新), 再渲染
    if (v === "msg") { markMessagesRead(); renderMsgPane(); return; }
    if (v === "live") { loadLive(false); return; }
    if (inPane) return;
    if (backSameList) {
      // 返回进来时卡片还是原来那批 DOM；版式/窗口若在设置里改过，这里一次校准。
      // 没改过时 syncGalleryGroups/fitAllActs 基本走缓存，不会重新量几百张卡。
      paneListKeep = null;
      applySrcFilter();
      applyListCols();
      if (listEl) listEl.scrollTop = paneListScroll;
      paneListScroll = 0;
      if (v === "feed" && S.pendingFeedReload) {
        S.pendingFeedReload = false;
        restartFeed();   // 设置里确实改了筛选：回信息流时替用户自动重取（不常在返回路径上）
      }
      saveState();
      return;
    }
    if (v === "feed" && S.pendingFeedReload) {
      S.pendingFeedReload = false;
      restartFeed();
      return;
    }
    loadFeed(false);   // 否则只取当前视图的内容（不换池子）
  }
  $("#sortSel").onchange = () => { S.sort = $("#sortSel").value; S.offset = 0; saveState(); loadFeed(true); };
  // 把还没上过屏的条目插到列表**最前面**（刷新后新抓到的那批），
  // 并按插入的总高度补偿 scrollTop —— 插在上面会把用户正在看的内容往下推，不补就会跳。
  async function insertFresh() {
    let d;
    try {
      const p = ["rid=" + S.session, "offset=0", "limit=50"];
      if (S.src) p.push("plat=" + encodeURIComponent(S.src));
      d = await api("/api/feed?" + p.join("&"));
    } catch (e) { return 0; }
    const have = new Set(Array.prototype.map.call(document.querySelectorAll("#list .card"), (c) => c.dataset.key));
    const fresh = (d.items || []).filter((it) => it && it.key && !have.has(it.key));
    if (!fresh.length) return 0;
    rememberItems(fresh);
    const list = $("#list");
    if (!list) return 0;
    const h0 = list.scrollHeight;
    const wrap = document.createElement("div");
    wrap.innerHTML = fresh.map(cardHTML).join("");
    const first = list.firstElementChild;
    if (first) { while (wrap.lastChild) list.insertBefore(wrap.lastChild, first); }
    else { while (wrap.firstChild) list.appendChild(wrap.firstChild); }
    // 已经往下滑了 → 按插入高度补偿，保住他正在看的那几条；停在顶部 → 不补偿，
    // 让新内容直接出现在眼前（刷新后本来就该先看到新的）。
    if (list.scrollTop > 0) list.scrollTop += (list.scrollHeight - h0);
    applySrcFilter();
    applyReadState();
    return fresh.length;
  }

  // 一组 = 8 条（上面 3 条重要、下面 5 条次要）。整组刷新复用单卡「换一条」接口，
  // 顺序请求避免后端在并发里抽到同一条；拿不到就保留原卡，最后只提示一次。
  let groupRefreshBusy = false;
  async function refreshGalleryGroup(btn) {
    if (groupRefreshBusy) { toast("正在刷新上一组，稍等", true); return; }
    const list = $("#list");
    const card = btn && btn.closest ? btn.closest(".card") : null;
    const gid = card ? card.dataset.gid : "";
    if (!list || !card || gid === undefined || gid === null || gid === "") return;
    const groupCards = Array.prototype.filter.call(list.querySelectorAll(".card"),
      (c) => c.dataset.gid === gid);
    if (!groupCards.length) return;
    groupRefreshBusy = true;
    const oldHtml = btn.innerHTML;
    btn.disabled = true;
    btn.classList.add("busy");
    btn.innerHTML = ic("refresh", "xs") + "刷新中…";
    const replaced = [];
    let failed = 0;
    try {
      for (const c of groupCards) {
        const key = c.dataset.key || "";
        if (!key) { failed++; continue; }
        try {
          const r = await api("/api/feed/refresh", {
            method: "POST", body: JSON.stringify({ key: key, q: S.q }),
          });
          if (r && r.ok && r.item) { rememberItem(r.item); replaced.push({ key: key, item: r.item }); }
          else failed++;
        } catch (e) { failed++; }
      }
      if (replaced.length && S.view === "feed") {
        const now = new Map();
        Array.prototype.forEach.call(list.querySelectorAll(".card"), (c) => {
          if (c.dataset.key) now.set(c.dataset.key, c);
        });
        let changed = 0;
        replaced.forEach((x) => {
          const c = now.get(x.key);
          if (c && c.isConnected) { c.outerHTML = cardHTML(x.item); changed++; }
        });
        if (changed && replaced.some((x) => x.key === S.selKey)) S.selKey = "";
        if (changed) {
          applySrcFilter();
          applyReadState();
          syncFeedHead();
          applyListCols();
          if (viewObs && S.view === "feed" && !S.q) {
            const fresh = new Set(replaced.map((x) => x.item.key));
            $$("#list .card").forEach((c) => { if (fresh.has(c.dataset.key)) viewObs.observe(c); });
          }
        }
      }
      if (failed && S.view === "feed") {
        toast(failed === groupCards.length ? "这一组暂时换不到新内容" : "有 " + failed + " 条暂时没换成", true);
      }
    } finally {
      groupRefreshBusy = false;
      if (btn.isConnected) {
        btn.disabled = false;
        btn.classList.remove("busy");
        btn.innerHTML = oldHtml;
      }
    }
  }

  /* ================= 直播页（v0.3.1.51） ================= */
  // 数据来自 /api/live：关注的人正在直播（followed）+ 热门推荐（hot），服务端 60 秒缓存。
  // 接口失败只降级成空列表 + error 文案，页面不白屏。
  let liveLoaded = false;
  function liveTileHTML(it, follow) {
    const online = it.online != null ? it.online : it.views;
    return '<button class="liveTile' + (follow ? " follow" : "") + '" data-key="' + esc(it.key) +
      '" data-url="' + esc(it.url || "") + '" data-title="' + esc(it.title) + '" title="' + esc(it.title) + '">' +
      '<span class="ltCov">' + (it.cover ? '<img loading="lazy" decoding="async" referrerpolicy="no-referrer" data-src="' +
        esc(it.cover) + '" onerror="this.remove()">' : "") +
        '<em class="ltLive">直播中</em><em class="ltHot">人气 ' + fmt(online) + "</em></span>" +
      '<span class="ltT">' + esc(it.title) + "</span>" +
      '<span class="ltM">' + esc(it.author || "主播") + (it.tname ? " │ " + esc(it.tname) : "") +
        (it.live_time ? " │ 开播 " + ago(it.live_time) : "") + "</span></button>";
  }
  function renderLive(d) {
    const box = $("#liveBody");
    if (!box) return;
    liveLoaded = true;
    const fu = d.followed || [], hot = d.hot || [];
    const meta = $("#liveMeta");
    if (meta) {
      meta.textContent = (!d.ok && d.error) ? "拉取失败"
        : (fu.length ? "关注 " + fu.length + " 人在播" : "") + (hot.length ? (fu.length ? " │ " : "") + "热门 " + hot.length : "");
    }
    if (!fu.length && !hot.length) {
      const msg = d.error ? d.error
        : (d.need_login ? "登录 B站 并同步关注后，这里会显示关注的人正在直播" : "暂时没有在播的直播");
      box.innerHTML = '<div class="empty">' + ic("video") + "<span>" + esc(msg) + "</span></div>";
      return;
    }
    let html = "";
    if (fu.length) {
      html += '<div class="liveSec"><h3>关注的人正在直播 <em>' + fu.length + "</em></h3>" +
        '<div class="liveGrid">' + fu.map((x) => liveTileHTML(x, true)).join("") + "</div></div>";
    }
    if (hot.length) {
      html += '<div class="liveSec"><h3>热门直播 <em>' + hot.length + "</em></h3>" +
        '<div class="liveGrid">' + hot.map((x) => liveTileHTML(x, false)).join("") + "</div></div>";
    }
    if (d.need_login) {
      html += '<p class="liveTip">还没同步 B站 关注列表 —— 到「设置 → 平台账号」登录 B站 后，这里会列出关注的主播。</p>';
    }
    box.innerHTML = html;
  }
  async function loadLive(refresh) {
    const box = $("#liveBody");
    if (!box) return;
    if (!refresh && liveLoaded) return;   // 来回切页面不重复拉（服务端也有 60 秒缓存）
    box.innerHTML = '<div class="empty">' + ic("video") + "<span>正在拉取直播列表…</span></div>";
    let d;
    try { d = await api("/api/live" + (refresh ? "?refresh=1" : "")); }
    catch (e) { d = { ok: false, followed: [], hot: [], error: "连不上服务：" + e }; }
    renderLive(d);
  }
  if ($("#btnLiveRefresh")) $("#btnLiveRefresh").onclick = () => loadLive(true);
  $("#liveBody").addEventListener("click", (e) => {
    const t = e.target.closest(".liveTile");
    if (t) openItem(t.dataset.key, t.dataset.url, t.dataset.title);
  });

  // 「刷新」= 重读**当前所在的视图**，绝不把用户拽回信息流。
  // 信息流上还要换一池新的：先立刻返回当前内容（不白屏），新一代落地后自动换上。
  let refreshBusy = false;
  async function refreshFeed() {
    if (S.view === "msg") { renderMsgPane(); loadMessages(); return; }
    if (S.view === "live") { loadLive(true); loadStatus(); return; }
    if (S.view === "settings") { loadSettings(); loadBlacklist(); loadAccount(); loadStatus(); refreshFloatBall(); return; }
    if (S.view !== "feed") { S.offset = 0; S.done = false; S.failStreak = 0; await loadFeed(false); loadStatus(); return; }
    if (refreshBusy || resumeBusy) return;   // 合并重复触发(托盘连点/单实例唤醒会多叫几次)
    refreshBusy = true;
    try {
      // 信息流：立刻换一屏 —— 不等后台重建（全量要 10-30 秒，旧实现就是在这儿干等）。
      const gen0 = S.gen;
      S.reqGen++;                     // 在途的预取不要再来追加旧参数的内容
      S.loading = false;
      S.offset = 0; S.done = false; S.waiting = false; S.refillTries = 0; S.failStreak = 0;
      $("#btnRefresh").classList.add("busy");
      await loadFeed(true);
      loadStatus();
      $("#btnRefresh").classList.remove("busy");
      // 后台那批新内容落地后再补一次：插到最前面（不是整体替换），滚动位置由 insertFresh 补偿，不跳
      for (let i = 0; i < 5; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        if (S.view !== "feed") return;
        if (S.gen !== gen0) { if (await insertFresh()) loadStatus(); return; }
      }
    } finally {
      refreshBusy = false;
      $("#btnRefresh").classList.remove("busy");
    }
  }
  // 从托盘/后台回到前台(v0.4.54): 隐藏时后端已经换过一批(feed_rotate), 这里只把**这一批**
  // 一次性读上屏 —— 绝不再踢一次构建。旧实现走 refreshFeed() 的 refresh=1, 后端会多起
  // 一轮构建, 落地后 insertFresh 又换一次 → 用户看到"刷新了不止一次"。
  let resumeBusy = false;
  async function resumeFeed() {
    if (S.view !== "feed" || resumeBusy || refreshBusy) return;
    resumeBusy = true;
    try {
      const gen0 = S.gen;
      S.reqGen++; S.loading = false;
      S.offset = 0; S.done = false; S.waiting = false; S.refillTries = 0;
      $("#btnRefresh").classList.add("busy");
      const d = await loadFeed(false);
      loadStatus();
      $("#btnRefresh").classList.remove("busy");
      if (!d || !d.building) return;
      // 隐藏期间那一轮换批还没落地(用户很快又打开) → 等它落地后整体重读一次。
      // 只等一轮、不再踢构建; 等不到就保持当前这屏(滚动时自然会续上)。
      // 注意不能拿 S.gen 当信号: 它只在 loadFeed 里更新, 不重读永远不变 —— 要问 /api/status。
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => setTimeout(r, 500));
        if (S.view !== "feed") return;
        let st = null;
        try { st = await api("/api/status"); } catch (e) {}
        if (!st || typeof st.building !== "boolean") break;
        if (st.building) continue;
        if (!Number.isInteger(st.gen) || st.gen === gen0) break;   // 构建结束但没换到新内容
        S.reqGen++; S.loading = false;
        S.offset = 0; S.done = false; S.waiting = false; S.refillTries = 0;
        await loadFeed(false);
        loadStatus();
        return;
      }
    } finally {
      resumeBusy = false;
      $("#btnRefresh").classList.remove("busy");
    }
  }
  $("#btnRefresh").onclick = refreshFeed;
  // 桌面壳从托盘回来时调这个(壳里执行 JS):
  //   'resume' = 从隐藏回来 → 只读隐藏期间已经换好的一批(不踢新构建, 只变一次);
  //   'rotate' = 窗口本来就开着、用户点托盘「换一批」→ 走顶栏刷新同一条路。
  // 只在信息流页生效, 用户在设置/收藏页时不打断他。
  window.__msxRefreshFeed = function (mode) {
    try {
      if (S.view !== "feed") return true;
      if (mode === "resume") resumeFeed();
      else refreshFeed();
    } catch (e) {}
    return true;
  };
  $("#metaToggle").onclick = () => {
    prefs.statOpen = !(prefs.statOpen !== false);
    savePrefs();
    applyStatCard();
  };
  // 这行以前只是说明，点了没反应；现在是去配置 AI 的入口
  $("#metaWarn").onclick = () => goSettings("ai");
  $("#btnClearPool").onclick = async () => {
    if (!confirm("清空信息池：丢弃已收录的全部内容与「已看过」记录，再按当前设置重新抓取。\n\n" +
                 "不含历史 / 收藏 / 聊天（那些在「设置 → 数据」里清）。\n" +
                 "重新收录需要十几秒，这期间列表会是空的。")) return;
    if (!(await save("/api/pool/clear", {}, "清空信息池"))) return;
    // 让"清空了"这件事在界面上真的看得见：列表变成空态并说明正在重收（空态文案由这里决定）
    // 清池后必须退出搜索态并换一个会话：搜索路径根本不读池子（清了个寂寞），而会话 id 不变时
    // 后端会把"重建后重新抓回的同一批内容"全算成本会话已返回 → 清完怎么刷都是空。
    S.q = "";
    const si = $("#searchInput"); if (si) si.value = "";
    S.session = Math.random().toString(36).slice(2);
    S.offset = 0; S.done = false; S.waiting = false; S.refillTries = 0;
    S.emptyMsg = "正在按当前设置重新收录…";
    S.reqGen++;                     // 作废在途请求，免得旧数据把空态盖掉
    S.loading = false;
    $("#list").innerHTML = "";
    saveState();
    loadFeed(true);
  };

  /* ================= 左栏：顶部搜索 / 导航 / 内容源 / 个人 / 设置 ================= */
  // 窄屏（手机）：左栏是抽屉，右栏 AI 聊天是整屏面板 —— 都由 body 上的类控制显隐，
  // 免得它们要么不可达、要么一直盖住信息流。
  function narrow() { return window.matchMedia("(max-width:860px)").matches; }
  // v0.4.65: 顶栏只保留一个侧栏按钮（原来的「打开导航」已删）。宽屏收放侧栏，
  // 窄屏开合抽屉；标题和图标一起跟着状态走。
  function syncRailToggleLabel() {
    const tl = $("#toggleLeft"); if (!tl) return;
    const small = narrow();
    const drawerOn = document.body.classList.contains("drawer");
    const reader = readerUI();
    let label;
    if (small) label = drawerOn ? "收起导航" : "打开导航";
    else if (reader) label = (prefs.railOpen ? "收起" : "展开") + "侧栏 (Ctrl+B)";
    else label = (prefs.le ? "展开" : "收起") + "左栏";
    tl.title = label;
    tl.setAttribute("aria-label", label);
    const use = tl.querySelector("use");
    if (use) use.setAttribute("href", (small || reader) ? "#i-sidebar" : "#i-chevron-left");
    tl.classList.toggle("collapsed", !small && !reader && !!prefs.le);
  }
  function closeDrawer() { document.body.classList.remove("drawer"); syncRailToggleLabel(); }
  function syncTabs() {
    const chatOpen = document.body.classList.contains("chatOpen");
    $$("#tabbar button").forEach((x) => {
      const v = x.dataset.v;
      let on = false;
      if (v === "chat") on = chatOpen;
      else if (!chatOpen) {
        on = (v === "feed" && S.view === "feed") || (v === "live" && S.view === "live") ||
             (v === "panel" && S.view === "history") ||
             (v === "settings" && S.view === "settings");
      }
      x.classList.toggle("on", on);
    });
  }
  $("#scrim").onclick = () => { closeDrawer(); if (prefs.railOpen) setRailOpen(false); };
  let resizeRaf = 0;
  window.addEventListener("resize", () => {
    if (!narrow()) document.body.classList.remove("drawer", "chatOpen");
    syncRailToggleLabel();
    if (resizeRaf) return;
    resizeRaf = requestAnimationFrame(() => {
      resizeRaf = 0;
      syncTabs();
      applyListCols();    // 窗口变宽变窄, 大图模式的列数跟着重算
    });
  });

  // 搜索常驻顶栏：显式触发。输入过程中**不搜** —— 每敲一个字就打一次 B站接口，
  // 既慢又喂风控；点右侧「搜索」或按 Enter 才发。清空输入自动退回信息流。
  function runSearchPlain() {
    const q = $("#searchInput").value.trim();
    if (!q) { exitSearch(); return; }
    if (S.view !== "feed") setView("feed");   // 从设置/历史切回来（setView 会清空输入，下面写回）
    $("#searchInput").value = q;
    S.q = q;
    S.emptyMsg = "";
    saveState();
    $$(".nav[data-nav]").forEach((b) => b.classList.toggle("on", b.dataset.nav === "feed"));
    syncFeedHead();
    restartFeed();   // 作废在途请求 + 立刻重取一屏（搜索不带 refresh=1）
  }
  // 命令栏融合「关键词搜索 + 自然语言筛选」：短词直接搜；读起来像一句话（且 AI 已配置）就交给
  // AI 副驾，由它调 search_feed / 改设置工具，回复结束后自动把信息流切到结果上。
  function runSearch() {
    const q = $("#searchInput").value.trim();
    if (!q) { exitSearch(); return; }
    if (readerUI() && looksNaturalQuery(q)) { askAiFromSearch(); return; }
    runSearchPlain();
  }
  function exitSearch() {
    if (!S.q) return;
    S.q = "";
    S.emptyMsg = "";
    saveState();
    restartFeed();
  }
  $("#btnSearch").onclick = runSearch;
  const bSearchAi = $("#btnSearchAi");
  if (bSearchAi) bSearchAi.onclick = () => askAiFromSearch();
  $("#searchInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if ((e.ctrlKey || e.metaKey) && readerUI()) askAiFromSearch();
      else runSearch();
      $("#searchInput").blur();
    }
    else if (e.key === "Escape") { $("#searchInput").value = ""; exitSearch(); }
  });
  // 只处理"清空即退出搜索"；有词时不自动搜，等按钮/回车（用户要求的显式搜索）。
  $("#searchInput").addEventListener("input", () => {
    if (S.q && !$("#searchInput").value.trim()) exitSearch();
  });

  // 顶栏右侧组空间不够时会整组向左溢出(justify-content:flex-end), 画到搜索框右端上。
  // 溢出宽度随窗口宽度/登录头像数量/「只看某平台」芯片变化, 写死偏移必然有的窗口不适用。
  // 量出被压住的宽度, 等量补到搜索框右内边距 —— 输入框和按钮一起左让, 空间够了自动归位。
  let fitPad0 = 0;
  function fitSearchBtn() {
    const box = $("#topSearch"), btn = $("#btnSearch"), wrap = $("#topRightWrap");
    if (!box || !btn || !wrap) return;
    if (!fitPad0) fitPad0 = parseFloat(getComputedStyle(box).paddingRight) || 9;
    let left = Infinity;
    Array.from(wrap.children).forEach((el) => {
      if (!el.getClientRects().length) return;
      left = Math.min(left, el.getBoundingClientRect().left);
    });
    const br = box.getBoundingClientRect();
    const cover = Number.isFinite(left) ? Math.max(0, br.right - left) : 0;
    const room = Math.max(0, br.width - 100);      // 再挤也要留出图标、按钮和一点输入区
    const next = (fitPad0 + Math.min(Math.ceil(cover), room)) + "px";
    if (box.style.paddingRight !== next) box.style.paddingRight = next;
  }
  fitSearchBtn();
  window.addEventListener("resize", fitSearchBtn);
  if (window.ResizeObserver) {
    const ro = new ResizeObserver(fitSearchBtn);
    [$("#topbar"), $("#topRightWrap")].forEach((el) => el && ro.observe(el));
    $$("#topRightWrap > *").forEach((el) => ro.observe(el));
  }

  $$(".nav[data-nav]").forEach((b) => (b.onclick = () => {
    const v = b.dataset.nav;
    // v0.4.80: 展开的侧栏是带黑罩的浮层，选了导航项就收起来，别让黑罩留在新视图上。
    if (readerUI() && prefs.railOpen) setRailOpen(false);
    if (v === "chat") {
      // AI 聊天不是一个视图，是右栏的开关：宽屏收放右栏，窄屏整屏盖出来（显式开关，不再让面板默认盖住页面）
      if (readerUI()) { toggleAi(); closeDrawer(); return; }
      if (narrow()) { document.body.classList.toggle("chatOpen"); syncTabs(); }
      else { prefs.re = !prefs.re; savePrefs(); applyPrefs(); if (!prefs.re) $("#chatInput").focus(); }
      closeDrawer();
      return;
    }
    closeDrawer();
    // v0.4.65: 点当前所在的「信息流」不再 setView(= 整表清空重取) —— 想看的内容不会被刷掉。
    // 只有在搜索态点「信息流」才退出搜索、恢复主信息流。
    if (v === S.view) {
      if (v === "feed" && S.q) exitSearch();
      return;
    }
    if (v === "msg") return setView("msg");
    setView(v);
  }));
  $$(".nav.src").forEach((b) => (b.onclick = () => {
    S.src = (S.src === b.dataset.src) ? "" : b.dataset.src;
    applySrcFilter();
    saveState();
    closeDrawer();
    restartFeed();      // 换一路内容：作废在途请求 + 重取（后端只送这个平台的流）
  }));

  /* ---------- 百度安全验证：人工拖滑块的那条恢复路（v0.3.1.55） ---------- */
  // 贴吧 403 是出口 IP 被百度 WAF 拦，代码绕不过去，但用户拖一下滑块就能拿到
  // "已验证"的会话。点左栏那行「点这里验证」→ 打开真浏览器窗口 → 用户拖滑块 →
  // 这里轮询，后端用浏览器里的 cookie 真打一次列表页，通了就保存并自动重抓。
  let tbVerifyTimer = 0;
  function stopTbVerifyPoll() {
    if (tbVerifyTimer) { clearInterval(tbVerifyTimer); tbVerifyTimer = 0; }
  }
  async function pollTbVerify() {
    try {
      const r = await api("/api/tieba/verify/poll");
      const st = r.status || "";
      if (st === "ok") {
        stopTbVerifyPoll();
        toast("验证通过，正在重新抓取贴吧");
        loadStatus();
        restartFeed();
        return;
      }
      if (st === "expired" || st === "closed" || st === "stopped") {
        stopTbVerifyPoll();
        if (st === "expired") toast(r.message || "验证超时，请再点一次", true);
        loadStatus();
        return;
      }
      if (r.message) toast(r.message);
    } catch (e) {
      stopTbVerifyPoll();
      toast("验证状态查询失败：" + e, true);
    }
  }
  async function startTbVerify() {
    const r = await api("/api/tieba/verify/start", {});
    if (!r || r.ok === false) {
      toast((r && r.error) || "打不开验证窗口", true);
      return;
    }
    toast(r.message || "请在验证窗口里拖动滑块");
    stopTbVerifyPoll();
    // 2 秒一次, 最多 5 分钟(后端超时是 10 分钟, 这里只是别无限轮询)
    let n = 0;
    tbVerifyTimer = setInterval(() => {
      n += 1;
      if (n > 150) { stopTbVerifyPoll(); return; }
      pollTbVerify();
    }, 2000);
  }
  // 「点这里验证」那一行(只在贴吧被拦时出现) —— 用事件委托, 状态每次刷新都会重画
  $("#railLeft").addEventListener("click", (e) => {
    // 「未配置吧列表」这类提示行：点它直接去对应设置面板，而不是让人自己找
    const go = e.target.closest && e.target.closest(".st[data-goto]");
    if (go) {
      e.preventDefault();
      e.stopPropagation();        // 别顺带触发"只看该平台"的筛选
      goSettings(go.dataset.goto);
      return;
    }
    const box = e.target.closest && e.target.closest('.st[data-verify="1"]');
    if (!box) return;
    e.preventDefault();
    e.stopPropagation();
    startTbVerify();
  });

  /* ---------- 个人面板（左下角头像） ---------- */
  // 个人中心不再单开一页：左下角头像直接进「设置 → 平台账号」（避免两处重复一套）
  async function loadAccount() {
    // /api/account 是毫秒级, /api/messages 要真去三个平台查未读(2.7–3.7 秒)。
    // 原来两个串起来 await, 于是刷新后左下角会假显示"未登录"三四秒 —— 现在快慢分开。
    try {
      const d = await api("/api/account");
      const name = d.ok ? (d.nickname || "已登录") : "未登录";
      $("#meName").textContent = name;
      // B站头像图床按 Referer 防盗链，直连会被拒 —— 走 /api/avatar 本地代理（旧版同做法）
      const ava = $("#meAva"), initial = name.slice(0, 1);
      if (d.ok && d.face) {
        const img = new Image();
        img.alt = "";
        img.src = "/api/avatar?t=" + Date.now();
        img.onerror = () => { ava.textContent = initial; };   // 代理也取不到就退回首字母，不留空圈
        ava.textContent = "";
        ava.appendChild(img);
      } else {
        ava.textContent = initial;
      }
      const set = (sel, txt) => { const e = $(sel); if (e) e.textContent = txt; };
      set("#accBiliState", d.ok ? "已登录：" + name : "未登录");
      if (d.ok) setAva("#avaBili", "/api/avatar?t=" + Date.now(), name.slice(0, 1));
      else $("#avaBili").textContent = "";
      // 顶栏（搜索框右侧）的 B站 头像：和旧版一样，登录了才显示
      const bBox = $("#topAvaBiliBox");
      if (bBox) {
        bBox.hidden = !d.ok;
        if (d.ok) setAva("#topAvaBili", "/api/avatar?t=" + Date.now(), name.slice(0, 1));
        syncTopAvatars();
      }
      // 账号画像（旧版在个人中心里显示）：知道它到底拿你的历史学到了什么，同步才不是黑盒
      const p = $("#accProfile");
      if (p) {
        if (!d.ok) p.innerHTML = "";
        else {
          const line = (label, list) => "<b>" + label + "</b>：" + (list.length ? list.join("、") : "暂无");
          p.innerHTML = "<div>" +
            line("常看作者", (d.authors || []).map((a) => esc(a.name))) + "<br>" +
            line("高频关键词", (d.keywords || []).map(esc)) + "<br>" +
            line("收藏夹", (d.favs || []).map((f) => esc(f.title) + " (" + f.count + ")")) + "</div>";
        }
      }
    } catch (e) {}
    try {                                   // 贴吧/小黑盒的状态依赖慢接口, 单独走
      const m = await api("/api/messages");
      const set = (sel, txt) => { const e = $(sel); if (e) e.textContent = txt; };
      set("#accTbState", (m.tieba && m.tieba.logged_in) ? "已登录" : "未登录");
      const tbOn = !!(m.tieba && m.tieba.logged_in);
      if (tbOn) setAva("#avaTb", "/api/tieba/avatar?t=" + Date.now(), "贴");
      set("#accXhhState", (m.xhh && m.xhh.logged_in) ? "已登录" : "未登录");
      const xhhOn = !!(m.xhh && m.xhh.logged_in);
      if (xhhOn) setAva("#avaXhh", "/api/xhh/avatar?t=" + Date.now(), "黑");
      // 顶栏头像：贴吧 / 小黑盒
      const tbBox = $("#topAvaTbBox"), xBox = $("#topAvaXhhBox");
      if (tbBox) {
        tbBox.hidden = !tbOn;
        if (tbOn) setAva("#topAvaTb", "/api/tieba/avatar?t=" + Date.now(), "贴");
      }
      if (xBox) {
        xBox.hidden = !xhhOn;
        if (xhhOn) setAva("#topAvaXhh", "/api/xhh/avatar?t=" + Date.now(), "盒");
      }
      syncTopAvatars();
    } catch (e) {}
  }
  // 三枚头像都没有登录态时，整块（含间隙）一起收起来，顶栏不留空位
  function syncTopAvatars() {
    const box = $("#topAvatars");
    if (!box) return;
    box.hidden = !$$("#topAvatars .tava").some((b) => !b.hidden);
    fitSearchBtn();
  }
  // 点头像 = 进「设置 → 平台账号」（旧版点头像也是去账号页）
  $("#topAvatars").onclick = (e) => {
    if (!e.target.closest(".tava")) return;
    setView("settings");
    showSec("sources");
  };
  // （原「个人面板」弹窗已删除：并入 设置 → 平台账号，头像直接跳过去）

  /* ---------- 设置视图：详情在中间，导航在左栏（顶替原来的导航） ---------- */
  function currentSec() { const on = $(".svItem.on"); return on ? on.dataset.sec : "general"; }
  function showSec(sec) {
    $$(".svItem").forEach((b) => b.classList.toggle("on", b.dataset.sec === sec));
    $$(".svPanel").forEach((p) => p.classList.toggle("on", p.dataset.sec === sec));
    // 中区顶部显示当前分组名：二级界面里也要知道「你在哪」
    const on = $(".svItem.on"), t = $("#svTitle");
    if (t && on) t.textContent = (on.textContent || "").trim();
    saveState();
    closeDrawer();          // 窄屏选完分组就收起抽屉，详情才看得见
    syncBlFade();           // 切到筛选页时才量得到拉黑名单框的真实高度
  }
  $$(".svItem").forEach((b) => (b.onclick = () => showSec(b.dataset.sec)));
  // 从任何地方"直达某个设置面板"（空态按钮、状态卡警告、左栏提示行都走这里）
  function goSettings(sec) {
    setView("settings");
    if (sec) showSec(sec);
    document.body.classList.remove("drawer");
  }
  // 右栏在没有 AI 时别摆一个"发不出话"的输入框：换成一张去配置的卡。
  // 只在「一条真消息都没有」时替换，绝不覆盖用户已有的对话。
  function paintChatHint(show) {
    const box = $("#msgs");
    if (!box) return;
    const only = box.children.length === 1 && box.firstElementChild &&
                 (box.firstElementChild.classList.contains("chatWelcome") ||
                  (box.firstElementChild.classList.contains("msg") &&
                   /告诉 AI 你想看什么样的信息/.test(box.textContent)));
    if (show && only) {
      box.innerHTML = '<div class="chatHint"><b>AI 还没配置</b>' +
        "<span>不配也能用：信息流按热度排序。配一个 API Key 之后，它能按你的口味挑内容，还能在聊天里改设置。</span>" +
        '<button type="button" data-empty-act="ai">去配置 AI</button></div>';
      return;
    }
    if (!show && box.querySelector(".chatHint")) {
      box.innerHTML = chatWelcomeHTML();
    }
  }
  function chatWelcomeHTML() {
    return '<div class="chatWelcome"><div class="cwIcon">' + ic("spark") + '</div><b>要挑什么？</b><span>直接说想看什么，也可以让我改设置、总结信息流。</span><div class="cwChips"><button type="button" data-chat-say="今天有什么值得看的">今天值得看的</button><button type="button" data-chat-say="帮我换个口味">换个口味</button><button type="button" data-chat-say="把信息流改成双栏">改成双栏</button></div></div>';
  }
  $("#msgs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-empty-act]");
    if (b) { onEmptyAct(b.dataset.emptyAct); return; }
    const say = e.target.closest("[data-chat-say]");
    if (say) {
      const inp = $("#chatInput");
      if (inp) inp.value = say.dataset.chatSay || "";
      sendChatStream();
    }
  });
  $("#btnBack").onclick = () => setView(S.lastList || "feed");
  $("#btnSettings").onclick = () => {
    setView("settings");
    if (narrow()) document.body.classList.add("drawer");
  };
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    // 引导在最上层：Esc 先关它，别让用户觉得"卡住了"
    if ($("#intro") && !$("#intro").hidden) { closeIntro(); introDone(); return; }
    // 弹窗优先：它盖住整屏，而且里面有正在播放的播放器 —— 键盘也得能关掉它
    if ($("#mask").classList.contains("show")) { closeModal(); return; }
    if (document.body.classList.contains("drawer")) { closeDrawer(); return; }
    if (PANES[S.view]) setView(S.lastList || "feed");
  });

  /* ================= 设置项：读 / 写 ================= */
  async function loadSettings() {
    try {
      const s = await api("/api/settings");
      $("#aiBase").value = s.ai_base || "";
      $("#aiKey").value = s.ai_key || "";
      $("#aiModel").value = s.ai_model || "";
      $("#prefsNote").value = s.prefs_note || "";
      $("#dislikeNote").value = s.dislike_note || "";
      $("#modeSel").value = s.mode || "严格";
      const m2 = $("#modeSel2"); if (m2) m2.value = s.mode || "严格";
      const on = s.ai_enabled === "1";
      $("#aiToggle").textContent = on ? "已开启 AI 功能" : "开启 AI 功能";
      $("#aiToggle").classList.toggle("on", on);
      $("#aiState").textContent = s.ai_ok ? "已配置" : "未配置";
      const fs = s.ai_full_scan === "1";
      const fsel = $("#aiFullScan");
      if (fsel) {
        fsel.textContent = fs ? "已开启 AI 全量评分" : "开启 AI 全量评分";
        fsel.classList.toggle("on", fs);
        const fst = $("#aiFullScanState");
        if (fst) fst.textContent = fs ? "评分/语义厌恶生效中" : "未开启（不评分）";
      }
      const pi = $("#priceIn"), po = $("#priceOut");
      if (pi) pi.value = s.price_in || "";
      if (po) po.value = s.price_out || "";
      // B站增强：超分用「开关 + 档位」两个键存，档位=关 时开关为 0（旧版同做法）
      segPick("#srLevelRow", s.ui_sr === "0" ? "关" : (s.ui_sr_level || "关"));
      segPick("#srScaleRow", s.ui_sr_scale || "2");
      segPick("#bqLevelRow", s.ui_bq === "0" ? "关闭" : (s.ui_bq_level || "中"));
      segPick("#ownuiRow", s.ui_ownui || "1");
      segPick("#openModeRow", s.ui_new_window === "0" ? "0" : "1");
      segPick("#browserRow", s.ui_search_engine || "bing");
      segPick("#browserStartRow", s.ui_browser_on_start === "1" ? "1" : "0");
      segPick("#autostartRow", s.ui_autostart === "1" ? "1" : "0");
      segPick("#closeToTrayRow", s.ui_close_to_tray === "1" ? "1" : "0");
    } catch (e) { toast("读取设置失败：" + e, true); }
  }
  // 分段选择器：读取时点亮当前档，点击即保存（旧版同做法，省一次"保存"点击）
  function segPick(sel, val) {
    $$(sel + " .seg").forEach((b) => b.classList.toggle("on", b.dataset.v === String(val)));
  }
  // 只改高亮、不落库的那种档位行（所在分组自己有「保存」按钮）
  function segSelect(sel) {
    const box = $(sel);
    if (!box) return;
    box.addEventListener("click", (e) => {
      const b = e.target.closest(".seg");
      if (!b) return;
      $$(sel + " .seg").forEach((x) => x.classList.toggle("on", x === b));
    });
  }
  segSelect("#cfLvlRow");
  segSelect("#cfMultiRow");
  segSelect("#cfSpeedRow");
  segSelect("#ftThreshRow");
  segSelect("#ftPointRow");
  function segBind(sel, key, label) {
    const box = $(sel);
    if (!box) return;
    box.addEventListener("click", async (e) => {
      const b = e.target.closest(".seg");
      if (!b) return;
      const old = (box.querySelector(".seg.on") || {}).dataset?.v;
      segPick(sel, b.dataset.v);
      if (!(await save("/api/settings", { [key]: b.dataset.v }, label || "保存 AI 设置"))) segPick(sel, old);
      else loadSettings();
    });
  }
  segBind("#srScaleRow", "ui_sr_scale", "保存超分倍率");
  segBind("#ownuiRow", "ui_ownui", "保存播放页自有 UI");
  segBind("#openModeRow", "ui_new_window", "保存打开方式");
  segBind("#browserRow", "ui_search_engine", "保存搜索引擎");
  segBind("#browserStartRow", "ui_browser_on_start", "保存启动行为");
  segBind("#closeToTrayRow", "ui_close_to_tray", "保存关闭行为");
  // 开机自启要写注册表, 写失败时后端会回 {ok:false, error} —— segBind 只负责回滚高亮,
  // 用户不知道"开了但系统没记住"。这里显式提示原因(成功静默, 与全站一致)。
  $("#autostartRow").addEventListener("click", async (e) => {
    const b = e.target.closest(".seg");
    if (!b) return;
    const old = ($("#autostartRow .seg.on") || {}).dataset?.v;
    segPick("#autostartRow", b.dataset.v);
    const r = await save("/api/settings", { ui_autostart: b.dataset.v }, "设置开机自启");
    if (!r) { segPick("#autostartRow", old); return; }
    loadSettings();
  });
  // 超分 / 增强强度：界面上是一个「档位」，后端存的是「开关 + 档位」两个键。
  // 档位选「关」= 开关写 0（脚本据此整段不启用），选别的 = 开关写 1 + 档位名。
  const segBindPair = (sel, onKey, lvlKey, offVal, label) => {
    const box = $(sel);
    if (!box) return;
    box.addEventListener("click", async (e) => {
      const b = e.target.closest(".seg");
      if (!b) return;
      const old = (box.querySelector(".seg.on") || {}).dataset?.v;
      segPick(sel, b.dataset.v);
      const off = b.dataset.v === offVal;
      const r = await save("/api/settings", { [onKey]: off ? "0" : "1", [lvlKey]: b.dataset.v }, label);
      if (!r) segPick(sel, old); else loadSettings();
    });
  };
  segBindPair("#srLevelRow", "ui_sr", "ui_sr_level", "关", "保存超分档位");
  segBindPair("#bqLevelRow", "ui_bq", "ui_bq_level", "关闭", "保存增强强度");
  $("#priceSave").onclick = async () => {
    const num = (id) => String(Math.max(0, parseFloat(($(id) || {}).value) || 0));
    const r = await save("/api/settings", { price_in: num("#priceIn"), price_out: num("#priceOut") }, "保存单价");
    if (r) loadSettings();
  };
  // 模型预置（旧版有个 ▾ 下拉；新版用原生 datalist，输入框本身仍是自由输入）
  const MODEL_PRESETS = [
    ["DeepSeek", ["deepseek-flash", "deepseek-v4-pro"]],
    ["智谱 GLM", ["glm-4-plus", "glm-4-flash"]],
    ["通义千问", ["qwen-turbo", "qwen-plus", "qwen-max"]],
    ["OpenAI 兼容", ["gpt-4o-mini", "gpt-4o"]],
    ["本地 Ollama", ["qwen3:8b", "qwen3:4b"]],
  ];
  $("#modelPresets").innerHTML = MODEL_PRESETS.map(([g, ms]) =>
    ms.map((m) => '<option value="' + esc(m) + '" label="' + esc(g) + '">').join("")).join("");
  /* 屏幕悬浮球（仅 Windows 电脑版；其它平台后端会如实回 supported=false + 原因） */
  function applyFloatBall(d) {
    const btn = $("#floatBallToggle"), st = $("#floatBallState");
    if (!btn) return;
    btn.classList.toggle("on", !!d.enabled);
    btn.textContent = d.enabled ? "关闭悬浮窗" : "开启悬浮窗";
    st.textContent = !d.supported ? ("状态：本机不支持 —— " + (d.reason || "环境不支持"))
      : (d.enabled ? (d.running ? "状态：已开启，球在屏幕上" : "状态：已开启但进程没起来" + (d.spawn_error ? "（" + d.spawn_error + "）" : ""))
                   : "状态：未开启");
  }
  async function refreshFloatBall() {
    try { applyFloatBall(await api("/api/floatball")); } catch (e) {}
  }
  $("#floatBallToggle").onclick = async () => {
    const on = $("#floatBallToggle").classList.contains("on");
    try {
      const d = await api("/api/floatball", { method: "POST", body: JSON.stringify({ enabled: !on }) });
      // POST 的回执里没有 enabled（只有 GET 有），开关状态用刚才那次操作的结果补上
      applyFloatBall(Object.assign({}, d, { enabled: !on }));
      if (d.supported) toast(!on ? "悬浮球已出现在屏幕上" : "悬浮窗已关闭", !on);
      else toast("本机无法显示悬浮球：" + (d.reason || "环境不支持"), true);
      // 拉起后复查一次：进程闪退（例如缺 tkinter）要如实说出来，别让按钮看着像成功了
      if (!on && d.supported) setTimeout(refreshFloatBall, 1500);
    } catch (e) { toast("操作失败：" + (e.message || e), true); }
  };
  // 「找不到球？」：球可能被拖到屏幕边缘外、被置顶窗口盖住、或位置记在换屏前的坐标上。
  // 球是独立进程，靠 2.5 秒一次的心跳取信号 —— 发出请求不等于球收到，必须等回执才算数。
  $("#floatBallFind").onclick = async () => {
    try {
      const d = await api("/api/floatball");
      if (!d.supported) { toast("本机无法显示悬浮球：" + (d.reason || "环境不支持"), true); return; }
      if (!d.running) { toast("悬浮球当前没在运行，先点「开启悬浮窗」", true); return; }
      const r = await api("/api/ball_recall_go");
      const want = (r && r.n) || 0;
      toast("已发出定位请求，正在等悬浮球响应…");
      for (let i = 0; i < 9; i++) {
        await new Promise((ok) => setTimeout(ok, 600));
        const s = await api("/api/ball_recall");
        if ((s.ack || 0) >= want) { toast("悬浮球已回到屏幕右侧（闪三下的那个就是它）", true); return; }
      }
      toast("悬浮球没有响应，可能已经退出 —— 重新点「开启悬浮窗」试试", true);
      refreshFloatBall();
    } catch (e) { toast("定位失败：" + (e.message || e), true); }
  };
  $("#aiToggle").onclick = async () => {
    const on = !$("#aiToggle").classList.contains("on");
    const r = await save("/api/settings", { ai_enabled: on ? "1" : "0" }, "切换 AI 开关");
    if (!r) return;            // 失败了就不再回读，避免同一次操作弹两条
    loadSettings();
    // 只有「开启」要提醒（会花钱）；关闭是成功操作，界面自己会表达，不弹
    if (on) toast("AI 功能已开启（会消耗 token）", true);
  };
  const fsel = $("#aiFullScan");
  if (fsel) fsel.onclick = async () => {
    const on = !fsel.classList.contains("on");
    const r = await save("/api/settings", { ai_full_scan: on ? "1" : "0" }, "切换 AI 全量评分");
    if (!r) return;
    loadSettings();
    if (on) toast("AI 全量评分已开启（会消耗 token）", true);
  };
  $("#aiSave").onclick = async () => {
    const r = await save("/api/settings", {
      ai_base: $("#aiBase").value.trim(), ai_key: $("#aiKey").value.trim(), ai_model: $("#aiModel").value.trim()
    }, "保存 AI 配置");
    if (r) loadSettings();     // 失败了就不再回读，避免同一次操作弹两条
  };
  $("#noteSave").onclick = async () => {
    await save("/api/settings", { prefs_note: $("#prefsNote").value, dislike_note: $("#dislikeNote").value }, "保存备注");
  };
  const onMode = async (v) => {
    await save("/api/settings", { mode: v }, "切换档位");
    $("#modeSel").value = v;
    const m2 = $("#modeSel2"); if (m2) m2.value = v;
  };
  $("#modeSel").onchange = () => onMode($("#modeSel").value);
  const m2el = $("#modeSel2"); if (m2el) m2el.onchange = () => onMode(m2el.value);

  SEG_ROWS.forEach(([sel, key]) => $$(sel + " .seg").forEach((b) => (b.onclick = () => {
    prefs[key] = b.dataset[key];
    // 换界面模式 = 深度回到「跟随模式」，否则手动拉过的深度会把模式盖回去
    if (key === "theme") prefs.bgDepth = 0;
    savePrefs(); applyPrefs();
  })));
  $("#accentRow").addEventListener("click", (e) => {
    const b = e.target.closest(".sw"); if (!b) return;
    prefs.accent = b.dataset.c; savePrefs(); applyPrefs();
  });
  // 自定义强调色：调色盘没有的颜色也能用（旧版有，新版补上）
  $("#accentCustomApply").onclick = () => {
    const c = ($("#accentCustom").value || "").trim();
    if (!/^#[0-9a-f]{6}$/i.test(c)) { toast("颜色格式不对", true); return; }
    prefs.accent = c;
    localStorage.setItem(CUSTOM_ACCENT_KEY, c);
    savePrefs(); applyPrefs();
  };
  /* 背景颜色 / 颜色深度（旧版有，新版补上）：只动底色那一族变量，不影响强调色与布局 */
  $("#bgRow").addEventListener("click", (e) => {
    const b = e.target.closest(".sw");
    if (!b) return;
    prefs.bgHex = b.dataset.hex || "";
    savePrefs(); applyPrefs();
  });
  $("#bgColorApply").onclick = () => {
    const c = ($("#bgColor").value || "").trim().toLowerCase();
    if (!/^#[0-9a-f]{6}$/i.test(c)) { toast("颜色格式不对", true); return; }
    let list = [];
    try { list = JSON.parse(localStorage.getItem(BG_CUSTOM_KEY) || "[]"); } catch (err) {}
    if (!Array.isArray(list)) list = [];
    list = Array.from(new Set([c].concat(list))).slice(0, 12);
    localStorage.setItem(BG_CUSTOM_KEY, JSON.stringify(list));
    prefs.bgHex = c;
    savePrefs(); applyPrefs();
  };
  $("#bgReset").onclick = () => {
    prefs.bgHex = ""; prefs.bgDepth = 0;
    savePrefs(); applyPrefs();
  };
  $("#bgDepth").addEventListener("input", (e) => {
    const d = parseFloat(e.target.value);
    prefs.bgDepth = d;
    $("#bgDepthVal").textContent = fmtDepth(d);
    savePrefs(); applyBg(); renderBgRow(); pushTheme();
  });
  $("#bgDepth").addEventListener("change", savePrefs);
  $("#bgOpacity").addEventListener("input", (e) => {
    prefs.bgOpacity = bgPct(e.target.value, 10);
    $("#bgOpacityVal").textContent = prefs.bgOpacity + "%";
    savePrefs(); applyBgField();
  });
  $("#bgOpacity").addEventListener("change", savePrefs);
  $("#bgWave").addEventListener("input", (e) => {
    prefs.bgWave = bgPct(e.target.value, 100);
    $("#bgWaveVal").textContent = prefs.bgWave + "%";
    savePrefs(); applyBgField();
  });
  $("#bgWave").addEventListener("change", savePrefs);

  /* ================= 机器筛选（纯程序规则，先于 AI 执行）================= */
  // 契约来自旧版：读 /api/machine（settings + source_groups + blocked + account_ok）、
  // 分区与阈值写 /api/machine、平台权重与吧列表写 /api/tieba、拉黑名单同步与移除走 /api/machine/blocklist-*。
  let srcGroups = [], platWs = {};
  // 平台显示名 → 设置 key。左栏滑条与设置里的档位按钮共用这张表。
  const PLAT_KEY = { "B站": "bili_weight", "贴吧": "tb_weight", "小黑盒": "xhh_weight", "B站直播": "live_weight" };
  /* 占比只走这几档(v0.3.1.53 用户要求: 一般 25% 一档, 另外补一个 5% 的小档)。
     拖到两档中间会被吸到最近的一档, 所以滑条不会停在 37% 这种没意义的值上。 */
  const SHARE_STEPS = [0, 5, 25, 50, 75, 100];
  function snapShare(v) {
    let best = SHARE_STEPS[0], bd = Math.abs(v - best);
    for (const s of SHARE_STEPS) {
      const d = Math.abs(v - s);
      if (d < bd || (d === bd && s > best)) { best = s; bd = d; }
    }
    return best;
  }
  /* 拉黑名单滚动框的"下面还有"提示: 只在真能滚动、且没滚到底时露渐隐。
     系统滚动条在 Windows 11 上是悬浮条(平时不画), 所以这里同时维护自绘的那条。 */
  function syncBlFade() {
    const w = $("#mBlWrap"), l = $("#mBlList");
    if (!w || !l) return;
    const more = l.scrollHeight > l.clientHeight + 4 &&
                 l.scrollTop + l.clientHeight < l.scrollHeight - 6;
    w.classList.toggle("more", more);
    const over = l.scrollHeight > l.clientHeight + 4;
    w.classList.toggle("ovl", over);
    if (!over) return;
    const bar = $("#mBlBar"), th = bar && bar.firstElementChild;
    if (!th) return;
    const h = Math.max(24, Math.round(l.clientHeight * l.clientHeight / l.scrollHeight));
    const room = Math.max(1, l.scrollHeight - l.clientHeight);
    const top = Math.round((l.scrollTop / room) * (l.clientHeight - h));
    th.style.height = h + "px";
    th.style.transform = "translateY(" + top + "px)";
  }
  (function blBarDrag() {
    const bar = $("#mBlBar"), l = $("#mBlList");
    if (!bar || !l) return;
    const seek = (e) => {
      const r = bar.getBoundingClientRect(), th = bar.firstElementChild;
      const h = parseFloat(th.style.height) || 24;
      const room = Math.max(1, r.height - h);
      const y = Math.max(0, Math.min(room, e.clientY - r.top - h / 2));
      l.scrollTop = (y / room) * (l.scrollHeight - l.clientHeight);
      syncBlFade();
    };
    bar.addEventListener("pointerdown", (e) => { bar.setPointerCapture(e.pointerId); seek(e); });
    bar.addEventListener("pointermove", (e) => { if (bar.hasPointerCapture(e.pointerId)) seek(e); });
  })();
  function machineTab(name) {
    $$("#mTabs .seg").forEach((b) => b.classList.toggle("on", b.dataset.m === name));
    $$(".mPane").forEach((p) => p.classList.toggle("on", p.dataset.m === name));
    syncBlFade();   // 面板刚显示时才有真实高度, 这时候量才对
  }
  $$("#mTabs .seg").forEach((b) => (b.onclick = () => machineTab(b.dataset.m)));

  function renderSrcChips() {
    const box = $("#srcChips");
    if (!box) return;
    box.innerHTML = srcGroups.map((g) =>
      '<span class="chip ' + (g.on ? "on2" : "") + '" data-gid="' + esc(g.id) + '">' + esc(g.name) + "</span>").join("");
  }
  $("#srcChips").addEventListener("click", async (e) => {
    const c = e.target.closest(".chip");
    if (!c) return;
    const g = srcGroups.find((x) => x.id === c.dataset.gid);
    if (!g) return;
    g.on = !g.on;
    renderSrcChips();
    const ids = srcGroups.filter((x) => x.on).map((x) => x.id);
    if (!(await save("/api/machine", { m_sources: ids }, "切换分区"))) { g.on = !g.on; renderSrcChips(); return; }
    restartFeed();      // 分区变了 = 换一路内容
  });

  function renderPlatWeights() {
    const box = $("#platWeightRows");
    if (!box) return;
    const levelsOf = (cur) => base.indexOf(cur) >= 0 ? base : base.concat([cur]).sort((x, y) => x - y);
    void levelsOf;
    // 档位 0/25/50/75/100 里未必包含当前值（默认 B站 90、小黑盒 15 都不在），
    // 那样"当前选中的档"就显示不出来 —— 把当前值也作为一个可选档补进去。
    const base = SHARE_STEPS;
    box.innerHTML = Object.keys(platWs).map((name) =>
      '<div class="pwRow"><span class="lbl">' + esc(name) + "</span>" +
      levelsOf(platWs[name]).map((w) => '<button class="seg ' + (platWs[name] === w ? "on" : "") + '" data-w="' + w +
        '" data-name="' + esc(name) + '">' + w + "</button>").join("") + "</div>").join("");
    renderRailShares();   // 左栏那几条滑条与这里是同一份数据, 一改就同步
  }
  $("#platWeightRows").addEventListener("click", (e) => {
    const b = e.target.closest(".seg");
    if (!b) return;
    platWs[b.dataset.name] = parseInt(b.dataset.w, 10);
    renderPlatWeights();
    commitShares(120);   // 与左栏滑条同一条写库路径(攒一下再发, 连点也不会互相覆盖)
  });

  /* 滑条已填充那一段由 --pct 画(见 style.css input[type=range])：
     只用 accent-color 的话整条都是高饱和强调色, 一屏几条并排非常晃眼(用户报过)。
     值变了就同步一次; 设置里的底色深度/关注月份和左栏占比都走这一套。 */
  function paintRange(inp) {
    const min = +inp.min || 0, max = +inp.max || 100, v = +inp.value || 0;
    const pct = max > min ? ((v - min) * 100) / (max - min) : 0;
    inp.style.setProperty("--pct", Math.max(0, Math.min(100, pct)).toFixed(1) + "%");
  }
  function paintRanges() { $$("input[type=range]").forEach(paintRange); }
  document.addEventListener("input", (e) => {
    const t = e.target;
    if (t && t.type === "range") paintRange(t);
  });

  /* 左栏内容源每栏下面那条占比滑条(v0.3.1.52) —— 和设置→筛选里的档位按钮共用 platWs,
     在哪边改另一边立刻跟着变; 拖完(change)才写库并重建信息流, 拖动过程中只更新数字。
     权重语义没变: 占比 = w / Σw, 0 = 这一栏不出现。 */
  function paintShare(inp) {
    const it = inp.closest(".srcItem");
    const pc = it && it.querySelector(".pc");
    const cur = parseInt(inp.value, 10) || 0;
    if (pc) {
      pc.textContent = cur + "%";
      pc.classList.remove("warn");   // v0.3.1.57: 不再标黄, 档位数字用中性色
    }
    inp.title = (inp.dataset.w || "") + " 混排占比 " + cur +
      "%（档位 0 / 5 / 25 / 50 / 75 / 100，按权重与其它栏比例混排；0 = 这一栏不出现）" +
      ((inp.dataset.w === "B站直播" && cur > 0 && cur < 15) ? " —— 比例这么低, 直播会很稀疏" : "");
    paintRange(inp);
  }
  function renderRailShares() {
    $$(".railSec.grow .srcItem input[type=range]").forEach((inp) => {
      const w = platWs[inp.dataset.w];
      if (typeof w === "number") inp.value = String(w);
      paintShare(inp);
    });
    paintRanges();
  }
  // 连按方向键会一秒内触发十几次 change: 攒到停手后再写一次库, 免得并发 POST 互相覆盖、
  // 也没必要每按一下都重建整条信息流(实测会打出空响应、把界面上的数字回滚成旧值)。
  let shareSaveTimer = 0;
  function commitShares(delay) {
    clearTimeout(shareSaveTimer);
    shareSaveTimer = setTimeout(async () => {
      const body = {};
      Object.keys(platWs).forEach((n) => { if (PLAT_KEY[n]) body[PLAT_KEY[n]] = String(platWs[n]); });
      if (await save("/api/tieba", body, "保存平台比例")) restartFeed();
      else loadTiebaSettings();   // 写失败就按服务器的真实值重画, 不留一个骗人的数字
    }, delay);
  }
  $$(".railSec.grow .srcItem input[type=range]").forEach((inp) => {
    inp.addEventListener("input", () => {
      // 拖动/点击轨道都先吸到档位上, 再画数字
      const v = parseInt(inp.value, 10) || 0;
      const s = snapShare(v);
      if (s !== v) inp.value = String(s);
      paintShare(inp);
    });
    // 原生 step 是 1, 按方向键只挪 1% 就会被吸回原档(等于按不动) ——
    // 键盘自己按档位走: ←→ 一档, Home/End 到两端。
    inp.addEventListener("keydown", (e) => {
      const k = e.key;
      const dir = (k === "ArrowRight" || k === "ArrowUp") ? 1
        : (k === "ArrowLeft" || k === "ArrowDown") ? -1 : 0;
      if (!dir && k !== "Home" && k !== "End") return;
      e.preventDefault();
      const cur = snapShare(parseInt(inp.value, 10) || 0);
      let i = SHARE_STEPS.indexOf(cur) + dir;
      if (k === "Home") i = 0;
      if (k === "End") i = SHARE_STEPS.length - 1;
      i = Math.max(0, Math.min(SHARE_STEPS.length - 1, i));
      inp.value = String(SHARE_STEPS[i]);
      paintShare(inp);
      inp.dispatchEvent(new Event("change", { bubbles: true }));
    });
    inp.addEventListener("change", () => {
      const name = inp.dataset.w;
      platWs[name] = parseInt(inp.value, 10) || 0;
      renderPlatWeights();   // 设置里那组档位跟着走
      commitShares(300);
    });
  });

  async function loadTiebaSettings() {
    try {
      const d = await api("/api/tieba");
      const el = $("#tbBars");
      if (el) el.value = (d.bars || []).join("\n");
      const ah = $("#tbAllowHelp");
      if (ah) ah.checked = d.allow_help !== false;
      platWs = {};
      (d.platforms || []).forEach((p) => { platWs[p.name] = p.weight; });
      renderPlatWeights();
      const sel = $("#tbBrowseKw");
      if (sel) {
        const bars = d.bars || [];
        sel.innerHTML = bars.length ? bars.map((b) => '<option>' + esc(b) + "</option>").join("")
                                    : '<option value="">（先填吧列表）</option>';
      }
    } catch (e) {}
  }

  async function loadMachine() {
    try {
      const d = await api("/api/machine");
      const st = d.settings || {};
      srcGroups = (d.source_groups || []).map((g) => ({ id: g.id, name: g.name, on: !!g.on }));
      renderSrcChips();
      const setV = (id, v) => { const e = $(id); if (e) e.value = v; };
      const setC = (id, v) => { const e = $(id); if (e) e.checked = !!v; };
      setV("#mMinViews", st.m_min_views || "0");
      setV("#mMaxViews", st.m_max_views || "0");
      setV("#mMaxDur", Math.round((parseInt(st.m_max_duration, 10) || 0) / 60));
      setV("#mMinDur", Math.round((parseInt(st.m_min_duration, 10) || 60) / 60));
      setV("#mMaxAge", st.m_max_age_months || "5");
      setV("#mSerMaxAge", st.ser_max_age_months || "30");
      setV("#mSeenHours", st.m_seen_hours || "6");
      setV("#mRepeatLimit", st.m_repeat_limit || "4");
      setV("#mRepeatCooldown", st.m_repeat_cooldown_hours || "72");
      setC("#mDedup", st.m_dedup === "1");
      setC("#mEmotion", st.m_emotion !== "0");
      setC("#mNewsFresh", st.m_news_fresh !== "0");
      setC("#mPlayRel", st.m_play_related !== "0");
      setC("#mBlockSync", st.m_blocklist_sync === "1");
      // 评论 / 弹幕筛选（B站播放页内生效）
      setC("#cfDmOn", st.m_dm_on !== "0");
      setC("#cfBlkOn", st.cf_blk_on !== "0");
      setC("#cfBlkMystery", st.m_block_mystery_bio === "1");
      setC("#cfBlkLottery", st.m_block_lottery === "1");
      setC("#cfBlkEmpty", st.m_block_empty_space === "1");
      segPick("#cfLvlRow", st.cf_min_level || "2");
      segPick("#cfMultiRow", st.m_dm_multicand || "1");
      segPick("#cfSpeedRow", st.m_filter_speed || "2");
      ftLoadPanel(st, d.ft, d.bert);
      setC("#mFollowEmph", st.bili_follow_emph !== "0");
      const fm = $("#mFollowMonths");
      if (fm) { fm.value = st.bili_follow_months || "1"; $("#mFollowMonthsVal").textContent = fm.value; }
      paintRanges();
      const coldV = String(st.m_cold_start_n || "10");
      $$("#mColdRow .seg").forEach((b) => b.classList.toggle("on", b.dataset.v === coldV));
      const xc = $("#xhhComm"); if (xc) xc.value = st.xhh_comm || "";
      const xt = $("#xhhTopic"); if (xt) xt.value = st.xhh_topic || "";
      $("#mBlStatus").textContent = d.account_ok
        ? "已登录 B站账号，可同步你的拉黑名单（登录时也会自动导入）"
        : "需要先登录 B站账号（设置 → 平台账号）";
      const bl = d.blocked || [];
      $("#mBlList").innerHTML = bl.length
        ? bl.map((b) => '<span class="chip">' + esc(b.name) + '<b data-name="' + esc(b.name) + '">' +
            ic("x", "xs") + "</b></span>").join("")
        : '<span class="lbl">暂无已同步的拉黑名单</span>';
      // 框内滚动: 明确告诉用户"后面还有", 光靠滚动条容易被系统悬浮滚动条藏起来
      const hint = $("#mBlHint");
      if (hint) hint.textContent = bl.length
        ? "共 " + bl.length + " 个账号 │ 超出部分在框内上下滚动查看（点名字后面的 × 可单独移除）"
        : "";
      syncBlFade();
    } catch (e) { toast("读取筛选设置失败：" + e, true); }
    loadTiebaSettings();
    loadLiveFilter();
  }
  $("#mBlList").addEventListener("scroll", syncBlFade);
  $("#mBlList").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-name]");
    if (!b) return;
    if (!(await save("/api/machine/blocklist-remove", { name: b.dataset.name }, "移除屏蔽"))) return;
    loadMachine(); restartFeed();
  });
  $("#mFollowMonths").addEventListener("input", (e) => { $("#mFollowMonthsVal").textContent = e.target.value; });
  $("#mColdRow").addEventListener("click", async (e) => {
    const b = e.target.closest(".seg");
    if (!b) return;
    $$("#mColdRow .seg").forEach((x) => x.classList.toggle("on", x === b));
    await save("/api/machine", { m_cold_start_n: b.dataset.v }, "保存预缓存档位");
  });
  $("#mGeneralSave").onclick = async () => {
    const num = (id, dflt) => String(parseInt(($(id) || {}).value, 10) || dflt);
    const r = await save("/api/machine", {
      m_min_views: num("#mMinViews", 0),
      m_max_views: num("#mMaxViews", 0),
      m_max_duration: String((parseInt($("#mMaxDur").value, 10) || 0) * 60),
      m_min_duration: String((parseInt($("#mMinDur").value, 10) || 1) * 60),
      m_max_age_months: num("#mMaxAge", 0),
      ser_max_age_months: num("#mSerMaxAge", 0),
      m_seen_hours: num("#mSeenHours", 0),
      m_repeat_limit: String(Math.max(1, parseInt($("#mRepeatLimit").value, 10) || 4)),
      m_repeat_cooldown_hours: String(Math.max(0, parseInt($("#mRepeatCooldown").value, 10) || 72)),
    }, "保存筛选设置");
    if (r) { loadMachine(); restartFeed(); }
  };
  $("#mSave").onclick = async () => {
    const r = await save("/api/machine", {
      m_blocklist_sync: $("#mBlockSync").checked ? "1" : "0",
      m_dedup: $("#mDedup").checked ? "1" : "0",
      m_emotion: $("#mEmotion").checked ? "1" : "0",
      m_news_fresh: $("#mNewsFresh").checked ? "1" : "0",
      m_play_related: $("#mPlayRel").checked ? "1" : "0",
      bili_follow_emph: $("#mFollowEmph").checked ? "1" : "0",
      bili_follow_months: String(parseInt($("#mFollowMonths").value, 10) || 0),
      m_sources: srcGroups.filter((g) => g.on).map((g) => g.id),
    }, "保存 B站筛选");
    if (r) { loadMachine(); restartFeed(); }
  };
  // 评论 / 弹幕筛选单独一个保存按钮（旧版也是分开的：那边管「谁发的」，和上面的规则不共用一次保存）
  $("#cfSave").onclick = async () => {
    const pick = (sel, dflt) => {
      const b = $(sel + " .seg.on");
      return (b && b.dataset.v) || dflt;
    };
    const r = await save("/api/machine", {
      m_dm_on: $("#cfDmOn").checked ? "1" : "0",
      cf_blk_on: $("#cfBlkOn").checked ? "1" : "0",
      m_block_mystery_bio: $("#cfBlkMystery").checked ? "1" : "0",
      m_block_lottery: $("#cfBlkLottery").checked ? "1" : "0",
      m_block_empty_space: $("#cfBlkEmpty").checked ? "1" : "0",
      cf_min_level: pick("#cfLvlRow", "2"),
      m_dm_multicand: pick("#cfMultiRow", "1"),
      m_filter_speed: pick("#cfSpeedRow", "2"),
    }, "保存评论 / 弹幕筛选");
    if (r) loadMachine();
  };
  $("#mBlSync").onclick = async () => {
    const r = await save("/api/machine/blocklist-sync", {}, "同步拉黑名单");
    if (r) { toast("已同步 " + (r.count || 0) + " 位拉黑用户", true); loadMachine(); restartFeed(); }
  };
  $("#xhhSave").onclick = async () => {
    const r = await save("/api/machine", { xhh_comm: $("#xhhComm").value.trim(), xhh_topic: $("#xhhTopic").value.trim() }, "保存小黑盒筛选");
    if (!r) return;
    $("#xhhStatus").textContent = "已保存";
    loadMachine(); restartFeed();
  };
  $("#mLiveSave").onclick = async () => {
    const r = await save("/api/live/settings", {
      min_viewers: parseInt($("#mLiveMin").value, 10) || 0,
      only_followed: $("#mLiveFollowOnly").checked,
    }, "保存直播筛选");
    if (!r) return;
    $("#mLiveStatus").textContent = "已保存（门槛 " + (r.min_viewers || 0) + " 人" +
      (r.only_followed ? "，只看关注" : "") + "）";
    restartFeed();
  };
  async function loadLiveFilter() {
    try {
      const d = await api("/api/live/settings");
      $("#mLiveMin").value = String(d.min_viewers || 0);
      $("#mLiveFollowOnly").checked = !!d.only_followed;
    } catch (e) { /* 状态接口没起来就算了, 不挡别的设置 */ }
  }
  $("#mTiebaSave").onclick = async () => {
    const bars = $("#tbBars").value.split(/[\n,，、;；]+/).map((x) => x.trim()).filter(Boolean);
    const r = await save("/api/tieba", { bars: bars, allow_help: $("#tbAllowHelp").checked }, "保存贴吧筛选");
    if (!r) return;
    $("#mTiebaStatus").textContent = "已保存";
    loadTiebaSettings(); loadStatus(); restartFeed();
  };
  // 风控应急通道：需要本机有 Chrome/Edge（走 CDP 打开贴吧页再抓），没有时会如实报错
  $("#tbBrowseOpen").onclick = async () => {
    const kw = $("#tbBrowseKw").value;
    if (!kw) { toast("请先在「平台账号」里填吧名", true); return; }
    // 这个端点是 GET（旧版也走 GET）。原来误用了 save()，那是 POST ——
    // 服务端没有 POST 分支，请求直接 404，整条应急通道的第一步根本打不开。
    let r = null;
    try { r = await api("/api/tieba/browse?kw=" + encodeURIComponent(kw)); } catch (e) {}
    $("#tbBrowseHint").textContent = r && r.ok ? (r.message || "已打开") : ("打开失败：" + ((r && r.error) || "需要本机有 Chrome/Edge"));
  };
  $("#tbBrowseGrab").onclick = async () => {
    $("#tbBrowseHint").textContent = "抓取中…";
    // 同样走原始 api()：save() 遇到 {ok:false} 会吞掉响应只回 null，
    // 结果提示行只剩「抓取失败：」后面空白，后端那句「窗口未打开…」就传不出来。
    let r = null;
    try { r = await api("/api/tieba/grab", { method: "POST", body: "{}" }); } catch (e) {}
    if (r && r.ok) {
      $("#tbBrowseHint").textContent = r.message || ("已抓取 " + (r.items || 0) + " 条");
      loadStatus(); restartFeed();
    } else {
      const why = (r && r.error) || "未知原因";
      $("#tbBrowseHint").textContent = "抓取失败：" + why;
      toast("抓取失败：" + why, true);
    }
  };

  /* ================= 快速文本分析（本地 fastText：管「说了什么」，与身份类规则独立）================= */
  const FT_LABELS = [["ftLabFlame", "flame"], ["ftLabSpam", "spam"], ["ftLabClickbait", "clickbait"],
                     ["ftLabYy", "yy"], ["ftLabNeg", "neg"], ["ftLabMisinfo", "misinfo"],
                     ["ftLabUnpatriotic", "antisocial"], ["ftLabForeignWorship", "foreign_worship"]];
  function ftStatusText(f, b) {
    if (!f) return "模型状态：读取中…";
    if (b && b.available) {
      const ver = b.version ? " v" + b.version : "";
      const size = (b.size_mb || 0) + " MB";
      if (b.ready) return "模型状态：智能模型" + ver + " 已加载 │ " + size +
        (b.infer_ms ? " │ 最近一批 " + b.infer_ms + " ms" : "");
      if (!b.enabled) return "模型状态：智能模型" + ver + " 已安装（" + size + "），开启总开关后加载";
      return "模型状态：智能模型" + ver + " 加载中…" + (b.err ? "；" + b.err : "");
    }
    if (b && b.err) return "模型状态：智能模型不可用（" + b.err + "）";
    if (f.has_module === false) return "模型状态：本机缺少运行时";
    if (!f.ready && f.on) return "模型状态：加载中…（首次要几秒）" + (f.err ? "；" + f.err : "");
    if (!f.ready) return "模型状态：未安装智能模型（fastText " + (f.size_mb || 0) + " MB 回退待机）";
    return "模型状态：fastText 回退已加载 " + (f.size_mb || 0) + " MB";
  }
  function ftLoadPanel(st, f, b) {
    if (st) {
      const sc = (id, v) => { const e = $(id); if (e) e.checked = !!v; };
      sc("#ftOn", st.ft_on === "1");
      sc("#ftVideo", st.ft_video !== "0");
      sc("#ftDm", st.ft_dm !== "0");
      sc("#ftCf", st.ft_cf !== "0");
      const have = String(st.ft_labels || "").split(",").map((x) => x.trim()).filter(Boolean);
      // 旧版「不爱国」的键是 unpatriotic, 现在这个槽位就是反社会 → 迁移显示
      if (have.indexOf("unpatriotic") >= 0 && have.indexOf("antisocial") < 0) have.push("antisocial");
      FT_LABELS.forEach(([id, key]) => sc("#" + id, have.indexOf(key) >= 0));
      segPick("#ftThreshRow", st.ft_thresh || "70");
      segPick("#ftPointRow", st.ft_point || "strict");
      const bt = $("#ftBthr");
      if (bt) bt.value = st.ft_bthr || "";
    }
    const el = $("#ftStatus");
    if (el) el.textContent = ftStatusText(f, b);
  }
  async function ftRefreshStatus() {
    try {
      const s = await api("/api/textfilter/status");
      ftLoadPanel(null, s, s && s.bert);
    } catch (e) {}
  }
  $("#ftOn").onclick = async () => {
    const on = $("#ftOn").checked;
    const r = await save("/api/machine", { ft_on: on ? "1" : "0" }, "切换文本分析");
    if (!r) { $("#ftOn").checked = !on; return; }
    loadMachine();                                  // 模型在后台加载，状态行靠补刷两次跟上
    setTimeout(ftRefreshStatus, 1200);
    setTimeout(ftRefreshStatus, 4000);
  };
  $("#ftSave").onclick = async () => {
    const labs = FT_LABELS.filter(([id]) => $("#" + id).checked).map((x) => x[1]);
    const pick = $("#ftThreshRow .seg.on");
    const pt = $("#ftPointRow .seg.on");
    const bt = ($("#ftBthr").value || "").trim();
    if (bt !== "" && !(Number(bt) >= 50 && Number(bt) <= 99.99)) {
      toast("自定义阈值请填 50 ~ 99.99（留空 = 跟随档位）", true); return;
    }
    const r = await save("/api/machine", {
      ft_video: $("#ftVideo").checked ? "1" : "0",
      ft_dm: $("#ftDm").checked ? "1" : "0",
      ft_cf: $("#ftCf").checked ? "1" : "0",
      ft_labels: labs.join(","),
      ft_thresh: (pick && pick.dataset.v) || "70",
      ft_point: (pt && pt.dataset.v) || "strict",
      ft_bthr: bt,
    }, "保存文本分析设置");
    if (r) { loadMachine(); restartFeed(); }
  };
  async function ftProbe() {
    const t = ($("#ftProbeIn").value || "").trim();
    const out = $("#ftProbeOut");
    if (!t) { out.textContent = "先输入一句话。"; return; }
    out.textContent = "判定中…";
    let r;
    try { r = await api("/api/textfilter/probe", { method: "POST", body: JSON.stringify({ text: t }) }); }
    catch (e) { out.textContent = "判定失败：" + e; return; }
    if (!r || !r.ok) { out.textContent = "没判出来：" + ((r && r.reason) || "未知原因"); return; }
    const pct = (v) => (Number(v || 0) * 100).toFixed(1) + "%";
    const verdict = r.hit ? " → 会拦"
      : (r.picked ? " → 不拦（低于阈值 " + pct(r.thresh) + "）" : " → 不拦（该标签没勾）");
    const top = (r.top || []).slice(0, 3).map((x) => x.name + " " + pct(x.score)).join(" │ ");
    out.textContent = "判成「" + (r.name || r.label) + "」" + pct(r.score) + verdict +
      "；前三：" + top;
  }
  $("#ftProbeBtn").onclick = ftProbe;
  $("#ftProbeIn").addEventListener("keydown", (e) => { if (e.key === "Enter") ftProbe(); });
  async function ftModelCheck() {
    openModal("模型更新", "<p>正在查询模型发布…</p>", []);
    let d;
    try { d = await api("/api/model/check"); }
    catch (e) { openModal("模型更新", "<p>检查失败：" + esc(String(e)) + "</p>", [{ t: "知道了", fn: closeModal }]); return; }
    if (!d || d.ok === false) {
      openModal("模型更新", "<p>" + esc((d && (d.error || d.message)) || "检查失败") + "</p>",
        [{ t: "知道了", fn: closeModal }]);
      return;
    }
    if (!d.has_update) {
      openModal("模型更新",
        d.message ? "<p>" + esc(d.message) + "。</p>"
          : "<p>当前模型 <b>" + esc(d.current || "未安装") + "</b> 已是最新。</p>",
        [{ t: "知道了", fn: closeModal }]);
      return;
    }
    openModal("发现模型更新",
      "<p>" + esc(d.current || "未安装") + " → <b>" + esc(d.latest) + "</b>" +
      (d.size ? "（" + esc(updSize(d.size)) + "）" : "") + "</p>" +
      (d.notes ? '<div class="updNotes">' + esc(d.notes) + "</div>" : "") +
      '<p class="tip">只替换模型文件，设置与数据都保留。下载完成后自动加载。</p>',
      [{ t: "稍后", fn: closeModal }, { t: "下载并安装", fn: () => mdlDownload(d) }]);
  }
  $("#ftModelCheck").onclick = ftModelCheck;

  /* 黑白名单 */
  async function loadBlacklist() {
    try {
      const d = await api("/api/blacklist");
      const kw = d.keywords || [], au = d.authors || d.black_author || [];
      $("#kwList").innerHTML = kw.map((k) =>
        '<span class="chip">' + esc(k) + '<b data-kind="keyword" data-v="' + esc(k) + '">' + ic("x", "xs") + '</b></span>').join("");
      $("#auList").innerHTML = au.map((a) =>
        '<span class="chip">' + esc(a) + '<b data-kind="author" data-v="' + esc(a) + '">' + ic("x", "xs") + '</b></span>').join("");
    } catch (e) { toast("读取黑白名单失败：" + e, true); }
  }
  async function addBl(kind, value) {
    if (!value) return;
    if (!(await save("/api/blacklist", { kind: kind, value: value }, "添加"))) return;
    loadBlacklist();
  }
  $("#kwAdd").onclick = () => { const v = $("#kwInput").value.trim(); $("#kwInput").value = ""; addBl("keyword", v); };
  $("#auAdd").onclick = () => { const v = $("#auInput").value.trim(); $("#auInput").value = ""; addBl("author", v); };
  $("#kwInput").addEventListener("keydown", (e) => { if (e.key === "Enter") $("#kwAdd").click(); });
  $("#auInput").addEventListener("keydown", (e) => { if (e.key === "Enter") $("#auAdd").click(); });
  $("#svDetail").addEventListener("click", async (e) => {
    const b = e.target.closest(".chip b");
    if (!b) return;
    if (!(await save("/api/blacklist", { kind: b.dataset.kind, value: b.dataset.v, remove: true }, "移除"))) return;
    loadBlacklist();
  });
  /* ---------- 设置导入 / 导出 ---------- */
  let ioParsed = null;
  function ioPrefsSnapshot() {
    const v = localStorage.getItem(PREF_KEY);
    return v === null ? {} : { [PREF_KEY]: v };
  }
  $("#ioExportGen").onclick = async () => {
    const r = await save("/api/settings/export", { credentials: $("#ioExpCred").checked }, "导出设置");
    if (!r || !r.payload) return;
    const p = r.payload;
    p.io_prefs = ioPrefsSnapshot();          // 界面偏好也存在本机，一并带走
    $("#ioExpText").value = JSON.stringify(p);
    const bl = p.blacklist || {};
    $("#ioExpHint").textContent = "已生成 " + Object.keys(p.settings || {}).length + " 项设置 │ 名单 " +
      (((bl.authors || []).length) + ((bl.keywords || []).length)) + " 条";
  };
  $("#ioExpCopy").onclick = async () => {
    const t = $("#ioExpText").value;
    if (!t) { toast("请先生成导出内容", true); return; }
    try { await navigator.clipboard.writeText(t); $("#ioExpHint").textContent = "已复制到剪贴板"; }
    catch (e) { $("#ioExpText").select(); $("#ioExpHint").textContent = "浏览器不给复制，已帮你选中，按 Ctrl+C"; }
  };
  $("#ioExpDownload").onclick = async () => {
    const t = $("#ioExpText").value;
    if (!t) { toast("请先生成导出内容", true); return; }
    // WebView2 壳里 <a download> 不触发(壳没接 DownloadStarting), 走原生「另存为」;
    // 纯浏览器 / 桥未就绪时才用 Blob 下载兜底。
    const nat = window.pywebview && window.pywebview.api;
    if (nat && typeof nat.save_text === "function") {
      try {
        const r = String(await nat.save_text("mirrorsorter-settings.json", t) || "");
        if (r === "cancel") return;
        if (r.slice(0, 3) === "ok:") {
          $("#ioExpHint").textContent = "已保存到：" + r.slice(3);
          return;
        }
        toast("保存失败：" + r.replace(/^err:/, ""), true);
        return;
      } catch (e) { /* 桥异常 → 落到 Blob 兜底 */ }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([t], { type: "application/json" }));
    a.download = "mirrorsorter-settings.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  function ioExtractJson(text) {
    const t = String(text || "").trim();
    if (!t) throw new Error("内容为空");
    const i = t.indexOf("{"), j = t.lastIndexOf("}");
    if (i < 0 || j <= i) throw new Error("没找到配置内容");
    return JSON.parse(t.slice(i, j + 1));
  }
  // 导入按类别勾选：解析出内容后先列出有哪些类别、各几项，用户自己决定导哪几类。
  // 类别表按后端可导入白名单写全 —— 不在表里的键归到「其他设置」，别让它们悄悄消失。
  const IO_CATS = [
    ["AI 配置", ["ai_base", "ai_key", "ai_model", "ai_enabled", "ai_full_scan",
                 "ai_interest_min", "ai_batch", "ai_cache_hours", "price_in", "price_out"]],
    ["筛选规则", ["m_min_views", "m_max_views", "m_max_duration", "m_min_duration",
                  "m_max_age_months", "m_seen_hours", "m_repeat_limit",
                  "m_repeat_cooldown_hours", "m_dedup", "m_blocklist_sync", "m_emotion",
                  "m_news_fresh", "ser_max_age_months", "m_sources", "tb_allow_help",
                  "tb_bars", "xhh_comm", "xhh_topic", "m_play_related", "m_cold_start_n"]],
    ["评论 / 弹幕筛选", ["cf_blk_on", "cf_min_level", "m_block_mystery_bio", "m_block_lottery",
                         "m_block_empty_space", "m_dm_on", "m_dm_multicand", "m_filter_speed"]],
    ["快速文本分析", ["ft_on", "ft_video", "ft_dm", "ft_cf", "ft_thresh", "ft_labels",
                       "ft_point", "ft_bthr"]],
    ["平台权重", ["bili_weight", "tb_weight", "xhh_weight"]],
    ["B站关注强调", ["bili_follow_emph", "bili_follow_months"]],
    ["偏好备注", ["prefs_note", "dislike_note"]],
    ["基础", ["mode"]],
  ];
  const IO_CRED_CAT = "账号与密钥";
  const IO_CRED_KEYS = ["ai_key", "bili_cookie", "tb_cookie", "tb_user", "tb_avatar", "xhh_cookie",
                        "xhh_heybox_id", "xhh_pkey", "xhh_user", "xhh_avatar",
                        "acct_nickname", "acct_profile", "bili_follow_mids", "bili_follow_names"];
  const IO_OTHER_CAT = "其他设置";
  function ioCatOf(key) {
    for (let i = 0; i < IO_CATS.length; i++) if (IO_CATS[i][1].indexOf(key) >= 0) return IO_CATS[i][0];
    return IO_CRED_KEYS.indexOf(key) >= 0 ? IO_CRED_CAT : IO_OTHER_CAT;
  }
  function ioRenderPreview(p) {
    const box = $("#ioImpPreview");
    const keys = Object.keys(p.settings || {});
    const order = IO_CATS.map((c) => c[0]).concat([IO_CRED_CAT, IO_OTHER_CAT]);
    const counts = {};
    keys.forEach((k) => { const c = ioCatOf(k); counts[c] = (counts[c] || 0) + 1; });
    const bl = p.blacklist || {};
    const blN = ((bl.authors || []).length) + ((bl.keywords || []).length);
    let h = '<label class="lbl">解析成功，勾选要导入的部分：</label>';
    order.forEach((name) => {
      if (!counts[name]) return;
      const warn = name === IO_CRED_CAT
        ? ' <span class="tip-inline">含 aiKey / 登录 Cookie，导入后免扫码直接登录</span>' : "";
      h += '<label class="mCheck"><input type="checkbox" data-cat="' + esc(name) + '" checked>' +
           "<span>" + esc(name) + "（" + counts[name] + " 项）" + warn + "</span></label>";
    });
    if (blN) h += '<label class="mCheck"><input type="checkbox" data-cat="黑白名单" checked>' +
                  "<span>黑白名单（" + blN + " 条）</span></label>";
    if (p.sanitized) h += '<p class="tip">此文件已脱敏（导出时没勾「包含平台登录凭证」），不含 aiKey 与登录账号。</p>';
    box.innerHTML = h;
    box.style.display = "";
  }
  function ioRunParse(text) {
    const el = $("#ioImpConfirm");
    const box = $("#ioImpPreview");
    try {
      const p = ioExtractJson(text);
      if (!p || typeof p.settings !== "object") throw new Error("这不是本软件的导出内容");
      ioParsed = p;
      ioRenderPreview(p);
      $("#ioImpHint").textContent = "导出时间 " +
        (p.ts ? new Date(p.ts * 1000).toLocaleString() : "未知") + "（点「确认导入」生效）";
      el.disabled = false;
    } catch (e) {
      ioParsed = null;
      box.style.display = "none";
      box.innerHTML = "";
      $("#ioImpHint").textContent = "解析失败：" + e.message;
      el.disabled = true;
    }
  }
  $("#ioImpParse").onclick = () => ioRunParse($("#ioImpText").value);
  $("#ioImpClip").onclick = async () => {
    let text = "";
    try { text = await navigator.clipboard.readText(); } catch (e) {
      $("#ioImpHint").textContent = "浏览器不给读剪贴板，请手动粘贴到上面的输入框";
      return;
    }
    if (!text || !text.trim()) { $("#ioImpHint").textContent = "剪贴板是空的"; return; }
    $("#ioImpText").value = text;
    ioRunParse(text);
  };
  $("#ioImpFile").onclick = () => $("#ioImpFileInput").click();
  $("#ioImpFileInput").addEventListener("change", () => {
    const f = $("#ioImpFileInput").files && $("#ioImpFileInput").files[0];
    if (!f) return;
    const fr = new FileReader();
    fr.onload = () => { $("#ioImpText").value = String(fr.result || ""); ioRunParse($("#ioImpText").value); $("#ioImpHint").textContent += "（已读取文件 " + f.name + "）"; };
    fr.onerror = () => toast("文件读取失败", true);
    fr.readAsText(f, "utf-8");
  });
  $("#ioImpConfirm").onclick = async () => {
    if (!ioParsed) { toast("请先解析", true); return; }
    // 只送勾上的类别；没勾的键原样留在文件里，本机设置不受影响
    const picked = new Set(Array.prototype.slice.call($("#ioImpPreview").querySelectorAll("input:checked"))
      .map((c) => c.dataset.cat));
    const settings = {};
    Object.keys(ioParsed.settings || {}).forEach((k) => {
      if (picked.has(ioCatOf(k))) settings[k] = ioParsed.settings[k];
    });
    const bl = ioParsed.blacklist || {};
    const blacklist = picked.has("黑白名单") ? bl : {};
    if (!Object.keys(settings).length && !Object.keys(blacklist).length) { toast("什么都没勾", true); return; }
    if (!confirm("导入会覆盖本机对应的设置项（不影响已收录的内容池）。继续？")) return;
    const r = await save("/api/settings/import", { settings: settings, blacklist: blacklist }, "导入设置");
    if (!r) return;
    const prefs0 = (ioParsed.io_prefs || {})[PREF_KEY];
    if (prefs0) { try { localStorage.setItem(PREF_KEY, prefs0); } catch (e) {} }
    $("#ioImpHint").textContent = "已导入 " + ((r.imported || []).length) + " 项" +
      ((r.skipped || []).length ? "，跳过 " + r.skipped.length + " 项" : "");
    loadSettings(); loadMachine(); loadTiebaSettings(); loadLiveFilter(); loadBlacklist(); loadStatus();
    if (prefs0) location.reload();   // 界面偏好要重载才生效
  };

  $("#btnClearData").onclick = async () => {
    if (!confirm("清空历史 / 收藏 / 聊天记录？不可恢复。\n\n不含已收录的内容池（那个要用信息流顶栏的「清空信息池」）。")) return;
    if (!(await save("/api/reset", {}, "清空数据"))) return;
    loadFeed(true);
  };

  /* ================= 弹窗 / 登录 ================= */
  const DISCLAIMER =
    "<p>本软件仅用于个人学习、研究与技术交流，<b>严禁商用</b>。内容聚合自各平台公开接口，" +
    "版权归原平台及权利人所有；登录凭证与数据只存本机。软件按“现状”提供，不提供任何担保。</p>";
  const db = $("#disclaimerBody"); if (db) db.innerHTML = DISCLAIMER;
  $("#btnDisclaimer").onclick = async () => {
    await save("/api/disclaimer/ack", { version: "2026-09-03" }, "确认免责声明");
  };

  let modalLocked = false;   // 更新下载/安装期间锁住: 点遮罩、×、Esc 都不能收起来
  function setModalLock(on) {
    modalLocked = !!on;
    const x = $("#mClose");
    if (x) x.style.display = modalLocked ? "none" : "";
  }
  function openModal(title, html, buttons, opts) {
    $("#modal").innerHTML =
      '<div class="mhead"><span>' + esc(title) + '</span><button class="x" id="mClose" aria-label="关闭">' + ic("x") + '</button></div>' +
      '<div class="mbody">' + html + "</div>" +
      '<div class="mfoot">' + (buttons || []).map((b, i) =>
        '<button data-i="' + i + '">' + esc(b.t) + "</button>").join("") + "</div>";
    $("#mask").classList.add("show");
    setModalLock(opts && opts.locked);
    $("#mClose").onclick = closeModal;
    (buttons || []).forEach((b, i) => {
      const el = document.querySelector('#modal [data-i="' + i + '"]');
      if (el) el.onclick = b.fn;
    });
  }
  // 图片地址可能是字符串，也可能是 {url} 结构（小黑盒评论里就是后者）
  function imgUrl(x) { return typeof x === "string" ? x : ((x && x.url) || ""); }
  function rdImgs(list, cls) {
    return (list || []).map((x) => {
      const u = imgUrl(x);
      return u ? '<img class="' + cls + '" loading="lazy" referrerpolicy="no-referrer" src="' + esc(u) +
        '" alt="" onerror="this.remove()">' : "";
    }).join("");
  }
  async function openReader(opt) {
    const title = opt.tid ? "贴吧 │ 站内阅读" : "小黑盒 │ 站内阅读";
    openModal(title, '<div class="lbl">正在加载…</div>', []);
    $("#modal").classList.add("wide");
    let d;
    try {
      d = await api(opt.tid ? "/api/tieba/thread?tid=" + encodeURIComponent(opt.tid)
                            : "/api/xhh/thread?link_id=" + encodeURIComponent(opt.lid));
    } catch (e) {
      $("#modal .mbody").innerHTML = '<div class="lbl">加载失败：' + esc(String(e)) + "</div>";
      return;
    }
    if (!d || !d.ok) {
      $("#modal .mbody").innerHTML = '<div class="lbl">' + esc((d && d.error) || "加载失败") + "</div>";
      return;
    }
    let h = '<div class="rdTitle">' + esc(d.title || "") + "</div>";
    if (d.floors) {                       // 贴吧：楼层
      d.floors.forEach((f) => {
        h += '<div class="rdFloor"><div class="rdHead"><b>' + esc(f.author || "匿名") + "</b>" +
          (f.lz ? '<em class="rdLz">楼主</em>' : "") +
          '<span class="lbl">' + esc(f.time || "") + (f.floor ? " │ " + esc(String(f.floor)) + " 楼" : "") + "</span></div>" +
          (f.text ? '<div class="rdText">' + esc(f.text) + "</div>" : "") +
          rdImgs(f.images, "rdImg") + "</div>";
      });
    } else {                              // 小黑盒：正文 + 图 + 评论
      if (d.content) h += '<div class="rdText">' + esc(d.content) + "</div>";
      h += rdImgs(d.images, "rdImg");
      const cs = d.comments || [];
      if (cs.length) {
        h += '<div class="rdSub">评论 ' + (d.comment_total || cs.length) + "</div>";
        cs.forEach((c) => {
          h += '<div class="rdFloor"><div class="rdHead"><b>' + esc(c.author || "匿名") + "</b>" +
            (c.create_at ? '<span class="lbl">' + ago(c.create_at) + "</span>" : "") + "</div>" +
            (c.text ? '<div class="rdText">' + esc(c.text) + "</div>" : "") +
            rdImgs(c.images, "rdImg") + "</div>";
        });
      }
      if (d.author) h = '<div class="lbl">' + esc(d.author) + (d.create_at ? " │ " + ago(d.create_at) : "") + "</div>" + h;
    }
    $("#modal .mbody").innerHTML = h + '<p class="tip">只含首批内容；看全帖点下面的「打开原文」。</p>';
  }
  // 关闭时必须把内容真的拆掉，不能只是藏起来：站内播放的 iframe 留在 DOM 里会继续出声，
  // 用户看到的就是"点了 × 还在后台播"。移除节点同时也会释放它的解码资源。
  function closeModal() {
    if (modalLocked) return;   // 更新进行中: 不许把进度窗口关掉(否则 updBusy 永远回不来)
    $("#mask").classList.remove("show");
    $("#modal").classList.remove("wide");
    $("#modal").innerHTML = "";
    clearInterval(qrTimer);
  }
  $("#mask").addEventListener("click", (e) => { if (e.target.id === "mask") closeModal(); });

  let qrTimer = null;
  // 扫码 / 粘 Cookie 都内联渲染到指定容器里（不弹窗）
  async function mountQr(box, kind) {
    if (!box) return;
    clearInterval(qrTimer);
    box.innerHTML = '<div class="lbl">正在生成二维码…</div>';
    const r = kind === "bili" ? await save("/api/login/qr", {}, "生成二维码") : await api("/api/xhh/qr");
    if (!r.ok) { box.innerHTML = '<div class="lbl">生成失败：' + esc(r.error || "") + "</div>"; return; }
    box.innerHTML = "";
    const qr = document.createElement("div");
    box.appendChild(qr);
    new QRCode(qr, { text: r.url, width: 180, height: 180, correctLevel: QRCode.CorrectLevel.M });
    const st = document.createElement("div");
    st.className = "lbl";
    st.textContent = kind === "bili" ? "用手机 B站 App「扫一扫」登录" : "用手机「小黑盒 App」扫码登录";
    box.appendChild(st);
    qrTimer = setInterval(async () => {
      const p = kind === "bili"
        ? await api("/api/login/qr/poll?key=" + encodeURIComponent(r.key))
        : await api("/api/xhh/qr/poll");
      if (kind === "xhh" && p.message) st.textContent = p.message;
      if (p.status === "ok") {
        clearInterval(qrTimer);
        st.textContent = "登录成功" + (p.nickname ? "：@" + p.nickname : "");
        toast("登录成功" + (p.nickname ? "：@" + p.nickname : ""), true);
        loadMessages(); loadAccount(); loadStatus();
      } else if (p.status === "expired" || p.status === "error") {
        clearInterval(qrTimer);
        st.textContent = p.message || "二维码已失效";
      }
    }, 2000);
  }
  function mountTiebaCookie(box) {
    if (!box) return;
    clearInterval(qrTimer);
    box.innerHTML =
      '<p class="tip">登录 tieba.baidu.com → F12 → Application → Cookies，复制 BDUSS / STOKEN 等（或从请求头整段复制 Cookie）。</p>' +
      '<textarea id="tbCookie" rows="3" style="width:100%" placeholder="BDUSS=...; STOKEN=..."></textarea>' +
      '<div class="row" style="margin-top:6px"><button id="tbCookieSave">保存并登录</button></div>';
    $("#tbCookieSave").onclick = async () => {
      const cookie = $("#tbCookie").value.trim();
      if (!cookie) { toast("请先粘贴 Cookie", true); return; }
      const r = await save("/api/tieba/login/manual", { cookie: cookie }, "贴吧登录");
      if (r.ok) { box.innerHTML = '<div class="lbl">贴吧登录成功</div>'; loadMessages(); loadAccount(); loadStatus(); }
      else toast("登录失败：" + (r.error || "Cookie 无效"), true);
    };
  }
  // 头像统一走本地代理（图床按 Referer 防盗链，直连会被拒）
  function setAva(sel, url, initial) {
    const el = $(sel);
    if (!el) return;
    const img = new Image();
    img.alt = "";
    img.src = url;
    img.onerror = () => { el.textContent = initial || "?"; };
    el.textContent = "";
    el.appendChild(img);
  }
  $("#accSync").onclick = async () => {
    const r = await save("/api/account/sync", {}, "同步账号数据");
    if (!r) return;
    loadAccount(); loadMessages(); loadStatus();   // 同步的内容会体现在头像/昵称/消息上
  };
  $("#accBiliQr").onclick = () => mountQr($("#accQrBox"), "bili");
  $("#accXhhQr").onclick = () => mountQr($("#accQrBox"), "xhh");
  $("#accTbCookie").onclick = () => mountTiebaCookie($("#accQrBox"));
  // 贴吧没有官方二维码接口，走「本机浏览器登录 → 服务端抓 Cookie」：
  // 有 Chrome/Edge 时弹一个窗口，用户登完轮询拿凭证；没有浏览器时后端回 manual=true，
  // 那就退回手动粘 Cookie（和旧版同一套行为）。
  let tbTimer = null;
  function tbPollStop() { if (tbTimer) { clearInterval(tbTimer); tbTimer = null; } }
  const tbState = (t) => { const e = $("#tbLoginState"); if (e) e.textContent = t; };
  $("#accTbQr").onclick = async () => {
    tbPollStop();
    $("#tbLoginRow").style.display = "";
    tbState("正在启动登录窗口…");
    const r = await api("/api/tieba/login", { method: "POST", body: "{}" });
    if (!r || !r.ok) { tbState("启动失败：" + ((r && r.error) || "未知原因")); return; }
    if (r.manual) {
      tbState("已用默认浏览器打开登录页；登完请用「手动粘 Cookie」保存");
      mountTiebaCookie($("#accQrBox"));
      return;
    }
    tbState("浏览器窗口已弹出，请在窗口中完成登录…");
    tbTimer = setInterval(async () => {
      let p;
      try { p = await api("/api/tieba/login/poll"); } catch (e) { return; }
      tbState(p.message || p.status || "等待中…");
      if (p.status === "ok") {
        tbPollStop();
        tbState("登录成功，已保存凭证");
        toast("贴吧登录成功", true);
        loadMessages(); loadAccount(); loadStatus(); restartFeed();
      } else if (p.status === "expired" || p.status === "error" || p.status === "closed") {
        tbPollStop();
        if (p.status !== "closed") toast(p.status === "expired" ? "登录超时，请重试" : (p.message || "登录失败"), true);
      }
    }, 2500);
  };
  $("#accTbLoginStop").onclick = async () => {
    await api("/api/tieba/login/stop", { method: "POST", body: "{}" });
    tbPollStop();
    tbState("窗口已关闭");
  };
  $("#tbImport").onclick = async () => {
    const hint = $("#tbImportHint");
    hint.textContent = "拉取中…";
    const r = await api("/api/tieba/mylike");
    if (!r || !r.ok) { hint.textContent = ""; toast("导入失败：" + ((r && r.error) || ""), true); return; }
    const cur = ($("#tbBars").value || "").split(/[\n,，、;；]+/).map((x) => x.trim()).filter(Boolean);
    const merged = Array.from(new Set(cur.concat(r.bars || [])));
    $("#tbBars").value = merged.join("\n");
    hint.textContent = "已导入 " + ((r.bars || []).length) + " 个吧";
    if (!(await save("/api/tieba", { bars: merged }, "保存吧列表"))) return;
    loadTiebaBars(); loadStatus(); restartFeed();
  };
  async function loadTiebaBars() {
    try {
      const d = await api("/api/tieba");
      const el = $("#tbBars");
      if (el) el.value = (d.bars || []).join("\n");
    } catch (e) {}
  }
  $("#tbBarsSave").onclick = async () => {
    const bars = $("#tbBars").value.split("\n").map((x) => x.trim()).filter(Boolean);
    if (!(await save("/api/tieba", { bars: bars }, "保存吧列表"))) return;
    loadTiebaBars(); loadStatus();
  };
  $("#accBiliOpen").onclick = () => openExternal("https://passport.bilibili.com/login", "B站登录");
  const logout = (path, label) => async () => {
    if (!confirm("退出" + label + "登录？")) return;
    await save(path, {}, "退出" + label);
    loadAccount(); loadMessages(); loadStatus();
  };
  $("#accOutBili").onclick = logout("/api/account/logout", "B站");
  $("#accOutTb").onclick = logout("/api/tieba/logout", "贴吧");
  $("#accOutXhh").onclick = logout("/api/xhh/logout", "小黑盒");

  /* 消息：渲染到中间的展示区（不弹窗） */
  // /api/messages 每次都要真去三个平台查未读数（实测 2.7–3.7 秒），所以：
  // 启动时就取一次缓存起来 → 进消息页用缓存**秒开** → 再后台刷新一次（有变化才重画）。
  let msgCache = null;
  // v0.3.1.66(用户要求): 点完「消息」按钮, 红点要立刻消失 —— 不能等下一轮 5 分钟刷新。
  // 做法: 服务端存一份"看过时的未读数"快照(msg_seen), 角标只画 unread - seen。
  // 纯本地语义, 不去打各平台的"标记已读"接口(没稳定契约, 还多喂一次风控)。
  const MSG_KEYS = ["bili", "tieba", "xhh"];
  let msgSeenSent = null;             // 上次上报成功的快照, 免得同一次浏览反复 POST
  function msgSeenMap(d) {
    const out = {};
    MSG_KEYS.forEach((k) => {
      const o = (d && d[k]) || {};
      out[k] = Math.max(0, Number(o.unread) || 0);
    });
    return out;
  }
  function paintMsgBadge(d) {
    const seen = (d && d.seen) || {};
    let n = 0;
    MSG_KEYS.forEach((k) => {
      const o = (d || {})[k] || {};
      const u = Math.max(0, Number(o.unread) || 0);
      n += Math.max(0, u - Math.max(0, Number(seen[k]) || 0));
    });
    const el = $("#navMsgBadge");
    if (el) el.textContent = n ? (n > 99 ? "99+" : n) : "";
  }
  function markMessagesRead() {
    const el = $("#navMsgBadge");
    if (el) el.textContent = "";              // 先清掉: 用户已经点开消息了
    if (!msgCache) return;                    // 还没拿到未读数 → 等本轮 loadMessages 回来再记
    const snap = msgSeenMap(msgCache);
    const key = MSG_KEYS.map((k) => snap[k]).join(",");
    if (key === msgSeenSent) return;          // 这次浏览已经报过同一份快照
    msgSeenSent = key;
    api("/api/messages/read", { method: "POST", body: JSON.stringify({ seen: snap }) })
      .then((r) => { if (r && r.ok) { msgCache.seen = r.seen || snap; } else { msgSeenSent = null; } })
      .catch(() => { msgSeenSent = null; });  // 失败不弹窗: 下次进消息页会再试
  }
  function renderMsgBody(body, d) {
    const line = (k, label) => {
      const o = d[k] || {};
      const state = o.logged_in ? (o.unread ? "未读 " + o.unread : "没有未读") : "未登录";
      return '<div class="srcRow"><b>' + label + '</b><span class="lbl">' + state + "</span>" +
        (o.url ? '<button class="alt" data-url="' + esc(o.url) + '">打开</button>' : "") + "</div>";
    };
    body.innerHTML = '<p class="tip">各平台消息状态（点「打开」去对应平台处理）。</p>' +
      line("bili", "B站") + line("tieba", "贴吧") + line("xhh", "小黑盒");
    body.querySelectorAll("button[data-url]").forEach((b) => (b.onclick = () => openExternal(b.dataset.url, "消息")));
  }
  async function renderMsgPane() {
    const body = $("#msgBody");
    if (!body) return;
    if (msgCache) renderMsgBody(body, msgCache);      // 秒开
    else body.innerHTML = '<div class="lbl">读取中…</div>';
    try {
      const d = await api("/api/messages");            // 后台刷新，不阻塞显示
      msgCache = d;
      if (S.view === "msg") renderMsgBody(body, d);
    } catch (e) {
      if (!msgCache) body.innerHTML = '<div class="lbl">读取失败：' + esc(String(e)) + "</div>";
    }
  }
  // 左下角头像 → 设置里的「平台账号」（个人与设置合并，不再各有一套）
  $("#btnMe").onclick = () => { setView("settings"); showSec("sources"); };
  async function loadMessages() {
    try {
      const d = await api("/api/messages");
      msgCache = d;                 // 缓存给消息页秒开（未读数角标也用它）
      paintMsgBadge(d);             // 只画"快照之后新增的"未读
      // 消息页正开着 → 用户就看着这一页, 顺手把新到的未读也记成已看(角标保持干净)
      if (S.view === "msg") markMessagesRead();
    } catch (e) {}
  }

  /* ================= 封面悬停预览（停一下就地静音试播）================= */
  // 契约没变：GET /api/preview?bvid= 直接给代理路径 /api/video-proxy?...&cid=...，
  // 前端塞进一个 <video> 就行（cid 由后端缓存 1 小时，不用自己拼）。
  // 只做「就地播放」：不放大、不浮层、不改变布局。上一版被删掉的是 2× 放大预览浮层
  // （用户当时明确不要），这次要回来的是「封面动起来」这件事本身。
  const pvCache = new Map();               // bvid -> src | null（取不到也记住，别反复问）
  let pvTimer = null, pvVideo = null, pvToken = 0;
  const noHover = () => window.matchMedia("(hover:none)").matches;
  function stopPreview() {
    clearTimeout(pvTimer);
    pvTimer = null;
    pvToken++;                             // 作废在途的 /api/preview 回调
    if (pvVideo) {
      try { pvVideo.pause(); } catch (e) {}
      if (pvVideo.parentNode) pvVideo.parentNode.removeChild(pvVideo);
    }
    pvVideo = null;
  }
  function startPreview(thumb) {
    if (noHover() || !thumb) return;
    const card = thumb.closest(".card");
    const bvid = card && card.dataset.bvid;
    if (!bvid || !thumb.isConnected) return;          // 只有 B站 有预览流
    const token = ++pvToken;
    pvTimer = null;
    const mount = (src) => {
      if (!src || token !== pvToken || !thumb.isConnected) return;
      const v = document.createElement("video");
      v.className = "pvVid";
      v.muted = true; v.loop = true; v.playsInline = true; v.preload = "auto";
      v.setAttribute("aria-hidden", "true");
      // 能出画面了才淡入，否则会先闪一块黑
      v.addEventListener("canplay", () => {
        if (token !== pvToken) return;
        v.classList.add("on");
        v.play().catch(function () {});
      });
      v.addEventListener("error", stopPreview);
      v.src = src;
      thumb.appendChild(v);
      pvVideo = v;
    };
    const cached = pvCache.get(bvid);
    if (cached !== undefined) { mount(cached); return; }
    api("/api/preview?bvid=" + encodeURIComponent(bvid))
      .then((d) => { const src = d && d.ok ? d.src : null; pvCache.set(bvid, src); mount(src); })
      .catch(() => { pvCache.set(bvid, null); });
  }
  // 悬停 220ms 才播：鼠标扫过一排卡片时不会每张都发一次请求（上一版每开页面打上百次的教训）
  $("#list").addEventListener("mouseover", (e) => {
    const t = e.target.closest(".thumb");
    if (!t || noHover()) return;
    if (e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest(".thumb") === t) return;
    clearTimeout(pvTimer);
    pvTimer = setTimeout(() => startPreview(t), 220);
  });
  $("#list").addEventListener("mouseout", (e) => {
    const t = e.target.closest(".thumb");
    if (!t) return;
    if (e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest(".thumb") === t) return;
    stopPreview();
  });
  window.addEventListener("scroll", stopPreview, true);   // 一滚动就收，预览别跟着卡片飘
  window.addEventListener("resize", stopPreview);

  /* ================= AI 聊天 ================= */
  // 对话列表：切换 / 重命名 / 删除（旧版有，新版补上）
  async function loadConvs() {
    try {
      const d = await api("/api/conv");
      if (d.cur) S.cid = d.cur;
      const cur = (d.convs || []).find((c) => c.id === d.cur);
      $("#convTitle").textContent = cur && cur.title ? cur.title : "AI 聊天";
      $("#convList").innerHTML = (d.convs || []).map((c) =>
        '<div class="convItem ' + (c.id === d.cur ? "on" : "") + '" data-id="' + c.id + '">' +
          '<span class="ct">' + esc(c.title || "新对话") + "</span>" +
          '<b data-rn="' + c.id + '" title="重命名">' + ic("sliders", "xs") + "</b>" +
          '<b data-del="' + c.id + '" title="删除">' + ic("x", "xs") + "</b></div>").join("")
        || '<div class="convItem">还没有对话</div>';
    } catch (e) {}
  }
  $("#convBtn").onclick = (e) => {
    e.stopPropagation();
    const el = $("#convList");
    el.classList.toggle("show");
    if (el.classList.contains("show")) loadConvs();
  };
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#railRight .sidehead") && !e.target.closest("#convList")) $("#convList").classList.remove("show");
  });
  $("#convList").addEventListener("click", async (e) => {
    const rn = e.target.closest("[data-rn]");
    const del = e.target.closest("[data-del]");
    if (rn) {
      const id = Number(rn.dataset.rn);
      const cur = (await api("/api/conv")).convs.find((c) => c.id === id);
      const name = prompt("重命名这个对话", (cur && cur.title) || "");
      if (name == null) return;
      if (await save("/api/conv/rename", { id: id, title: name.trim() }, "重命名")) loadConvs();
      return;
    }
    if (del) {
      if (!confirm("删除这个对话及其消息？不可恢复。")) return;
      if (!(await save("/api/conv/delete", { id: Number(del.dataset.del) }, "删除对话"))) return;
      await loadConvs(); await loadChatHistory();
      return;
    }
    const item = e.target.closest(".convItem[data-id]");
    if (!item) return;
    if (!(await save("/api/conv/select", { id: Number(item.dataset.id) }, "切换对话"))) return;
    $("#convList").classList.remove("show");
    await loadConvs(); await loadChatHistory();
  });
  function scrollMsgs(force) {
    const m = $("#msgs");
    if (!m) return;
    if (force || m.scrollHeight - m.scrollTop - m.clientHeight < 90) m.scrollTop = m.scrollHeight;
  }
  /* 轻量 Markdown: 先转义 HTML 再识别结构, 只放行 http(s) 链接。
     模型给的标题/列表/表格/代码块不渲染的话, 聊天里全是星号和竖线。 */
  function mdToHtml(src) {
    const e2 = (s) => String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const codes = [];
    let s = String(src || "").replace(/\r\n?/g, "\n");
    if ((s.match(/^```/gm) || []).length % 2 === 1) s += "\n```";   // 流式未写完的围栏先补上
    s = s.replace(/```([^\n`]*)\n([\s\S]*?)```/g, (m, lang, code) => {
      codes.push('<pre class="mdCode"><code>' + e2(code.replace(/\n$/, "")) + "</code></pre>");
      return "\u0000C" + (codes.length - 1) + "\u0000";
    });
    const il = (t) => {
      t = e2(t);
      t = t.replace(/`([^`\n]+)`/g, "<code>$1</code>");
      t = t.replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>");
      t = t.replace(/__([^_\n]+)__/g, "<b>$1</b>");
      t = t.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<i>$2</i>");
      t = t.replace(/~~([^~\n]+)~~/g, "<del>$1</del>");
      t = t.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g,
        '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
      return t;
    };
    const lines = s.split("\n"), out = [];
    let list = null, para = [];
    const flush = () => { if (para.length) { out.push("<p>" + para.map(il).join("<br>") + "</p>"); para = []; } };
    const closeList = () => { if (list) { out.push("</" + list + ">"); list = null; } };
    const cells = (row) => row.replace(/^\s*\|/, "").replace(/\|\s*$/, "")
      .split("|").map((c) => c.trim());
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i], tr = ln.trim();
      if (/^\u0000C\d+\u0000$/.test(tr)) { flush(); closeList(); out.push(tr); continue; }
      if (!tr) { flush(); closeList(); continue; }
      const h = ln.match(/^(#{1,6})\s+(.*)$/);
      if (h) { flush(); closeList();
        out.push("<h" + h[1].length + ">" + il(h[2]) + "</h" + h[1].length + ">"); continue; }
      if (/^\s*(---+|\*\*\*+|___+)\s*$/.test(ln)) { flush(); closeList(); out.push("<hr>"); continue; }
      if (/^\s*>/.test(ln)) { flush(); closeList();
        out.push("<blockquote>" + il(ln.replace(/^\s*>\s?/, "")) + "</blockquote>"); continue; }
      if (ln.indexOf("|") >= 0 && lines[i + 1] &&
          /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1])) {
        flush(); closeList();
        const head = cells(ln); i++;
        let tb = "<table><thead><tr>" + head.map((c) => "<th>" + il(c) + "</th>").join("") +
          "</tr></thead><tbody>";
        while (i + 1 < lines.length && lines[i + 1].indexOf("|") >= 0 && lines[i + 1].trim()) {
          i++;
          tb += "<tr>" + cells(lines[i]).map((c) => "<td>" + il(c) + "</td>").join("") + "</tr>";
        }
        out.push(tb + "</tbody></table>"); continue;
      }
      const ul = ln.match(/^\s*[-*+]\s+(.*)$/), ol = ln.match(/^\s*\d+[.)]\s+(.*)$/);
      if (ul || ol) {
        flush();
        const want = ul ? "ul" : "ol";
        if (list !== want) { closeList(); list = want; out.push("<" + want + ">"); }
        out.push("<li>" + il((ul || ol)[1]) + "</li>"); continue;
      }
      closeList(); para.push(ln);
    }
    flush(); closeList();
    return out.join("").replace(/\u0000C(\d+)\u0000/g, (m, n) => codes[+n] || "");
  }

  /* 思维链: 思考时展开流动, 正文开始时自动收起(DeepSeek 网页式), 点标题可再看。 */
  function addThinkBox(aiEl) {
    const box = document.createElement("div");
    box.className = "thinkBox show";
    box.innerHTML = '<button type="button" class="thinkHead">' +
      '<span class="thinkDot"></span><span class="thinkTitle">正在深度思考…</span>' +
      '<svg class="ic thinkChev"><use href="#i-chevron-right"/></svg></button>' +
      '<div class="thinkBody"></div>';
    aiEl.insertBefore(box, aiEl.firstChild);
    box.querySelector(".thinkHead").onclick = () => box.classList.toggle("open");
    return {
      _t: "", _last: 0, _done: false, _start: performance.now(),
      box, body: box.querySelector(".thinkBody"), title: box.querySelector(".thinkTitle"),
      add(t) {
        this._t += t || "";
        const now = performance.now();
        if (now - this._last < 100) return;
        this._last = now;
        this.body.textContent = this._t;
        this.body.scrollTop = this.body.scrollHeight;
        scrollMsgs();
      },
      finish() {
        if (this._done) return;
        this._done = true;
        this.body.textContent = this._t;
        const secs = Math.max(1, Math.round((performance.now() - this._start) / 1000));
        this.title.textContent = "已深度思考（" + secs + " 秒）";
        box.classList.remove("show", "open");
      },
    };
  }

  function addMsg(who, text, chips, raw) {
    const d = document.createElement("div");
    d.className = "msg " + (who === "me" ? "me" : "ai");
    const t = document.createElement("div");
    t.className = "msg-text";
    if (who === "me" || raw) t.textContent = text == null ? "" : String(text);
    else { t.classList.add("md"); t.innerHTML = mdToHtml(text); }
    d.appendChild(t);
    if (chips && chips.length) d.appendChild(chipsRow(chips));
    $("#msgs").appendChild(d);
    scrollMsgs(true);
    return d;
  }
  // 智能体这次真正做过的操作(可折叠成一行小标签), 让人一眼看到"它确实动了手"
  function actsRow(acts) {
    const row = document.createElement("div");
    row.className = "acts-row";
    acts.forEach((a) => {
      const sp = document.createElement("span");
      sp.className = "actTag" + (a.ok === false ? " bad" : "");
      sp.textContent = (a.ok === false ? "✕ " : "✓ ") + (a.label || "");
      if (a.tool) sp.title = a.tool;
      row.appendChild(sp);
    });
    return row;
  }
  // 后端每条回复都会带一组快捷指令（chips），旧版就渲染在气泡下方；点了等于把 cmd 当新消息发出去
  function chipsRow(chips) {
    const row = document.createElement("div");
    row.className = "chips-row";
    chips.forEach((c) => {
      const b = document.createElement("button");
      b.textContent = c.label || c.cmd || "";
      if (c.cmd) b.title = c.cmd;
      b.onclick = () => sendChatStream(c.cmd || c.label || "", c.payload);
      row.appendChild(b);
    });
    return row;
  }
  // 打开页面/切会话时把服务端已有的对话读回来（原来从不 GET /api/chat，刷新后右侧永远空白）
  async function loadChatHistory() {
    try {
      const d = await api("/api/chat");
      if (d.cid) S.cid = d.cid;
      const box = $("#msgs");
      box.innerHTML = "";
      const msgs = d.messages || [];
      if (!msgs.length) box.innerHTML = chatWelcomeHTML();
      // 没有历史 + 没配 AI：别退回一句发不出话的引导语。
      // （loadStatus 与这里谁先跑不确定，两边都要兜住）
      if (S.aiOn === false) paintChatHint(true);
      else msgs.forEach((m) => addMsg(m.role === "user" ? "me" : "ai", m.content));
      loadChatCtx();
    } catch (e) {}
  }
  async function loadChatCtx() {
    try {
      const d = await api("/api/conv");
      const c = d.ctx || {};
      S.ctx = c.key ? { key: c.key, title: c.title } : null;
      $("#ctxBar").classList.toggle("show", !!S.ctx);
      if (S.ctx) $("#ctxTitle").textContent = "正在针对：《" + S.ctx.title + "》";
    } catch (e) {}
  }
  let chatCtrl = null;    // 流式请求的 AbortController（停止生成用）
  /* ================= 聊天里直接改设置 =================
     用户: "告诉 AI 想改什么设置, 它就帮忙改" —— 所以这句指令必须当场生效, 不能只是
     回答"你去设置页改 xxx"。这里用本地规则解析, 不走模型: 不用等一次往返, 没有 AI 额度
     也照样能用; 解析不出来就返回 null, 交回原来的聊天流程(命令引擎/模型)。
     只管"设置", 不碰抓取逻辑与数据结构; 每改一项都回执, 再说一次就能改回来。 */
  const NL_COLORS = [[/粉/, "#fb7299"], [/蓝绿|青/, "#22c3c3"], [/蓝/, "#4a9eff"], [/绿/, "#67c23a"],
                     [/紫/, "#a06bff"], [/橙/, "#ff9f43"], [/灰/, "#8a94a6"], [/黄/, "#e8c341"]];
  const NL_PLAT = { "B站直播": "B站直播", "直播": "B站直播", "B站": "B站", "贴吧": "贴吧", "小黑盒": "小黑盒" };
  async function nlApplySettings(raw) {
    const t = String(raw || "").replace(/\s+/g, "");
    if (!t) return null;
    const done = [];
    const setPref = (k, v, label) => {
      if (String(prefs[k]) === String(v)) { done.push(label + "（本来就是这样）"); return; }
      prefs[k] = v; done.push(label);
    };
    // 主题 / 布局 / 封面 / 字号 / 推荐理由 —— 都只是界面偏好, 存 localStorage
    if (/白天|日间|浅色/.test(t)) setPref("theme", "light", "界面模式 → 白天");
    else if (/黑夜|夜间|深色|暗色/.test(t)) setPref("theme", "dark", "界面模式 → 黑夜");
    if (/紧凑/.test(t)) setPref("layout", "compact", "信息流 → 紧凑模式");
    else if (/大图|画廊/.test(t)) setPref("layout", "big", "信息流 → 大图模式");
    else if (/双栏|两栏|两列/.test(t)) setPref("layout", "dual", "信息流 → 双栏");
    else if (/单栏|一栏|单列/.test(t)) setPref("layout", "single", "信息流 → 单栏");
    if (/封面/.test(t)) {
      if (/特大/.test(t)) setPref("cover", "xl", "封面大小 → 特大");
      else if (/大/.test(t)) setPref("cover", "l", "封面大小 → 大");
      else if (/中/.test(t)) setPref("cover", "m", "封面大小 → 中");
      else if (/小/.test(t)) setPref("cover", "s", "封面大小 → 小");
    }
    if (/字号|字体/.test(t)) {
      if (/大/.test(t)) setPref("font", "large", "字体 → 大");
      else if (/小/.test(t)) setPref("font", "small", "字体 → 小");
      else if (/中/.test(t)) setPref("font", "medium", "字体 → 中");
    }
    if (/推荐理由/.test(t)) {
      if (/显示|打开|开|要/.test(t)) setPref("reason", "show", "推荐理由 → 显示");
      else if (/隐藏|关|不要|别/.test(t)) setPref("reason", "hide", "推荐理由 → 隐藏");
    }
    if (/来源/.test(t) && /强调色|统一/.test(t)) {
      const off = /关闭|关掉|不要|不用|取消|否/.test(t);
      setPref("srcacc", off ? "0" : "1", "来源标识 → " + (off ? "各用品牌色" : "跟随强调色"));
    }
    if (/强调色|主色|主题色/.test(t)) {
      const hit = NL_COLORS.find((c) => c[0].test(t));
      if (hit) setPref("accent", hit[1], "强调色 → " + hit[1]);
    }
    // 平台占比: "B站直播占比 25%" / "贴吧 10%"
    let weightSaved = false;
    const wm = t.match(/(B站直播|B站|贴吧|小黑盒|直播)[^0-9%]{0,6}(\d{1,3})%/);
    if (wm && PLAT_KEY[NL_PLAT[wm[1]]]) {
      const name = NL_PLAT[wm[1]];
      const v = snapShare(Math.max(0, Math.min(100, parseInt(wm[2], 10))));
      if (platWs[name] !== v) {
        platWs[name] = v;
        renderPlatWeights(); renderRailShares();
        done.push(name + " 占比 → " + v + "%");
        weightSaved = true;
      }
    }
    // 直播筛选: "直播只看关注" / "观众少于 1000 不显示"
    let liveSaved = false;
    if (/直播/.test(t) || /观众|人气/.test(t)) {
      const minEl = $("#mLiveMin"), folEl = $("#mLiveFollowOnly");
      let mn = minEl ? (parseInt(minEl.value, 10) || 0) : 0;
      let fol = !!(folEl && folEl.checked);
      const vm = t.match(/(?:观众|人气)[^0-9]{0,6}(\d{1,6})/);
      if (vm) mn = parseInt(vm[1], 10) || 0;
      if (/只看关注|只要关注|仅关注/.test(t) && !/取消|不要|不用|别/.test(t)) fol = true;
      else if (/不限|全部直播|所有直播/.test(t) || (/关注/.test(t) && /取消|不要|不用|别|关掉/.test(t))) fol = false;
      if (vm || fol !== (!!(folEl && folEl.checked))) {
        const r = await save("/api/live/settings", { min_viewers: mn, only_followed: !!fol }, "保存直播筛选");
        if (r) {
          if (minEl) minEl.value = String(mn);
          if (folEl) folEl.checked = fol;
          done.push("直播筛选 → " + (mn > 0 ? "人气 ≥ " + mn : "不限人数") + (fol ? " │ 只看关注" : ""));
          liveSaved = true;
        }
      }
    }
    if (!done.length) return null;
    savePrefs(); applyPrefs();
    if (weightSaved) {
      const body = {};
      Object.keys(platWs).forEach((n) => { if (PLAT_KEY[n]) body[PLAT_KEY[n]] = String(platWs[n]); });
      if (await save("/api/tieba", body, "保存平台比例")) restartFeed();
      else { done.push("（占比保存失败, 已按服务器上的值还原）"); loadTiebaSettings(); }
    }
    if (liveSaved) restartFeed();
    return { reply: "已改好：" + done.join("；") + "。想改回来直接说一声就行。" };
  }

  // ===== 模型先想再改（v0.3.1.62）=====
  // 上一版纯本地正则: "比例调高一点""别用大图了"这类说法匹配不上或者匹错。
  // 现在先请模型理解成结构化改动(带思考强度), 模型不可用/没读懂再退回本地规则。
  const PLAN_LBL = {
    theme: { dark: "界面模式 → 黑夜", light: "界面模式 → 白天" },
    layout: { single: "信息流 → 单栏", dual: "信息流 → 双栏", compact: "信息流 → 紧凑模式", big: "信息流 → 大图模式" },
    cover: { s: "封面大小 → 小", m: "封面大小 → 中", l: "封面大小 → 大", xl: "封面大小 → 特大" },
    font: { small: "字体 → 小", medium: "字体 → 中", large: "字体 → 大" },
    reason: { hide: "推荐理由 → 隐藏", show: "推荐理由 → 显示" },
    srcacc: { "0": "来源标识 → 各用品牌色", "1": "来源标识 → 跟随强调色" },
  };
  async function applyPlan(actions) {
    const done = [];
    let prefSaved = false, weightSaved = false, liveSaved = false;
    let liveMn = null, liveFol = null;
    const wKey = { bili_weight: "B站", tb_weight: "贴吧", xhh_weight: "小黑盒", live_weight: "B站直播" };
    for (const a of actions || []) {
      const k = String(a.k || ""), v = String(a.v);
      if (PLAN_LBL[k] && PLAN_LBL[k][v]) {
        if (String(prefs[k]) === v) { done.push(PLAN_LBL[k][v] + "（本来就是这样）"); continue; }
        prefs[k] = v; prefSaved = true; done.push(PLAN_LBL[k][v]);
      } else if (k === "accent" && /^#[0-9a-f]{6}$/i.test(v)) {
        if (String(prefs.accent).toLowerCase() === v.toLowerCase()) { done.push("强调色 → " + v + "（本来就是这样）"); continue; }
        prefs.accent = v; prefSaved = true; done.push("强调色 → " + v);
      } else if (k === "mode") {
        const sel = $("#modeSel2");
        if (sel) sel.value = v;
        const r = await save("/api/settings", { mode: v }, "保存过滤档位");
        if (r) done.push("过滤档位 → " + v);
      } else if (wKey[k]) {
        const n = snapShare(Math.max(0, Math.min(100, parseInt(v, 10) || 0)));
        platWs[wKey[k]] = n; weightSaved = true;
        done.push(wKey[k] + " 占比 → " + n + "%");
      } else if (k === "live_min_viewers") {
        liveMn = Math.max(0, parseInt(v, 10) || 0); liveSaved = true;
      } else if (k === "live_only_followed") {
        liveFol = !!parseInt(v, 10); liveSaved = true;
      }
    }
    if (prefSaved) { savePrefs(); applyPrefs(); }
    if (weightSaved) { renderPlatWeights(); renderRailShares(); }
    if (weightSaved) {
      const body = {};
      Object.keys(platWs).forEach((n) => { if (PLAT_KEY[n]) body[PLAT_KEY[n]] = String(platWs[n]); });
      if (await save("/api/tieba", body, "保存平台比例")) restartFeed();
      else done.push("（占比没存上, 已按服务器上的值还原）");
    }
    if (liveSaved) {
      const mnEl = $("#mLiveMin"), folEl = $("#mLiveFollowOnly");
      const mn = liveMn == null ? (parseInt(mnEl && mnEl.value, 10) || 0) : liveMn;
      const fol = liveFol == null ? !!(folEl && folEl.checked) : liveFol;
      const r = await save("/api/live/settings", { min_viewers: mn, only_followed: !!fol }, "保存直播筛选");
      if (r) {
        if (mnEl) mnEl.value = String(mn);
        if (folEl) folEl.checked = !!fol;
        done.push("直播筛选 → " + (mn > 0 ? "人气 ≥ " + mn : "不限人数") + (fol ? " │ 只看关注" : ""));
        restartFeed();
      }
    }
    return done;
  }
  // 普通聊天别为了识别"改设置"白等一轮模型：只有命中设置名词/相对调整说法才走 plan，
  // 长句多半是在问问题，也直接进流式回答（原来每句话都要多等 1~3 秒）。
  const SETTING_HINT = /(设置|主题|黑夜|夜间|深色|暗色|白天|日间|浅色|布局|单栏|双栏|两栏|两列|单列|紧凑|大图|画廊|封面|字号|字体|推荐理由|来源标识|强调色|主色|主题色|配色|占比|百分比|%|换回去|改回来|恢复原样|退回去|调大|调小|变大|变小|大一点|小一点|高一点|低一点|暗一点|亮一点)|(?:直播|关注|人气|观众|占比)[^，。]{0,8}(?:直播|关注|人气|观众|占比|筛选|门槛)/;
  function looksLikeSetting(t) {
    const s = String(t || "").trim();
    return s.length <= 80 && SETTING_HINT.test(s);
  }

  // 流式输出：思维链单独折叠、正文按 Markdown 增量渲染、可停止。
  async function sendChatStream(text, payload) {
    const t = (text == null ? $("#chatInput").value : text).trim();
    if (!t) return;
    if (text == null) $("#chatInput").value = "";
    // v0.4.41: AI 开启时不再本地预判"改设置" —— 整句话连界面状态一起交给智能体,
    // 由它读状态、调工具、自己总结; 只有 AI 关闭时才用本机规则兜底。
    if (!payload && !S.aiOn) {
      const act = looksLikeSetting(t) ? await nlApplySettings(t) : null;
      if (act) {
        addMsg("me", t);
        addMsg("ai", act.reply);
        try {
          const r = await api("/api/chat/note", { method: "POST", body: JSON.stringify({ cid: S.cid, me: t, ai: act.reply }) });
          if (r && r.cid) S.cid = r.cid;
        } catch (e) {}
        $("#msgs").scrollTop = $("#msgs").scrollHeight;
        loadConvs();
        return;
      }
    }
    addMsg("me", t);
    const aiEl = addMsg("ai", "");
    const tEl = aiEl.querySelector(".msg-text");
    tEl.innerHTML = '<span class="typing"><i></i><i></i><i></i></span>';
    let chips = [], trigger = null, browser = null, cid = S.cid,
        ctx = undefined, replied = "", think = null, gotContent = false, lastPaint = 0,
        acts = [], uiActs = [], feedQuery, feedReload = false, phaseEl = null;
    $("#chatStop").hidden = false;
    chatCtrl = new AbortController();
    const paint = (force) => { tEl.innerHTML = mdToHtml(replied); scrollMsgs(force); };
    try {
      const r = await fetch("/api/chat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: t, cid: S.cid, stream: true,
                               effort: prefs.effort || "mid",
                               // 智能体要"看见"用户现在的界面与搜索状态, 否则只能瞎猜
                               ui: { theme: prefs.theme, layout: prefs.layout,
                                     cover: prefs.cover, font: prefs.font,
                                     reason: prefs.reason, srcacc: prefs.srcacc,
                                     accent: prefs.accent, q: S.q || "",
                                     view: S.view || "" },
                               payload: payload || undefined }),
        signal: chatCtrl.signal,
      });
      if ((r.headers.get("Content-Type") || "").indexOf("application/json") >= 0) {
        const d = await r.json();                       // 未配置 AI / 总开关关闭时后端回普通 JSON
        tEl.classList.remove("md");
        tEl.textContent = d.reply || d.error || "（没有返回内容）";
        chips = d.chips || []; cid = d.cid || cid; ctx = d.ctx; trigger = d.trigger || null;
        browser = d.browser || null;
        acts = d.actions || []; uiActs = d.ui_actions || [];
        feedQuery = d.feed_query; feedReload = !!d.feed_reload;
      } else {
        const reader = r.body.getReader(), dec = new TextDecoder();
        let buf = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf("\n\n")) >= 0) {
            const raw = buf.slice(0, i); buf = buf.slice(i + 2);
            let ev = "message", data = {};
            raw.split("\n").forEach((line) => {
              if (line.indexOf("event:") === 0) ev = line.slice(6).trim();
              else if (line.indexOf("data:") === 0) { try { data = JSON.parse(line.slice(5).trim()); } catch (e) {} }
            });
            if (ev === "meta") { chips = data.chips || []; cid = data.cid || cid; if (data.ctx !== undefined) ctx = data.ctx; }
            else if (ev === "think" || ev === "reason") {
              if (!think) think = addThinkBox(aiEl);   // think: 兼容旧后端的空事件
              if (ev === "reason") think.add(data.t || "");
            }
            else if (ev === "phase") {
              // 正在调工具: 在正文上方显示一行"正在…"（正文开始后清掉）
              if (!phaseEl) {
                phaseEl = document.createElement("div");
                phaseEl.className = "agentPhase";
                aiEl.insertBefore(phaseEl, tEl);
              }
              phaseEl.textContent = data.label || "正在执行操作…";
              scrollMsgs();
            }
            else if (ev === "act") {
              acts.push(data);
              if (phaseEl) phaseEl.textContent = (data.ok === false ? "✕ " : "✓ ") + (data.label || "");
            }
            else if (ev === "delta") {
              if (!gotContent) {
                gotContent = true; if (think) think.finish();
                if (phaseEl) { phaseEl.remove(); phaseEl = null; }
              }
              replied += data.t || "";
              const now = performance.now();
              if (now - lastPaint > 90) { lastPaint = now; paint(); }
            }
            else if (ev === "done") {
              replied = data.reply || replied;
              if (think) think.finish();
              chips = data.chips || chips; trigger = data.trigger || null;
              if (data.ctx !== undefined) ctx = data.ctx;
              if (data.browser) browser = data.browser;
              if (data.actions) acts = data.actions;
              if (data.cid) cid = data.cid;      // 智能体可能开了新对话
              uiActs = data.ui_actions || uiActs;
              if (data.feed_query !== undefined) feedQuery = data.feed_query;
              feedReload = !!data.feed_reload || feedReload;
            }
          }
        }
        if (think) think.finish();
        if (replied) paint();
        else if (!tEl.textContent || tEl.querySelector(".typing")) tEl.textContent = "（没有返回内容）";
      }
    } catch (e) {
      if (e && e.name === "AbortError") {
        if (replied) { paint(); tEl.insertAdjacentHTML("beforeend", '<span class="msgHint">（已停止生成）</span>'); }
        else tEl.textContent = "（已停止生成）";
      } else {
        tEl.classList.remove("md");
        tEl.textContent = "发送失败：" + e;
        toast("AI 请求失败：" + e, true);
      }
    }
    $("#chatStop").hidden = true; chatCtrl = null;
    if (cid) S.cid = cid;
    if (ctx !== undefined) {
      S.ctx = ctx && ctx.key ? ctx : null;
      $("#ctxBar").classList.toggle("show", !!S.ctx);
      if (S.ctx) $("#ctxTitle").textContent = "正在针对：《" + S.ctx.title + "》";
    }
    if (phaseEl) { phaseEl.remove(); phaseEl = null; }
    if (acts && acts.length) aiEl.appendChild(actsRow(acts));
    if (chips && chips.length) aiEl.appendChild(chipsRow(chips));
    // 智能体在服务端已改完设置; 这里的界面动作(主题/布局/封面/字号/强调色)要由前端落地
    if (uiActs && uiActs.length) {
      try { await applyPlan(uiActs); } catch (e) {}
    }
    let feedTouched = false;
    if (feedQuery !== undefined) {
      feedTouched = true;
      if (feedQuery) {
        if (S.view !== "feed") setView("feed");
        $("#searchInput").value = feedQuery;
        S.q = feedQuery; S.emptyMsg = "";
        saveState();
        $$(".nav[data-nav]").forEach((b) => b.classList.toggle("on", b.dataset.nav === "feed"));
        restartFeed();
      } else if (S.q) {
        exitSearch();
      }
    }
    if (feedReload && !feedTouched) { feedTouched = true; restartFeed(); }
    if (browser && browser.url) openBrowserTab(browser.url, browser.title || "");
    scrollMsgs(true);
    loadConvs();                                   // 首句会自动命名，列表要跟着更新
    if (trigger === "settings") {
      loadSettings(); loadMachine(); loadStatus();
      if (!feedTouched) loadFeed(false);
    }
    else if (trigger === "random") { if (!feedTouched) loadFeed(false); }
    else if (trigger === "conv") { loadConvs(); loadChatHistory(); }
  }
  $("#chatSend").onclick = () => sendChatStream();
  // 思考强度档位（常驻输入框左边）：同时管聊天作答和"聊天里改设置"的思考量
  (function initEffort() {
    const sel = $("#chatEffort");
    if (!sel) return;
    prefs.effort = prefs.effort || "mid";
    sel.value = prefs.effort;
    sel.onchange = () => { prefs.effort = sel.value; savePrefs(); };
  })();
  $("#chatStop").onclick = () => { if (chatCtrl) { try { chatCtrl.abort(); } catch (e) {} } };
  $("#chatInput").addEventListener("keydown", (e) => { if (e.key === "Enter") sendChatStream(); });
  $("#ctxClear").onclick = () => {
    S.ctx = null; $("#ctxBar").classList.remove("show");
    save("/api/chat/ctx", { cid: S.cid, key: "", title: "" }, "清除上下文");   // 服务端也要清，否则 AI 还在聊上一条
  };
  $("#newConv").onclick = async () => {
    try {
      const r = await save("/api/conv", {}, "新建对话");
      if (!r) return;
      // 后端 /api/conv 返回的是 {id}（不是 cid）—— 原来读 r.cid 会拿不到，继续用旧会话
      S.cid = r.id || null;
    } catch (e) { toast("新建对话失败：" + e, true); return; }
    $("#msgs").innerHTML = chatWelcomeHTML();
    $("#ctxBar").classList.remove("show"); S.ctx = null;
    loadConvs();
  };
  $("#clearChat").onclick = async () => {
    // 真清空：后端也删（原来只清 DOM，刷新回来还在，AI 也还带着旧上下文）
    if (!(await save("/api/chat/clear", { cid: S.cid }, "清空对话"))) return;
    $("#msgs").innerHTML = chatWelcomeHTML();
  };

  /* ================= 分栏拖动 / 开关 ================= */
  // ★ 拖动期间**一次都不改真实宽度**。
  // 之前(哪怕加了 rAF 合帧)每帧仍然在改 --leftW/--rightW → #shell 的 grid 列宽跟着变 →
  // 中间栏几百张卡片重新折行、封面图重绘, 有 canvas/视频时还要按新尺寸重画一遍,
  // 一次拖动就是几十次全量重排。体感就是"拖一下卡一下"。
  // 现在拖动只移动一条 fixed 定位的预览线: transform 走合成层, 不触发布局也不触发重绘;
  // 松手才把宽度一次性落地, 并且只跑一次 applyPrefs()。
  let splitGhost = null;
  // ★ 预览线必须挂在 <html> 上，不能挂 <body>。
  //   因为「字体大小」是靠 document.body.style.zoom 做的（见 applyPrefs），
  //   挂在 body 里的任何定位值都会被 zoom 再乘一次：getBoundingClientRect() 拿到的
  //   rect0.left 已经是缩放后的可视坐标，写进被 zoom 的子树里就变成 X × z 了 ——
  //   字体「中」(1.15)/「大」(1.3) 时这条线会一路飘到右栏里面去，越靠右错得越多。
  //   挂到 html 下就不在 zoom 子树里，1px 就是 1 个可视像素，宽度也不会被放大。
  function splitGhostEl() {
    if (splitGhost && splitGhost.isConnected) return splitGhost;
    splitGhost = document.createElement("div");
    splitGhost.id = "splitGhost";
    document.documentElement.appendChild(splitGhost);
    return splitGhost;
  }
  // 当前界面缩放倍数（和 applyPrefs 写进 --ui-zoom 的是同一个值，没写过就是 1）
  function uiZoom() {
    const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--ui-zoom"));
    return v > 0 ? v : 1;
  }
  document.addEventListener("pointerdown", (e) => {
    const sp = e.target.closest(".splitter");
    if (!sp) return;
    e.preventDefault();
    const which = sp.dataset.split;
    const x0 = e.clientX;
    const rect0 = sp.getBoundingClientRect();
    // z = 界面缩放。clientX / getBoundingClientRect 是「可视像素」，
    // 而 prefs.leftW / --leftW 是 body 内部（缩放前）的本地像素，两者差一个 z，必须换算。
    const z = uiZoom();
    const w0 = which === "left" ? (prefs.le ? 0 : prefs.leftW) : (prefs.re ? 0 : prefs.rightW);
    // ★ 右栏在屏幕右侧，它的「变宽」方向和鼠标位移是**相反**的：
    //   往左拖(dx<0) → 右栏变宽；往右拖(dx>0) → 右栏变窄。
    const sign = which === "left" ? 1 : -1;
    const LO = 170, HI = which === "left" ? 430 : 460;
    let target = w0;          // 松手后会生效的宽度; 拖动中只用来算线位置
    let collapse = false;     // 拖到很窄 → 松手折叠
    const g = splitGhostEl();
    g.classList.add("on");
    g.classList.toggle("collapsing", false);
    g.style.transform = "translate3d(" + Math.round(rect0.left) + "px,0,0)";
    document.body.classList.add("splitting");
    const move = (ev) => {
      // 鼠标位移是可视像素 → 除以 z 换算成本地宽度，否则字体调大后栏宽会按 1/z 比例跟不上手
      const raw = w0 + sign * ((ev.clientX - x0) / z);
      collapse = raw < 90;
      target = collapse ? 0 : Math.max(LO, Math.min(HI, raw));
      // 线的位置 = 分隔条初始位置 + (目标宽度 - 初始宽度) * 方向 * z
      // (target-w0 是本地像素，线的坐标系是可视像素，所以再乘回 z；被 clamp 住不会飘出屏幕)
      g.style.transform = "translate3d(" + Math.round(rect0.left + (target - w0) * sign * z) + "px,0,0)";
      g.classList.toggle("collapsing", collapse);
    };
    const up = () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      document.body.classList.remove("splitting");
      g.classList.remove("on", "collapsing");
      if (which === "left") { prefs.le = collapse; if (!collapse) prefs.leftW = target; }
      else { prefs.re = collapse; if (!collapse) prefs.rightW = target; }
      applyPrefs();     // 收尾: 唯一一次真正改宽度, 并补齐底色变量/色卡/列数/按钮文案
      savePrefs();
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
  });
  $("#toggleLeft").onclick = () => {
    if (narrow()) { document.body.classList.toggle("drawer"); syncRailToggleLabel(); return; }
    if (readerUI()) { setRailOpen(!prefs.railOpen); return; }
    prefs.le = !prefs.le; savePrefs(); applyPrefs();
  };
  $("#toggleRight").onclick = () => {
    if (readerUI()) { toggleAi(); return; }
    prefs.re = !prefs.re; savePrefs(); applyPrefs();
  };

  /* 手机端底部导航 */
  $$("#tabbar button").forEach((b) => (b.onclick = () => {
    const v = b.dataset.v;
    if (v === "chat") { document.body.classList.toggle("chatOpen"); syncTabs(); return; }
    document.body.classList.remove("chatOpen");
    if (v === "feed") { if (S.view !== "feed") setView("feed"); else if (S.q) exitSearch(); }
    if (v === "live" && S.view !== "live") setView("live");
    if (v === "panel" && S.view !== "history") setView("history");
    if (v === "settings") { setView("settings"); document.body.classList.add("drawer"); }
    syncTabs();
  }));

  /* ================= 阅读优先（v0.4.59）=================
     设计决定见 web/reader.css 头部注释。这里只做交互：
       - 左侧图标轨 / 浮层侧栏 / 右侧 AI 抽屉 / 专注模式
       - 阅读面板（点卡片就地读，不直接跳外链）：正文、封面、作者、评论摘要、进度、下一篇
       - 信息流刊头（日期 / 大标题 / 收录统计）+ 头条卡
       - 键盘流：j/k o s x / g Esc f ?；可撤销的「不感兴趣 / 屏蔽作者」
       - 已读、阅读进度、稍后读队列
     全部只在 prefs.ui !== "classic" 时生效；经典三栏的原有路径原样保留。 */
  var _lastUi = null;
  const ITEMS = new Map();          // key -> 条目对象（阅读面板 / 简报点开需要完整字段）
  const ITEMS_MAX = 2500;
  function rememberItem(it) {
    if (!it || !it.key) return it;
    if (ITEMS.has(it.key)) ITEMS.delete(it.key);
    ITEMS.set(it.key, it);
    if (ITEMS.size > ITEMS_MAX) ITEMS.delete(ITEMS.keys().next().value);
    return it;
  }
  function rememberItems(list) { (list || []).forEach(rememberItem); }
  function hueOf(s) {
    let h = 0;
    s = String(s || "");
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return h % 360;
  }
  const PLAT_CLS = (p) => (p === "贴吧" ? "tb" : p === "小黑盒" ? "xhh" : (p === "B站直播" || p === "直播") ? "live" : "bili");
  function itemOf(card) {
    const k = card && card.dataset ? card.dataset.key : "";
    let it = k ? ITEMS.get(k) : null;
    if (!it && card) {
      const t = card.querySelector("h3 .t");
      it = { key: k, title: t ? t.textContent : "", author: card.dataset.author || "",
             platform: card.dataset.plat || "B站", url: card.dataset.url || "",
             desc: (card.querySelector(".desc") || {}).textContent || "",
             cover: (function (im) { return im ? (im.getAttribute("src") || im.getAttribute("data-src") || "") : ""; })(card.querySelector(".thumb img")) };
    }
    return it || null;
  }
  function cardByKey(key) {
    if (!key) return null;
    const cards = $$("#list .card");
    for (let i = 0; i < cards.length; i++) if (cards[i].dataset.key === key) return cards[i];
    return null;
  }
  function syncSaveUI(key, on) {
    if (!key) return;
    if (!S.savedOn) S.savedOn = new Set();
    if (on) S.savedOn.add(key); else S.savedOn.delete(key);
    $$('#list .card[data-key="' + CSS.escape(key) + '"] [data-act="save"]').forEach((b) => b.classList.toggle("on", !!on));
    const rs = $("#rdSave");
    if (rs && RD.key === key) rs.classList.toggle("on", !!on);
  }

  /* ---------- 已读 / 阅读进度 ---------- */
  const READ_KEY = "msx-read-v1", PROG_KEY = "msx-progress-v1";
  function lsObj(k) { try { return JSON.parse(localStorage.getItem(k) || "{}") || {}; } catch (e) { return {}; } }
  function lsSet(k, o) { try { localStorage.setItem(k, JSON.stringify(o)); } catch (e) {} }
  function isRead(key) { return !!(key && lsObj(READ_KEY)[key]); }
  function markRead(key) {
    if (!key) return;
    const m = lsObj(READ_KEY);
    if (!m[key]) {
      m[key] = Date.now();
      const ks = Object.keys(m);
      if (ks.length > 4000) ks.sort((a, b) => m[a] - m[b]).slice(0, ks.length - 3000).forEach((x) => delete m[x]);
      lsSet(READ_KEY, m);
    }
    const c = cardByKey(key);
    if (c) { c.classList.add("read"); c.classList.remove("unread"); }
    syncFeedHead();
  }
  function applyReadState() {
    const m = lsObj(READ_KEY);
    $$("#list .card").forEach((c) => {
      const on = !!m[c.dataset.key];
      c.classList.toggle("read", on);
      c.classList.toggle("unread", !on);
    });
    decorateStream();
    syncFeedHead();
  }
  let _progSaveT = 0, _progDirty = {};
  function saveProgress(key, pct) {
    if (!key) return;
    _progDirty[key] = Math.max(0, Math.min(1, pct));
    if (Date.now() - _progSaveT < 500) return;
    flushProgress();
  }
  function flushProgress() {
    _progSaveT = Date.now();
    if (!Object.keys(_progDirty).length) return;
    const m = lsObj(PROG_KEY);
    Object.keys(_progDirty).forEach((k) => { m[k] = _progDirty[k]; });
    _progDirty = {};
    lsSet(PROG_KEY, m);
  }
  function getProgress(key) { const v = lsObj(PROG_KEY)[key]; return typeof v === "number" ? v : 0; }

  /* ---------- AI 副驾抽屉 / 侧栏 / 专注模式 ---------- */
  function setAiOpen(on, focus) {
    on = !!on;
    if (readerUI()) {
      prefs.aiOpen = on;
      savePrefs();
      document.body.classList.toggle("ai-open", on);
      document.body.classList.toggle("chatOpen", on && narrow());
      const b = $("#btnAiDrawer"); if (b) b.classList.toggle("on", on);
    } else {
      prefs.re = !on; savePrefs(); applyPrefs();
    }
    if (on && focus !== false) { const ci = $("#chatInput"); if (ci) setTimeout(() => ci.focus(), 60); }
  }
  function toggleAi() { setAiOpen(readerUI() ? !prefs.aiOpen : !!prefs.re); }
  function setRailOpen(on) {
    if (!readerUI()) return;
    prefs.railOpen = !!on; savePrefs(); applyPrefs();
  }

  /* v0.4.64: 阅读布局里真正能滚的是 #list / #svDetail / #msgBody / #liveBody。
     鼠标停在顶栏、两侧留白、收起后的图标轨或刊头上时，轮子没有可滚的祖先，
     整页就像“卡住”一样；这里把这些轮子事件转给当前可见的内容滚动区。
     展开的侧栏、AI 抽屉、阅读面板自己还能滚时保持原生滚动，不抢。 */
  function readerScrollBox() {
    const ids = ["#list", "#svDetail", "#msgBody", "#liveBody"];
    for (let i = 0; i < ids.length; i++) {
      const el = $(ids[i]);
      if (el && el.offsetParent !== null && el.scrollHeight > el.clientHeight + 1) return el;
    }
    return null;
  }
  function wheelCanScroll(el, dy) {
    for (; el && el !== document.documentElement; el = el.parentElement) {
      if (!(el instanceof Element)) break;
      const oy = getComputedStyle(el).overflowY;
      if ((oy === "auto" || oy === "scroll") && el.scrollHeight > el.clientHeight + 1) {
        if (dy > 0 ? (el.scrollTop + el.clientHeight < el.scrollHeight - 1) : (el.scrollTop > 0)) return true;
      }
    }
    return false;
  }
  document.addEventListener("wheel", (e) => {
    if (!readerUI() || e.defaultPrevented || e.ctrlKey || !e.deltaY) return;
    if (Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
    const t = e.target && e.target.nodeType === 1 ? e.target : document.elementFromPoint(e.clientX, e.clientY);
    if (!t) return;
    // v0.4.65: 鼠标在侧边栏上时滚轮不驱动信息流（栏内自己能滚就原生滚，不能滚就停住）。
    if (t.closest("#railLeft, #railRight, #readerPanel, #mask, .modal, #kbdHelp, #intro, #focusExit")) return;
    const box = readerScrollBox();
    if (!box || box.contains(t)) return;      // 已在实际滚动区里：走原生滚动
    if (wheelCanScroll(t, e.deltaY)) return;  // 展开侧栏 / 其它独立滚动区：让它自己滚
    let dy = e.deltaY;
    if (e.deltaMode === 1) dy *= 16;
    else if (e.deltaMode === 2) dy *= box.clientHeight;
    box.scrollTop += dy;
    e.preventDefault();
  }, { passive: false });
  function setFocusMode(on) {
    if (!readerUI()) return;
    prefs.focus = !!on;
    if (on) prefs.railOpen = false;
    savePrefs(); applyPrefs();
  }
  function askAiAbout(title, key) {
    if (key) {
      S.ctx = { key: key, title: title || "" };
      $("#ctxBar").classList.add("show");
      $("#ctxTitle").textContent = "正在针对：《" + (title || "") + "》";
      save("/api/chat/ctx", { cid: S.cid, key: key, title: title || "" }, "设置上下文");
    }
    setAiOpen(true, true);
  }

  /* ---------- 信息流刊头 / 头条卡 ---------- */
  const WD_CN = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const WD_EN = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
  function syncFeedHead() {
    const box = $("#feedHead"); if (!box) return;
    const show = readerUI() && S.view === "feed" && !S.q;
    box.hidden = !show;
    if (!show) return;
    const d = new Date();
    const m = d.getMonth() + 1, day = d.getDate();
    const pad2 = (n) => String(n).padStart(2, "0");
    const kk = $("#fhKicker");
    // 真实日期 + 星期，字段按终末地的数字排法（2026.12.16 // WED）；不编造数字。
    if (kk) kk.textContent = d.getFullYear() + "." + pad2(m) + "." + pad2(day) + " // " + WD_EN[d.getDay()];
    const cards = $$("#list .card");
    let total = 0, read = 0;
    cards.forEach((c) => {
      if (c.classList.contains("live")) return;
      total++;
      if (c.classList.contains("read")) read++;
    });
    const cnt = $("#fhCount");
    if (cnt) cnt.textContent = total ? ("ITEMS " + pad2(total) + " // READ " + pad2(read)) : "";
  }
  // 头条卡：舒适模式（单栏/双栏）下把第一条带封面的内容做成大图头条，给阅读流一个视觉锚点。
  function decorateStream() {
    const list = $("#list"); if (!list) return;
    const okHero = !list.classList.contains("compact") && !list.classList.contains("big") && S.view !== "live";
    let done = false;
    $$("#list .card").forEach((c) => {
      const hero = okHero && !done && !c.classList.contains("live") && !c.classList.contains("dismissed") && !c.classList.contains("text");
      c.classList.toggle("hero", hero);
      if (hero) done = true;
    });
    fitAllActs();
  }

  /* ---------- 阅读面板 ---------- */
  const RD = { open: false, key: "", item: null, seq: 0 };
  const RD_THREAD = {};
  let rdScrollRaf = 0;
  function platDot(plat) { return '<i class="dot ' + PLAT_CLS(plat) + '"></i>'; }
  function statBits(it) {
    const bits = [];
    const plat = it.platform || "B站";
    if (plat === "B站直播" || it.is_live) bits.push("人气 " + fmt(it.views));
    else if (it.views_known !== false && it.views != null) bits.push("播放 " + fmt(it.views));
    if (it.danmaku != null) bits.push("弹 " + fmt(it.danmaku));
    if (it.reply != null) bits.push("评 " + fmt(it.reply));
    if (it.pubdate) bits.push(ago(it.pubdate));
    return bits;
  }
  function rdSkeleton() {
    return '<div class="rdSk w90"></div><div class="rdSk w70"></div><div class="rdSk"></div><div class="rdSk w90"></div><div class="rdSk w55"></div>';
  }
  function renderReaderHead(it) {
    const plat = it.platform || "B站";
    const meta = $("#rdTopMeta");
    if (meta) meta.innerHTML = platDot(plat) + "<span>" + esc(plat) + '</span><span class="sep">│</span><span>' + esc(it.author || "用户") + "</span>";
    const sv = $("#rdSave");
    if (sv) sv.classList.toggle("on", !!(S.savedOn && S.savedOn.has(it.key)));
  }
  function paintProgress(key) {
    const sc = $("#rdScroll"), bar = $("#rdProgressBar");
    if (!sc || !bar) return 0;
    const max = Math.max(0, sc.scrollHeight - sc.clientHeight);
    const pct = max > 0 ? Math.max(0, Math.min(1, sc.scrollTop / max)) : 1;
    bar.style.width = (pct * 100).toFixed(1) + "%";
    if (key && RD.open && key === RD.key) {
      saveProgress(key, pct);
      if (pct >= 0.9) markRead(key);
    }
    return pct;
  }
  async function loadReaderThread(it, seq, after) {
    const plat = it.platform || "B站";
    const url = it.url || "";
    const tid = plat === "贴吧" ? ((url.match(/\/p\/(\d+)/) || [])[1] || it.tid || "") : "";
    const xlid = plat === "小黑盒" ? (it.xlid || (url.match(/bbs\/link\/([0-9A-Za-z]+)/) || [])[1] || "") : "";
    const box = $("#rdThread");
    if (!box) return;
    if (!tid && !xlid) {
      box.innerHTML = '<p class="rdText dim">这条帖子没有可站内解析的正文，点「打开原文」查看。</p>';
      if (after) after();
      return;
    }
    const cacheKey = plat + ":" + (tid || xlid);
    let d = RD_THREAD[cacheKey];
    try {
      if (!d) {
        d = await api(tid ? "/api/tieba/thread?tid=" + encodeURIComponent(tid) : "/api/xhh/thread?link_id=" + encodeURIComponent(xlid));
        if (d && d.ok) RD_THREAD[cacheKey] = d;
      }
    } catch (e) { d = { ok: false, error: String(e) }; }
    if (RD.seq !== seq) return;
    const b = $("#rdThread");
    if (!b) return;
    if (!d || !d.ok) {
      b.innerHTML = '<p class="rdText dim">站内正文加载失败：' + esc((d && d.error) || "未知错误") + '，可点「打开原文」查看。</p>';
      if (after) after();
      return;
    }
    let h = "";
    if (d.floors) {
      h += '<div class="rdSub">帖子内容</div>';
      d.floors.forEach((f) => {
        h += '<div class="rdFloor"><div class="rdHead"><b>' + esc(f.author || "匿名") + "</b>" +
          (f.lz ? '<em class="rdLz">楼主</em>' : "") +
          '<span style="font-size:11px;color:var(--fg3)">' + esc(f.time || "") + (f.floor ? " │ " + esc(String(f.floor)) + " 楼" : "") + "</span></div>" +
          (f.text ? '<div class="rdText">' + esc(f.text) + "</div>" : "") + rdImgs(f.images, "rdImg") + "</div>";
      });
    } else {
      if (d.content) h += '<div class="rdText">' + esc(d.content) + "</div>";
      h += rdImgs(d.images, "rdImg");
      const cs = d.comments || [];
      if (cs.length) {
        h += '<div class="rdSub">评论 ' + (d.comment_total || cs.length) + "</div>";
        cs.forEach((c) => {
          h += '<div class="rdFloor"><div class="rdHead"><b>' + esc(c.author || "匿名") + "</b>" +
            (c.create_at ? '<span style="font-size:11px;color:var(--fg3)">' + ago(c.create_at) + "</span>" : "") + "</div>" +
            (c.text ? '<div class="rdText">' + esc(c.text) + "</div>" : "") + rdImgs(c.images, "rdImg") + "</div>";
        });
      }
    }
    h += '<p class="rdText dim" style="margin-top:14px;font-size:11px">只含首批内容；看全帖点「打开原文」。</p>';
    b.innerHTML = h;
    if (after) after();
  }
  function renderReaderBody(it, seq) {
    const art = $("#rdArticle");
    if (!art) return;
    const plat = it.platform || "B站";
    const isLive = plat === "B站直播" || it.is_live;
    const cover = it.cover || (it.covers && it.covers[0]) || "";
    const hue = hueOf(it.key || it.title || "");
    const bits = statBits(it);
    let h = "";
    if (cover) {
      h += '<div class="rdHero" style="--ph:' + hue + '"><img loading="eager" decoding="async" referrerpolicy="no-referrer" src="' + esc(cover) +
        '" alt="" onload="this.classList.add(\'ok\')" onerror="this.remove()"></div>';
    }
    h += '<div class="rdEyebrow">// READING</div>';
    h += '<h1 class="rdH1">' + esc(it.title || "") + "</h1>";
    h += '<div class="rdTri" aria-hidden="true"><i></i><i></i><i></i></div>';
    h += '<div class="rdMeta">' + platDot(plat) + "<span>" + esc(plat) + '</span><span class="sep">│</span><span>' + esc(it.author || "用户") + "</span>" +
      (bits.length ? '<span class="sep">│</span><span>' + esc(bits.join(" │ ")) + "</span>" : "") + "</div>";
    if (it.reason) h += '<div class="rdWhy">' + ic("bulb", "xs") + "<span>" + esc(it.reason) + "</span></div>";
    h += '<div class="rdBody" id="rdBody">';
    if (isLive) {
      h += '<p class="rdText">这是一场正在进行的直播' + (it.tname ? "（" + esc(it.tname) + "）" : "") + "，点「打开原文」进入直播间。</p>";
    } else if (plat === "贴吧" || plat === "小黑盒") {
      if (hasBody(it.desc)) h += '<p class="rdText">' + esc(it.desc) + "</p>";
      h += '<div id="rdThread">' + rdSkeleton() + "</div>";
    } else if (hasBody(it.desc)) {
      String(it.desc).split(/\n+/).map((x) => x.trim()).filter(Boolean).forEach((p) => { h += '<p class="rdText">' + esc(p) + "</p>"; });
    } else {
      h += '<p class="rdText dim">这条内容没有简介。点右上角「打开原文」查看完整内容。</p>';
    }
    h += "</div>";
    h += '<div class="rdFoot"><button type="button" class="rdOpenBig" data-rd="open">' + ic("external") + "<span>打开原文</span></button>" +
      '<span class="rdFootHint">O 打开原文 │ S 收藏 │ J / K 切换</span></div>';
    art.innerHTML = h;
    const pct = getProgress(it.key);
    const restore = () => {
      if (RD.seq !== seq) return;
      const sc = $("#rdScroll");
      if (!sc) return;
      const max = sc.scrollHeight - sc.clientHeight;
      if (pct > 0.05 && pct < 0.95 && max > 40) sc.scrollTop = Math.round(max * pct);
      paintProgress(it.key);
    };
    requestAnimationFrame(restore);
    if (plat === "贴吧" || plat === "小黑盒") loadReaderThread(it, seq, restore);
  }
  function openReaderPanel(x, opt) {
    // v0.4.67: 阅读面板已停用。旧调用点（历史缓存 DOM / 快捷入口）一律直接打开原文，
    // 兼容 opt.tid/lid 的旧站内帖入口也只走 openReader，不再显示右侧阅读面板。
    if (opt && (opt.tid || opt.lid)) { openReader(opt); return; }
    if (x && x.dataset) { openCardItem(x); return; }
    if (x && x.url) { if (x.key) markRead(x.key); openItem(x.key, x.url, x.title || ""); }
  }
  function closeReaderPanel() {
    if (!RD.open) return;
    RD.open = false; RD.seq++;
    flushProgress();
    document.body.classList.remove("reader-open");
    const panel = $("#readerPanel"); if (panel) panel.setAttribute("aria-hidden", "true");
  }
  async function readerToggleSave() {
    const it = RD.item; if (!it) return;
    const on = !(S.savedOn && S.savedOn.has(it.key));
    if (!(await save("/api/saved", { key: it.key, kind: "fav", remove: !on }, "收藏"))) return;
    syncSaveUI(it.key, on);
    toast(on ? "已收藏" : "已取消收藏");
  }
  function readerOpenOriginal() {
    const it = RD.item; if (!it) return;
    if (!it.url) { toast("这条内容没有原文链接", true); return; }
    openItem(it.key, it.url, it.title || "");
  }
  function readerStep(dir) {
    if (!RD.item) return;
    const cards = visibleCards();
    const cur = cardByKey(RD.key);
    const idx = cur ? cards.indexOf(cur) : -1;
    let next = null;
    if (idx >= 0) next = cards[idx + dir];
    if (!next) { toast(dir > 0 ? "已经是最后一条了" : "已经是第一条了"); return; }
    next.scrollIntoView({ block: "center", behavior: "smooth" });
    openReaderPanel(next);
  }

  /* ---------- 选择 / 动作 / 可撤销 ---------- */
  function visibleCards() {
    return $$("#list .card").filter((c) => c.style.display !== "none" && !c.classList.contains("dismissed"));
  }
  function selectCard(card, scroll) {
    $$("#list .card.sel").forEach((c) => {
      if (c !== card) { c.classList.remove("sel"); syncActsCard(c); }
    });
    if (!card) { S.selKey = ""; return; }
    card.classList.add("sel");
    S.selKey = card.dataset.key || "";
    syncActsCard(card);
    if (scroll) card.scrollIntoView({ block: "nearest" });
  }
  function selectedCard() {
    if (S.selKey) {
      const c = cardByKey(S.selKey);
      if (c && !c.classList.contains("dismissed")) return c;
    }
    return null;
  }
  function moveSel(delta) {
    const cards = visibleCards(); if (!cards.length) return;
    const cur = selectedCard();
    let idx = cur ? cards.indexOf(cur) : -1;
    if (idx < 0) idx = delta > 0 ? 0 : cards.length - 1;
    else idx = Math.max(0, Math.min(cards.length - 1, idx + delta));
    selectCard(cards[idx], true);
  }
  // v0.4.83(用户要求): 收起 ⋮ 面板时把卡片的选中态一起撤掉 —— 点过 ⋮ 之后按钮一直拿着
  // 焦点（:focus-within 高亮 + 左侧 trace）或键盘选中的 .sel 会一直留着，看着像还选着。
  function clearCardSel(card) {
    if (!card) return;
    if (card.classList.contains("sel")) {
      card.classList.remove("sel");
      if (S.selKey && card.dataset.key === S.selKey) S.selKey = "";
    }
    const ae = document.activeElement;
    if (ae && ae !== document.body && card.contains(ae) && typeof ae.blur === "function") ae.blur();
  }
  function closeCardMore(except) {
    $$("#list .card.more-open").forEach((c) => {
      if (c === except) return;
      c.classList.remove("more-open");
      const kb = c.querySelector(".cardKebab");
      if (kb) kb.setAttribute("aria-expanded", "false");
      clearCardSel(c);
      syncActsCard(c);
    });
  }
  async function toggleCardSave(card) {
    const key = card.dataset.key; if (!key) return;
    const on = !(S.savedOn && S.savedOn.has(key));
    if (!(await save("/api/saved", { key: key, kind: "fav", remove: !on }, "收藏"))) return;
    syncSaveUI(key, on);
  }
  function toastAction(msg, label, cb, ms, onExpire) {
    const wrap = $("#toastWrap"); if (!wrap) return;
    const el = document.createElement("div");
    el.className = "toast undo";
    el.innerHTML = "<span>" + esc(msg) + '</span><button type="button">' + esc(label) + "</button>";
    let done = false;
    const close = () => { if (done) return; done = true; clearTimeout(t); el.remove(); };
    const t = setTimeout(() => { close(); if (onExpire) onExpire(); }, ms || 6000);
    el.querySelector("button").onclick = async () => {
      if (done) return;
      done = true; clearTimeout(t); el.remove();
      try { await cb(); } catch (e) {}
    };
    wrap.appendChild(el);
    while (wrap.children.length > 3) wrap.firstElementChild.remove();
  }
  async function readerDislike(card) {
    const key = card.dataset.key; if (!key) return;
    if (!(await save("/api/feedback", { key: key, action: "dislike" }, "记录不喜欢"))) return;
    card.dataset.dismiss = "已隐藏，会减少这类内容";
    card.classList.add("dismissed");
    closeCardMore();
    syncActsCard(card);
    decorateStream(); syncFeedHead();
    toastAction("已标记「不感兴趣」，会减少这类内容", "撤销", async () => {
      card.classList.remove("dismissed");
      delete card.dataset.dismiss;
      syncActsCard(card);
      decorateStream(); syncFeedHead();
      await save("/api/feedback", { key: key, action: "undodislike" }, "撤销");
    }, 6000, () => {
      if (card.classList.contains("dismissed")) { card.remove(); decorateStream(); syncFeedHead(); syncGalleryGroups(); }
    });
  }
  async function readerBlock(card) {
    const author = card.dataset.author || ""; if (!author) return;
    if (!(await save("/api/blacklist", { kind: "author", value: author }, "屏蔽作者"))) return;
    const targets = $$('.card[data-author="' + CSS.escape(author) + '"]');
    targets.forEach((c) => { c.dataset.dismiss = "已屏蔽作者：" + author; c.classList.add("dismissed"); syncActsCard(c); });
    closeCardMore();
    decorateStream(); syncFeedHead();
    toastAction("已屏蔽作者「" + author + "」", "撤销", async () => {
      targets.forEach((c) => { c.classList.remove("dismissed"); delete c.dataset.dismiss; syncActsCard(c); });
      decorateStream(); syncFeedHead();
      await save("/api/blacklist", { kind: "author", value: author, remove: true }, "撤销屏蔽");
      loadBlacklist();
    }, 6000, () => { targets.forEach((c) => { if (c.classList.contains("dismissed")) c.remove(); }); decorateStream(); syncFeedHead(); syncGalleryGroups(); });
    loadBlacklist();
  }

  /* ---------- 骨架 / 错误态 ---------- */
  function renderSkeleton(cap) {
    let h = '<div class="empty loading">';
    for (let i = 0; i < 6; i++) {
      h += '<div class="skRow"><div class="skThumb"></div><div class="skCol">' +
        '<i class="skL w90"></i><i class="skL w70"></i><i class="skL w40"></i></div></div>';
    }
    if (cap) h += '<div class="skCap">' + esc(cap) + "</div>";
    return h + "</div>";
  }
  function renderLoadError(msg) {
    return '<div class="empty em err">' + ic("inbox") + '<b class="emTitle">加载失败</b>' +
      '<span class="emDesc">' + esc(msg || "连不上本机服务，或者后端暂时出错。") + "</span>" +
      '<button type="button" class="emAct" data-empty-act="refresh">重试</button></div>';
  }

  /* ---------- 收藏 / 稍后读 ---------- */
  function syncListTabs() {
    const tabs = $("#listTabs"); if (!tabs) return;
    const show = readerUI() && S.view === "saved";
    tabs.hidden = !show;
    if (show) {
      const kind = S.savedKind || "fav";
      $$("#listTabs button").forEach((b) => b.classList.toggle("on", b.dataset.kind === kind));
    }
  }
  $$("#listTabs button").forEach((b) => (b.onclick = () => {
    S.savedKind = b.dataset.kind;
    syncListTabs();
    S.offset = 0; S.done = false;
    loadFeed(false);
  }));

  /* ---------- 命令栏自然语言筛选 ---------- */
  const NLQ_HINT = /(的|了|吗|呢|吧|想|要|找|推荐|最近|今天|只看|不要|除了|类似|相关|帮我|有没有|什么|怎么|为什么|值得|适合|一点|一些|那种|这种|视频|内容|信息)/;
  function looksNaturalQuery(q) {
    const s = String(q || "").trim();
    if (!s || !S.aiOn) return false;
    if (s.length < 6) return false;
    if (/^https?:\/\//i.test(s) || /BV[0-9A-Za-z]{8,}/.test(s)) return false;
    return /\s/.test(s) || NLQ_HINT.test(s);
  }
  function askAiFromSearch() {
    const q = ($("#searchInput").value || "").trim();
    if (!q) return;
    if (!S.aiOn) { toast("AI 未配置，已按关键词搜索", true); runSearchPlain(); return; }
    setAiOpen(true, false);
    const inp = $("#chatInput");
    if (inp) inp.value = q;
    sendChatStream();
  }

  /* ---------- 按钮接线 ---------- */
  const vSwitch = $("#viewSwitch");
  if (vSwitch) vSwitch.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-layout]"); if (!b) return;
    const l = b.dataset.layout;
    prefs.layout = (l === "single" && prefs.layout === "dual") ? "dual" : l;
    savePrefs(); applyPrefs();
    const el = $("#list"); if (el) el.scrollTop = 0;
  });
  const bAiDrawer = $("#btnAiDrawer"); if (bAiDrawer) bAiDrawer.onclick = () => toggleAi();
  const bFocus = $("#btnFocus"); if (bFocus) bFocus.onclick = () => setFocusMode(!prefs.focus);
  const fExit = $("#focusExit"); if (fExit) fExit.onclick = () => setFocusMode(false);
  const kbdClose = $("#kbdClose"); if (kbdClose) kbdClose.onclick = () => { const h = $("#kbdHelp"); if (h) h.hidden = true; };
  const kbdHelp = $("#kbdHelp");
  if (kbdHelp) kbdHelp.addEventListener("click", (e) => { if (e.target === kbdHelp) kbdHelp.hidden = true; });
  const rdSaveBtn = $("#rdSave"); if (rdSaveBtn) rdSaveBtn.onclick = () => readerToggleSave();
  const rdAskBtn = $("#rdAsk"); if (rdAskBtn) rdAskBtn.onclick = () => { const it = RD.item; if (it) askAiAbout(it.title || "", it.key); };
  const rdOpenBtn = $("#rdOpen"); if (rdOpenBtn) rdOpenBtn.onclick = () => readerOpenOriginal();
  const rdNextBtn = $("#rdNext"); if (rdNextBtn) rdNextBtn.onclick = () => readerStep(1);
  const rdCloseBtn = $("#rdClose"); if (rdCloseBtn) rdCloseBtn.onclick = () => closeReaderPanel();
  const rdMaskEl = $("#readerMask"); if (rdMaskEl) rdMaskEl.onclick = () => closeReaderPanel();
  const rdArtEl = $("#rdArticle");
  if (rdArtEl) rdArtEl.addEventListener("click", (e) => {
    if (e.target.closest('[data-rd="open"]')) readerOpenOriginal();
  });
  const rdScrollEl = $("#rdScroll");
  if (rdScrollEl) rdScrollEl.addEventListener("scroll", () => {
    if (!RD.open || rdScrollRaf) return;
    rdScrollRaf = requestAnimationFrame(() => { rdScrollRaf = 0; if (RD.open) paintProgress(RD.key); });
  }, { passive: true });
  // 点卡片外面任意处：收起「…」更多菜单；展开的小卡里点到面板 / ⋮ 之外（封面、标题）也收起
  document.addEventListener("click", (e) => {
    if (!e.target || !e.target.closest) return;
    const openCard = e.target.closest(".card.more-open");
    if (openCard && (e.target.closest(".acts") || e.target.closest(".cardKebab"))) return;
    closeCardMore();
  }, true);

  /* ---------- 键盘流 ---------- */
  let gPending = 0;
  document.addEventListener("keydown", (e) => {
    if (!readerUI()) return;
    const t = e.target || {};
    const tag = (t.tagName || "").toUpperCase();
    const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || t.isContentEditable;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.altKey && !e.shiftKey) {
      const mk = (e.key || "").toLowerCase();
      if (mk === "k") { e.preventDefault(); toggleAi(); return; }
      if (mk === "b") {
        e.preventDefault();
        if (narrow()) { document.body.classList.toggle("drawer"); syncRailToggleLabel(); }
        else setRailOpen(!prefs.railOpen);
        return;
      }
      if (mk === "enter" && t.id === "searchInput") { e.preventDefault(); askAiFromSearch(); return; }
      return;
    }
    if (typing || e.altKey) return;
    const key = e.key || "";
    const k = key.toLowerCase();
    const help = $("#kbdHelp");
    if (help && !help.hidden) {
      if (key === "Escape" || key === "?") { e.preventDefault(); help.hidden = true; }
      return;
    }
    if ($("#mask").classList.contains("show")) return;
    if ($("#intro") && !$("#intro").hidden) return;
    if (gPending && Date.now() - gPending < 1200) {
      gPending = 0;
      if (k === "f") {
        e.preventDefault();
        if (S.view !== "feed") setView("feed");
        else if (S.q) exitSearch();
        return;
      }
      if (k === "h") { e.preventDefault(); setView("history"); return; }
      if (k === "s") { e.preventDefault(); setView("saved"); return; }
      if (k === "l") { e.preventDefault(); setView("live"); return; }
      if (k === "m") { e.preventDefault(); setView("msg"); return; }
      if (k === ",") { e.preventDefault(); goSettings("general"); return; }
      if (k === "g") { e.preventDefault(); const l = $("#list"); if (l) l.scrollTop = 0; return; }
      return;
    }
    if (key === "g") { gPending = Date.now(); return; }
    if (key === "Escape") {
      if (RD.open) { e.preventDefault(); closeReaderPanel(); return; }
      if (prefs.focus) { e.preventDefault(); setFocusMode(false); return; }
      if (prefs.aiOpen) { e.preventDefault(); setAiOpen(false); return; }
      if (prefs.railOpen) { e.preventDefault(); setRailOpen(false); return; }
      if ($("#list .card.more-open")) { e.preventDefault(); closeCardMore(); return; }
      if (S.selKey) { e.preventDefault(); selectCard(null); return; }
      return;
    }
    if (k === "/") {
      e.preventDefault();
      const si = $("#searchInput"); if (si) { si.focus(); si.select(); }
      return;
    }
    if (key === "?") { e.preventDefault(); if (help) help.hidden = false; return; }
    if (k === "f") { e.preventDefault(); setFocusMode(!prefs.focus); return; }
    if (k === "j" || key === "ArrowDown") {
      if (RD.open) { e.preventDefault(); readerStep(1); return; }
      if (S.view === "feed" || S.view === "history" || S.view === "saved") { e.preventDefault(); moveSel(1); }
      return;
    }
    if (k === "k" || key === "ArrowUp") {
      if (RD.open) { e.preventDefault(); readerStep(-1); return; }
      if (S.view === "feed" || S.view === "history" || S.view === "saved") { e.preventDefault(); moveSel(-1); }
      return;
    }
    if (k === "o" || key === "Enter") {
      if (RD.open) { if (k === "o") { e.preventDefault(); readerOpenOriginal(); } return; }
      const c = selectedCard();
      if (c) { e.preventDefault(); openCardItem(c); }
      return;
    }
    if (k === "s") {
      if (RD.open) { e.preventDefault(); readerToggleSave(); return; }
      const c = selectedCard();
      if (c) { e.preventDefault(); toggleCardSave(c); }
      return;
    }
    if (k === "x") {
      if (RD.open) {
        e.preventDefault();
        const c = cardByKey(RD.key);
        if (c) { readerDislike(c); closeReaderPanel(); }
        return;
      }
      const c = selectedCard();
      if (c) { e.preventDefault(); readerDislike(c); }
      return;
    }
  });

  // 图标轨悬停标签：从按钮文字取（去掉徽标数字与 .rl）
  (function initRailTips() {
    $$("#railLeft .nav").forEach((b) => {
      if (b.dataset.tip) return;
      if (b.dataset.src) { b.dataset.tip = b.dataset.src; return; }
      const clone = b.cloneNode(true);
      clone.querySelectorAll(".badge, .rl").forEach((x) => x.remove());
      const tip = (clone.textContent || "").trim();
      if (tip) b.dataset.tip = tip;
    });
  })();

  /* ================= v0.4.77 互动背景：正交投影的水晶硬盘阵列 ================= */
  // 视角固定 → 用正交投影：每枚硬盘只贴一张预缩放好的精灵图（web/bg_drive_*.png），逐帧只做
  // 整数 1:1 拷贝（drawImage 到设备像素），不再逐角透视/仿射，比透视版省一大截。
  //   - 高度场 = 2D 值噪声（两层 fBm，v0.4.84 用户要求）：初始相位 0 就自带起伏，
  //     不再用同心涟漪；平滑压平成平台质感。
  //   - v0.4.82: 不跟随鼠标。v0.4.84: 滚轮直接推进噪声偏移。
  //   - v0.4.85(用户要求): 滚轮推进带 0.05s 平滑运动（不再硬跳），每像素相位步长减半
  //     （1/1600 列），滚动对背景的影响更轻；向上/向下滚方向相反，可逆。
  //   - 起伏幅度 = 基准幅度 × prefs.bgWave%（v0.4.87 起默认 100%）；透明度 = prefs.bgOpacity%（v0.4.87 起默认 10%）。
  // 缓动期间最多 60fps、静止即停；暂停于隐藏标签/窄屏/经典模式/透明度 0；
  // prefers-reduced-motion 只画一帧静态。
  (function initAmbientField() {
    const cv = $("#bgField");
    if (!cv || !cv.getContext) return;
    const ctx = cv.getContext("2d", { alpha: true });
    if (!ctx) return;
    const reduceMQ = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
    const prefPct = (v, d) => { const n = parseInt(v, 10); return isFinite(n) ? clamp(n, 0, 100) : d; };
    const bgWaveScale = () => prefPct(prefs.bgWave, 100) / 100;

    // ---- 阵列几何（世界单位：x=列 lane，z=行 row 纵深，y=高度）----
    const LANE0 = -6, LANES = 13, ROW0 = 4, ROWS = 30;
    const LANE_W = 1.30;     // 列间距（俯视 x，同一行首尾相邻两块之间）：留 0.34 的缝
    const SLAB_W = 0.96;     // 硬盘宽（沿 x，即列方向）
    const UNIT_H = 0.62;     // 硬盘高
    const ROW_D = 0.24;      // 行间距（俯视 z）：同一列内前后两块留 0.07 的缝；相邻列错开半格见 buildScene
    const SLAB_D = 0.17;     // 硬盘厚（沿 z）
    const FRONT_Z = 0.085;   // 正面参考面相对单元中心平面的前移
    const BASE_H = 0.15;     // 静息高度（底边离地）
    const WAVE_AMP = 1.0;    // 起伏幅值基准（× bgWave%）
    const NOISE_F = 1 / 2.7; // 噪声主频：每约 2.7 列一个起伏（13 列阵列里能看到 4~5 个波峰）
    const NOISE_Z = ROW_D / LANE_W;   // 纵深换算成列单位（保持起伏各向同性）
    const NOISE_OCT2 = 2.15; // 第二层噪声的频率（细节）
    const SCROLL_NOISE_PER_PX = 1 / 1600;  // v0.4.85(用户要求): 步长减半 —— 滚 1600px 噪声平移 1 列
    const EASE_MS = 50;                    // v0.4.85(用户要求): 滚动推进的平滑时长 0.05s
    const GLOW_LANE = -0.6, GLOW_ROW = 18; // 那层极淡暖光的固定落点（阵列中部）
    const COLS = 3.4;        // 视口横向约 3.4 列（参考图的 3~4 列长条）
    const YAW = -0.78, PITCH = 0.82;   // 斜视机位：长条朝右上 ~36°，列朝右下 ~36°，俯视 47°（侧棱/端面看得清）
    const cp = Math.cos(PITCH), sp = Math.sin(PITCH), cy = Math.cos(YAW), sy = Math.sin(YAW);
    const ANCHOR_Y = BASE_H + UNIT_H * 0.5, ANCHOR_Z = 18 * ROW_D;   // 画面中心对准的世界点

    // 精灵参考面四角（左下→右下→右上→左上）像素坐标，由建模脚本的正交相机给出，别手改
    const SPR = { w: 451, h: 547, c: [[76.79, 539.32], [437.39, 278.5], [437.39, 55.01], [76.79, 315.83]] };
    const SPR_PPS = (SPR.c[1][0] - SPR.c[0][0]) / SLAB_W;   // 精灵自身分辨率：像素 / 世界单位
    const imgLight = new Image(), imgDark = new Image();
    let lightOk = false, darkOk = false, stillKey = "";
    imgLight.onload = function () { lightOk = true; stillKey = ""; needsDraw = true; buildScaled(); };
    imgDark.onload = function () { darkOk = true; stillKey = ""; needsDraw = true; buildScaled(); };
    imgLight.src = "bg_drive_light.png";
    imgDark.src = "bg_drive_dark.png";

    let W = 0, H = 0, DPR = 1, S = 1, ox = 0, oy = 0;
    let units = [], fadeGrad = null, fadeSide = null, glowGrad = null;
    let sprLight = null, sprDark = null, sprW = 0, sprH = 0, i0x = 0, i0y = 0;
    // v0.4.85(用户要求): 滚轮推进「目标相位」，渲染循环用 0.05s 缓动追上去；
    // 滚轮停后最多再动 50ms 就定格（不再硬跳，也不长时间空转）。
    let scrollAcc = 0, phase = 0, targetPhase = 0;
    let easeFrom = 0, easeAt = 0, easing = false;
    let lastFrame = 0, needsDraw = true;
    // 测试缝：暴露阵列参数、贴图状态、波幅倍率与噪声相位，验收脚本不用读源码猜
    cv._msxBg = {
      ortho: true, lanes: LANES, lane0: LANE0, rows: ROWS, row0: ROW0, cols: COLS,
      waveAmp: WAVE_AMP, noiseF: NOISE_F, baseH: BASE_H,
      slab: [SLAB_W, UNIT_H], view: [YAW, PITCH],
      waveScale: function () { return bgWaveScale(); },
      waveT: function () { return phase; },
      scroll: function () { return scrollAcc; },
      phase: function () { return phase; },
      targetPhase: function () { return targetPhase; },
      easing: function () { return easing; },
      easeMs: EASE_MS,
      scrollPerPx: SCROLL_NOISE_PER_PX,
      waveAt: function (i, j) { return waveOffset(i, j); },
      sprite: function () { return [lightOk, darkOk, SPR.w, SPR.h]; },
      drawn: 0, drawMs: 0,
      refresh: function () { stillKey = ""; needsDraw = true; },
    };

    function buildScene() {
      S = (W * cy) / COLS;      // 每世界单位的 CSS 像素：横向正好 COLS 列
      ox = W / 2; oy = H / 2;
      units = [];
      for (let i = LANE0; i < LANE0 + LANES; i++) {
        const zoff = (i & 1) ? ROW_D * 0.5 : 0;   // 俯视图：奇偶列沿 z 错开半格（参考图里的交错排布）
        for (let j = ROW0; j < ROW0 + ROWS; j++) {
          const x0 = i * LANE_W - SLAB_W * 0.5;
          const zc = j * ROW_D + zoff + SLAB_D * 0.5;
          const zf = zc + FRONT_Z;      // 正面参考面
          // 正交投影：屏幕 x = ox + S*right·(p-A)，y = oy - S*up·(p-A)；抬高 h 只让 y 减 S*cp*h
          const rx = cy * x0 + sy * (zf - ANCHOR_Z);
          const uy = -sp * sy * x0 + cp * (0 - ANCHOR_Y) + sp * cy * (zf - ANCHOR_Z);
          units.push({
            i: i, j: j, h: 0,
            bx: ox + S * rx,
            by: oy - S * uy,
            d: -sy * cp * x0 + cy * cp * zc,   // 深度（越大越远）
          });
        }
      }
      // 边缘淡出：不让阵列在视口边上被硬切
      fadeGrad = ctx.createLinearGradient(0, 0, 0, H);
      fadeGrad.addColorStop(0, "rgba(0,0,0,0.96)");
      fadeGrad.addColorStop(0.07, "rgba(0,0,0,0.70)");
      fadeGrad.addColorStop(0.20, "rgba(0,0,0,0)");
      fadeGrad.addColorStop(0.88, "rgba(0,0,0,0)");
      fadeGrad.addColorStop(1, "rgba(0,0,0,0.82)");
      fadeSide = ctx.createLinearGradient(0, 0, W, 0);
      fadeSide.addColorStop(0, "rgba(0,0,0,0.88)");
      fadeSide.addColorStop(0.07, "rgba(0,0,0,0)");
      fadeSide.addColorStop(0.94, "rgba(0,0,0,0)");
      fadeSide.addColorStop(1, "rgba(0,0,0,0.88)");
      glowGrad = null;
      buildScaled();
    }

    // 把精灵预缩放到「每世界单位 S*DPR 设备像素」：逐帧只做 1:1 拷贝，不再逐帧重采样
    function buildScaled() {
      if (!W || !H) return;
      const k = (S * DPR) / SPR_PPS;        // 设备像素 / 精灵像素
      sprW = Math.max(1, Math.round(SPR.w * k));
      sprH = Math.max(1, Math.round(SPR.h * k));
      i0x = SPR.c[0][0] * k;
      i0y = SPR.c[0][1] * k;
      const make = (img) => {
        const c = document.createElement("canvas");
        c.width = sprW; c.height = sprH;
        const g = c.getContext("2d");
        g.imageSmoothingEnabled = true;
        if ("imageSmoothingQuality" in g) g.imageSmoothingQuality = "high";
        g.drawImage(img, 0, 0, sprW, sprH);
        return c;
      };
      sprLight = lightOk ? make(imgLight) : null;
      sprDark = darkOk ? make(imgDark) : null;
    }

    function measure() {
      const nw = cv.clientWidth, nh = cv.clientHeight;
      if (!nw || !nh) { W = 0; H = 0; return; }
      const nd = Math.min(window.devicePixelRatio || 1, 1.5);
      if (W === nw && H === nh && DPR === nd && cv.width) return;
      W = nw; H = nh; DPR = nd;
      cv.width = Math.max(1, Math.round(W * DPR));
      cv.height = Math.max(1, Math.round(H * DPR));
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      buildScene();
      stillKey = ""; needsDraw = true;
    }

    // 滚轮 → 推进目标相位（向下滚为正、向上滚为负，可逆）；渲染循环用 0.05s 缓动追上去，
    // 滚轮停后最多再动 50ms 就定格。
    function onWheel(e) {
      if (!W || !H || e.ctrlKey) return;       // 触控板缩放不算滚动
      if (reduceMQ && reduceMQ.matches) return;   // 减少动态效果：滚轮也不驱动
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? (window.innerHeight || 800) : 1;
      const d = (e.deltaY || 0) * unit + (e.deltaX || 0) * unit * 0.5;
      if (!d) return;
      scrollAcc += d;
      targetPhase += d * SCROLL_NOISE_PER_PX;
      easeFrom = phase;                       // 从当前画面接着动，连续滚动时不会跳
      easeAt = performance.now();
      easing = true;
      needsDraw = true;
    }
    window.addEventListener("wheel", onWheel, { passive: true });

    // ---- v0.4.84: 高度场直接用 2D 值噪声（两层 fBm）----
    // 确定性哈希 → 同一 (列, 行) 每次打开高度一致；phase = 0 时噪声本身就起伏（初始就有起伏）。
    function hash2(ix, iz, seed) {
      let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041)) | 0;
      h = Math.imul(h ^ (h >>> 15), 2246822519);
      h = Math.imul(h ^ (h >>> 13), 3266489917);
      h ^= h >>> 16;
      return (h >>> 0) / 4294967296;
    }
    function vnoise(x, z, seed) {
      const ix = Math.floor(x), iz = Math.floor(z);
      const fx = x - ix, fz = z - iz;
      const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
      const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
      const a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed);
      const c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
      return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
    }
    // 相对静息高度的起伏量（未乘 bgWave%）：噪声坐标随 phase 平移（x 主向 + z 斜向 0.55），
    // 归一化到 [0,1] 后再 smoothstep 压平成「一块鼓一块平」的平台质感。
    function waveOffset(i, j) {
      const odd = (i & 1) ? 0.5 : 0;
      const x = (i + phase) * NOISE_F;
      const z = ((j + odd) * NOISE_Z + phase * 0.55) * NOISE_F;
      const n1 = vnoise(x, z, 1);
      const n2 = vnoise(x * NOISE_OCT2 + 13.7, z * NOISE_OCT2 + 7.3, 2);
      let u = clamp((n1 * 0.68 + n2 * 0.32 - 0.22) / 0.56, 0, 1);
      u = u * u * (3 - 2 * u);
      return WAVE_AMP * u;
    }

    function draw() {
      if (!W || !H) return;
      if (prefPct(prefs.bgOpacity, 10) <= 0) return;   // 完全隐藏时不画
      const light = document.documentElement.getAttribute("data-theme") === "light";
      const spr = light ? sprLight : sprDark;
      const t0 = performance.now();
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      ctx.clearRect(0, 0, W, H);
      // v0.4.84: 高度场是噪声，相位已经包含在 waveOffset 里（不再有波环中心）
      const ws = bgWaveScale();
      for (let n = 0; n < units.length; n++) {
        const u = units[n];
        u.h = ws > 0 ? waveOffset(u.i, u.j) * ws : 0;
      }
      // 画家算法：只按底面位置排深度（从远到近贴图），**不能把高度 h 算进排序键**：
      // 旧键 d - h*sp（抬高就当更近）会让后排被抬高的板画在前排板之后，它的正面（深色盘片面）
      // 就压在前排板的顶面上，即「图层错误」。实际重叠处永远被前排挡住（后排正面只有高过前排
      // 顶面的部分才可见），所以「离相机更近 = 底面更近」恒成立，按 d 排就对了。
      units.sort((p, q) => q.d - p.d);
      let drawn = 0;
      if (spr) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);      // 设备像素：整数 1:1 拷贝
        const px = 0, py = 0, drop = S * DPR * cp;
        const cw = cv.width, chh = cv.height;
        for (let n = 0; n < units.length; n++) {
          const u = units[n];
          const X = u.bx * DPR + px - i0x;
          const Y = u.by * DPR - u.h * drop + py - i0y;
          if (X > cw || Y > chh || X + sprW < 0 || Y + sprH < 0) continue;
          ctx.drawImage(spr, Math.round(X), Math.round(Y));
          drawn++;
        }
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      }
      cv._msxBg.drawn = drawn;
      // 边缘淡出（destination-out：只削透明度，不盖内容）
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = fadeGrad;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = fadeSide;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = "source-over";
      // 阵列中部一层极淡的暖光（固定落点，不随滚轮移动）
      const gr = Math.max(300, Math.min(W, H) * 0.46);
      if (!glowGrad || glowGrad.__r !== gr) {
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, gr);
        if (light) {
          g.addColorStop(0, "rgba(255,252,240,0.22)");
          g.addColorStop(1, "rgba(255,252,240,0)");
        } else {
          g.addColorStop(0, "rgba(244,238,214,0.07)");
          g.addColorStop(1, "rgba(244,238,214,0)");
        }
        g.__r = gr; glowGrad = g;
      }
      // 固定落点投影到屏幕位置
      const gwx = GLOW_LANE * LANE_W, gwz = GLOW_ROW * ROW_D;
      const gsx = ox + S * (cy * gwx + sy * (gwz - ANCHOR_Z));
      const gsy = oy - S * (-sp * sy * gwx + cp * (0 - ANCHOR_Y) + sp * cy * (gwz - ANCHOR_Z));
      ctx.save();
      ctx.translate(gsx, gsy);
      ctx.fillStyle = glowGrad;
      ctx.fillRect(-gr, -gr, gr * 2, gr * 2);
      ctx.restore();
      cv._msxBg.drawMs = performance.now() - t0;
    }

    function frame(ts) {
      requestAnimationFrame(frame);
      if (!W || !H || document.hidden) return;
      if (!readerUI() || window.innerWidth <= 860) return;
      if (prefPct(prefs.bgOpacity, 10) <= 0) return;
      const reduced = !!(reduceMQ && reduceMQ.matches);
      if (reduced) {
        const theme = document.documentElement.getAttribute("data-theme");
        const key = theme + "|" + W + "x" + H + "|" + (theme === "light" ? lightOk : darkOk) + "|" + bgWaveScale();
        if (key !== stillKey) { stillKey = key; phase = 0; targetPhase = 0; easing = false; draw(); }   // 减少动态效果：始终定格在带起伏的同一帧
        return;
      }
      if (ts - lastFrame < 16) return;          // 缓动期间 60fps（0.05s 需要几帧才看得出平滑）
      if (!needsDraw && !easing) return;        // 没有新位移也不在缓动：定格，不空转
      lastFrame = ts;
      if (easing) {
        const t = clamp((ts - easeAt) / EASE_MS, 0, 1);
        const k = 1 - Math.pow(1 - t, 3);       // ease-out cubic：起步快、收尾稳
        phase = easeFrom + (targetPhase - easeFrom) * k;
        if (t >= 1) { phase = targetPhase; easing = false; }
      }
      needsDraw = easing;                       // 缓动未结束就继续画；结束的这一帧画完就停
      draw();
    }

    if (window.ResizeObserver) new ResizeObserver(measure).observe(cv);
    window.addEventListener("resize", measure);
    if (window.MutationObserver) {
      new MutationObserver(measure).observe(document.documentElement, { attributes: true, attributeFilter: ["data-ui", "data-theme"] });
    }
    measure();
    requestAnimationFrame(frame);
  })();

  /* ================= 启动 ================= */
  // 两道保险：关掉自动填充；把「本来就该是空的」输入框强制清空
  // （否则浏览器会把同源其它字段的值/表单状态灌进关键词、作者、搜索框）
  $$("input, textarea").forEach((e) => {
    e.setAttribute("autocomplete", "off");
    e.setAttribute("spellcheck", "false");
  });
  ["#kwInput", "#auInput", "#searchInput"].forEach((s) => { const e = $(s); if (e) e.value = ""; });

  $("#accentRow").innerHTML = ACCENTS.map(
    (c) => '<button class="sw" data-c="' + c + '" style="background:' + c + '"></button>').join("");
  applyPrefs();
  syncTabs();
  /* ================= 首次使用引导 ================= */
  // 只解决两件事：看什么、从哪来。AI 配置故意不放进来 —— 需要的人自己会去配，
  // 不需要的人被劝一次只会觉得烦。
  // 要不要弹由后端判定（本机吧列表 / 登录凭证 / 抓取记录都没有 且 没做过引导），
  // 不用 localStorage：换浏览器内核或清缓存不该让引导重新弹一遍。
  let introPage = 1;
  function introShow(p) {
    introPage = p || 1;
    $$("#intro .introPage").forEach((el) => { el.hidden = el.dataset.p !== String(introPage); });
    $$("#intro .introDots i").forEach((el, i) => el.classList.toggle("on", i + 1 === introPage));
    $("#introPrev").hidden = introPage <= 1;
    $("#introNext").textContent = introPage >= 2 ? "开始使用" : "下一步";
  }
  function openIntro() {
    const box = $("#intro");
    if (!box) return;
    box.hidden = false;
    document.body.classList.add("introOpen");
    introShow(1);
  }
  function closeIntro() {
    const box = $("#intro");
    if (box) box.hidden = true;
    document.body.classList.remove("introOpen");
  }
  // 无论"完成"还是"跳过"都记一次：不能每次启动都拦一遍
  function introDone() {
    api("/api/intro/done", { method: "POST", body: "{}" }).catch(function () {});
  }
  async function introFinish() {
    const picks = $$("#introChips .chip.on").map((b) => b.dataset.k);
    const extra = ($("#introNote").value || "").trim();
    let note = picks.length ? "我平时爱看：" + picks.join("、") : "";
    if (extra) note = note ? note + "。" + extra : extra;
    const prev = ($("#prefsNote").value || "").trim();
    if (note && prev) note = prev + "。" + note; else if (!note) note = prev;
    const bars = ($("#introBars").value || "").split("\n").map((x) => x.trim()).filter(Boolean);
    closeIntro();
    introDone();
    if (note && note !== prev) {
      if (await save("/api/settings", { prefs_note: note }, "保存偏好")) $("#prefsNote").value = note;
    }
    if (bars.length) {
      await save("/api/tieba", { bars: bars }, "保存吧列表");
      loadTiebaBars();
    }
    loadStatus();
    restartFeed();          // 刚配好就重取一屏，不用让用户再点刷新
  }
  async function maybeIntro() {
    try {
      const d = await api("/api/intro");
      if (d && d.show) openIntro();
    } catch (e) {}
  }
  $("#introX").onclick = () => { closeIntro(); introDone(); };
  $("#introSkip").onclick = () => { closeIntro(); introDone(); };
  $("#introPrev").onclick = () => introShow(introPage - 1);
  $("#introNext").onclick = () => { if (introPage >= 2) introFinish(); else introShow(introPage + 1); };
  $$("#introChips .chip").forEach((b) => (b.onclick = () => b.classList.toggle("on")));

  loadSettings();

  // 恢复到上次所在的视图与筛选（不再一律跳回信息流）
  const st0 = loadState();
  if (typeof st0.sort === "string" && st0.sort) { S.sort = st0.sort; $("#sortSel").value = S.sort; }
  if (typeof st0.src === "string") S.src = st0.src;
  const VIEWS = ["feed", "history", "saved", "live", "msg", "settings"];
  const v0 = VIEWS.indexOf(st0.view) >= 0 ? st0.view : "feed";
  if (v0 === "settings" && st0.sec) showSec(st0.sec);
  setView(v0);
  // 上次在搜索：接着搜，不把结果丢掉。这里必须用 restartFeed 而不是 loadFeed：
  // setView 刚刚已经用空搜索词发了一屏，S.loading=true 会把这次的 loadFeed 直接挡掉，
  // 之后 S.q 虽然挂上了、首屏却还是普通信息流 —— 搜索框和列表对不上。
  if (v0 === "feed" && st0.q) {
    S.q = st0.q;
    $("#searchInput").value = st0.q;
    restartFeed();
  }
  loadBlacklist();
  loadMachine();
  loadTiebaBars();
  loadConvs();
  loadChatHistory();      // 打开就把服务端已有的对话读回来（含当前会话标题）
  loadMessages();
  loadAccount();
  refreshFloatBall();
  // 未读角标 5 分钟刷一次(v0.3.1.55)。原来 60 秒一次, 而一次 /api/messages 要在贴吧翻
  // 4 个页面(登录态 + 回复我 + @我 + 又查一次登录态) —— 挂着不动就是 240 次/小时,
  // 正是把出口 IP 打成"刷站"的那股流量。角标晚几分钟不误事, 被拦了才真误事。
  setInterval(loadMessages, 300000);

  // 首次使用：判定权在后端（本机一条来源都没配 + 没做过引导）
  maybeIntro();

  /* ================= 页面租约 + 前端自动更新 ================= */
  // 页面租约：服务端据此知道「还有没有界面在跑」。全部离开后（3 秒宽限）才关停服务与悬浮球；
  // 浏览器崩溃发不出 leaving 时，看门狗按最后心跳超时收尾。
  const leaseToken = (window.crypto && crypto.randomUUID) ? crypto.randomUUID()
    : (Date.now().toString(36) + Math.random().toString(36).slice(2));
  function sendLease(action, keepalive) {
    const text = JSON.stringify({ action: action, token: leaseToken });
    if (keepalive && navigator.sendBeacon) {
      navigator.sendBeacon("/api/shutdown", new Blob([text], { type: "application/json" }));
      return;
    }
    fetch("/api/shutdown", { method: "POST", headers: { "Content-Type": "application/json" },
                             body: text, keepalive: !!keepalive }).catch(function () {});
  }
  sendLease("alive");
  window.addEventListener("pageshow", () => sendLease("alive"));
  window.addEventListener("pagehide", () => sendLease("leaving", true));
  // 后台隐藏页的定时器会被节流到约 1 分钟，间隔取 30 秒、服务端宽限 150 秒
  setInterval(() => sendLease("alive"), 30000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) sendLease("alive"); });

  // 前端文件指纹变了就自动重载（改了 index.html/app.js/style.css 不用手动 Ctrl+F5）
  let uiVer = null;
  setInterval(async () => {
    try {
      const r = await fetch("/api/ui_version", { cache: "no-store" });
      const d = await r.json();
      if (!uiVer) { uiVer = d.version; return; }
      if (d.version && d.version !== uiVer) location.reload();
    } catch (e) {}
  }, 30000);
})();
