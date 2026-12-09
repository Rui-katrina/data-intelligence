/* ============================================================
   DATA / INTELLIGENCE — 共享框架
   导航、页脚、设置、Toast、动效、ECharts 加载兜底
   ============================================================ */

(function (global) {
  "use strict";

  const DI = global.DI || (global.DI = {});
  const ui = (DI.ui = DI.ui || {});

  const PAGES = [
    { key: "home", no: "01", label: "DASHBOARD", href: "index.html" },
    { key: "data", no: "02", label: "DATA CENTER", href: "data-center.html" },
    { key: "cleaning", no: "03", label: "CLEANING", href: "cleaning.html" },
    { key: "analysis", no: "04", label: "ANALYSIS", href: "analysis.html" },
    { key: "ai", no: "05", label: "AI INTELLIGENCE", href: "ai.html" },
    { key: "results", no: "06", label: "RESULTS", href: "results.html" }
  ];

  function currentPage() {
    return document.body.getAttribute("data-page") || "home";
  }

  function navLinks() {
    return PAGES.map(function (p) {
      return `<a href="${p.href}" data-nav="${p.key}"><span>${p.no}</span>${p.label}</a>`;
    }).join("");
  }

  function mountHeader() {
    const host = document.getElementById("app-header");
    if (!host) return;
    host.innerHTML = `
      <div class="topbar">
        <div class="shell topbar-inner">
          <span>DATA / INTELLIGENCE — ANALYTICS SYSTEM</span>
          <span class="topbar-right">
            <span><span class="live-dot"></span>${DI.api && DI.api.config.mode === "live" ? "LIVE · FASTAPI CONNECTED" : "PROTOTYPE · DEMO DATA"}</span>
            <span id="sys-clock">--:--:-- CST</span>
          </span>
        </div>
      </div>
      <header class="site-header">
        <div class="shell header-inner">
          <a class="brand" href="index.html" aria-label="DATA / INTELLIGENCE 首页">DATA<span class="brand-slash">/</span>INTELLIGENCE</a>
          <nav class="main-nav" aria-label="主导航">${navLinks()}</nav>
          <div class="header-actions">
            <button class="header-settings" data-open-settings type="button">SETTINGS</button>
            <a class="btn btn-sm btn-solid" href="analysis.html">START ANALYSIS <span class="arw">→</span></a>
            <button class="menu-toggle" id="menu-toggle" type="button" aria-label="打开菜单" aria-expanded="false" aria-controls="mobile-nav">
              <span></span><span></span>
            </button>
          </div>
        </div>
      </header>
      <nav class="mobile-nav" id="mobile-nav" aria-label="移动端导航">
        ${PAGES.map(function (p) {
          return `<a href="${p.href}" data-nav="${p.key}"><span>${p.no}</span>${p.label}</a>`;
        }).join("")}
        <button class="text-btn mt-24" data-open-settings type="button">SYSTEM SETTINGS / 用户设置</button>
        <p class="mobile-foot">FROM DATA TO INTELLIGENCE. · V1.0</p>
      </nav>
    `;

    const page = currentPage();
    host.querySelectorAll("[data-nav]").forEach(function (a) {
      if (a.getAttribute("data-nav") === page) {
        a.classList.add("active");
        a.setAttribute("aria-current", "page");
      }
    });

    const toggle = document.getElementById("menu-toggle");
    const mobile = document.getElementById("mobile-nav");
    if (toggle && mobile) {
      toggle.addEventListener("click", function () {
        const open = document.body.classList.toggle("menu-open");
        toggle.setAttribute("aria-expanded", open ? "true" : "false");
        toggle.setAttribute("aria-label", open ? "关闭菜单" : "打开菜单");
      });
      mobile.querySelectorAll("a").forEach(function (a) {
        a.addEventListener("click", function () {
          document.body.classList.remove("menu-open");
          toggle.setAttribute("aria-expanded", "false");
        });
      });
      document.addEventListener("keydown", function (e) {
        if (e.key === "Escape" && document.body.classList.contains("menu-open")) {
          document.body.classList.remove("menu-open");
          toggle.setAttribute("aria-expanded", "false");
        }
      });
    }
  }

  function mountFooter() {
    const host = document.getElementById("app-footer");
    if (!host) return;
    host.innerHTML = `
      <footer class="site-footer">
        <div class="shell">
          <div class="footer-top">
            <p class="footer-kicker">FROM DATA<br>TO <span>INTELLIGENCE.</span></p>
            <div class="footer-col">
              <h4>PLATFORM</h4>
              <a href="data-center.html">数据中心 / Data Center</a>
              <a href="cleaning.html">数据清洗 / Cleaning</a>
              <a href="analysis.html">分析工作室 / Studio</a>
              <a href="results.html">结果中心 / Results</a>
            </div>
            <div class="footer-col">
              <h4>METHODS</h4>
              <a href="analysis.html?type=ttest">T-Test / t 检验</a>
              <a href="analysis.html?type=chi">Chi-Square / 卡方</a>
              <a href="analysis.html?type=explanatory">Regression / 回归</a>
              <a href="analysis.html?type=clustering">Clustering / 聚类</a>
            </div>
            <div class="footer-col">
              <h4>SYSTEM</h4>
              <p>前端原型 · V1.0</p>
              <p>API MODE · ${DI.api ? DI.api.config.mode.toUpperCase() : "MOCK"}</p>
              <p>FASTAPI READY</p>
            </div>
          </div>
          <div class="footer-bottom">
            <span>© 2026 DATA / INTELLIGENCE</span>
            <span>FROM DATA TO INTELLIGENCE.</span>
          </div>
        </div>
      </footer>
    `;
  }

  function mountExtras() {
    if (!document.querySelector(".toast-stack")) {
      const stack = document.createElement("div");
      stack.className = "toast-stack";
      stack.id = "toast-stack";
      stack.setAttribute("aria-live", "polite");
      document.body.appendChild(stack);
    }

    if (!document.getElementById("settings-dialog")) {
      const dlg = document.createElement("dialog");
      dlg.className = "editorial-dialog";
      dlg.id = "settings-dialog";
      dlg.innerHTML = `
        <div class="dialog-head">
          <h2>SYSTEM SETTINGS / 用户设置</h2>
          <button class="dialog-close" data-close-settings type="button" aria-label="关闭">×</button>
        </div>
        <div class="dialog-body">
          <div class="between" style="padding-bottom:12px;border-bottom:1px solid var(--line);">
            <span class="field-label">API MODE</span>
            ${DI.api && DI.api.config.mode === "live"
              ? '<span class="tag tag--blue">LIVE / 真实模型</span>'
              : '<span class="tag tag--blue">MOCK / 前端演示</span>'}
          </div>
          <div class="between" style="padding:12px 0;border-bottom:1px solid var(--line);">
            <span class="field-label">API BASE URL</span>
            <span class="mono" style="font-size:10px;">${DI.api ? DI.api.config.baseUrl : "http://127.0.0.1:8000/api"}</span>
          </div>
          <p class="body-s mt-16">
            ${DI.api && DI.api.config.mode === "live"
              ? "LIVE 模式：问题、字段结构与最近 5 行样本会发送到后端模型。"
              : "结果标记为 DEMO；接入 FastAPI 后返回真实计算结果。"}
          </p>
          <p class="table-note mt-8">
            切换 LIVE：在 URL 加 <span class="mono">?api=live&amp;apiBase=https://your-backend/api</span>
          </p>
          <label class="checkline mt-16">
            <input type="checkbox" id="opt-reduce-motion">
            <span>减少界面动效（覆盖系统设置）</span>
          </label>
          <div class="mt-24" style="border-top:1px solid var(--line);padding-top:16px;">
            <p class="field-label" style="margin-bottom:8px;">LOCAL STATE / 本地数据</p>
            <p class="body-s mb-16">清除后，上传的数据集、清洗版本与自定义分析任务将全部从浏览器移除。</p>
            <button class="btn btn-sm btn-ghost" id="clear-demo-data" type="button">CLEAR LOCAL DATA</button>
          </div>
        </div>
        <div class="dialog-foot">
          <button class="btn btn-sm btn-solid" data-close-settings type="button">CLOSE</button>
        </div>
      `;
      document.body.appendChild(dlg);

      dlg.addEventListener("click", function (e) {
        if (e.target === dlg) dlg.close();
      });
      dlg.querySelectorAll("[data-close-settings]").forEach(function (btn) {
        btn.addEventListener("click", function () { dlg.close(); });
      });

      const motion = dlg.querySelector("#opt-reduce-motion");
      motion.checked = document.documentElement.classList.contains("reduce-motion");
      motion.addEventListener("change", function () {
        document.documentElement.classList.toggle("reduce-motion", motion.checked);
      });

      dlg.querySelector("#clear-demo-data").addEventListener("click", function () {
        DI.data.Store.clearDemoState();
        toast("本地数据已清除，即将刷新。", "success");
        setTimeout(function () { location.reload(); }, 700);
      });
    }

    document.addEventListener("click", function (e) {
      const trigger = e.target.closest("[data-open-settings]");
      if (!trigger) return;
      const dlg = document.getElementById("settings-dialog");
      if (dlg && !dlg.open) dlg.showModal();
      document.body.classList.remove("menu-open");
    });
  }

  function startClock() {
    const el = document.getElementById("sys-clock");
    if (!el) return;
    const tick = function () {
      const d = new Date();
      const pad = function (n) { return String(n).padStart(2, "0"); };
      el.textContent = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())} CST`;
    };
    tick();
    setInterval(tick, 1000);
  }

  function toast(message, type) {
    let stack = document.querySelector(".toast-stack");
    if (!stack) {
      stack = document.createElement("div");
      stack.className = "toast-stack";
      stack.id = "toast-stack";
      document.body.appendChild(stack);
    }
    const el = document.createElement("div");
    el.className = "toast" + (type ? " toast--" + type : "");
    el.setAttribute("role", "status");
    el.innerHTML = `<span>${message}</span>`;
    stack.appendChild(el);
    setTimeout(function () {
      el.style.opacity = "0";
      el.style.transform = "translateY(6px)";
      el.style.transition = "opacity .24s, transform .24s";
      setTimeout(function () { el.remove(); }, 260);
    }, 3400);
  }

  ui.toast = toast;

  ui.escape = function (s) { return DI.data.escapeHtml(s); };

  ui.formatDate = function (iso) {
    if (!iso) return "—";
    return String(iso).replace("T", " ").slice(0, 16);
  };

  ui.relativeTime = function (iso) {
    if (!iso) return "—";
    const t = new Date(String(iso).replace(" ", "T")).getTime();
    if (Number.isNaN(t)) return String(iso);
    const diff = Date.now() - t;
    if (diff < 0) return "刚刚";
    const min = Math.floor(diff / 60000);
    if (min < 60) return min + " 分钟前";
    const hour = Math.floor(min / 60);
    if (hour < 24) return hour + " 小时前";
    const day = Math.floor(hour / 24);
    if (day < 30) return day + " 天前";
    return String(iso).slice(0, 10);
  };

  ui.typeLabel = function (type) {
    return { number: "数值", text: "文本", date: "日期", bool: "布尔" }[type] || type;
  };

  ui.typeClass = function (type) {
    return { number: "type-pill--num", text: "type-pill--text", date: "type-pill--date", bool: "type-pill--bool" }[type] || "";
  };

  ui.statusLabel = function (status) {
    return { COMPLETED: "已完成", RUNNING: "运行中", FAILED: "失败", PENDING: "等待中" }[status] || status;
  };

  ui.datasetOptions = function (select, options) {
    if (!select) return;
    const opts = options || {};
    const current = opts.value || DI.data.Store.currentDatasetId();
    const list = DI.data.Store.list();
    select.innerHTML = list.map(function (d) {
      return `<option value="${d.id}" ${d.id === current ? "selected" : ""}>${ui.escape(d.name)} · ${d.rowCount} × ${d.columnCount}</option>`;
    }).join("");
    if (!select.value && list[0]) select.value = list[0].id;
  };

  ui.columnOptions = function (dataset, type) {
    if (!dataset) return [];
    return dataset.columns.filter(function (c) {
      if (!type) return true;
      if (type === "number") return c.type === "number";
      if (type === "category") {
        if (c.type !== "number") return true;
        return true;
      }
      return c.type === type;
    });
  };

  /* ---------------- ECharts 兜底加载 ---------------- */

  const chartQueue = [];
  let chartFlushed = false;

  function flushCharts() {
    if (chartFlushed) return;
    chartFlushed = true;
    while (chartQueue.length) {
      const fn = chartQueue.shift();
      try { fn(); } catch (e) { /* ignore */ }
    }
  }

  function loadFallbackChartLib() {
    if (global.echarts) { flushCharts(); return; }
    const urls = [
      "https://cdn.staticfile.net/echarts/5.5.1/echarts.min.js",
      "https://unpkg.com/echarts@5.5.1/dist/echarts.min.js"
    ];
    let idx = 0;
    const next = function () {
      if (idx >= urls.length) { flushCharts(); return; }
      const script = document.createElement("script");
      script.src = urls[idx++];
      script.onload = function () { flushCharts(); };
      script.onerror = function () { next(); };
      document.head.appendChild(script);
    };
    next();
    setTimeout(flushCharts, 6000);
  }

  ui.whenCharts = function (cb) {
    if (global.echarts) {
      cb();
      return;
    }
    chartQueue.push(cb);
    if (!chartFlushed) loadFallbackChartLib();
  };

  /* ---------------- 滚动入场 ---------------- */

  function setupReveal() {
    const els = document.querySelectorAll("[data-reveal]");
    if (!els.length) return;
    if (!("IntersectionObserver" in global)) {
      els.forEach(function (el) { el.style.opacity = "1"; });
      return;
    }
    els.forEach(function (el) { el.classList.add("will-reveal"); });
    const io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("revealed");
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: "0px 0px -40px 0px" });
    els.forEach(function (el) { io.observe(el); });
  }

  /* ---------------- 初始化 ---------------- */

  // 开发用：?reset=1 清除浏览器中的上传、清洗版本与自定义任务
  if (new URLSearchParams(location.search).get("reset") === "1" && DI.data && DI.data.Store) {
    DI.data.Store.clearDemoState();
    location.replace("index.html");
    return;
  }

  mountHeader();
  mountFooter();
  mountExtras();
  startClock();
  setupReveal();

  if (global.echarts) {
    chartFlushed = true;
  }

  // 供页面脚本判断是否存在真实的图表容器
  ui.hasCharts = function () {
    return document.querySelector(".chart") !== null;
  };
})(window);
