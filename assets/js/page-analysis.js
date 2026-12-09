/* ============================================================
   Analysis Studio — 六项方法配置、执行进度与结果预览
   演示输出均标记 DEMO；真实计算由 FastAPI 接口返回。
   ============================================================ */

(function () {
  "use strict";

  const D = window.DI.data;
  const U = window.DI.ui;
  const Store = D.Store;

  const META = {
    ttest: {
      no: "01", name: "T 检验", en: "T-TEST / 均值差异",
      desc: "比较两组样本均值是否存在统计显著差异，支持单样本、独立样本、配对与 Welch 检验。",
      note: "假设：观测相互独立；独立样本 t 检验假设方差齐性，Welch 检验对此不做要求。",
      outputs: ["t 统计量", "p 值", "置信区间", "效应量"],
      workTitle: "T 检验工作区", workMeta: "T-TEST · COMPARE GROUP MEANS"
    },
    chi: {
      no: "02", name: "卡方检验", en: "CHI-SQUARE / 分类关联",
      desc: "检验分类变量之间是否独立，输出列联表、期望频数与 Cramér's V。",
      note: "假设：观测相互独立；建议所有单元格期望频数不小于 5，否则应改用精确检验。",
      outputs: ["χ² 统计量", "p 值", "列联表", "Cramér's V"],
      workTitle: "卡方检验工作区", workMeta: "CHI-SQUARE · TEST INDEPENDENCE"
    },
    explanatory: {
      no: "03", name: "解释性回归", en: "EXPLANATORY REGRESSION / 因素解释",
      desc: "用线性模型解释目标变量的变化来源，关注系数、显著性与模型诊断。",
      note: "假设：线性关系、误差独立同分布、无严重多重共线性。系数表示条件关联，不等于因果关系。",
      outputs: ["回归系数", "标准误", "R² / 调整 R²", "残差诊断"],
      workTitle: "解释性回归工作区", workMeta: "OLS · EXPLAIN VARIANCE"
    },
    predictive: {
      no: "04", name: "预测性回归", en: "PREDICTIVE REGRESSION / 连续预测",
      desc: "训练线性、Ridge、Lasso 或随机森林模型，预测连续目标并评估泛化误差。",
      note: "默认按 80 / 20 划分训练集与测试集。指标在测试集上计算，避免用训练误差评估泛化能力。",
      outputs: ["MAE", "RMSE", "R²", "特征重要性"],
      workTitle: "预测性回归工作区", workMeta: "REGRESSION · FORECAST VALUES"
    },
    classification: {
      no: "05", name: "分类模型", en: "CLASSIFICATION / 类别预测",
      desc: "预测样本所属类别，输出混淆矩阵、分类报告与 ROC-AUC，并提示类别不平衡。",
      note: "类别不平衡时 Accuracy 可能高估模型价值，应同时关注 Recall、F1 与 PR-AUC。",
      outputs: ["Accuracy", "Precision / Recall", "F1-Score", "混淆矩阵 / AUC"],
      workTitle: "分类模型工作区", workMeta: "CLASSIFICATION · PREDICT CLASSES"
    },
    clustering: {
      no: "06", name: "聚类分析", en: "CLUSTERING / 结构发现",
      desc: "使用 K-Means、层次聚类或 DBSCAN 发现潜在群体，输出簇画像与轮廓系数。",
      note: "聚类结果依赖特征选择、标准化与距离度量；簇标签是描述性结果，需要业务验证。",
      outputs: ["簇标签", "轮廓系数", "簇规模", "特征均值"],
      workTitle: "聚类分析工作区", workMeta: "CLUSTERING · DISCOVER GROUPS"
    }
  };

  const el = {
    configTitle: document.getElementById("config-title"),
    configEn: document.getElementById("config-en"),
    configNo: document.getElementById("config-no"),
    configBody: document.getElementById("config-body"),
    run: document.getElementById("run-analysis"),
    wbTitle: document.getElementById("wb-title"),
    wbMeta: document.getElementById("wb-meta"),
    wbStatus: document.getElementById("wb-status"),
    placeholder: document.getElementById("wb-placeholder"),
    phNo: document.getElementById("ph-no"),
    phEn: document.getElementById("ph-en"),
    phTitle: document.getElementById("ph-title"),
    phDesc: document.getElementById("ph-desc"),
    phNote: document.getElementById("ph-note"),
    phOutputs: document.getElementById("ph-outputs"),
    progress: document.getElementById("run-progress"),
    bar: document.getElementById("run-bar"),
    result: document.getElementById("result-inline"),
    resultTitle: document.getElementById("result-title"),
    resultTask: document.getElementById("result-task"),
    resultMetrics: document.getElementById("result-metrics"),
    resultChartTitle: document.getElementById("result-chart-title"),
    resultChart: document.getElementById("result-chart"),
    resultSummary: document.getElementById("result-summary"),
    openResult: document.getElementById("open-result"),
    rerun: document.getElementById("rerun"),
    metaDatasets: document.getElementById("meta-datasets")
  };

  const params = new URLSearchParams(location.search);
  const state = {
    method: META[params.get("type")] ? params.get("type") : "ttest",
    datasetId: params.get("dataset") || Store.currentDatasetId(),
    ttest: { type: "welch", target: "", group: "", pair: "", mu: "0", alpha: "0.05" },
    chi: { type: "independence", var1: "", var2: "", alpha: "0.05" },
    reg: { target: "", features: [], alpha: "0.05" },
    pred: { target: "", features: [], model: "ridge", ratio: 0.8, seed: 42 },
    clf: { target: "", features: [], model: "forest", ratio: 0.8, seed: 42, balanced: true },
    clu: { features: [], algorithm: "kmeans", k: 4, eps: 0.8, minSamples: 5, standardize: true }
  };

  let current = null;
  let running = false;

  /* ---------------- 数据集与字段工具 ---------------- */

  function getDataset() {
    return Store.get(state.datasetId) || Store.get(Store.list()[0] && Store.list()[0].id);
  }

  function distinctCount(col) {
    const set = new Set();
    current.rows.slice(0, 400).forEach(function (row) {
      set.add(String(row[col.name]));
    });
    return set.size;
  }

  function numericCols() {
    return current.columns.filter(function (c) { return c.type === "number"; });
  }

  function categoricalCols() {
    return current.columns.filter(function (c) {
      if (c.type !== "number") return true;
      return distinctCount(c) <= 10;
    });
  }

  function byName(cols, names) {
    for (let i = 0; i < names.length; i += 1) {
      const found = cols.filter(function (c) { return c.name === names[i]; })[0];
      if (found) return found.name;
    }
    return cols[0] ? cols[0].name : "";
  }

  function defaultsFor(dataset) {
    current = dataset;
    const nums = numericCols();
    const cats = categoricalCols();
    const numNames = nums.map(function (c) { return c.name; });

    const targetNum = byName(nums, ["revenue", "monthly_charge", "monthly_income", "session_minutes", "unit_price"]);
    const targetCat = byName(cats, ["churn", "converted", "attrition", "returned", "group", "channel", "contract"]);
    const groupCat = byName(cats.filter(function (c) { return c.name !== targetCat; }), ["channel", "group", "contract", "department", "region"]);

    state.ttest.type = "welch";
    state.ttest.target = targetNum;
    state.ttest.group = groupCat;
    state.ttest.pair = numNames[1] || targetNum;
    state.ttest.mu = "0";
    state.chi.var1 = groupCat;
    state.chi.var2 = targetCat;
    state.reg.target = targetNum;
    state.reg.features = numNames.filter(function (n) { return n !== state.reg.target; }).slice(0, 4);
    state.pred.target = targetNum;
    state.pred.features = numNames.filter(function (n) { return n !== state.pred.target; }).slice(0, 3);
    state.clf.target = targetCat;
    state.clf.features = numNames.filter(function (n) { return n !== state.clf.target; }).slice(0, 3);
    state.clu.features = numNames.slice(0, 4);
  }

  /* ---------------- 配置渲染 ---------------- */

  function option(value, label, selected) {
    return `<option value="${D.escapeHtml(value)}" ${value === selected ? "selected" : ""}>${D.escapeHtml(label)}</option>`;
  }

  function fieldWrap(label, inner, hint) {
    return `<div class="field"><label>${label}</label>${inner}${hint ? `<span class="field-hint">${hint}</span>` : ""}</div>`;
  }

  function selectField(id, cols, selected, labelFn) {
    return `<select class="select" id="${id}">${cols.map(function (c) {
      return option(c.name || c, labelFn ? labelFn(c) : c.name, selected);
    }).join("")}</select>`;
  }

  function alphaField(id, value) {
    return fieldWrap("显著性水平 α", `
      <select class="select" id="${id}">
        ${option("0.05", "0.05 / 常用", value)}
        ${option("0.01", "0.01 / 严格", value)}
        ${option("0.10", "0.10 / 宽松", value)}
      </select>
    `);
  }

  function datasetSection() {
    const list = Store.list();
    return `
      <div class="config-section">
        <div class="config-label"><span>DATASET / 数据集</span><span>${D.fmtNum(current.rows.length)} × ${current.columns.length}</span></div>
        <select class="select" id="cfg-dataset">
          ${list.map(function (d) {
            return `<option value="${d.id}" ${d.id === state.datasetId ? "selected" : ""}>${D.escapeHtml(d.name)}</option>`;
          }).join("")}
        </select>
      </div>
    `;
  }

  function featureList(idPrefix, cols, selected, limit) {
    const list = cols.slice(0, 24).map(function (c) {
      const on = selected.indexOf(c.name) >= 0;
      return `
        <label class="var-option">
          <input type="checkbox" data-feature value="${D.escapeHtml(c.name)}" ${on ? "checked" : ""}>
          <span class="vo-name">${D.escapeHtml(c.name)}</span>
          <span class="vo-type">${U.typeLabel(c.type)}</span>
        </label>
      `;
    }).join("");
    return `
      <div class="config-label"><span>VARIABLES / 自变量</span><span data-feature-count>${selected.length} SELECTED</span></div>
      <div class="var-list" id="${idPrefix}">${list || '<div class="var-empty">没有可用字段</div>'}</div>
      <span class="field-hint">${limit ? "建议选择 2 – " + limit + " 个变量。" : "可多选。"}</span>
    `;
  }

  function renderConfig() {
    const m = state.method;
    const meta = META[m];
    el.configTitle.textContent = meta.name;
    el.configEn.textContent = meta.en.split(" / ")[0] + " · STEP " + meta.no;
    el.configNo.textContent = meta.no;

    let html = datasetSection();

    if (m === "ttest") {
      const nums = numericCols();
      const cats = categoricalCols();
      html += `
        <div class="config-section">
          <div class="config-label"><span>TEST TYPE / 检验类型</span></div>
          <select class="select" id="cfg-ttest-type">
            ${option("welch", "Welch 独立样本 · 不假设方差齐", state.ttest.type)}
            ${option("independent", "独立样本 t 检验 · 方差齐", state.ttest.type)}
            ${option("paired", "配对样本 t 检验", state.ttest.type)}
            ${option("one-sample", "单样本 t 检验", state.ttest.type)}
          </select>
        </div>
        <div class="config-section">
          ${fieldWrap("目标变量 / NUMERIC", selectField("cfg-target", nums, state.ttest.target))}
          ${state.ttest.type === "paired"
            ? fieldWrap("配对变量 / NUMERIC", selectField("cfg-pair", nums, state.ttest.pair))
            : state.ttest.type === "one-sample"
              ? fieldWrap("总体均值 μ₀", `<input class="input" id="cfg-mu" type="number" value="${D.escapeHtml(state.ttest.mu)}" step="0.1">`)
              : fieldWrap("分组变量 / CATEGORICAL", selectField("cfg-group", cats, state.ttest.group))}
          ${alphaField("cfg-alpha", state.ttest.alpha)}
        </div>
      `;
    }

    if (m === "chi") {
      const cats = categoricalCols();
      html += `
        <div class="config-section">
          <div class="config-label"><span>TEST TYPE / 检验类型</span></div>
          <select class="select" id="cfg-chi-type">
            ${option("independence", "独立性检验 · 两个分类变量", state.chi.type)}
            ${option("goodness", "拟合优度检验 · 单个分类变量", state.chi.type)}
          </select>
        </div>
        <div class="config-section">
          ${fieldWrap("变量 1 / CATEGORICAL", selectField("cfg-var1", cats, state.chi.var1))}
          ${state.chi.type === "independence"
            ? fieldWrap("变量 2 / CATEGORICAL", selectField("cfg-var2", cats, state.chi.var2))
            : fieldWrap("期望比例", `<input class="input" id="cfg-ratio" type="text" value="1:1:1" placeholder="例如 1:1:1">`, "用冒号分隔各类别期望比例。")}
          ${alphaField("cfg-alpha", state.chi.alpha)}
        </div>
      `;
    }

    if (m === "explanatory") {
      const nums = numericCols();
      html += `
        <div class="config-section">
          ${fieldWrap("目标变量 / NUMERIC", selectField("cfg-target", nums, state.reg.target))}
          ${fieldWrap("模型", `<select class="select" id="cfg-model"><option value="ols">OLS 普通最小二乘</option></select>`)}
        </div>
        <div class="config-section">
          ${featureList("cfg-features", nums.filter(function (c) { return c.name !== state.reg.target; }), state.reg.features, 5)}
          <label class="checkline"><input type="checkbox" id="cfg-intercept" checked><span>包含截距项（推荐）</span></label>
        </div>
        <div class="config-section">${alphaField("cfg-alpha", state.reg.alpha)}</div>
      `;
    }

    if (m === "predictive") {
      const nums = numericCols();
      html += `
        <div class="config-section">
          ${fieldWrap("目标变量 / NUMERIC", selectField("cfg-target", nums, state.pred.target))}
          ${fieldWrap("模型", `
            <select class="select" id="cfg-model">
              ${option("linear", "线性回归 · LINEAR", state.pred.model)}
              ${option("ridge", "Ridge 回归 · L2", state.pred.model)}
              ${option("lasso", "Lasso 回归 · L1", state.pred.model)}
              ${option("forest", "随机森林回归", state.pred.model)}
            </select>
          `)}
        </div>
        <div class="config-section">
          ${featureList("cfg-features", nums.filter(function (c) { return c.name !== state.pred.target; }), state.pred.features, 5)}
        </div>
        <div class="config-section">
          ${fieldWrap("训练集比例", `<input type="range" id="cfg-ratio" min="0.5" max="0.9" step="0.05" value="${state.pred.ratio}"><span class="field-hint" id="cfg-ratio-label">${Math.round(state.pred.ratio * 100)}% 训练 / ${Math.round((1 - state.pred.ratio) * 100)}% 测试</span>`)}
          ${fieldWrap("随机种子", `<input class="input" id="cfg-seed" type="number" value="${state.pred.seed}" step="1">`)}
        </div>
      `;
    }

    if (m === "classification") {
      const cats = categoricalCols();
      const all = current.columns;
      html += `
        <div class="config-section">
          ${fieldWrap("目标类别 / CATEGORICAL", selectField("cfg-target", cats, state.clf.target, function (c) {
            return c.name + " · " + distinctCount(c) + " 类";
          }))}
          ${fieldWrap("模型", `
            <select class="select" id="cfg-model">
              ${option("logistic", "逻辑回归 · LOGISTIC", state.clf.model)}
              ${option("forest", "随机森林 · RANDOM FOREST", state.clf.model)}
              ${option("tree", "决策树 · DECISION TREE", state.clf.model)}
              ${option("knn", "K 近邻 · KNN", state.clf.model)}
            </select>
          `)}
        </div>
        <div class="config-section">
          ${featureList("cfg-features", all.filter(function (c) { return c.name !== state.clf.target; }), state.clf.features, 5)}
        </div>
        <div class="config-section">
          ${fieldWrap("训练集比例", `<input type="range" id="cfg-ratio" min="0.5" max="0.9" step="0.05" value="${state.clf.ratio}"><span class="field-hint" id="cfg-ratio-label">${Math.round(state.clf.ratio * 100)}% 训练 / ${Math.round((1 - state.clf.ratio) * 100)}% 测试</span>`)}
          ${fieldWrap("随机种子", `<input class="input" id="cfg-seed" type="number" value="${state.clf.seed}" step="1">`)}
          <label class="checkline"><input type="checkbox" id="cfg-balanced" ${state.clf.balanced ? "checked" : ""}><span>启用 class_weight 平衡类别</span></label>
        </div>
      `;
    }

    if (m === "clustering") {
      const nums = numericCols();
      html += `
        <div class="config-section">
          ${fieldWrap("算法", `
            <select class="select" id="cfg-algorithm">
              ${option("kmeans", "K-Means", state.clu.algorithm)}
              ${option("hierarchical", "层次聚类 · WARD", state.clu.algorithm)}
              ${option("dbscan", "DBSCAN · 密度聚类", state.clu.algorithm)}
            </select>
          `)}
          ${state.clu.algorithm === "kmeans"
            ? fieldWrap("聚类数 K", `<input class="input" id="cfg-k" type="number" min="2" max="8" step="1" value="${state.clu.k}">`)
            : state.clu.algorithm === "dbscan"
              ? `<div class="field-row">
                   <div class="field"><label for="cfg-eps">EPS</label><input class="input" id="cfg-eps" type="number" step="0.1" value="${state.clu.eps}"></div>
                   <div class="field"><label for="cfg-min">MIN SAMPLES</label><input class="input" id="cfg-min" type="number" step="1" value="${state.clu.minSamples}"></div>
                 </div>`
              : fieldWrap("目标簇数", `<input class="input" id="cfg-k" type="number" min="2" max="8" step="1" value="${state.clu.k}">`)}
        </div>
        <div class="config-section">
          ${featureList("cfg-features", nums, state.clu.features, 6)}
          <label class="checkline"><input type="checkbox" id="cfg-standardize" ${state.clu.standardize ? "checked" : ""}><span>标准化特征（推荐）</span></label>
        </div>
      `;
    }

    el.configBody.innerHTML = html;
    bindConfig();
    renderPlaceholder();
  }

  function bindConfig() {
    const m = state.method;
    const ds = document.getElementById("cfg-dataset");
    if (ds) {
      ds.addEventListener("change", function () {
        state.datasetId = ds.value;
        Store.setCurrentDatasetId(ds.value);
        defaultsFor(getDataset());
        updateUrl();
        renderConfig();
      });
    }

    if (m === "ttest") {
      const type = document.getElementById("cfg-ttest-type");
      const target = document.getElementById("cfg-target");
      const group = document.getElementById("cfg-group");
      const pair = document.getElementById("cfg-pair");
      const mu = document.getElementById("cfg-mu");
      const alpha = document.getElementById("cfg-alpha");
      type.addEventListener("change", function () {
        state.ttest.type = type.value;
        renderConfig();
      });
      if (target) target.addEventListener("change", function () { state.ttest.target = target.value; });
      if (group) group.addEventListener("change", function () { state.ttest.group = group.value; });
      if (pair) pair.addEventListener("change", function () { state.ttest.pair = pair.value; });
      if (mu) mu.addEventListener("input", function () { state.ttest.mu = mu.value; });
      if (alpha) alpha.addEventListener("change", function () { state.ttest.alpha = alpha.value; });
    }

    if (m === "chi") {
      const type = document.getElementById("cfg-chi-type");
      const v1 = document.getElementById("cfg-var1");
      const v2 = document.getElementById("cfg-var2");
      const ratio = document.getElementById("cfg-ratio");
      const alpha = document.getElementById("cfg-alpha");
      type.addEventListener("change", function () {
        state.chi.type = type.value;
        renderConfig();
      });
      if (v1) v1.addEventListener("change", function () { state.chi.var1 = v1.value; });
      if (v2) v2.addEventListener("change", function () { state.chi.var2 = v2.value; });
      if (ratio) ratio.addEventListener("input", function () { state.chi.ratio = ratio.value; });
      if (alpha) alpha.addEventListener("change", function () { state.chi.alpha = alpha.value; });
    }

    if (m === "explanatory" || m === "predictive" || m === "classification") {
      const target = document.getElementById("cfg-target");
      const alpha = document.getElementById("cfg-alpha");
      const model = document.getElementById("cfg-model");
      const ratio = document.getElementById("cfg-ratio");
      const ratioLabel = document.getElementById("cfg-ratio-label");
      const seed = document.getElementById("cfg-seed");
      const balanced = document.getElementById("cfg-balanced");
      if (target) {
        target.addEventListener("change", function () {
          if (m === "explanatory") {
            state.reg.target = target.value;
            state.reg.features = state.reg.features.filter(function (f) { return f !== target.value; });
          }
          if (m === "predictive") {
            state.pred.target = target.value;
            state.pred.features = state.pred.features.filter(function (f) { return f !== target.value; });
          }
          if (m === "classification") {
            state.clf.target = target.value;
            state.clf.features = state.clf.features.filter(function (f) { return f !== target.value; });
          }
          renderConfig();
        });
      }
      if (alpha) alpha.addEventListener("change", function () { state.reg.alpha = alpha.value; });
      if (model) model.addEventListener("change", function () {
        if (m === "predictive") state.pred.model = model.value;
        if (m === "classification") state.clf.model = model.value;
      });
      if (ratio) ratio.addEventListener("input", function () {
        const v = Number(ratio.value);
        if (m === "predictive") state.pred.ratio = v;
        if (m === "classification") state.clf.ratio = v;
        if (ratioLabel) ratioLabel.textContent = Math.round(v * 100) + "% 训练 / " + Math.round((1 - v) * 100) + "% 测试";
      });
      if (seed) seed.addEventListener("input", function () {
        const v = Number(seed.value) || 42;
        if (m === "predictive") state.pred.seed = v;
        if (m === "classification") state.clf.seed = v;
      });
      if (balanced) balanced.addEventListener("change", function () { state.clf.balanced = balanced.checked; });
    }

    if (m === "clustering") {
      const algo = document.getElementById("cfg-algorithm");
      const k = document.getElementById("cfg-k");
      const eps = document.getElementById("cfg-eps");
      const min = document.getElementById("cfg-min");
      const standardize = document.getElementById("cfg-standardize");
      algo.addEventListener("change", function () {
        state.clu.algorithm = algo.value;
        renderConfig();
      });
      if (k) k.addEventListener("input", function () { state.clu.k = Number(k.value) || 2; });
      if (eps) eps.addEventListener("input", function () { state.clu.eps = Number(eps.value) || 0.8; });
      if (min) min.addEventListener("input", function () { state.clu.minSamples = Number(min.value) || 5; });
      if (standardize) standardize.addEventListener("change", function () { state.clu.standardize = standardize.checked; });
    }

    el.configBody.querySelectorAll("[data-feature]").forEach(function (input) {
      input.addEventListener("change", function () {
        const arr = Array.from(el.configBody.querySelectorAll("[data-feature]:checked")).map(function (i) { return i.value; });
        if (m === "explanatory") state.reg.features = arr;
        if (m === "predictive") state.pred.features = arr;
        if (m === "classification") state.clf.features = arr;
        if (m === "clustering") state.clu.features = arr;
        const count = el.configBody.querySelector("[data-feature-count]");
        if (count) count.textContent = arr.length + " SELECTED";
      });
    });
  }

  function renderPlaceholder() {
    const meta = META[state.method];
    el.wbTitle.textContent = meta.workTitle;
    el.wbMeta.textContent = meta.workMeta;
    el.phNo.textContent = meta.no;
    el.phEn.textContent = meta.en;
    el.phTitle.textContent = meta.name;
    el.phDesc.textContent = meta.desc;
    el.phNote.textContent = meta.note;
    el.phOutputs.innerHTML = meta.outputs.map(function (o) { return `<span class="tag">${o}</span>`; }).join("");
    el.wbStatus.textContent = "READY";
    el.wbStatus.className = "tag";
  }

  function updateUrl() {
    const url = new URL(location.href);
    url.searchParams.set("type", state.method);
    url.searchParams.set("dataset", state.datasetId);
    history.replaceState(null, "", url);
  }

  /* ---------------- 参数收集与校验 ---------------- */

  function collect() {
    const meta = META[state.method];
    const dataset = Store.get(state.datasetId);
    if (!dataset) return { error: "数据集不存在，请重新选择。" };
    let variables = "";
    let detail = {};

    if (state.method === "ttest") {
      if (!state.ttest.target) return { error: "请选择目标变量。" };
      if (state.ttest.type === "paired") {
        if (!state.ttest.pair || state.ttest.pair === state.ttest.target) return { error: "配对检验需要两个不同的数值变量。" };
        variables = `${state.ttest.target} ~ ${state.ttest.pair}（配对）`;
      } else if (state.ttest.type === "one-sample") {
        variables = `${state.ttest.target} ~ μ₀ = ${state.ttest.mu}`;
      } else {
        if (!state.ttest.group) return { error: "请选择分组变量。" };
        variables = `${state.ttest.target} ~ ${state.ttest.group}`;
      }
      detail = { test_type: state.ttest.type, alpha: Number(state.ttest.alpha), target: state.ttest.target, group: state.ttest.group, pair: state.ttest.pair, mu: Number(state.ttest.mu) || 0 };
    }

    if (state.method === "chi") {
      if (!state.chi.var1) return { error: "请选择第一个分类变量。" };
      if (state.chi.type === "independence" && !state.chi.var2) return { error: "请选择第二个分类变量。" };
      variables = state.chi.type === "independence" ? `${state.chi.var1} × ${state.chi.var2}` : state.chi.var1;
      detail = { test_type: state.chi.type, alpha: Number(state.chi.alpha), var1: state.chi.var1, var2: state.chi.var2, ratio: state.chi.ratio || "" };
    }

    if (state.method === "explanatory") {
      if (!state.reg.target) return { error: "请选择目标变量。" };
      if (!state.reg.features.length) return { error: "请至少选择一个自变量。" };
      variables = `${state.reg.target} ~ ${state.reg.features.join(" + ")}`;
      detail = { target: state.reg.target, features: state.reg.features, alpha: Number(state.reg.alpha) };
    }

    if (state.method === "predictive") {
      if (!state.pred.target) return { error: "请选择目标变量。" };
      if (!state.pred.features.length) return { error: "请至少选择一个预测变量。" };
      variables = `${state.pred.target} ~ ${state.pred.features.join(" + ")}`;
      detail = { target: state.pred.target, features: state.pred.features, model: state.pred.model, test_size: 1 - state.pred.ratio, seed: state.pred.seed };
    }

    if (state.method === "classification") {
      if (!state.clf.target) return { error: "请选择目标类别变量。" };
      if (!state.clf.features.length) return { error: "请至少选择一个特征变量。" };
      variables = `${state.clf.target} ~ ${state.clf.features.join(" + ")}`;
      detail = { target: state.clf.target, features: state.clf.features, model: state.clf.model, test_size: 1 - state.clf.ratio, seed: state.clf.seed, class_weight: state.clf.balanced ? "balanced" : null };
    }

    if (state.method === "clustering") {
      if (state.clu.features.length < 2) return { error: "聚类至少需要两个数值特征。" };
      variables = state.clu.features.join(" + ");
      detail = { features: state.clu.features, algorithm: state.clu.algorithm, k: state.clu.k, eps: state.clu.eps, min_samples: state.clu.minSamples, standardize: state.clu.standardize };
    }

    return { dataset: dataset, datasetName: dataset.name, variables: variables, params: detail, typeName: meta.en.split(" / ")[0] };
  }

  /* ---------------- 执行分析 ---------------- */

  function delay(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  async function run() {
    if (running) return;
    const payload = collect();
    if (payload.error) {
      U.toast(payload.error, "error");
      return;
    }
    running = true;
    el.run.classList.add("is-disabled");
    el.run.innerHTML = "RUNNING…";
    el.wbStatus.textContent = "RUNNING";
    el.wbStatus.className = "tag tag--red";
    el.placeholder.classList.add("hidden");
    el.result.classList.remove("active");
    el.progress.classList.add("active");
    el.bar.style.width = "0%";

    const steps = Array.from(el.progress.querySelectorAll(".progress-step"));
    steps.forEach(function (s) {
      s.classList.remove("active", "done");
      s.querySelector(".ps-state").textContent = "PENDING";
    });

    const runApi = DI.api.analysis.run(state.method, {
      datasetId: state.datasetId,
      variables: payload.variables,
      params: payload.params
    });

    try {
      for (let i = 0; i < steps.length; i += 1) {
        steps.forEach(function (s, idx) {
          s.classList.toggle("active", idx === i);
          s.classList.toggle("done", idx < i);
          s.querySelector(".ps-state").textContent = idx < i ? "DONE" : idx === i ? "RUNNING" : "PENDING";
        });
        el.bar.style.width = Math.round((i / steps.length) * 100) + "%";
        await delay(360);
      }
      const res = await runApi;
      steps.forEach(function (s) {
        s.classList.remove("active");
        s.classList.add("done");
        s.querySelector(".ps-state").textContent = "DONE";
      });
      el.bar.style.width = "100%";
      await delay(280);
      showResult(res.data, payload);
    } catch (err) {
      el.progress.classList.remove("active");
      el.placeholder.classList.remove("hidden");
      el.wbStatus.textContent = "ERROR";
      el.wbStatus.className = "tag tag--red";
      U.toast(err.message || "分析执行失败。", "error");
    } finally {
      running = false;
      el.run.classList.remove("is-disabled");
      el.run.innerHTML = 'RUN ANALYSIS <span class="arw">→</span>';
    }
  }

  function showResult(result, payload) {
    const live = DI.api.config.mode === "live";
    el.progress.classList.remove("active");
    el.placeholder.classList.add("hidden");
    el.result.classList.add("active");
    el.wbStatus.textContent = live ? "COMPLETED · LIVE" : "COMPLETED · DEMO";
    el.wbStatus.className = "tag tag--blue";

    el.resultTitle.textContent = result.title;
    el.resultTask.textContent = result.taskId + (live ? " · LIVE" : " · DEMO");
    el.resultMetrics.innerHTML = result.metrics.map(function (metric) {
      const tone = metric.tone === "blue" ? "is-blue" : metric.tone === "red" ? "is-red" : "";
      return `
        <div class="rm-cell">
          <div class="rm-l">${D.escapeHtml(metric.label)}</div>
          <div class="rm-v ${tone}">${D.escapeHtml(metric.value)}</div>
        </div>
      `;
    }).join("");
    el.resultSummary.textContent = result.interpretation.summary;
    el.resultChartTitle.textContent = result.charts[0] ? result.charts[0].title : "RESULT FIGURE";
    el.openResult.href = "results.html?task=" + encodeURIComponent(result.taskId);
    el.result.scrollIntoView({ behavior: "smooth", block: "start" });

    U.whenCharts(function () {
      if (result.charts[0]) {
        window.DI.charts.render(el.resultChart, result.charts[0].kind, result);
      }
    });

    if (live) Store.saveResult(result);

    Store.addTask({
      id: result.taskId,
      name: result.title,
      type: state.method,
      typeName: result.typeName,
      datasetId: payload.dataset.id,
      datasetName: payload.datasetName,
      status: "COMPLETED",
      createdAt: D.nowLocal()
    });

    U.toast(live ? "分析完成，结果来自后端真实计算。" : "分析完成（演示输出），已写入任务记录。", "success");
  }

  /* ---------------- 方法切换 / 事件 ---------------- */

  function selectMethod(method) {
    if (running || !META[method]) return;
    state.method = method;
    document.querySelectorAll(".method-card").forEach(function (card) {
      card.classList.toggle("active", card.getAttribute("data-method") === method);
    });
    el.progress.classList.remove("active");
    el.result.classList.remove("active");
    el.placeholder.classList.remove("hidden");
    el.wbStatus.textContent = "READY";
    el.wbStatus.className = "tag";
    updateUrl();
    renderConfig();
  }

  document.querySelectorAll(".method-card").forEach(function (card) {
    card.addEventListener("click", function () { selectMethod(card.getAttribute("data-method")); });
  });

  el.run.addEventListener("click", run);
  el.rerun.addEventListener("click", run);

  /* ---------------- 初始化 ---------------- */

  (function applyModeLabels() {
    const liveMode = DI.api.config.mode === "live";
    const apiLabel = document.getElementById("api-mode-label");
    const hint = document.getElementById("mode-hint");
    const progressNote = document.getElementById("progress-note");
    const banner = document.getElementById("result-banner");
    const chartLabel = document.getElementById("chart-output-label");
    if (apiLabel) apiLabel.textContent = liveMode ? "LIVE / FASTAPI" : "MOCK / DEMO OUTPUT";
    if (hint) {
      hint.innerHTML = liveMode
        ? '<span class="status-dot status-dot--green"></span>LIVE MODE — 结果由 FastAPI 实时计算'
        : '<span class="status-dot status-dot--red"></span>DEMO MODE — 结果用于界面演示，非真实计算';
    }
    if (progressNote) {
      progressNote.textContent = liveMode
        ? "实时模式：步骤动画仅用于展示工作流，结果由后端计算返回。"
        : "演示模式：步骤动画用于展示工作流，结果由前端示例数据提供。";
    }
    if (banner && liveMode) {
      banner.classList.add("demo-banner--live");
      banner.innerHTML = '<strong>LIVE</strong><span>以下指标由 FastAPI 后端基于当前数据集实时计算（scipy / statsmodels / scikit-learn）。</span>';
    }
    if (chartLabel) chartLabel.textContent = liveMode ? "LIVE OUTPUT" : "DEMO OUTPUT";
  })();

  el.metaDatasets.textContent = String(Store.list().length).padStart(2, "0");
  const initial = getDataset();
  if (!initial) {
    U.toast("没有可用数据集，请先在数据中心上传文件。", "error");
  } else {
    state.datasetId = initial.id;
    defaultsFor(initial);
    Store.setCurrentDatasetId(initial.id);
    document.querySelectorAll(".method-card").forEach(function (card) {
      card.classList.toggle("active", card.getAttribute("data-method") === state.method);
    });
    renderConfig();
    updateUrl();
  }
})();
