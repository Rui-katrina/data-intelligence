/* ============================================================
   Data Center — 上传、解析、预览、字段与质量画像
   ============================================================ */

(function () {
  "use strict";

  const D = window.DI.data;
  const U = window.DI.ui;
  const Store = D.Store;

  const els = {
    picker: document.getElementById("dataset-picker"),
    pickerCount: document.getElementById("picker-count"),
    libraryNote: document.getElementById("library-note"),
    metaCount: document.getElementById("meta-count"),
    name: document.getElementById("detail-name"),
    source: document.getElementById("detail-source"),
    sub: document.getElementById("detail-sub"),
    rows: document.getElementById("detail-rows"),
    cols: document.getElementById("detail-cols"),
    complete: document.getElementById("detail-complete"),
    missing: document.getElementById("detail-missing"),
    preview: document.getElementById("preview-table"),
    previewNote: document.getElementById("preview-note"),
    previewGenerated: document.getElementById("preview-generated"),
    schemaCount: document.getElementById("schema-count"),
    qualityCount: document.getElementById("quality-count"),
    schemaWrap: document.getElementById("schema-wrap"),
    qualityGrid: document.getElementById("quality-grid"),
    qualityTable: document.getElementById("quality-table"),
    qualityNotes: document.getElementById("quality-notes"),
    zone: document.getElementById("upload-zone"),
    input: document.getElementById("file-input"),
    uploadTitle: document.getElementById("upload-title"),
    uploadSub: document.getElementById("upload-sub"),
    linkCleaning: document.getElementById("link-cleaning"),
    linkAnalysis: document.getElementById("link-analysis"),
    exportCsv: document.getElementById("export-csv")
  };

  let currentId = new URLSearchParams(location.search).get("dataset") || Store.currentDatasetId();
  let current = null;
  let currentProfile = null;

  /* ---------------- 渲染：数据集列表 ---------------- */

  function renderPicker() {
    if (!els.picker) return;
    const list = Store.list();
    const uploads = list.filter(function (d) { return d.source === "upload"; }).length;
    els.pickerCount.textContent = String(list.length).padStart(2, "0");
    if (els.metaCount) els.metaCount.textContent = String(list.length).padStart(2, "0");
    if (els.libraryNote) {
      els.libraryNote.textContent = `${list.length - uploads} DEMO DATASETS · ${uploads} USER UPLOAD`;
    }
    els.picker.innerHTML = list.map(function (d) {
      const isActive = d.id === currentId;
      return `
        <button type="button" class="picker-item ${isActive ? "active" : ""}" data-id="${d.id}">
          <span class="pi-name">
            <span>${D.escapeHtml(d.name)}</span>
            <span class="tag ${d.source === "upload" ? "tag--red" : ""}">${d.source === "upload" ? "UPLOAD" : "DEMO"}</span>
          </span>
          <span class="pi-meta">
            <span>${D.fmtNum(d.rowCount)} ROWS</span>
            <span>${d.columnCount} COLS</span>
            <span>${d.format}</span>
            <span>${U.relativeTime(d.createdAt)}</span>
          </span>
        </button>
      `;
    }).join("");
    els.picker.querySelectorAll(".picker-item").forEach(function (btn) {
      btn.addEventListener("click", function () { select(btn.getAttribute("data-id")); });
    });
  }

  /* ---------------- 渲染：详情 ---------------- */

  function renderDetail() {
    if (!current) return;
    const p = currentProfile;
    els.name.textContent = current.name;
    els.source.textContent = current.source === "upload" ? "USER UPLOAD / 用户上传" : "DEMO DATASET / 演示数据";
    els.sub.textContent = `${current.title || current.name} · ${current.id} · ${current.rowCount ? D.fmtNum(current.rowCount) : ""} 行 / ${current.columnCount} 列 · UPDATED ${U.formatDate(current.createdAt)}`;
    els.rows.textContent = D.fmtNum(p.rowCount);
    els.cols.textContent = String(p.columnCount).padStart(2, "0");
    els.complete.textContent = D.fmtPct(p.completeness);
    els.missing.textContent = D.fmtNum(p.missingCells);
    els.schemaCount.textContent = String(p.columnCount).padStart(2, "0");
    els.qualityCount.textContent = D.fmtPct(p.completeness, 0);
    els.linkCleaning.href = "cleaning.html?dataset=" + encodeURIComponent(current.id);
    els.linkAnalysis.href = "analysis.html?dataset=" + encodeURIComponent(current.id);
    const delBtn = document.getElementById("delete-dataset");
    if (delBtn) delBtn.hidden = current.source !== "upload";
  }

  /* ---------------- 渲染：预览 ---------------- */

  function renderPreview() {
    if (!current || !els.preview) return;
    const cols = current.columns;
    const rows = current.rows.slice(0, 100);
    els.previewNote.textContent = `FIRST ${Math.min(100, current.rows.length)} OF ${D.fmtNum(current.rows.length)} ROWS`;
    els.previewGenerated.textContent = (current.source === "upload" ? "UPLOADED" : "DEMO") + " · NO TRANSFORM";

    const head = '<tr><th class="cell-idx">#</th>' + cols.map(function (c) {
      return `<th class="${c.type === "number" ? "is-num" : ""}">${D.escapeHtml(c.name)}<span class="th-type">${U.typeLabel(c.type).toUpperCase()}</span></th>`;
    }).join("") + "</tr>";

    const body = rows.map(function (row, i) {
      const tds = cols.map(function (c) {
        const v = row[c.name];
        if (D.isBlank(v)) {
          return `<td class="${c.type === "number" ? "is-num" : ""}"><span class="cell-null">NULL</span></td>`;
        }
        const text = c.type === "number" ? D.fmtNum(v, 2) : String(v);
        return `<td class="${c.type === "number" ? "is-num" : ""}" title="${D.escapeHtml(String(v))}">${D.escapeHtml(text)}</td>`;
      }).join("");
      return `<tr><td class="cell-idx">${String(i + 1).padStart(2, "0")}</td>${tds}</tr>`;
    }).join("");

    els.preview.innerHTML = `<table class="data-table"><thead>${head}</thead><tbody>${body}</tbody></table>`;
  }

  /* ---------------- 渲染：字段 ---------------- */

  function renderSchema() {
    if (!currentProfile || !els.schemaWrap) return;
    const fields = currentProfile.fields;
    const rows = fields.map(function (f) {
      const range = f.type === "number" && f.min !== null
        ? `${D.fmtNum(f.min)} – ${D.fmtNum(f.max)}`
        : "—";
      const mean = f.type === "number" && f.mean !== null ? D.fmtNum(f.mean, 2) : "—";
      const top = f.top ? `${String(f.top[0]).slice(0, 22)} (${f.top[1]})` : "—";
      return `
        <tr>
          <td><strong>${D.escapeHtml(f.name)}</strong></td>
          <td><span class="type-pill ${U.typeClass(f.type)}">${U.typeLabel(f.type)}</span></td>
          <td class="num-cell">${D.fmtNum(currentProfile.rowCount - f.missing)}</td>
          <td class="num-cell">${D.fmtNum(f.distinct)}</td>
          <td class="num-cell">${D.fmtNum(f.missing)}<span class="missing-mini"><i style="width:${Math.min(100, f.missingRate * 100)}%"></i></span></td>
          <td>${range}</td>
          <td class="num-cell">${mean}</td>
          <td>${D.escapeHtml(top)}</td>
        </tr>
      `;
    }).join("");

    els.schemaWrap.innerHTML = `
      <table class="schema-table">
        <thead>
          <tr><th>字段 / FIELD</th><th>类型</th><th>非空</th><th>唯一值</th><th>缺失</th><th>范围 / RANGE</th><th>均值</th><th>最高频值</th></tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <p class="table-note" style="padding:10px 0;">类型由前 300 行样本自动推断；如有偏差，可在数据清洗中转换字段类型。</p>
    `;
  }

  /* ---------------- 渲染：质量 ---------------- */

  function qualityCell(label, value, pct, tone) {
    return `
      <div class="quality-cell">
        <div class="q-label">${label}</div>
        <div class="q-value ${tone === "red" ? "red" : ""}">${value}</div>
        <div class="quality-bar ${tone === "red" ? "quality-bar--red" : ""}"><span style="width:${Math.max(2, Math.min(100, pct))}%"></span></div>
      </div>
    `;
  }

  function renderQuality() {
    if (!currentProfile || !els.qualityGrid) return;
    const p = currentProfile;
    const low = p.completeness < 0.9;
    els.qualityGrid.innerHTML =
      qualityCell("COMPLETENESS / 完整度", D.fmtPct(p.completeness), p.completeness * 100, low ? "red" : "") +
      qualityCell("UNIQUENESS / 唯一性", D.fmtPct(p.uniqueness), p.uniqueness * 100, "") +
      qualityCell("TYPE CONFORMANCE / 类型一致", D.fmtPct(p.conformance), p.conformance * 100, "") +
      qualityCell("CONSISTENCY / 综合一致", D.fmtPct(p.consistency), p.consistency * 100, "");

    const rows = p.fields.map(function (f) {
      const top = f.top ? `${String(f.top[0]).slice(0, 18)} (${f.top[1]})` : "—";
      return `
        <tr>
          <td><strong>${D.escapeHtml(f.name)}</strong></td>
          <td><span class="type-pill ${U.typeClass(f.type)}">${U.typeLabel(f.type)}</span></td>
          <td class="num-cell">${D.fmtNum(p.rowCount - f.missing)}</td>
          <td class="num-cell">${D.fmtNum(f.missing)} <span class="missing-mini"><i style="width:${Math.min(100, f.missingRate * 100)}%"></i></span></td>
          <td class="num-cell ${f.missingRate > 0.05 ? "red" : ""}">${D.fmtPct(f.missingRate)}</td>
          <td class="num-cell">${D.fmtNum(f.distinct)}</td>
          <td>${D.escapeHtml(top)}</td>
        </tr>
      `;
    }).join("");

    els.qualityTable.innerHTML = `
      <table class="schema-table">
        <thead><tr><th>字段</th><th>类型</th><th>非空</th><th>缺失</th><th>缺失率</th><th>唯一值</th><th>最高频值</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    `;

    const missingFields = p.fields.filter(function (f) { return f.missing > 0; })
      .sort(function (a, b) { return b.missingRate - a.missingRate; });
    const topMissing = missingFields.slice(0, 3);

    els.qualityNotes.innerHTML = `
      <p class="body-s mb-16">
        <strong class="ink">缺失情况</strong><br>
        ${topMissing.length
          ? topMissing.map(function (f) { return `${D.escapeHtml(f.name)} · ${D.fmtNum(f.missing)} 个（${D.fmtPct(f.missingRate)}）`; }).join("<br>")
          : "未检测到缺失值。"}
      </p>
      <p class="body-s mb-16">
        <strong class="ink">重复记录</strong><br>
        ${p.duplicateRows > 0
          ? `检测到 ${p.duplicateRows} 条完全重复记录，可在数据清洗中删除。`
          : "未检测到完全重复记录。"}
      </p>
      <p class="body-s mb-16">
        <strong class="ink">分析可用性</strong><br>
        数值字段 ${p.numericFields.length} 个，分类字段 ${p.categoricalFields.length} 个。${p.numericFields.length >= 2 ? "已满足回归与聚类的基本条件。" : "建议补充数值型字段后再建模。"}
      </p>
      <a class="btn-link" href="cleaning.html?dataset=${encodeURIComponent(current.id)}">进入数据清洗 <span>→</span></a>
    `;
  }

  /* ---------------- 选中数据集 ---------------- */

  function select(id, options) {
    const opts = options || {};
    const dataset = Store.get(id) || Store.get(Store.list()[0] && Store.list()[0].id);
    if (!dataset) return;
    currentId = dataset.id;
    Store.setCurrentDatasetId(dataset.id);
    current = dataset;
    currentProfile = D.profile(dataset);
    renderPicker();
    renderDetail();
    renderPreview();
    renderSchema();
    renderQuality();
    if (opts.updateUrl !== false) {
      const url = new URL(location.href);
      url.searchParams.set("dataset", dataset.id);
      history.replaceState(null, "", url);
    }
  }

  /* ---------------- Tab ---------------- */

  document.querySelectorAll(".tabbar button").forEach(function (btn) {
    btn.addEventListener("click", function () {
      document.querySelectorAll(".tabbar button").forEach(function (b) {
        b.classList.toggle("active", b === btn);
        b.setAttribute("aria-selected", b === btn ? "true" : "false");
      });
      const key = btn.getAttribute("data-tab");
      document.querySelectorAll(".tab-panel").forEach(function (panel) {
        panel.classList.toggle("active", panel.id === "panel-" + key);
      });
    });
  });

  /* ---------------- 导出 ---------------- */

  if (els.exportCsv) {
    els.exportCsv.addEventListener("click", function () {
      if (!current) return;
      const name = current.name.replace(/\.[^.]+$/, "") + "_preview.csv";
      D.download(name, D.rowsToCSV(current.columns, current.rows), "text/csv;charset=utf-8");
      U.toast("已导出当前数据版本（CSV）。", "success");
    });
  }

  /* ---------------- 上传 ---------------- */

  function setUploadState(state, text) {
    if (!els.zone) return;
    els.zone.classList.toggle("is-loading", state === "loading");
    if (state === "loading") {
      els.uploadTitle.textContent = "PARSING FILE…";
      els.uploadSub.textContent = text || "正在读取字段与数据行，请稍候。";
    } else if (state === "error") {
      els.uploadTitle.textContent = "UPLOAD FAILED";
      els.uploadSub.textContent = text || "读取失败，请检查文件格式后重试。";
    } else {
      els.uploadTitle.textContent = "DROP FILE HERE";
      els.uploadSub.textContent = "拖拽文件到此处，或点击选择 · 单文件最大 20 MB";
    }
  }

  function ensureXLSX() {
    return new Promise(function (resolve, reject) {
      if (window.XLSX) { resolve(); return; }
      const urls = [
        "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js",
        "https://cdn.staticfile.net/xlsx/0.18.5/xlsx.full.min.js"
      ];
      let idx = 0;
      const timer = setTimeout(function () { reject(new Error("XLSX 解析库加载超时，请检查网络或改用 CSV。")); }, 12000);
      const next = function () {
        if (idx >= urls.length) {
          clearTimeout(timer);
          reject(new Error("XLSX 解析库加载失败，请改用 CSV 或接入后端解析。"));
          return;
        }
        const s = document.createElement("script");
        s.src = urls[idx++];
        s.onload = function () { clearTimeout(timer); resolve(); };
        s.onerror = next;
        document.head.appendChild(s);
      };
      next();
    });
  }

  function handleFile(file) {
    if (!file) return;
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    if (["csv", "xlsx", "xls"].indexOf(ext) < 0) {
      U.toast("仅支持 CSV / XLSX / XLS 文件。", "error");
      setUploadState("error", "不支持的文件格式。");
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      U.toast("文件超过 20 MB 限制。", "error");
      setUploadState("error", "文件体积超过 20 MB。");
      return;
    }
    setUploadState("loading", `正在解析 ${file.name} · ${D.formatBytes(file.size)}`);
    const prep = (ext === "xlsx" || ext === "xls") ? ensureXLSX() : Promise.resolve();
    prep
      .then(function () { return D.readFile(file); })
      .then(function (dataset) {
        Store.saveUpload(dataset);
        Store.setCurrentDatasetId(dataset.id);
        setUploadState("default");
        if (els.input) els.input.value = "";
        U.toast(`${file.name} 已导入：${D.fmtNum(dataset.rowCount)} 行 × ${dataset.columnCount} 列。`, "success");
        if (dataset.truncated) {
          U.toast("前端原型仅保留前 2,000 行预览，完整数据将由后端处理。", "error");
        }
        select(dataset.id);
        document.querySelector(".dataset-picker") && document.querySelector(".dataset-picker").scrollIntoView({ behavior: "smooth", block: "start" });
      })
      .catch(function (err) {
        setUploadState("error", err.message);
        U.toast(err.message, "error");
      });
  }

  if (els.zone && els.input) {
    els.zone.addEventListener("click", function () { els.input.click(); });
    els.zone.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        els.input.click();
      }
    });
    els.input.addEventListener("change", function () {
      handleFile(els.input.files && els.input.files[0]);
    });
    ["dragenter", "dragover"].forEach(function (ev) {
      els.zone.addEventListener(ev, function (e) {
        e.preventDefault();
        els.zone.classList.add("is-drag");
      });
    });
    ["dragleave", "dragend"].forEach(function (ev) {
      els.zone.addEventListener(ev, function () { els.zone.classList.remove("is-drag"); });
    });
    els.zone.addEventListener("drop", function (e) {
      e.preventDefault();
      els.zone.classList.remove("is-drag");
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        handleFile(e.dataTransfer.files[0]);
      }
    });
  }

  /* ---------------- 删除数据集 ---------------- */

  const deleteBtn = document.getElementById("delete-dataset");
  if (deleteBtn) {
    deleteBtn.addEventListener("click", function () {
      if (!current || current.source !== "upload") return;
      if (!window.confirm(`删除数据集「${current.name}」？相关清洗版本与本地记录将一并移除。`)) return;
      Store.delete(current.id);
      U.toast("数据集已删除。", "success");
      const list = Store.list();
      if (list.length) select(list[0].id);
      else location.reload();
    });
  }

  /* ---------------- 初始化 ---------------- */

  const list = Store.list();
  if (!list.length) {
    U.toast("没有可用数据集。", "error");
  } else {
    const exists = list.some(function (d) { return d.id === currentId; });
    select(exists ? currentId : list[0].id, { updateUrl: false });
  }
})();
