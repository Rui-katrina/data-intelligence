/* ============================================================
   Results — 报告式结果渲染、任务切换与导出
   ============================================================ */

(function () {
  "use strict";

  const D = window.DI.data;
  const U = window.DI.ui;
  const Store = D.Store;

  const el = {
    select: document.getElementById("result-select"),
    demoTag: document.getElementById("demo-tag"),
    demoBanner: document.getElementById("demo-banner"),
    title: document.getElementById("report-title"),
    sub: document.getElementById("report-sub"),
    meta: document.getElementById("report-meta"),
    metrics: document.getElementById("metric-band"),
    charts: document.getElementById("chart-grid"),
    figureNote: document.getElementById("figure-note"),
    tableNoteLabel: document.getElementById("table-note-label"),
    tables: document.getElementById("table-stack"),
    readout: document.getElementById("ai-readout"),
    methodRows: document.getElementById("method-rows"),
    methodNote: document.getElementById("method-note"),
    metaTasks: document.getElementById("meta-tasks"),
    exportToggle: document.getElementById("export-toggle"),
    exportMenu: document.getElementById("export-menu")
  };

  const tasks = Store.tasks();
  let currentTask = null;
  let currentResult = null;

  const ENDPOINT_LABEL = {
    ttest: "/api/analysis/ttest",
    chi: "/api/analysis/chi-square",
    explanatory: "/api/analysis/explanatory-regression",
    predictive: "/api/analysis/predictive-regression",
    classification: "/api/analysis/classification",
    clustering: "/api/analysis/clustering"
  };

  function toneClass(tone) {
    return tone === "blue" ? "is-blue" : tone === "red" ? "is-red" : "";
  }

  function renderOptions() {
    el.select.innerHTML = tasks.map(function (t) {
      return `<option value="${t.id}">${D.escapeHtml(t.id)} · ${D.escapeHtml(t.name)} · ${D.escapeHtml(t.typeName || t.type)}</option>`;
    }).join("");
    el.metaTasks.textContent = String(tasks.length).padStart(2, "0");
  }

  function findTask(param) {
    if (!param) return tasks[0];
    return tasks.filter(function (t) { return t.id === param; })[0] ||
      tasks.filter(function (t) { return t.type === param; })[0] ||
      tasks[0];
  }

  function renderReport(task) {
    currentTask = task;
    const stored = Store.getResult(task.id);
    const live = !!stored;
    const result = JSON.parse(JSON.stringify(stored || DI.mockResults.get(task.type)));
    result.taskId = task.id;
    result.datasetName = task.datasetName || result.datasetName;
    result.datasetId = task.datasetId || result.datasetId;
    result.completedAt = task.createdAt || result.completedAt;
    currentResult = result;

    el.select.value = task.id;
    el.title.textContent = result.title;
    el.sub.textContent = result.subtitle;
    el.demoTag.textContent = (live ? "LIVE · " : "DEMO · ") + result.typeName;

    if (el.demoBanner) {
      el.demoBanner.classList.toggle("demo-banner--live", live);
      el.demoBanner.innerHTML = live
        ? '<strong>LIVE</strong><span>本报告由 FastAPI 后端基于当前数据集实时计算生成，数值为真实统计结果。</span>'
        : '<strong>DEMO</strong><span>本页当前为界面演示数据。在分析工作室以 live 模式运行分析后，此处将显示真实结果。</span>';
    }

    el.meta.innerHTML = [
      ["TASK ID", task.id],
      ["DATASET", result.datasetName],
      ["METHOD", result.method],
      ["VARIABLES", result.variables],
      ["COMPLETED", result.completedAt],
      ["STATUS", live ? "COMPLETED / LIVE" : "COMPLETED / DEMO"]
    ].map(function (row) {
      return `<div class="rm-row"><span>${D.escapeHtml(row[0])}</span><b>${D.escapeHtml(row[1])}</b></div>`;
    }).join("");

    el.metrics.innerHTML = result.metrics.map(function (m) {
      return `
        <div class="metric-cell">
          <div class="m-label"><span>${D.escapeHtml(m.label)}</span><span>METRIC</span></div>
          <div class="m-value ${toneClass(m.tone)}">${D.escapeHtml(m.value)}</div>
          <div class="m-note">${D.escapeHtml(m.note)}</div>
        </div>
      `;
    }).join("");

    el.figureNote.textContent = result.charts.length + " FIGURE" + (result.charts.length > 1 ? "S" : "") + (live ? " · LIVE OUTPUT" : " · DEMO OUTPUT");
    if (el.tableNoteLabel) {
      el.tableNoteLabel.textContent = live ? "NUMERIC VALUES FROM FASTAPI" : "NUMERIC VALUES ARE DEMO";
    }

    el.charts.innerHTML = result.charts.map(function (chart, i) {
      const size = chart.height === "sm" ? "chart--sm" : chart.height === "lg" ? "chart--lg" : "";
      return `
        <figure class="chart-panel">
          <div class="chart-panel-head">
            <span>${D.escapeHtml(chart.title)}</span>
            <span>FIG. 0${i + 1}</span>
          </div>
          <div class="chart ${size}" id="res-chart-${i}"></div>
          <figcaption class="chart-caption">${D.escapeHtml(chart.caption)}</figcaption>
        </figure>
      `;
    }).join("");

    renderTables(result);
    renderReadout(result);
    renderMethod(result);
    updateUrl(task.id);

    U.whenCharts(function () {
      result.charts.forEach(function (chart, i) {
        const target = document.getElementById("res-chart-" + i);
        if (target) window.DI.charts.render(target, chart.kind, result);
      });
    });
  }

  /* ---------------- 统计表 ---------------- */

  function tablePanel(title, index, inner) {
    return `
      <div class="table-wrap">
        <div class="table-panel-head">
          <strong>${D.escapeHtml(title)}</strong>
          <span>TABLE 0${index}</span>
        </div>
        ${inner}
      </div>
    `;
  }

  function renderTables(result) {
    let index = 1;
    let html = "";

    if (result.coefficients) {
      const rows = result.coefficients.map(function (coef) {
        const sigClass = coef.sig === "pos" ? "sig" : coef.sig === "neg" ? "sig-red" : "";
        const barClass = coef.sig === "pos" ? "pos" : coef.sig === "neg" ? "neg" : "";
        return `
          <tr>
            <td><span class="coef-var"><i class="${barClass}"></i>${D.escapeHtml(coef.name)}</span></td>
            <td class="${sigClass}">${D.escapeHtml(coef.estimate)}</td>
            <td>${D.escapeHtml(coef.se)}</td>
            <td>${D.escapeHtml(coef.t)}</td>
            <td class="${sigClass}">${D.escapeHtml(coef.p)}</td>
            <td>${D.escapeHtml(coef.ci)}</td>
          </tr>
        `;
      }).join("");
      html += tablePanel("回归系数与显著性", index, `
        <table class="coef-table">
          <thead><tr><th>VARIABLE</th><th>ESTIMATE</th><th>STD. ERROR</th><th>T VALUE</th><th>P VALUE</th><th>95% CI</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      `);
      index += 1;
    }

    (result.tables || []).forEach(function (table) {
      const numeric = table.numeric || [];
      const head = table.columns.map(function (c, i) {
        return `<th class="${numeric.indexOf(i) >= 0 ? "is-num" : ""}">${D.escapeHtml(c)}</th>`;
      }).join("");
      const body = table.rows.map(function (row) {
        return `<tr>${row.map(function (cell, i) {
          return `<td class="${numeric.indexOf(i) >= 0 ? "is-num" : ""}">${D.escapeHtml(cell)}</td>`;
        }).join("")}</tr>`;
      }).join("");
      html += tablePanel(table.title, index, `
        <table class="data-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>
      `);
      index += 1;
    });

    el.tables.innerHTML = html || '<div class="empty-state">该结果没有统计表。</div>';
  }

  /* ---------------- AI 解读 ---------------- */

  function renderReadout(result) {
    const interp = result.interpretation;
    const followups = (interp.followups || []).map(function (f) {
      const href = "ai.html?dataset=" + encodeURIComponent(result.datasetId) + "&q=" + encodeURIComponent(f);
      return `<a class="chip" href="${href}">${D.escapeHtml(f)}</a>`;
    }).join("");

    el.readout.innerHTML = `
      <div class="ai-readout-head">
        <span class="tag tag--blue">AI</span>
        <h3>INTERPRETATION / 结果解读</h3>
        <span class="tag tag--red" style="margin-left:auto;">DEMO CONTEXT</span>
      </div>
      <p class="lede">${D.escapeHtml(interp.summary)}</p>
      ${interp.sections.map(function (s, i) {
        return `<div class="ai-block"><h4><span>0${i + 1}</span>${D.escapeHtml(s.h)}</h4><p>${D.escapeHtml(s.p)}</p></div>`;
      }).join("")}
      <p class="ai-caveat"><strong class="mono red" style="font-size:8px;letter-spacing:.08em;">LIMITATION ·</strong> ${D.escapeHtml(interp.caveat)}</p>
      <div class="ai-followups" style="margin-top:16px;">
        ${followups}
        <a class="chip" href="ai.html?dataset=${encodeURIComponent(result.datasetId)}">ASK AI INTELLIGENCE →</a>
      </div>
    `;
  }

  /* ---------------- 方法信息 ---------------- */

  function renderMethod(result) {
    const endpoint = ENDPOINT_LABEL[result.key] || "/api/analysis/{type}";
    el.methodRows.innerHTML = [
      ["METHOD", result.method],
      ["DATASET", result.datasetName],
      ["VARIABLES", result.variables],
      ["API ENDPOINT", endpoint],
      ["RESULT FORMAT", "JSON → metrics / tables / figures / interpretation"],
      ["ENGINE", "SciPy · statsmodels · scikit-learn"]
    ].map(function (row) {
      return `<div class="rm-row"><span>${D.escapeHtml(row[0])}</span><b>${D.escapeHtml(row[1])}</b></div>`;
    }).join("");
    el.methodNote.textContent = result.interpretation.caveat + " 当前数值为演示输出，接入后端后将替换为真实计算结构。";
  }

  function updateUrl(id) {
    const url = new URL(location.href);
    url.searchParams.set("task", id);
    history.replaceState(null, "", url);
  }

  /* ---------------- 导出 ---------------- */

  function exportJSON() {
    if (!currentTask || !currentResult) return;
    const payload = {
      demo: !Store.getResult(currentTask.id),
      exportedAt: new Date().toISOString(),
      task: currentTask,
      result: currentResult
    };
    D.download(`DI_result_${currentTask.id}.json`, JSON.stringify(payload, null, 2), "application/json");
    U.toast("已导出 JSON 结果。", "success");
  }

  function exportMetrics() {
    if (!currentResult) return;
    const lines = ["metric,value,note"];
    currentResult.metrics.forEach(function (m) {
      const note = String(m.note || "").replace(/"/g, '""');
      lines.push(`"${m.label}","${m.value}","${note}"`);
    });
    D.download(`DI_metrics_${currentTask.id}.csv`, "\uFEFF" + lines.join("\n"), "text/csv;charset=utf-8");
    U.toast("已导出指标 CSV。", "success");
  }

  function exportMarkdown() {
    if (!currentTask || !currentResult) return;
    const r = currentResult;
    let md = `# ${r.title}\n\n`;
    md += `- 任务：${currentTask.id}\n- 数据集：${r.datasetName}\n- 方法：${r.method}\n- 变量：${r.variables}\n- 时间：${r.completedAt}\n\n`;
    md += Store.getResult(currentTask.id)
      ? "> 本报告由 FastAPI 后端基于真实数据计算生成。\n\n"
      : "> 演示数据，非真实统计计算结果。\n\n";
    md += "## 核心指标\n\n| 指标 | 数值 | 说明 |\n| --- | --- | --- |\n";
    r.metrics.forEach(function (m) { md += `| ${m.label} | ${m.value} | ${m.note} |\n`; });
    md += "\n## AI 解读\n\n" + r.interpretation.summary + "\n\n";
    r.interpretation.sections.forEach(function (s) {
      md += `### ${s.h}\n\n${s.p}\n\n`;
    });
    md += `## 局限性\n\n${r.interpretation.caveat}\n\n`;
    md += "## 后续建议\n\n" + (r.interpretation.followups || []).map(function (f) { return "- " + f; }).join("\n") + "\n";
    D.download(`DI_report_${currentTask.id}.md`, md, "text/markdown;charset=utf-8");
    U.toast("已导出 Markdown 报告。", "success");
  }

  el.exportToggle.addEventListener("click", function (e) {
    e.stopPropagation();
    el.exportMenu.classList.toggle("open");
  });

  el.exportMenu.querySelectorAll("[data-export]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      const type = btn.getAttribute("data-export");
      el.exportMenu.classList.remove("open");
      if (type === "json") exportJSON();
      if (type === "metrics") exportMetrics();
      if (type === "markdown") exportMarkdown();
      if (type === "print") window.print();
    });
  });

  document.addEventListener("click", function (e) {
    if (!e.target.closest(".export-menu")) el.exportMenu.classList.remove("open");
  });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") el.exportMenu.classList.remove("open");
  });

  el.select.addEventListener("change", function () {
    const task = tasks.filter(function (t) { return t.id === el.select.value; })[0];
    if (task) renderReport(task);
  });

  /* ---------------- 初始化 ---------------- */

  renderOptions();
  const param = new URLSearchParams(location.search).get("task");
  const initialTask = findTask(param);
  if (initialTask) renderReport(initialTask);
})();
