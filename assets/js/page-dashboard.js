/* ============================================================
   Dashboard — 首页数据装配
   ============================================================ */

(function () {
  "use strict";

  const D = window.DI.data;
  const U = window.DI.ui;

  function countUp(el, target, pad) {
    if (!el) return;
    const reduce = document.documentElement.classList.contains("reduce-motion") ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const render = function (n) {
      el.textContent = pad ? String(n).padStart(2, "0") : D.fmtNum(n);
    };
    if (reduce || target === 0) {
      render(target);
      return;
    }
    const start = performance.now();
    const duration = 780;
    const from = 0;
    const step = function (now) {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      render(Math.round(from + (target - from) * eased));
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function renderStats() {
    const datasets = D.Store.list();
    const tasks = D.Store.tasks();
    const columns = datasets.reduce(function (acc, d) { return acc + (d.columnCount || 0); }, 0);
    const done = tasks.filter(function (t) { return t.status === "COMPLETED"; }).length;

    countUp(document.getElementById("stat-datasets"), datasets.length, true);
    countUp(document.getElementById("stat-tasks"), tasks.length, true);
    countUp(document.getElementById("stat-columns"), columns, false);

    const delta = document.getElementById("stat-task-delta");
    if (delta) {
      delta.textContent = done === tasks.length
        ? "COMPLETED"
        : done + " / " + tasks.length;
    }
  }

  function renderDatasets() {
    const host = document.getElementById("recent-datasets");
    if (!host) return;
    const list = D.Store.list().slice(0, 4);
    if (!list.length) {
      host.innerHTML = '<div class="empty-state"><p class="h3">还没有数据集</p><p class="body-s">前往数据中心上传 CSV 或 Excel 文件。</p></div>';
      return;
    }
    host.innerHTML = list.map(function (d, i) {
      const sourceTag = d.source === "upload"
        ? '<span class="tag tag--red">UPLOAD</span>'
        : '<span class="tag">DEMO</span>';
      return `
        <a class="dataset-row" href="data-center.html?dataset=${encodeURIComponent(d.id)}">
          <span class="idx">${String(i + 1).padStart(2, "0")}</span>
          <span class="dataset-name"><span class="nm">${D.escapeHtml(d.name)}</span>${sourceTag}</span>
          <span class="dataset-meta">${D.fmtNum(d.rowCount)} × ${d.columnCount}</span>
          <span class="dataset-meta">${d.format}</span>
          <span class="dataset-meta">${String(d.createdAt).slice(5, 10).replace("-", ".")}</span>
          <span class="arw">→</span>
        </a>
      `;
    }).join("");
  }

  function renderTasks() {
    const host = document.getElementById("recent-tasks");
    if (!host) return;
    const list = D.Store.tasks().slice(0, 5);
    if (!list.length) {
      host.innerHTML = '<div class="empty-state"><p class="h3">还没有分析任务</p><p class="body-s">在分析工作室运行第一次分析。</p></div>';
      return;
    }
    host.innerHTML = list.map(function (t, i) {
      const statusClass = t.status === "COMPLETED" ? "status-dot--blue" :
        t.status === "RUNNING" ? "status-dot--red" : "";
      const statusText = t.status === "COMPLETED" ? "COMPLETED" :
        t.status === "RUNNING" ? "RUNNING" : (t.status || "PENDING");
      return `
        <a class="task-row" href="results.html?task=${encodeURIComponent(t.id || t.type || "ttest")}">
          <span class="t-idx">${String(i + 1).padStart(2, "0")}</span>
          <span>
            <span class="task-name">${D.escapeHtml(t.name)}</span>
            <span class="task-sub">${D.escapeHtml(t.id)} · ${D.escapeHtml(t.typeName || "")} · ${U.relativeTime(t.createdAt)}</span>
          </span>
          <span class="tag"><span class="status-dot ${statusClass}"></span>${statusText}</span>
        </a>
      `;
    }).join("");
  }

  renderStats();
  renderDatasets();
  renderTasks();
})();
