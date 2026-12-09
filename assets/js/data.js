/* ============================================================
   DATA / INTELLIGENCE — 数据层
   说明：演示数据集在前端确定性生成，用于界面原型；
   上传文件通过浏览器真实解析。后端接入后由 FastAPI 提供数据。
   ============================================================ */

(function (global) {
  "use strict";

  const DI = (global.DI = global.DI || {});

  /* ---------------- 基础工具 ---------------- */

  function rng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function pick(r, arr) {
    return arr[Math.floor(r() * arr.length) % arr.length];
  }

  function round(v, d) {
    const p = Math.pow(10, d == null ? 2 : d);
    return Math.round(v * p) / p;
  }

  function pad(n, len) {
    return String(n).padStart(len || 2, "0");
  }

  function isoDate(base, addDays) {
    const d = new Date(base.getTime() + addDays * 86400000);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function nowLocal() {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function fmtNum(v, d) {
    if (v === null || v === undefined || v === "" || Number.isNaN(Number(v))) return "—";
    const n = Number(v);
    if (Math.abs(n) >= 10000) return n.toLocaleString("en-US", { maximumFractionDigits: d == null ? 0 : d });
    return n.toLocaleString("en-US", { maximumFractionDigits: d == null ? 2 : d });
  }

  function fmtPct(v, d) {
    if (v === null || v === undefined || Number.isNaN(Number(v))) return "—";
    return (Number(v) * 100).toFixed(d == null ? 1 : d) + "%";
  }

  function formatBytes(bytes) {
    if (!bytes) return "—";
    const units = ["B", "KB", "MB", "GB"];
    let i = 0;
    let n = bytes;
    while (n >= 1024 && i < units.length - 1) {
      n /= 1024;
      i += 1;
    }
    return `${n.toFixed(n >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function isBlank(v) {
    return v === null || v === undefined || (typeof v === "string" && v.trim() === "");
  }

  /* ---------------- 字段类型推断 ---------------- */

  function looksDate(v) {
    if (isBlank(v)) return false;
    const s = String(v).trim();
    if (/^\d{4}[-/]\d{1,2}([-/]\d{1,2})?/.test(s)) return true;
    return !Number.isNaN(Date.parse(s)) && /[a-zA-Z\u4e00-\u9fa5]{3}/.test(s) && /\d{4}/.test(s);
  }

  function inferType(values, name) {
    const sample = values.filter(function (v) { return !isBlank(v); }).slice(0, 300);
    if (!sample.length) return "text";
    let num = 0;
    let date = 0;
    sample.forEach(function (v) {
      const s = String(v).trim().replace(/,/g, "");
      if (s !== "" && !Number.isNaN(Number(s))) num += 1;
      if (looksDate(v)) date += 1;
    });
    const ratio = num / sample.length;
    if (/(date|time|日期|时间)/i.test(name || "")) return "date";
    if (date / sample.length > 0.8) return "date";
    if (ratio > 0.9) return "number";
    return "text";
  }

  function toNumber(v) {
    if (isBlank(v)) return null;
    const n = Number(String(v).replace(/,/g, "").trim());
    return Number.isFinite(n) ? n : null;
  }

  /* ---------------- 演示数据集生成 ---------------- */

  const REGIONS = ["华东", "华北", "华南", "西南", "华中"];
  const CHANNELS = ["线上商城", "线下门店", "分销渠道"];
  const CATEGORIES = ["坚果炒货", "膨化食品", "糖果巧克力", "饮料冲调", "肉干肉脯"];

  function buildRetail() {
    const r = rng(241201);
    const rows = [];
    const start = new Date(2024, 0, 1);
    for (let i = 0; i < 1284; i += 1) {
      const channel = pick(r, CHANNELS);
      const region = pick(r, REGIONS);
      const category = pick(r, CATEGORIES);
      const price = round(8 + r() * 78, 2);
      const quantity = 1 + Math.floor(r() * 12);
      const discount = pick(r, [0, 0, 0.05, 0.1, 0.1, 0.15, 0.2]);
      const revenue = round(price * quantity * (1 - discount), 2);
      const age = 18 + Math.floor(r() * 48);
      const satisfaction = 1 + Math.floor(r() * 5);
      const order = {
        order_id: "TX-2024-" + String(100001 + i),
        order_date: isoDate(start, Math.floor(r() * 365)),
        region: region,
        channel: channel,
        category: category,
        unit_price: price,
        quantity: quantity,
        discount: discount,
        revenue: revenue,
        customer_age: age,
        satisfaction: satisfaction,
        returned: r() < 0.042 ? 1 : 0
      };
      if (r() < 0.038) order.customer_age = null;
      if (r() < 0.058) order.satisfaction = null;
      if (r() < 0.018) order.discount = null;
      rows.push(order);
    }
    for (let i = 0; i < 8; i += 1) {
      rows.push(Object.assign({}, rows[Math.floor(r() * 300)]));
    }
    return rows;
  }

  function buildChurn() {
    const r = rng(118077);
    const rows = [];
    const contracts = ["月付", "年付", "两年合约"];
    const segments = ["个人", "家庭", "企业"];
    for (let i = 0; i < 860; i += 1) {
      const tenure = 1 + Math.floor(r() * 72);
      const calls = Math.floor(r() * 10);
      const contract = pick(r, contracts);
      const charge = round(28 + r() * 100, 2);
      const satisfaction = 1 + Math.floor(r() * 5);
      const churnRisk = (tenure < 12 ? 0.18 : 0) + calls * 0.02 + (contract === "月付" ? 0.12 : 0);
      const churn = r() < churnRisk + 0.08 ? 1 : 0;
      const row = {
        customer_id: "CUST-" + String(10001 + i),
        tenure_months: tenure,
        monthly_charge: charge,
        support_calls: calls,
        contract: contract,
        churn: churn,
        age: 18 + Math.floor(r() * 53),
        satisfaction: satisfaction,
        segment: pick(r, segments)
      };
      if (r() < 0.052) row.satisfaction = null;
      if (r() < 0.012) row.monthly_charge = null;
      rows.push(row);
    }
    for (let i = 0; i < 6; i += 1) rows.push(Object.assign({}, rows[40 + i * 7]));
    return rows;
  }

  function buildExperiment() {
    const r = rng(778821);
    const rows = [];
    const devices = ["移动端", "桌面端", "平板"];
    for (let i = 0; i < 412; i += 1) {
      const group = i % 2 === 0 ? "A" : "B";
      const minutes = round(1 + r() * 44, 1);
      const pages = 1 + Math.floor(r() * 30);
      const conversion = r() < (group === "B" ? 0.29 : 0.19) ? 1 : 0;
      const row = {
        user_id: "U-" + String(50001 + i),
        group: group,
        session_minutes: minutes,
        pages_viewed: pages,
        converted: conversion,
        device: pick(r, devices),
        age: 18 + Math.floor(r() * 43),
        revenue: conversion ? round(39 + r() * 420, 2) : 0
      };
      if (r() < 0.024) row.session_minutes = null;
      rows.push(row);
    }
    return rows;
  }

  function buildHR() {
    const r = rng(330915);
    const rows = [];
    const departments = ["研发", "销售", "市场", "运营", "财务"];
    const perf = ["A", "B", "C"];
    for (let i = 0; i < 1470; i += 1) {
      const overtime = r() < 0.28 ? "是" : "否";
      const satisfaction = 1 + Math.floor(r() * 4);
      const attrition = r() < (overtime === "是" ? 0.24 : 0.12) && satisfaction < 3 ? 1 : 0;
      const row = {
        employee_id: "EMP-" + String(2001 + i),
        department: pick(r, departments),
        tenure_years: round(r() * 20, 1),
        monthly_income: 6000 + Math.floor(r() * 29000),
        overtime: overtime,
        satisfaction: satisfaction,
        performance: pick(r, perf),
        attrition: attrition,
        age: 22 + Math.floor(r() * 37)
      };
      if (r() < 0.029) row.satisfaction = null;
      rows.push(row);
    }
    return rows;
  }

  function columnList(rows) {
    if (!rows.length) return [];
    const names = Object.keys(rows[0]);
    return names.map(function (name) {
      const values = rows.map(function (row) { return row[name]; });
      return { name: name, type: inferType(values, name) };
    });
  }

  const DEMO_DATASETS = [
    {
      id: "ds_retail_2024",
      name: "retail_sales_2024.csv",
      title: "零售销售明细 2024",
      format: "CSV",
      size: 486 * 1024,
      source: "demo",
      createdAt: "2026-12-04 10:22",
      description: "覆盖 5 大区域、3 类渠道的全年零售订单明细，包含价格、折扣、满意度与退货标记。",
      rows: buildRetail()
    },
    {
      id: "ds_churn_2025",
      name: "customer_churn.xlsx",
      title: "客户流失样本",
      format: "XLSX",
      size: 212 * 1024,
      source: "demo",
      createdAt: "2026-12-02 16:40",
      description: "客户合约、账单、服务呼叫与流失标签，适用于分类模型与聚类分析。",
      rows: buildChurn()
    },
    {
      id: "ds_experiment_ab",
      name: "experiment_ab.csv",
      title: "A/B 实验数据",
      format: "CSV",
      size: 96 * 1024,
      source: "demo",
      createdAt: "2026-11-29 09:18",
      description: "随机分流的两组用户会话与转化数据，可用于 t 检验与卡方独立性检验。",
      rows: buildExperiment()
    },
    {
      id: "ds_hr_attrition",
      name: "hr_attrition.csv",
      title: "员工流失与满意度",
      format: "CSV",
      size: 310 * 1024,
      source: "demo",
      createdAt: "2026-11-24 14:05",
      description: "员工部门、工龄、收入、加班与满意度记录，包含离职标签。",
      rows: buildHR()
    }
  ];

  DEMO_DATASETS.forEach(function (ds) {
    ds.columns = columnList(ds.rows);
    ds.rowCount = ds.rows.length;
    ds.columnCount = ds.columns.length;
  });

  const DATASET_MAP = {};
  DEMO_DATASETS.forEach(function (ds) { DATASET_MAP[ds.id] = ds; });

  /* ---------------- 安全存储 ---------------- */

  const memoryStore = {};

  function storageArea(kind) {
    try {
      const s = kind === "session" ? global.sessionStorage : global.localStorage;
      const probe = "__di_probe__";
      s.setItem(probe, "1");
      s.removeItem(probe);
      return s;
    } catch (e) {
      return {
        getItem: function (k) { return Object.prototype.hasOwnProperty.call(memoryStore, k) ? memoryStore[k] : null; },
        setItem: function (k, v) { memoryStore[k] = v; },
        removeItem: function (k) { delete memoryStore[k]; }
      };
    }
  }

  const local = storageArea("local");
  const session = storageArea("session");

  function readJSON(store, key, fallback) {
    try {
      const raw = store.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function writeJSON(store, key, value) {
    try {
      store.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ---------------- Store ---------------- */

  const UPLOAD_INDEX_KEY = "di.uploads";
  const TASK_KEY = "di.tasks";
  const LOG_KEY = "di.logs";
  const CURRENT_KEY = "di.current";
  const RESULT_KEY = "di.results";

  const Store = {
    demoDatasets: DEMO_DATASETS,

    list: function () {
      const uploads = readJSON(local, UPLOAD_INDEX_KEY, []);
      const list = uploads.concat(
        DEMO_DATASETS.map(function (ds) {
          return {
            id: ds.id,
            name: ds.name,
            title: ds.title,
            format: ds.format,
            size: ds.size,
            source: "demo",
            createdAt: ds.createdAt,
            rowCount: ds.rowCount,
            columnCount: ds.columnCount
          };
        })
      );
      return list.sort(function (a, b) {
        return a.createdAt < b.createdAt ? 1 : -1;
      });
    },

    get: function (id) {
      const worked = readJSON(session, "di.work." + id, null);
      if (worked) return worked;
      const uploaded = readJSON(local, "di.upload." + id, null);
      if (uploaded) return uploaded;
      const demo = DATASET_MAP[id];
      if (!demo) return null;
      return {
        id: demo.id,
        name: demo.name,
        title: demo.title,
        format: demo.format,
        source: demo.source,
        createdAt: demo.createdAt,
        description: demo.description,
        columns: demo.columns.map(function (c) { return Object.assign({}, c); }),
        rows: demo.rows.map(function (row) { return Object.assign({}, row); }),
        rowCount: demo.rowCount,
        columnCount: demo.columnCount
      };
    },

    getMeta: function (id) {
      const uploads = readJSON(local, UPLOAD_INDEX_KEY, []);
      const found = uploads.filter(function (u) { return u.id === id; })[0];
      if (found) return found;
      const demo = DATASET_MAP[id];
      if (!demo) return null;
      return {
        id: demo.id,
        name: demo.name,
        title: demo.title,
        format: demo.format,
        source: "demo",
        createdAt: demo.createdAt,
        rowCount: demo.rowCount,
        columnCount: demo.columnCount
      };
    },

    saveUpload: function (dataset) {
      const meta = {
        id: dataset.id,
        name: dataset.name,
        title: dataset.title || dataset.name,
        format: dataset.format,
        size: dataset.size || 0,
        source: "upload",
        createdAt: dataset.createdAt,
        rowCount: dataset.rowCount,
        columnCount: dataset.columnCount,
        truncated: !!dataset.truncated
      };
      const index = readJSON(local, UPLOAD_INDEX_KEY, []);
      index.unshift(meta);
      writeJSON(local, UPLOAD_INDEX_KEY, index);
      writeJSON(local, "di.upload." + dataset.id, dataset);
      return meta;
    },

    delete: function (id) {
      const index = readJSON(local, UPLOAD_INDEX_KEY, []).filter(function (u) { return u.id !== id; });
      writeJSON(local, UPLOAD_INDEX_KEY, index);
      try { local.removeItem("di.upload." + id); } catch (e) { /* ignore */ }
      Store.resetWorking(id);
      return true;
    },

    saveWorking: function (dataset) {
      const payload = {
        id: dataset.id,
        name: dataset.name,
        title: dataset.title,
        format: dataset.format,
        source: dataset.source || "demo",
        description: dataset.description || "",
        columns: dataset.columns,
        rows: dataset.rows.slice(0, 6000),
        rowCount: dataset.rows.length,
        columnCount: dataset.columns.length,
        version: dataset.version || 1,
        updatedAt: new Date().toISOString()
      };
      const ok = writeJSON(session, "di.work." + dataset.id, payload);
      return ok;
    },

    resetWorking: function (id) {
      try { session.removeItem("di.work." + id); } catch (e) { /* ignore */ }
    },

    hasWorking: function (id) {
      return !!readJSON(session, "di.work." + id, null);
    },

    currentDatasetId: function () {
      return local.getItem(CURRENT_KEY) || (DATASET_MAP.ds_retail_2024 ? "ds_retail_2024" : null);
    },

    setCurrentDatasetId: function (id) {
      try { local.setItem(CURRENT_KEY, id); } catch (e) { /* ignore */ }
    },

    /* 清洗日志 */
    getLogs: function (datasetId) {
      const all = readJSON(local, LOG_KEY, {});
      return all[datasetId] || [];
    },

    addLog: function (datasetId, entry) {
      const all = readJSON(local, LOG_KEY, {});
      const list = all[datasetId] || [];
      list.unshift(Object.assign({ time: new Date().toISOString() }, entry));
      all[datasetId] = list.slice(0, 60);
      writeJSON(local, LOG_KEY, all);
    },

    clearLogs: function (datasetId) {
      const all = readJSON(local, LOG_KEY, {});
      delete all[datasetId];
      writeJSON(local, LOG_KEY, all);
    },

    /* 任务 */
    tasks: function () {
      const demo = [
        { id: "TSK-2408", name: "渠道 × 客单价差异检验", type: "ttest", typeName: "T-TEST", datasetId: "ds_retail_2024", datasetName: "retail_sales_2024.csv", status: "COMPLETED", createdAt: "2026-12-08 09:42" },
        { id: "TSK-2407", name: "客户价值 K-Means 聚类", type: "clustering", typeName: "CLUSTERING", datasetId: "ds_churn_2025", datasetName: "customer_churn.xlsx", status: "COMPLETED", createdAt: "2026-12-07 18:20" },
        { id: "TSK-2406", name: "流失风险随机森林分类", type: "classification", typeName: "CLASSIFICATION", datasetId: "ds_churn_2025", datasetName: "customer_churn.xlsx", status: "COMPLETED", createdAt: "2026-12-07 16:04" },
        { id: "TSK-2405", name: "客单价多元线性回归", type: "explanatory", typeName: "EXPLANATORY REGRESSION", datasetId: "ds_retail_2024", datasetName: "retail_sales_2024.csv", status: "COMPLETED", createdAt: "2026-12-06 11:37" },
        { id: "TSK-2404", name: "实验分组转化独立性检验", type: "chi", typeName: "CHI-SQUARE", datasetId: "ds_experiment_ab", datasetName: "experiment_ab.csv", status: "COMPLETED", createdAt: "2026-12-05 15:12" },
        { id: "TSK-2403", name: "满意度 Ridge 回归", type: "predictive", typeName: "PREDICTIVE REGRESSION", datasetId: "ds_hr_attrition", datasetName: "hr_attrition.csv", status: "COMPLETED", createdAt: "2026-12-04 17:48" },
        { id: "TSK-2402", name: "部门流失率卡方检验", type: "chi", typeName: "CHI-SQUARE", datasetId: "ds_hr_attrition", datasetName: "hr_attrition.csv", status: "COMPLETED", createdAt: "2026-12-03 10:05" },
        { id: "TSK-2401", name: "员工画像层次聚类", type: "clustering", typeName: "CLUSTERING", datasetId: "ds_hr_attrition", datasetName: "hr_attrition.csv", status: "COMPLETED", createdAt: "2026-12-02 13:26" }
      ];
      const custom = readJSON(local, TASK_KEY, []);
      return custom.concat(demo);
    },

    addTask: function (task) {
      const custom = readJSON(local, TASK_KEY, []);
      custom.unshift(task);
      writeJSON(local, TASK_KEY, custom.slice(0, 40));
    },

    /* 真实分析结果（由后端计算，供结果中心展示） */
    saveResult: function (result) {
      if (!result || !result.taskId) return false;
      const all = readJSON(local, RESULT_KEY, {});
      all[result.taskId] = result;
      const ids = Object.keys(all).sort(function (a, b) {
        return String(all[a].completedAt || "").localeCompare(String(all[b].completedAt || ""));
      });
      while (ids.length > 12) delete all[ids.shift()];
      return writeJSON(local, RESULT_KEY, all);
    },

    getResult: function (taskId) {
      const all = readJSON(local, RESULT_KEY, {});
      return all[taskId] || null;
    },

    clearDemoState: function () {
      try {
        for (let i = local.length - 1; i >= 0; i -= 1) {
          const key = local.key(i);
          if (key && key.indexOf("di.") === 0) local.removeItem(key);
        }
      } catch (e) { /* ignore */ }
      try {
        for (let i = session.length - 1; i >= 0; i -= 1) {
          const key = session.key(i);
          if (key && key.indexOf("di.") === 0) session.removeItem(key);
        }
      } catch (e) { /* ignore */ }
    }
  };

  /* ---------------- 数据画像 ---------------- */

  function columnProfile(dataset, col) {
    const rows = dataset.rows;
    const values = rows.map(function (row) { return row[col.name]; });
    let missing = 0;
    let numericCount = 0;
    let typeMatch = 0;
    let sum = 0;
    let min = Infinity;
    let max = -Infinity;
    const distinctMap = new Map();
    values.forEach(function (v) {
      if (isBlank(v)) {
        missing += 1;
        return;
      }
      const key = String(v);
      distinctMap.set(key, (distinctMap.get(key) || 0) + 1);
      if (col.type === "number") {
        const n = toNumber(v);
        if (n !== null) {
          numericCount += 1;
          typeMatch += 1;
          sum += n;
          if (n < min) min = n;
          if (n > max) max = n;
        }
      } else if (col.type === "date") {
        if (looksDate(v)) typeMatch += 1;
      } else if (typeof v === "string" || typeof v === "number") {
        typeMatch += 1;
      }
    });
    const valid = rows.length - missing;
    let mean = null;
    let median = null;
    let std = null;
    if (col.type === "number" && numericCount) {
      mean = sum / numericCount;
      const nums = values.map(toNumber).filter(function (n) { return n !== null; }).sort(function (a, b) { return a - b; });
      const mid = Math.floor(nums.length / 2);
      median = nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
      std = Math.sqrt(nums.reduce(function (acc, n) { return acc + Math.pow(n - mean, 2); }, 0) / nums.length);
    }
    return {
      name: col.name,
      type: col.type,
      missing: missing,
      missingRate: rows.length ? missing / rows.length : 0,
      distinct: distinctMap.size,
      top: Array.from(distinctMap.entries()).sort(function (a, b) { return b[1] - a[1]; })[0] || null,
      min: numericCount ? min : null,
      max: numericCount ? max : null,
      mean: mean,
      median: median,
      std: std,
      valid: typeMatch,
      conformance: valid ? typeMatch / valid : 1
    };
  }

  function duplicateIndices(dataset) {
    const seen = new Set();
    const dup = [];
    dataset.columns.forEach(function () { /* noop */ });
    dataset.rows.forEach(function (row, idx) {
      const key = dataset.columns.map(function (c) { return String(row[c.name]); }).join("\u0001");
      if (seen.has(key)) dup.push(idx);
      else seen.add(key);
    });
    return dup;
  }

  function profile(dataset) {
    const rows = dataset.rows || [];
    const cols = dataset.columns || [];
    const fields = cols.map(function (col) { return columnProfile(dataset, col); });
    const totalCells = rows.length * cols.length;
    const missingCells = fields.reduce(function (a, f) { return a + f.missing; }, 0);
    const dup = duplicateIndices(dataset);
    const completeness = totalCells ? 1 - missingCells / totalCells : 1;
    const uniqueness = rows.length ? 1 - dup.length / rows.length : 1;
    const conformance = fields.length
      ? fields.reduce(function (a, f) { return a + f.conformance; }, 0) / fields.length
      : 1;
    const consistency = Math.max(0, Math.min(1, completeness * 0.4 + uniqueness * 0.3 + conformance * 0.3));
    return {
      rowCount: rows.length,
      columnCount: cols.length,
      totalCells: totalCells,
      missingCells: missingCells,
      missingRate: totalCells ? missingCells / totalCells : 0,
      duplicateRows: dup.length,
      duplicateIndices: dup,
      completeness: completeness,
      uniqueness: uniqueness,
      conformance: conformance,
      consistency: consistency,
      fields: fields,
      numericFields: fields.filter(function (f) { return f.type === "number"; }),
      categoricalFields: fields.filter(function (f) {
        return f.type !== "number" || f.distinct <= 10;
      })
    };
  }

  /* ---------------- 清洗操作 ---------------- */

  function recalcColumns(dataset) {
    dataset.columns = Object.keys(dataset.rows[0] || {}).map(function (name) {
      const values = dataset.rows.slice(0, 300).map(function (r) { return r[name]; });
      return { name: name, type: inferType(values, name) };
    });
    dataset.columnCount = dataset.columns.length;
    dataset.rowCount = dataset.rows.length;
  }

  const Clean = {
    fillMissing: function (dataset, field, strategy, customValue) {
      const col = dataset.columns.filter(function (c) { return c.name === field; })[0];
      if (!col) return dataset;
      const values = dataset.rows.map(function (r) { return r[field]; });
      const present = values.filter(function (v) { return !isBlank(v); });
      let fill = null;
      if (strategy === "mean" || strategy === "median") {
        const nums = present.map(toNumber).filter(function (n) { return n !== null; }).sort(function (a, b) { return a - b; });
        if (!nums.length) return dataset;
        if (strategy === "mean") fill = nums.reduce(function (a, b) { return a + b; }, 0) / nums.length;
        else {
          const mid = Math.floor(nums.length / 2);
          fill = nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
        }
        fill = round(fill, 2);
      } else if (strategy === "mode") {
        const counts = new Map();
        present.forEach(function (v) { counts.set(String(v), (counts.get(String(v)) || 0) + 1); });
        const top = Array.from(counts.entries()).sort(function (a, b) { return b[1] - a[1]; })[0];
        fill = top ? top[0] : "";
      } else {
        fill = customValue;
      }
      dataset.rows.forEach(function (row) {
        if (isBlank(row[field])) row[field] = fill;
      });
      recalcColumns(dataset);
      return dataset;
    },

    dropMissingRows: function (dataset, field) {
      const before = dataset.rows.length;
      dataset.rows = dataset.rows.filter(function (row) { return !isBlank(row[field]); });
      recalcColumns(dataset);
      return before - dataset.rows.length;
    },

    dropColumn: function (dataset, field) {
      dataset.rows.forEach(function (row) { delete row[field]; });
      dataset.columns = dataset.columns.filter(function (c) { return c.name !== field; });
      dataset.columnCount = dataset.columns.length;
      return dataset;
    },

    dropDuplicates: function (dataset) {
      const seen = new Set();
      const before = dataset.rows.length;
      dataset.rows = dataset.rows.filter(function (row) {
        const key = dataset.columns.map(function (c) { return String(row[c.name]); }).join("\u0001");
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      recalcColumns(dataset);
      return before - dataset.rows.length;
    },

    renameColumn: function (dataset, from, to) {
      if (!to || from === to || dataset.rows[0] && Object.prototype.hasOwnProperty.call(dataset.rows[0], to)) return false;
      dataset.rows.forEach(function (row) {
        row[to] = row[from];
        delete row[from];
      });
      dataset.columns.forEach(function (col) { if (col.name === from) col.name = to; });
      return true;
    },

    convertType: function (dataset, field, type) {
      dataset.rows.forEach(function (row) {
        const v = row[field];
        if (isBlank(v)) return;
        if (type === "number") {
          row[field] = toNumber(v) === null ? null : toNumber(v);
        } else if (type === "text") {
          row[field] = String(v);
        } else if (type === "date") {
          const d = new Date(v);
          row[field] = Number.isNaN(d.getTime()) ? String(v) : d.toISOString().slice(0, 10);
        }
      });
      const col = dataset.columns.filter(function (c) { return c.name === field; })[0];
      if (col) col.type = type;
      return dataset;
    },

    outliersIQR: function (dataset, field) {
      const nums = dataset.rows.map(function (r) { return toNumber(r[field]); }).filter(function (n) { return n !== null; }).sort(function (a, b) { return a - b; });
      if (nums.length < 4) return { lower: null, upper: null, indices: [], count: 0 };
      const q1 = nums[Math.floor(nums.length * 0.25)];
      const q3 = nums[Math.floor(nums.length * 0.75)];
      const iqr = q3 - q1;
      const lower = q1 - 1.5 * iqr;
      const upper = q3 + 1.5 * iqr;
      const indices = [];
      dataset.rows.forEach(function (row, idx) {
        const n = toNumber(row[field]);
        if (n !== null && (n < lower || n > upper)) indices.push(idx);
      });
      return { lower: round(lower, 2), upper: round(upper, 2), q1: round(q1, 2), q3: round(q3, 2), indices: indices, count: indices.length };
    },

    outliersZ: function (dataset, field, threshold) {
      const nums = dataset.rows.map(function (r) { return toNumber(r[field]); }).filter(function (n) { return n !== null; });
      if (!nums.length) return { lower: null, upper: null, indices: [], count: 0 };
      const mean = nums.reduce(function (a, b) { return a + b; }, 0) / nums.length;
      const sd = Math.sqrt(nums.reduce(function (a, n) { return a + Math.pow(n - mean, 2); }, 0) / nums.length) || 1;
      const t = threshold || 3;
      const indices = [];
      dataset.rows.forEach(function (row, idx) {
        const n = toNumber(row[field]);
        if (n !== null && Math.abs((n - mean) / sd) > t) indices.push(idx);
      });
      return { lower: round(mean - t * sd, 2), upper: round(mean + t * sd, 2), mean: round(mean, 2), sd: round(sd, 2), indices: indices, count: indices.length };
    },

    removeOutliers: function (dataset, indices) {
      const set = new Set(indices);
      const before = dataset.rows.length;
      dataset.rows = dataset.rows.filter(function (_, idx) { return !set.has(idx); });
      recalcColumns(dataset);
      return before - dataset.rows.length;
    }
  };

  /* ---------------- CSV 解析 ---------------- */

  function detectDelimiter(text) {
    const firstLine = text.slice(0, text.indexOf("\n") >= 0 ? text.indexOf("\n") : text.length);
    const candidates = [",", ";", "\t", "|"];
    let best = ",";
    let bestCount = -1;
    candidates.forEach(function (d) {
      const count = firstLine.split(d).length;
      if (count > bestCount) { bestCount = count; best = d; }
    });
    return best;
  }

  function parseCSV(text) {
    let src = text.replace(/^\uFEFF/, "");
    const delimiter = detectDelimiter(src);
    const rows = [];
    let row = [];
    let cell = "";
    let quoted = false;
    for (let i = 0; i < src.length; i += 1) {
      const ch = src[i];
      if (quoted) {
        if (ch === '"') {
          if (src[i + 1] === '"') { cell += '"'; i += 1; }
          else quoted = false;
        } else cell += ch;
        continue;
      }
      if (ch === '"') { quoted = true; continue; }
      if (ch === delimiter) { row.push(cell); cell = ""; continue; }
      if (ch === "\n") {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = "";
        continue;
      }
      if (ch === "\r") continue;
      cell += ch;
    }
    if (cell !== "" || row.length) {
      row.push(cell);
      rows.push(row);
    }
    const header = (rows.shift() || []).map(function (h, i) {
      const name = String(h == null ? "" : h).replace(/\uFEFF/g, "").trim();
      return name || "column_" + (i + 1);
    });
    const seen = {};
    const safeHeader = header.map(function (h) {
      if (seen[h] == null) { seen[h] = 1; return h; }
      seen[h] += 1;
      return h + "_" + seen[h];
    });
    const dataRows = rows.filter(function (r) { return r.length && !(r.length === 1 && String(r[0]).trim() === ""); })
      .map(function (r) {
        const obj = {};
        safeHeader.forEach(function (h, i) { obj[h] = r[i] == null ? "" : r[i]; });
        return obj;
      });
    return { headers: safeHeader, rows: dataRows, delimiter: delimiter };
  }

  function normalizeUpload(rows, headers, filename, format, size) {
    const columns = headers.map(function (name) {
      const values = rows.slice(0, 300).map(function (r) { return r[name]; });
      let type = inferType(values, name);
      if (type === "number") {
        rows.forEach(function (row) {
          if (!isBlank(row[name])) {
            const n = toNumber(row[name]);
            row[name] = n === null ? row[name] : n;
          }
        });
      }
      return { name: name, type: type };
    });
    const cap = 2000;
    const truncated = rows.length > cap;
    return {
      id: "up_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name: filename,
      title: filename.replace(/\.[^.]+$/, ""),
      format: format,
      size: size,
      source: "upload",
      createdAt: nowLocal(),
      columns: columns,
      rows: rows.slice(0, cap),
      rowCount: Math.min(rows.length, cap),
      columnCount: columns.length,
      truncated: truncated
    };
  }

  function readFile(file) {
    return new Promise(function (resolve, reject) {
      const ext = (file.name.split(".").pop() || "").toLowerCase();
      const reader = new FileReader();
      reader.onerror = function () { reject(new Error("文件读取失败，请重试。")); };
      if (ext === "csv" || ext === "txt") {
        reader.onload = function () {
          let text = "";
          try {
            text = new TextDecoder("utf-8", { fatal: true }).decode(reader.result);
          } catch (e) {
            try { text = new TextDecoder("gbk").decode(reader.result); }
            catch (e2) { text = new TextDecoder("utf-8").decode(reader.result); }
          }
          try {
            const parsed = parseCSV(text);
            if (!parsed.headers.length || !parsed.rows.length) throw new Error("文件为空或缺少有效数据行。");
            resolve(normalizeUpload(parsed.rows, parsed.headers, file.name, "CSV", file.size));
          } catch (err) { reject(err); }
        };
        reader.readAsArrayBuffer(file);
        return;
      }
      if (ext === "xlsx" || ext === "xls") {
        if (!global.XLSX) {
          reject(new Error("XLSX 解析库未加载（需要网络）。可先另存为 CSV，或接入 FastAPI 后由后端解析。"));
          return;
        }
        reader.onload = function () {
          try {
            const wb = global.XLSX.read(reader.result, { type: "array" });
            const sheet = wb.Sheets[wb.SheetNames[0]];
            const matrix = global.XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: "" });
            if (!matrix.length) throw new Error("工作表为空。");
            const headers = (matrix[0] || []).map(function (h, i) {
              const name = String(h == null ? "" : h).trim();
              return name || "column_" + (i + 1);
            });
            const rows = matrix.slice(1).filter(function (r) { return r.some(function (c) { return String(c).trim() !== ""; }); })
              .map(function (r) {
                const obj = {};
                headers.forEach(function (h, i) { obj[h] = r[i] == null ? "" : r[i]; });
                return obj;
              });
            if (!rows.length) throw new Error("文件缺少有效数据行。");
            resolve(normalizeUpload(rows, headers, file.name, ext.toUpperCase(), file.size));
          } catch (err) { reject(new Error("Excel 解析失败：" + err.message)); }
        };
        reader.readAsArrayBuffer(file);
        return;
      }
      reject(new Error("不支持的文件格式，仅支持 CSV / XLSX / XLS。"));
    });
  }

  /* ---------------- 导出 ---------------- */

  function download(filename, content, mime) {
    const blob = new Blob([content], { type: mime || "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1200);
  }

  function rowsToCSV(columns, rows) {
    const esc = function (v) {
      const s = v == null ? "" : String(v);
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const head = columns.map(function (c) { return esc(c.name); }).join(",");
    const body = rows.map(function (r) {
      return columns.map(function (c) { return esc(r[c.name]); }).join(",");
    }).join("\n");
    return "\uFEFF" + head + "\n" + body;
  }

  DI.data = {
    Store: Store,
    Clean: Clean,
    profile: profile,
    columnProfile: columnProfile,
    duplicateIndices: duplicateIndices,
    inferType: inferType,
    readFile: readFile,
    parseCSV: parseCSV,
    recalcColumns: recalcColumns,
    download: download,
    rowsToCSV: rowsToCSV,
    fmtNum: fmtNum,
    fmtPct: fmtPct,
    formatBytes: formatBytes,
    escapeHtml: escapeHtml,
    nowLocal: nowLocal,
    toNumber: toNumber,
    isBlank: isBlank,
    round: round,
    demoDatasets: DEMO_DATASETS
  };
})(window);
