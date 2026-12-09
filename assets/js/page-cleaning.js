/* ============================================================
   Cleaning — 缺失 / 重复 / 异常 / 字段 处理与版本记录
   ============================================================ */

(function () {
  "use strict";

  const D = window.DI.data;
  const U = window.DI.ui;
  const Store = D.Store;
  const API = window.DI.api;

  function isLive() {
    return !!(API && API.config.mode === "live");
  }

  function cleanPayload(extra) {
    return Object.assign({
      datasetId: currentId,
      columns: current.columns,
      rows: current.rows
    }, extra || {});
  }

  const el = {
    dataset: document.getElementById("clean-dataset"),
    missingField: document.getElementById("missing-field"),
    missingStrategy: document.getElementById("missing-strategy"),
    missingValue: document.getElementById("missing-value"),
    missingImpact: document.getElementById("missing-impact"),
    missingHint: document.getElementById("missing-hint"),
    missingTable: document.getElementById("missing-table"),
    missingTotal: document.getElementById("missing-total"),
    applyMissing: document.getElementById("apply-missing"),
    dupFields: document.getElementById("dup-fields"),
    dupImpact: document.getElementById("dup-impact"),
    dupTable: document.getElementById("dup-table"),
    dupCount: document.getElementById("dup-count"),
    applyDup: document.getElementById("apply-duplicates"),
    outlierField: document.getElementById("outlier-field"),
    outlierThreshold: document.getElementById("outlier-threshold"),
    outlierImpact: document.getElementById("outlier-impact"),
    outlierChartWrap: document.getElementById("outlier-chart-wrap"),
    outlierChart: document.getElementById("outlier-chart"),
    detect: document.getElementById("detect-outliers"),
    remove: document.getElementById("remove-outliers"),
    keep: document.getElementById("keep-outliers"),
    fieldOps: document.getElementById("field-ops"),
    logs: document.getElementById("log-list"),
    logCount: document.getElementById("log-count"),
    logVersion: document.getElementById("log-version"),
    versionStrip: document.getElementById("version-strip"),
    metaDataset: document.getElementById("meta-dataset"),
    metaVersion: document.getElementById("meta-version"),
    metaOps: document.getElementById("meta-ops"),
    reset: document.getElementById("reset-working"),
    exportBtn: document.getElementById("export-working")
  };

  let currentId = new URLSearchParams(location.search).get("dataset") || Store.currentDatasetId();
  let current = null;
  let currentProfile = null;
  let dupFields = [];
  let outlierState = { detected: false, field: "", method: "iqr", indices: [], bounds: null, values: null };

  function sizeLabel(rows, cols) {
    return D.fmtNum(rows) + " 行 × " + cols + " 列";
  }

  function timeLabel(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    const p = function (n) { return String(n).padStart(2, "0"); };
    return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  /* ---------------- 数据集切换 ---------------- */

  function fillDatasetSelect() {
    const list = Store.list();
    el.dataset.innerHTML = list.map(function (d) {
      return `<option value="${d.id}" ${d.id === currentId ? "selected" : ""}>${D.escapeHtml(d.name)} · ${D.fmtNum(d.rowCount)} × ${d.columnCount}${d.source === "upload" ? " · UPLOAD" : " · DEMO"}</option>`;
    }).join("");
  }

  function selectDataset(id) {
    const list = Store.list();
    const dataset = Store.get(id) || Store.get(list[0] && list[0].id);
    if (!dataset) return;
    current = dataset;
    currentId = dataset.id;
    current.version = current.version || 1;
    Store.setCurrentDatasetId(currentId);
    currentProfile = D.profile(current);
    dupFields = current.columns.map(function (c) { return c.name; });
    outlierState = { detected: false, field: "", method: "iqr", indices: [], bounds: null, values: null };

    fillDatasetSelect();
    fillFieldSelects();
    renderMeta();
    renderVersion();
    renderLogs();
    renderMissing();
    renderDuplicates();
    renderFieldOps();
    resetOutlierUI();

    const url = new URL(location.href);
    url.searchParams.set("dataset", currentId);
    history.replaceState(null, "", url);
  }

  function fillFieldSelects() {
    el.missingField.innerHTML = current.columns.map(function (c) {
      const field = currentProfile.fields.filter(function (f) { return f.name === c.name; })[0];
      return `<option value="${D.escapeHtml(c.name)}">${D.escapeHtml(c.name)} · ${field ? field.missing : 0} 缺失</option>`;
    }).join("");

    const numeric = current.columns.filter(function (c) { return c.type === "number"; });
    el.outlierField.innerHTML = numeric.length
      ? numeric.map(function (c) { return `<option value="${D.escapeHtml(c.name)}">${D.escapeHtml(c.name)}</option>`; }).join("")
      : '<option value="">无可用数值字段</option>';
    const preferred = numeric.filter(function (c) {
      return ["revenue", "monthly_charge", "monthly_income", "session_minutes"].indexOf(c.name) >= 0;
    })[0];
    if (preferred) el.outlierField.value = preferred.name;
  }

  function renderMeta() {
    el.metaDataset.textContent = current.name;
    el.metaVersion.textContent = "v" + current.version + " / WORKING";
    el.metaOps.textContent = String(Store.getLogs(currentId).length).padStart(2, "0");
  }

  function renderVersion() {
    const version = current.version || 1;
    const nodes = ['<span class="version-node">v0 / RAW</span>'];
    const startV = Math.max(1, version - 3);
    if (startV > 1) {
      nodes.push('<span class="version-link"></span>');
      nodes.push('<span class="version-node">…</span>');
    }
    for (let v = startV; v <= version; v += 1) {
      nodes.push('<span class="version-link"></span>');
      nodes.push(`<span class="version-node ${v === version ? "active" : ""}">v${v} / ${v === version ? "WORKING" : "ARCHIVED"}</span>`);
    }
    el.versionStrip.innerHTML = nodes.join("");
    el.logVersion.textContent = "CURRENT · v" + version + " · " + Store.getLogs(currentId).length + " OPS";
  }

  function renderLogs() {
    const logs = Store.getLogs(currentId);
    el.logCount.textContent = String(logs.length).padStart(2, "0");
    if (!logs.length) {
      el.logs.innerHTML = '<div class="log-empty">还没有清洗操作。<br>所有变更都会记录在此。</div>';
      return;
    }
    el.logs.innerHTML = logs.map(function (log) {
      return `
        <div class="log-item">
          <div class="li-op">${D.escapeHtml(log.op)}</div>
          <div class="li-param">${D.escapeHtml(log.param || "")}</div>
          <div class="li-meta">
            <span>v${log.version || "—"} · ${timeLabel(log.time)}</span>
            <span>${D.fmtNum(log.beforeRows)}×${log.beforeCols} → ${D.fmtNum(log.afterRows)}×${log.afterCols}</span>
          </div>
        </div>
      `;
    }).join("");
  }

  /* ---------------- 缺失值 ---------------- */

  function missingImpactPreview() {
    const field = el.missingField.value;
    const strategy = el.missingStrategy.value;
    const f = currentProfile.fields.filter(function (x) { return x.name === field; })[0];
    if (!f) {
      el.missingImpact.innerHTML = "";
      return;
    }
    const rows = current.rows.length;
    const cols = current.columns.length;
    let afterRows = rows;
    let afterCols = cols;
    let afterMissing = currentProfile.missingCells;
    let action = "填充缺失值";

    if (strategy === "drop-rows") {
      let missingOther = 0;
      current.rows.forEach(function (row) {
        if (!D.isBlank(row[field])) return;
        current.columns.forEach(function (c) {
          if (c.name !== field && D.isBlank(row[c.name])) missingOther += 1;
        });
      });
      afterRows = rows - f.missing;
      afterMissing = currentProfile.missingCells - f.missing - missingOther;
      action = "删除含缺失的行";
    } else if (strategy === "drop-column") {
      afterCols = cols - 1;
      afterMissing = currentProfile.missingCells - f.missing;
      action = "删除字段";
    } else {
      afterMissing = currentProfile.missingCells - f.missing;
      action = { mean: "均值填充", median: "中位数填充", mode: "众数填充", custom: "自定义值填充" }[strategy];
    }

    el.missingImpact.innerHTML = `
      <div class="impact-cell"><div class="il">ROWS</div><div class="iv">${D.fmtNum(rows)} → ${D.fmtNum(afterRows)}</div></div>
      <div class="impact-arw">→</div>
      <div class="impact-cell"><div class="il">COLUMNS</div><div class="iv">${cols} → ${afterCols}</div></div>
      <div class="impact-arw">→</div>
      <div class="impact-cell"><div class="il">MISSING CELLS</div><div class="iv">${D.fmtNum(currentProfile.missingCells)} → ${D.fmtNum(Math.max(0, afterMissing))}</div></div>
    `;
    el.missingHint.textContent = `${action}：${field} 当前缺失 ${f.missing} 个（${D.fmtPct(f.missingRate)}）。`;
  }

  function renderMissing() {
    const fields = currentProfile.fields;
    const missingFields = fields.filter(function (f) { return f.missing > 0; }).sort(function (a, b) { return b.missingRate - a.missingRate; });
    el.missingTotal.textContent = `${D.fmtNum(currentProfile.missingCells)} CELLS · ${D.fmtPct(currentProfile.missingRate)}`;
    el.missingTable.innerHTML = `
      <table class="schema-table">
        <thead><tr><th>字段</th><th>类型</th><th>缺失数</th><th>缺失率</th><th>分布</th><th></th></tr></thead>
        <tbody>
          ${missingFields.length ? missingFields.map(function (f) {
            return `
              <tr>
                <td><strong>${D.escapeHtml(f.name)}</strong></td>
                <td><span class="type-pill ${U.typeClass(f.type)}">${U.typeLabel(f.type)}</span></td>
                <td class="num-cell">${D.fmtNum(f.missing)}</td>
                <td class="num-cell ${f.missingRate > 0.1 ? "red" : ""}">${D.fmtPct(f.missingRate)}</td>
                <td><span class="missing-mini" style="width:120px;"><i style="width:${Math.min(100, f.missingRate * 100)}%"></i></span></td>
                <td class="right"><button class="text-btn" data-pick-field="${D.escapeHtml(f.name)}">SELECT</button></td>
              </tr>
            `;
          }).join("") : '<tr><td colspan="6"><div class="empty-state" style="padding:24px;">当前版本没有缺失值。</div></td></tr>'}
        </tbody>
      </table>
    `;
    el.missingTable.querySelectorAll("[data-pick-field]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        el.missingField.value = btn.getAttribute("data-pick-field");
        missingImpactPreview();
        el.missingField.focus();
      });
    });
    if (!missingFields.some(function (f) { return f.name === el.missingField.value; }) && missingFields[0]) {
      el.missingField.value = missingFields[0].name;
    }
    missingImpactPreview();
  }

  async function applyMissing() {
    const field = el.missingField.value;
    const strategy = el.missingStrategy.value;
    if (!field) return;
    const f = currentProfile.fields.filter(function (x) { return x.name === field; })[0];
    if (!f) return;
    if (strategy === "custom" && String(el.missingValue.value).trim() === "") {
      U.toast("请输入自定义填充值。", "error");
      return;
    }
    if (f.missing === 0) {
      U.toast("该字段当前没有缺失值。", "error");
      return;
    }
    const before = { rows: current.rows.length, cols: current.columns.length };
    let param = "";

    try {
      if (isLive()) {
        const res = await API.cleaning.missing(cleanPayload({ field: field, strategy: strategy, value: el.missingValue.value }));
        const data = res.data;
        current.columns = data.columns;
        current.rows = data.rows;
        if (strategy === "drop-rows") param = `${field} · 删除 ${(data.stats || {}).removed || 0} 行`;
        else if (strategy === "drop-column") param = `${field} · 删除字段`;
        else param = `${field} · ${strategy.toUpperCase()}${strategy === "custom" ? " = " + el.missingValue.value : ""}（${D.fmtNum(f.missing)} 个）`;
      } else if (strategy === "drop-rows") {
        const removed = D.Clean.dropMissingRows(current, field);
        param = `${field} · 删除 ${removed} 行`;
      } else if (strategy === "drop-column") {
        D.Clean.dropColumn(current, field);
        param = `${field} · 删除字段`;
      } else {
        D.Clean.fillMissing(current, field, strategy, el.missingValue.value);
        param = `${field} · ${strategy.toUpperCase()}${strategy === "custom" ? " = " + el.missingValue.value : ""}（${D.fmtNum(f.missing)} 个）`;
      }
    } catch (err) {
      U.toast(err.message || "缺失值处理失败。", "error");
      return;
    }

    commit({
      op: strategy === "drop-rows" ? "删除含缺失值的行" : strategy === "drop-column" ? "删除缺失字段" : "缺失值填充",
      param: param,
      before: before,
      after: { rows: current.rows.length, cols: current.columns.length }
    });
    U.toast("缺失值处理完成，已生成新的数据版本。", "success");
    el.missingValue.value = "";
  }

  /* ---------------- 重复值 ---------------- */

  function duplicatesBy(fields) {
    if (!fields.length) return [];
    const seen = new Set();
    const dup = [];
    current.rows.forEach(function (row, idx) {
      const key = fields.map(function (f) { return String(row[f]); }).join("\u0001");
      if (seen.has(key)) dup.push(idx);
      else seen.add(key);
    });
    return dup;
  }

  function renderDupFields() {
    el.dupFields.innerHTML = current.columns.map(function (c) {
      const on = dupFields.indexOf(c.name) >= 0;
      return `<label class="chip ${on ? "active" : ""}"><input type="checkbox" value="${D.escapeHtml(c.name)}" ${on ? "checked" : ""}>${D.escapeHtml(c.name)}</label>`;
    }).join("");
    el.dupFields.querySelectorAll("input").forEach(function (input) {
      input.addEventListener("change", function () {
        if (input.checked) {
          if (dupFields.indexOf(input.value) < 0) dupFields.push(input.value);
        } else {
          dupFields = dupFields.filter(function (f) { return f !== input.value; });
        }
        input.closest(".chip").classList.toggle("active", input.checked);
        renderDuplicateState();
      });
    });
  }

  function renderDuplicateState() {
    const dup = duplicatesBy(dupFields);
    el.dupImpact.innerHTML = `
      <div class="impact-cell"><div class="il">MATCH FIELDS</div><div class="iv">${dupFields.length} / ${current.columns.length}</div></div>
      <div class="impact-arw">→</div>
      <div class="impact-cell"><div class="il">ROWS</div><div class="iv">${D.fmtNum(current.rows.length)} → ${D.fmtNum(current.rows.length - dup.length)}</div></div>
      <div class="impact-arw">→</div>
      <div class="impact-cell"><div class="il">DUPLICATES</div><div class="iv ${dup.length ? "red" : ""}">${D.fmtNum(dup.length)}</div></div>
    `;
    el.dupCount.textContent = `${dup.length} DUPLICATE ROWS`;
    el.applyDup.classList.toggle("is-disabled", !dup.length);

    if (!dup.length) {
      el.dupTable.innerHTML = '<div class="empty-state" style="padding:28px;">按当前匹配字段未检测到重复记录。</div>';
      return;
    }
    const cols = current.columns;
    const rows = dup.slice(0, 20).map(function (idx) {
      return current.rows[idx];
    });
    el.dupTable.innerHTML = `
      <table class="data-table">
        <thead><tr><th>#</th>${cols.map(function (c) { return `<th>${D.escapeHtml(c.name)}</th>`; }).join("")}</tr></thead>
        <tbody>
          ${rows.map(function (row, i) {
            return `<tr><td class="cell-idx">${String(i + 1).padStart(2, "0")}</td>${cols.map(function (c) {
              return `<td>${D.escapeHtml(row[c.name] == null || row[c.name] === "" ? "NULL" : row[c.name])}</td>`;
            }).join("")}</tr>`;
          }).join("")}
        </tbody>
      </table>
      <p class="table-note" style="padding:9px 12px;">仅展示前 ${Math.min(20, dup.length)} 条重复记录。</p>
    `;
  }

  function renderDuplicates() {
    dupFields = dupFields.filter(function (f) { return current.columns.some(function (c) { return c.name === f; }); });
    if (!dupFields.length) dupFields = current.columns.map(function (c) { return c.name; });
    renderDupFields();
    renderDuplicateState();
  }

  async function applyDuplicates() {
    const dup = duplicatesBy(dupFields);
    if (!dup.length) {
      U.toast("没有可删除的重复记录。", "error");
      return;
    }
    const before = { rows: current.rows.length, cols: current.columns.length };
    let removed = dup.length;
    try {
      if (isLive()) {
        const res = await API.cleaning.duplicates(cleanPayload({ fields: dupFields }));
        current.columns = res.data.columns;
        current.rows = res.data.rows;
        removed = (res.data.stats || {}).removed || 0;
      } else {
        const seen = new Set();
        current.rows = current.rows.filter(function (row) {
          const key = dupFields.map(function (f) { return String(row[f]); }).join("\u0001");
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        D.recalcColumns(current);
      }
    } catch (err) {
      U.toast(err.message || "重复值处理失败。", "error");
      return;
    }
    commit({
      op: "删除重复记录",
      param: dupFields.length === current.columns.length ? "全部字段匹配" : "匹配字段：" + dupFields.join("、"),
      before: before,
      after: { rows: current.rows.length, cols: current.columns.length }
    });
    U.toast(`已删除 ${removed} 条重复记录。`, "success");
  }

  /* ---------------- 异常值 ---------------- */

  function resetOutlierUI() {
    outlierState = { detected: false, field: "", method: "iqr", indices: [], bounds: null, values: null };
    el.outlierImpact.innerHTML = `
      <div class="impact-cell"><div class="il">STATUS</div><div class="iv" style="font-size:13px;">等待检测</div></div>
      <div class="impact-arw">→</div>
      <div class="impact-cell"><div class="il">METHOD</div><div class="iv" style="font-size:13px;">—</div></div>
      <div class="impact-arw">→</div>
      <div class="impact-cell"><div class="il">OUTLIERS</div><div class="iv">—</div></div>
    `;
    el.outlierChartWrap.hidden = true;
    el.remove.classList.add("is-disabled");
    el.keep.classList.add("is-disabled");
  }

  async function detectOutliers() {
    const field = el.outlierField.value;
    if (!field) {
      U.toast("当前数据集没有可用的数值字段。", "error");
      return;
    }
    const method = outlierState.method;
    const threshold = Number(el.outlierThreshold.value) || 3;
    let res;
    try {
      if (isLive()) {
        res = (await API.cleaning.outliers(cleanPayload({
          action: "detect", field: field, method: method, threshold: threshold
        }))).data;
      } else {
        res = method === "iqr" ? D.Clean.outliersIQR(current, field) : D.Clean.outliersZ(current, field, threshold);
      }
    } catch (err) {
      U.toast(err.message || "异常值检测失败。", "error");
      return;
    }
    const values = current.rows.map(function (r) { return D.toNumber(r[field]); }).filter(function (n) { return n !== null; });
    outlierState = {
      detected: true,
      field: field,
      method: method,
      indices: res.indices,
      bounds: res,
      values: values
    };
    el.outlierImpact.innerHTML = `
      <div class="impact-cell"><div class="il">METHOD</div><div class="iv" style="font-size:13px;">${method === "iqr" ? "IQR × 1.5" : "Z-SCORE ±" + threshold}</div></div>
      <div class="impact-arw">→</div>
      <div class="impact-cell"><div class="il">BOUNDS</div><div class="iv" style="font-size:13px;">${res.lower == null ? "—" : D.fmtNum(res.lower) + " – " + D.fmtNum(res.upper)}</div></div>
      <div class="impact-arw">→</div>
      <div class="impact-cell"><div class="il">OUTLIERS</div><div class="iv ${res.count ? "red" : ""}">${D.fmtNum(res.count)}</div></div>
    `;
    el.remove.classList.toggle("is-disabled", !res.count);
    el.keep.classList.remove("is-disabled");
    el.outlierChartWrap.hidden = false;

    U.whenCharts(function () {
      window.DI.charts.kinds.histogram(el.outlierChart, values, {
        lower: res.lower,
        upper: res.upper,
        bins: 18
      });
    });
    U.toast(`检测完成：${res.count} 个异常值。`, res.count ? "success" : "error");
  }

  async function removeOutliers() {
    if (!outlierState.detected || !outlierState.indices.length) {
      U.toast("请先执行异常值检测。", "error");
      return;
    }
    const before = { rows: current.rows.length, cols: current.columns.length };
    let removed = outlierState.indices.length;
    try {
      if (isLive()) {
        const res = await API.cleaning.outliers(cleanPayload({
          action: "remove", indices: outlierState.indices
        }));
        current.columns = res.data.columns;
        current.rows = res.data.rows;
        removed = (res.data.stats || {}).removed || 0;
      } else {
        removed = D.Clean.removeOutliers(current, outlierState.indices);
      }
    } catch (err) {
      U.toast(err.message || "异常值删除失败。", "error");
      return;
    }
    commit({
      op: "删除异常值",
      param: `${outlierState.field} · ${outlierState.method === "iqr" ? "IQR" : "Z-SCORE"} · ${removed} 行`,
      before: before,
      after: { rows: current.rows.length, cols: current.columns.length }
    });
    U.toast(`已删除 ${removed} 条异常记录。`, "success");
  }

  /* ---------------- 字段处理 ---------------- */

  function renderFieldOps() {
    el.fieldOps.innerHTML = current.columns.map(function (c) {
      const f = currentProfile.fields.filter(function (x) { return x.name === c.name; })[0] || {};
      return `
        <div class="field-op-row" data-field="${D.escapeHtml(c.name)}">
          <span class="fo-name" title="${D.escapeHtml(c.name)}">${D.escapeHtml(c.name)}<span class="table-note" style="display:block;margin-top:2px;">${f.missing || 0} MISSING</span></span>
          <select class="select" data-op-type style="padding:7px 30px 7px 9px;font-size:11px;">
            <option value="number" ${c.type === "number" ? "selected" : ""}>NUMBER</option>
            <option value="text" ${c.type === "text" ? "selected" : ""}>TEXT</option>
            <option value="date" ${c.type === "date" ? "selected" : ""}>DATE</option>
          </select>
          <input class="input" data-op-name type="text" value="${D.escapeHtml(c.name)}" style="padding:7px 10px;font-size:11.5px;" aria-label="新字段名">
          <span class="row gap-8" style="justify-content:flex-end;">
            <button class="text-btn" type="button" data-op-save>SAVE</button>
            <button class="text-btn text-btn--red" type="button" data-op-delete>DELETE</button>
          </span>
        </div>
      `;
    }).join("");

    el.fieldOps.querySelectorAll(".field-op-row").forEach(function (row) {
      const original = row.getAttribute("data-field");
      const typeSelect = row.querySelector("[data-op-type]");
      const nameInput = row.querySelector("[data-op-name]");

      row.querySelector("[data-op-save]").addEventListener("click", async function () {
        const newName = String(nameInput.value || "").trim();
        const newType = typeSelect.value;
        const col = current.columns.filter(function (c) { return c.name === original; })[0];
        if (!col) return;
        if (!newName) {
          U.toast("字段名不能为空。", "error");
          return;
        }
        if (newName !== original && current.columns.some(function (c) { return c.name === newName; })) {
          U.toast("已存在同名字段。", "error");
          return;
        }
        if (newName === original && newType === col.type) {
          U.toast("字段没有发生变化。", "error");
          return;
        }
        const before = { rows: current.rows.length, cols: current.columns.length };
        const ops = [];
        try {
          if (isLive()) {
            const res = await API.cleaning.columns(cleanPayload({
              action: "update", from: original, to: newName, type: newType
            }));
            current.columns = res.data.columns;
            current.rows = res.data.rows;
          } else {
            if (newName !== original) D.Clean.renameColumn(current, original, newName);
            if (newType !== col.type) D.Clean.convertType(current, newName, newType);
          }
        } catch (err) {
          U.toast(err.message || "字段处理失败。", "error");
          return;
        }
        if (newName !== original) ops.push("重命名 " + original + " → " + newName);
        if (newType !== col.type) ops.push("类型 " + col.type + " → " + newType);
        commit({
          op: "字段处理",
          param: ops.join("；"),
          before: before,
          after: { rows: current.rows.length, cols: current.columns.length }
        });
        U.toast("字段处理完成，已生成新的数据版本。", "success");
      });

      row.querySelector("[data-op-delete]").addEventListener("click", async function () {
        if (current.columns.length <= 1) {
          U.toast("至少需要保留一个字段。", "error");
          return;
        }
        if (!window.confirm(`删除字段「${original}」？该操作会生成新的数据版本。`)) return;
        const before = { rows: current.rows.length, cols: current.columns.length };
        try {
          if (isLive()) {
            const res = await API.cleaning.columns(cleanPayload({ action: "drop", from: original }));
            current.columns = res.data.columns;
            current.rows = res.data.rows;
          } else {
            D.Clean.dropColumn(current, original);
          }
        } catch (err) {
          U.toast(err.message || "删除字段失败。", "error");
          return;
        }
        commit({
          op: "删除字段",
          param: original,
          before: before,
          after: { rows: current.rows.length, cols: current.columns.length }
        });
        U.toast("字段已删除。", "success");
      });
    });
  }

  /* ---------------- 提交与刷新 ---------------- */

  function commit(entry) {
    current.version = (current.version || 1) + 1;
    current.rowCount = current.rows.length;
    current.columnCount = current.columns.length;
    currentProfile = D.profile(current);
    const saved = Store.saveWorking(current);
    Store.addLog(currentId, {
      op: entry.op,
      param: entry.param,
      beforeRows: entry.before.rows,
      beforeCols: entry.before.cols,
      afterRows: entry.after.rows,
      afterCols: entry.after.cols,
      version: current.version
    });
    if (!saved) U.toast("本地存储空间不足，清洗结果仅在当前会话有效。", "error");
    refresh();
  }

  function refresh() {
    currentProfile = D.profile(current);
    dupFields = dupFields.filter(function (f) { return current.columns.some(function (c) { return c.name === f; }); });
    if (!dupFields.length) dupFields = current.columns.map(function (c) { return c.name; });
    fillFieldSelects();
    renderMeta();
    renderVersion();
    renderLogs();
    renderMissing();
    renderDupFields();
    renderDuplicateState();
    renderFieldOps();
    resetOutlierUI();
    el.metaOps.textContent = String(Store.getLogs(currentId).length).padStart(2, "0");
  }

  /* ---------------- 事件 ---------------- */

  document.querySelectorAll(".clean-tab").forEach(function (tab) {
    tab.addEventListener("click", function () {
      document.querySelectorAll(".clean-tab").forEach(function (t) {
        const on = t === tab;
        t.classList.toggle("active", on);
        t.setAttribute("aria-selected", on ? "true" : "false");
      });
      const key = tab.getAttribute("data-clean-tab");
      document.querySelectorAll(".clean-panel").forEach(function (p) {
        p.classList.toggle("active", p.id === "panel-" + key);
      });
      if (key === "outliers" && outlierState.detected) {
        U.whenCharts(function () {
          window.DI.charts.kinds.histogram(el.outlierChart, outlierState.values, {
            lower: outlierState.bounds.lower,
            upper: outlierState.bounds.upper,
            bins: 18
          });
        });
      }
    });
  });

  el.dataset.addEventListener("change", function () { selectDataset(el.dataset.value); });

  el.missingField.addEventListener("change", missingImpactPreview);
  el.missingStrategy.addEventListener("change", function () {
    el.missingValue.disabled = el.missingStrategy.value !== "custom";
    if (el.missingValue.disabled) el.missingValue.value = "";
    missingImpactPreview();
  });
  el.missingValue.addEventListener("input", missingImpactPreview);
  el.applyMissing.addEventListener("click", applyMissing);

  el.applyDup.addEventListener("click", applyDuplicates);

  document.querySelectorAll("#outlier-method button").forEach(function (btn) {
    btn.addEventListener("click", function () {
      document.querySelectorAll("#outlier-method button").forEach(function (b) {
        b.classList.toggle("active", b === btn);
      });
      outlierState.method = btn.getAttribute("data-method");
      el.outlierThreshold.disabled = outlierState.method !== "z";
      resetOutlierUI();
    });
  });

  el.detect.addEventListener("click", function () {
    outlierState.method = document.querySelector("#outlier-method button.active").getAttribute("data-method");
    detectOutliers();
  });
  el.remove.addEventListener("click", removeOutliers);
  el.keep.addEventListener("click", function () {
    resetOutlierUI();
    U.toast("异常值已保留，数据未变更。", "success");
  });

  el.reset.addEventListener("click", function () {
    if (!window.confirm("恢复到原始数据？当前所有清洗版本与记录将被清除。")) return;
    Store.resetWorking(currentId);
    Store.clearLogs(currentId);
    selectDataset(currentId);
    U.toast("已恢复原始数据。", "success");
  });

  el.exportBtn.addEventListener("click", function () {
    if (!current) return;
    const name = current.name.replace(/\.[^.]+$/, "") + "_v" + (current.version || 1) + ".csv";
    D.download(name, D.rowsToCSV(current.columns, current.rows), "text/csv;charset=utf-8");
    U.toast("已导出当前清洗版本。", "success");
  });

  /* ---------------- 初始化 ---------------- */

  const list = Store.list();
  if (!list.length) {
    U.toast("没有可用数据集，请先在数据中心上传文件。", "error");
  } else {
    const exists = list.some(function (d) { return d.id === currentId; });
    selectDataset(exists ? currentId : list[0].id);
  }
})();
