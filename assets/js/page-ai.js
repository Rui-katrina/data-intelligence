/* ============================================================
   AI Intelligence — 自然语言提问、结构化解读与报告导出
   ============================================================ */

(function () {
  "use strict";

  const D = window.DI.data;
  const U = window.DI.ui;
  const Store = D.Store;

  const el = {
    dataset: document.getElementById("ai-dataset"),
    datasetMeta: document.getElementById("ai-dataset-meta"),
    schema: document.getElementById("ai-schema"),
    transcript: document.getElementById("ai-transcript"),
    input: document.getElementById("ai-input"),
    send: document.getElementById("ai-send"),
    newChat: document.getElementById("new-chat"),
    report: document.getElementById("generate-report"),
    status: document.getElementById("ai-status-label"),
    metaContext: document.getElementById("meta-context"),
    suggestions: document.getElementById("ai-suggestions")
  };

  let datasetId = new URLSearchParams(location.search).get("dataset") || Store.currentDatasetId();
  let busy = false;
  let turns = [];
  let chartSeq = 0;

  const WELCOME = `
    <div class="ai-welcome" data-welcome>
      <p class="eyebrow">NATURAL LANGUAGE ANALYST · V1.0</p>
      <h2 class="ai-welcome-title">Ask your data.<br><em>Get an explanation.</em></h2>
      <p class="lede">选择数据集，直接提问。</p>
      <div class="ai-followups" style="margin-top:20px;">
        <button type="button" class="chip" data-quick="帮我分析这份数据">帮我分析这份数据</button>
        <button type="button" class="chip" data-quick="哪些因素对销售额影响最大？">哪些因素影响最大？</button>
        <button type="button" class="chip" data-quick="比较两个群体是否存在显著差异">比较两个群体</button>
        <button type="button" class="chip" data-quick="帮我发现数据中的异常">发现数据异常</button>
      </div>
    </div>
  `;

  function timeNow() {
    const d = new Date();
    const p = function (n) { return String(n).padStart(2, "0"); };
    return `${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function readyStatus() {
    return window.DI.api && window.DI.api.config.mode === "live"
      ? "LIVE · MODEL CONNECTED"
      : "ONLINE · CONTEXT READY";
  }

  function snapshotContext() {
    const ds = Store.get(datasetId);
    if (!ds) return null;
    return {
      id: ds.id,
      name: ds.name,
      rows: ds.rows.length,
      columns: ds.columns.length
    };
  }

  function renderContext() {
    const list = Store.list();
    if (!list.some(function (d) { return d.id === datasetId; })) datasetId = list[0] && list[0].id;
    el.dataset.innerHTML = list.map(function (d) {
      return `<option value="${d.id}" ${d.id === datasetId ? "selected" : ""}>${D.escapeHtml(d.name)}</option>`;
    }).join("");
    const ds = Store.get(datasetId);
    if (!ds) return;
    Store.setCurrentDatasetId(datasetId);
    const profile = D.profile(ds);
    el.datasetMeta.textContent = `${D.fmtNum(ds.rows.length)} ROWS · ${ds.columns.length} COLS · ${D.fmtPct(profile.completeness)} COMPLETE`;
    el.metaContext.textContent = ds.name;
    el.schema.innerHTML = profile.fields.map(function (f) {
      return `<div class="ctx-field"><span>${D.escapeHtml(f.name)}</span><em>${U.typeLabel(f.type)} · ${f.missing ? f.missing + " NULL" : "OK"}</em></div>`;
    }).join("");
    el.status.textContent = readyStatus();
  }

  function scrollBottom() {
    el.transcript.scrollTo({ top: el.transcript.scrollHeight, behavior: "smooth" });
  }

  function appendUser(text, ctx) {
    const node = document.createElement("div");
    node.className = "msg-user";
    node.innerHTML = `
      <div class="mu-label">YOU · ${timeNow()} · ${D.escapeHtml(ctx ? ctx.name : "NO CONTEXT")}</div>
      <div>${D.escapeHtml(text)}</div>
    `;
    el.transcript.appendChild(node);
    scrollBottom();
  }

  function appendThinking() {
    const node = document.createElement("div");
    node.className = "ai-thinking";
    node.innerHTML = '<span class="pulse"></span><span class="think-text">READING DATASET CONTEXT…</span>';
    el.transcript.appendChild(node);
    scrollBottom();
    const steps = [
      "READING DATASET CONTEXT…",
      "CHECKING STRUCTURE & MISSING VALUES…",
      "COMPOSING REPORT-STYLE ANSWER…"
    ];
    let i = 0;
    const timer = setInterval(function () {
      i = Math.min(i + 1, steps.length - 1);
      const label = node.querySelector(".think-text");
      if (label) label.textContent = steps[i];
    }, 520);
    return {
      stop: function () {
        clearInterval(timer);
        node.remove();
      }
    };
  }

  function kpiBlock(ans) {
    return `<div class="ai-kpis">${ans.kpis.slice(0, 4).map(function (k) {
      return `<div class="ai-kpi"><div class="k-l">${D.escapeHtml(k.label)}</div><div class="k-v">${D.escapeHtml(k.value)}</div><div class="k-l" style="margin-top:5px;letter-spacing:.03em;">${D.escapeHtml(k.note || "")}</div></div>`;
    }).join("")}</div>`;
  }

  function appendAnswer(ans, ctx) {
    const wrap = document.createElement("div");
    wrap.className = "msg-ai";
    const demoTag = ans.source === "ai"
      ? '<span class="tag tag--blue">AI GENERATED</span>'
      : ans.demo
        ? '<span class="tag tag--red">DEMO OUTPUT</span>'
        : '<span class="tag tag--blue">COMPUTED FROM DATA</span>';
    const chartId = "ai-chart-" + (chartSeq += 1);
    const followups = (ans.followups || []).map(function (f) {
      return `<button type="button" class="chip" data-followup="${D.escapeHtml(f)}">${D.escapeHtml(f)}</button>`;
    }).join("");
    const resultLink = ans.intent && ["ttest", "chi", "explanatory", "predictive", "classification", "clustering"].indexOf(ans.intent) >= 0
      ? `<a class="btn-link" href="results.html?task=${encodeURIComponent(ans.intent)}">VIEW FULL RESULT <span>→</span></a>`
      : ans.intent === "quality"
        ? '<a class="btn-link" href="cleaning.html">OPEN CLEANING <span>→</span></a>'
        : '<a class="btn-link" href="data-center.html">OPEN DATA CENTER <span>→</span></a>';

    wrap.innerHTML = `
      <div class="msg-ai-head">
        <strong>AI INTELLIGENCE</strong>
        <span>ANALYST RESPONSE · ${timeNow()}</span>
        ${demoTag}
      </div>
      <h3>${D.escapeHtml(ans.title)}</h3>
      <div class="ai-answer-meta">
        <span>${D.escapeHtml(ctx ? ctx.name : "—")}</span>
        <span>${ctx ? D.fmtNum(ctx.rows) + " ROWS × " + ctx.columns + " COLS" : ""}</span>
        <span>${D.escapeHtml((ans.meta || []).join(" · "))}</span>
      </div>
      ${kpiBlock(ans)}
      ${ans.blocks.map(function (b, i) {
        return `<div class="ai-block"><h4><span>0${i + 1}</span>${D.escapeHtml(b.h)}</h4><p>${D.escapeHtml(b.p)}</p></div>`;
      }).join("")}
      ${ans.chart ? `
        <div class="ai-chart">
          <div class="chart" id="${chartId}"></div>
          <p class="chart-caption">FIGURE · DEMO OUTPUT · 接入 FastAPI 后由真实结果数据渲染</p>
        </div>
      ` : ""}
      <p class="ai-caveat"><strong class="mono red" style="font-size:8px;letter-spacing:.08em;">LIMITATION ·</strong> ${D.escapeHtml(ans.caveat)}</p>
      ${followups ? `<div class="ai-followups">${followups}</div>` : ""}
      <div class="result-actions">${resultLink}</div>
    `;

    el.transcript.appendChild(wrap);

    wrap.querySelectorAll("[data-followup]").forEach(function (btn) {
      btn.addEventListener("click", function () { send(btn.getAttribute("data-followup")); });
    });

    if (ans.chart) {
      U.whenCharts(function () {
        const target = document.getElementById(chartId);
        if (!target) return;
        const result = window.DI.mockResults.get(ans.chart.resultKey || ans.intent);
        window.DI.charts.render(target, ans.chart.kind, result);
      });
    }

    scrollBottom();
  }

  async function send(text) {
    if (busy) return;
    const question = String(text || "").trim();
    if (!question) return;
    const ctx = snapshotContext();
    if (!ctx) {
      U.toast("没有可用的数据集，请先在数据中心上传。", "error");
      return;
    }

    busy = true;
    el.send.classList.add("is-disabled");
    el.status.textContent = "THINKING · " + D.escapeHtml(ctx.name);
    appendUser(question, ctx);
    el.input.value = "";
    el.input.style.height = "auto";
    const thinking = appendThinking();
    const started = performance.now();

    try {
      const res = await DI.api.ai.chat(question, datasetId);
      const elapsed = performance.now() - started;
      if (elapsed < 1500) await new Promise(function (r) { setTimeout(r, 1500 - elapsed); });
      thinking.stop();
      appendAnswer(res.data, ctx);
      turns.push({ question: question, answer: res.data, context: ctx, time: timeNow() });
      el.status.textContent = readyStatus();
    } catch (err) {
      thinking.stop();
      const node = document.createElement("div");
      node.className = "msg-ai";
      node.innerHTML = `<div class="msg-ai-head"><strong>AI INTELLIGENCE</strong><span>ERROR</span></div>
        <p class="body-s">请求失败：${D.escapeHtml(err.message || "未知错误")}。请稍后重试。</p>`;
      el.transcript.appendChild(node);
      el.status.textContent = "ERROR · RETRY";
      U.toast("AI 请求失败，请重试。", "error");
    } finally {
      busy = false;
      el.send.classList.remove("is-disabled");
      scrollBottom();
    }
  }

  function resetChat() {
    turns = [];
    el.transcript.innerHTML = WELCOME;
    bindWelcome();
    el.status.textContent = readyStatus();
    el.input.value = "";
    el.input.style.height = "auto";
    U.toast("已开始新的对话。", "success");
  }

  function bindWelcome() {
    el.transcript.querySelectorAll("[data-quick]").forEach(function (btn) {
      btn.addEventListener("click", function () { send(btn.getAttribute("data-quick")); });
    });
  }

  function buildReport() {
    if (!turns.length) {
      U.toast("先向 AI 提出至少一个分析问题，再生成报告。", "error");
      return;
    }
    const ctx = turns[0].context;
    const now = new Date();
    const p = function (n) { return String(n).padStart(2, "0"); };
    const stamp = `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}`;

    let md = "# DATA / INTELLIGENCE — AI 分析报告\n\n";
    md += `- 生成时间：${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())} ${p(now.getHours())}:${p(now.getMinutes())}\n`;
    md += `- 数据集：${ctx ? ctx.name : "—"}\n`;
    md += `- 数据规模：${ctx ? D.fmtNum(ctx.rows) + " 行 × " + ctx.columns + " 列" : "—"}\n`;
    md += `- 对话轮次：${turns.length}\n\n`;
    md += DI.api && DI.api.config.mode === "live"
      ? "> 说明：AI 回答由后端模型生成；统计结论请以结果中心为准。\n\n"
      : "> 说明：本报告由前端演示模式生成，模型相关指标为演示数据；描述性统计由浏览器实时计算。\n\n";

    turns.forEach(function (item, i) {
      md += `## ${String(i + 1).padStart(2, "0")} · ${item.question}\n\n`;
      md += `**AI 结论：** ${item.answer.title}\n\n`;
      if (item.answer.kpis && item.answer.kpis.length) {
        md += "| 指标 | 数值 | 说明 |\n| --- | --- | --- |\n";
        item.answer.kpis.forEach(function (k) {
          md += `| ${k.label} | ${k.value} | ${k.note || ""} |\n`;
        });
        md += "\n";
      }
      item.answer.blocks.forEach(function (b) {
        md += `### ${b.h}\n\n${b.p}\n\n`;
      });
      md += `**局限性：** ${item.answer.caveat}\n\n`;
      md += `**建议追问：** ${(item.answer.followups || []).join("；")}\n\n---\n\n`;
    });

    md += "## 数据与合规说明\n\n";
    md += liveMode
      ? "- 报告内容由 AI 模型基于后端上下文生成；统计结论请以结果中心为准。\n"
      : "- 演示结果仅用于界面验证，不构成真实统计结论。\n";
    md += "- 相关系不等于因果；模型指标需结合业务与样本外验证。\n";

    D.download(`DI_AI_Report_${stamp}.md`, md, "text/markdown;charset=utf-8");
    U.toast(liveMode ? "报告已生成并下载（Markdown）。" : "报告已生成并下载（Markdown，演示内容）。", "success");
  }

  /* ---------------- 事件 ---------------- */

  el.dataset.addEventListener("change", function () {
    datasetId = el.dataset.value;
    Store.setCurrentDatasetId(datasetId);
    renderContext();
    const url = new URL(location.href);
    url.searchParams.set("dataset", datasetId);
    history.replaceState(null, "", url);
    U.toast("数据集上下文已切换。", "success");
  });

  el.input.addEventListener("input", function () {
    el.input.style.height = "auto";
    el.input.style.height = Math.min(140, el.input.scrollHeight) + "px";
  });

  el.input.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send(el.input.value);
    }
  });

  el.send.addEventListener("click", function () { send(el.input.value); });
  el.newChat.addEventListener("click", resetChat);
  el.report.addEventListener("click", buildReport);

  el.suggestions.querySelectorAll(".prompt-item").forEach(function (btn) {
    btn.addEventListener("click", function () { send(btn.textContent); });
  });

  /* ---------------- 初始化 ---------------- */

  const liveMode = !!(window.DI.api && window.DI.api.config.mode === "live");
  const liveNote = document.getElementById("ai-live-note");
  if (liveNote) liveNote.hidden = !liveMode;
  const modeLabel = document.getElementById("meta-ai-mode");
  if (modeLabel) modeLabel.textContent = liveMode ? "LIVE / SERVER PROXY" : "DEMO / LABELED";
  const engineLabel = document.getElementById("ai-engine-label");
  if (engineLabel) engineLabel.textContent = liveMode ? "LIVE ENGINE · SERVER PROXY" : "DEMO ENGINE · RESULTS ARE LABELED";

  const list = Store.list();
  if (!list.length) {
    U.toast("没有可用数据集，请先在数据中心上传。", "error");
    el.transcript.innerHTML = '<div class="empty-state"><p class="h3">没有数据上下文</p><p class="body-s">请先上传 CSV 或 Excel 文件。</p></div>';
  } else {
    if (!list.some(function (d) { return d.id === datasetId; })) datasetId = list[0].id;
    renderContext();
    el.transcript.innerHTML = WELCOME;
    bindWelcome();
    const presetQuestion = new URLSearchParams(location.search).get("q");
    if (presetQuestion) {
      setTimeout(function () { send(presetQuestion); }, 600);
    }
  }
})();
