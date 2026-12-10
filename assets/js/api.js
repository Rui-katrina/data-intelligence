/* ============================================================
   DATA / INTELLIGENCE — API 接入层
   当前：mock 模式，前端演示数据，明确标记 demo。
   后端：将 API_CONFIG.mode 改为 "live" 即可请求 FastAPI。
   ============================================================ */

(function (global) {
  "use strict";

  const DI = global.DI || (global.DI = {});

  const query = typeof location !== "undefined" ? new URLSearchParams(location.search) : new URLSearchParams();
  const queryMode = query.get("api");
  const queryBase = query.get("apiBase");
  const storedMode = (function () {
    try { return localStorage.getItem("di.apiMode"); } catch (e) { return null; }
  })();
  const storedBase = (function () {
    try { return localStorage.getItem("di.apiBase"); } catch (e) { return null; }
  })();

  const isLocalHost = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname);
  const defaultBase = isLocalHost ? "http://127.0.0.1:8000/api" : "/api";
  // 部署在自有服务器时默认连接真实后端；GitHub Pages 与本地文件仍保持演示模式
  const isStaticDemo = /\.github\.io$/i.test(window.location.hostname) || location.protocol === "file:";
  const defaultMode = isStaticDemo ? "mock" : "live";
  const requestedMode = queryMode || storedMode || defaultMode;
  const requestedBase = (queryBase || storedBase || defaultBase).replace(/\/+$/, "");

  // 把 URL 上的模式与后端地址写入 localStorage，跨页面导航后继续保持 LIVE
  try {
    if (queryMode) {
      localStorage.setItem("di.apiMode", requestedMode === "live" ? "live" : "mock");
    }
    if (queryBase) {
      localStorage.setItem("di.apiBase", requestedBase);
    }
  } catch (e) {}

  const API_CONFIG = {
    mode: requestedMode === "live" ? "live" : "mock", // mock | live
    baseUrl: requestedBase,
    timeout: 180000
  };

  const ENDPOINTS = {
    upload: "/datasets/upload",
    datasets: "/datasets",
    preview: "/datasets/{id}/preview",
    cleaningMissing: "/cleaning/missing",
    cleaningDuplicates: "/cleaning/duplicates",
    cleaningOutliers: "/cleaning/outliers",
    cleaningColumns: "/cleaning/columns",
    cleaningLogs: "/cleaning/logs/{id}",
    ttest: "/analysis/ttest",
    chi: "/analysis/chi-square",
    explanatory: "/analysis/explanatory-regression",
    predictive: "/analysis/predictive-regression",
    classification: "/analysis/classification",
    clustering: "/analysis/clustering",
    aiChat: "/ai/chat",
    aiInterpret: "/ai/interpret",
    aiReport: "/ai/report",
    tasks: "/tasks",
    results: "/results/{id}"
  };

  function delay(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function ok(data, message) {
    return { success: true, message: message || "操作成功", data: data };
  }

  async function request(path, options) {
    if (API_CONFIG.mode !== "live") {
      throw new Error("当前为 mock 模式，未发起网络请求。");
    }
    const controller = new AbortController();
    const timer = setTimeout(function () { controller.abort(); }, API_CONFIG.timeout);
    try {
      const res = await fetch(API_CONFIG.baseUrl + path, Object.assign({
        headers: { "Content-Type": "application/json" },
        signal: controller.signal
      }, options || {}));
      const json = await res.json();
      if (!res.ok || json.success === false) {
        throw new Error(json.message || "请求失败：" + res.status);
      }
      return json;
    } finally {
      clearTimeout(timer);
    }
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function datasetSummary(id) {
    const dataset = DI.data.Store.get(id);
    if (!dataset) return null;
    return {
      id: dataset.id,
      name: dataset.name,
      title: dataset.title,
      rowCount: dataset.rows.length,
      columnCount: dataset.columns.length,
      columns: dataset.columns
    };
  }

  /* ---------------- 数据集 ---------------- */

  const datasets = {
    async list() {
      return ok(DI.data.Store.list());
    },
    async get(id) {
      const meta = DI.data.Store.getMeta(id);
      return ok(meta);
    },
    async preview(id, limit) {
      const dataset = DI.data.Store.get(id);
      if (!dataset) throw new Error("数据集不存在。");
      return ok({
        columns: dataset.columns,
        rows: dataset.rows.slice(0, limit || 100),
        rowCount: dataset.rows.length
      });
    },
    async remove(id) {
      DI.data.Store.delete(id);
      return ok(true, "数据集已删除");
    }
  };

  /* ---------------- 数据清洗（前端原型由本地引擎执行） ---------------- */

  function cleaningCall(path, payload) {
    return request(path, { method: "POST", body: JSON.stringify(payload) });
  }

  const cleaning = {
    async missing(payload) {
      if (API_CONFIG.mode === "live") return cleaningCall(ENDPOINTS.cleaningMissing, payload);
      await delay(320);
      return ok(payload, "缺失值处理完成");
    },
    async duplicates(payload) {
      if (API_CONFIG.mode === "live") return cleaningCall(ENDPOINTS.cleaningDuplicates, payload);
      await delay(320);
      return ok(payload, "重复值处理完成");
    },
    async outliers(payload) {
      if (API_CONFIG.mode === "live") return cleaningCall(ENDPOINTS.cleaningOutliers, payload);
      await delay(320);
      return ok(payload, "异常值处理完成");
    },
    async columns(payload) {
      if (API_CONFIG.mode === "live") return cleaningCall(ENDPOINTS.cleaningColumns, payload);
      await delay(320);
      return ok(payload, "字段处理完成");
    }
  };

  /* ---------------- 分析 ---------------- */

  const analysisPath = {
    ttest: ENDPOINTS.ttest,
    chi: ENDPOINTS.chi,
    explanatory: ENDPOINTS.explanatory,
    predictive: ENDPOINTS.predictive,
    classification: ENDPOINTS.classification,
    clustering: ENDPOINTS.clustering
  };

  async function runAnalysis(type, params) {
    const path = analysisPath[type];
    if (!path) throw new Error("未知的分析类型：" + type);
    if (API_CONFIG.mode === "live") {
      const dataset = params && params.datasetId ? DI.data.Store.get(params.datasetId) : null;
      if (!dataset) throw new Error("数据集不存在，请先上传或重新选择数据集。");
      const payload = {
        datasetId: dataset.id,
        datasetName: dataset.name,
        variables: params.variables || "",
        columns: dataset.columns,
        rows: dataset.rows.slice(0, 5000),
        params: params.params || {}
      };
      return request(path, { method: "POST", body: JSON.stringify(payload) });
    }
    await delay(900);
    const result = clone(DI.mockResults.get(type));
    if (params && params.datasetId) {
      const meta = DI.data.Store.getMeta(params.datasetId);
      if (meta) {
        result.datasetId = meta.id;
        result.datasetName = meta.name;
      }
    }
    if (params && params.variables) result.variables = params.variables;
    result.taskId = "TSK-" + Date.now().toString().slice(-4);
    result.completedAt = DI.data.nowLocal();
    return ok(result, "分析完成（演示输出）");
  }

  /* ---------------- AI ---------------- */

  function detectIntent(q) {
    const text = String(q || "");
    if (/聚类|分群|客群|群体划分/.test(text)) return "clustering";
    if (/分类|流失|预测.*类别|是否会/.test(text)) return "classification";
    if (/预测|趋势|未来|下个月|下一阶段/.test(text)) return "predictive";
    if (/异常|离群|缺失|质量|清洗/.test(text)) return "quality";
    if (/影响|因素|驱动|系数|回归/.test(text)) return "explanatory";
    if (/差异|显著|比较.*组|t ?检验|均值/.test(text)) return "ttest";
    return "overview";
  }

  function quoteColumnNames(dataset, limit) {
    if (!dataset) return "—";
    return dataset.columns.slice(0, limit || 4).map(function (c) { return c.name; }).join("、");
  }

  function buildAnswer(question, datasetId) {
    const intent = detectIntent(question);
    const dataset = datasetId ? DI.data.Store.get(datasetId) : null;
    const profile = dataset ? DI.data.profile(dataset) : null;
    const result = DI.mockResults.get(intent === "quality" || intent === "overview" ? "ttest" : intent);
    const baseMeta = {
      dataset: dataset ? dataset.name : "未选择数据集",
      rows: dataset ? dataset.rows.length : 0,
      columns: dataset ? dataset.columns.length : 0,
      method: result.method,
      demo: intent !== "overview"
    };

    if (intent === "overview") {
      const topMissing = profile ? profile.fields.slice().sort(function (a, b) { return b.missingRate - a.missingRate; }).slice(0, 3) : [];
      return {
        title: "数据集初步诊断",
        intent: intent,
        demo: false,
        meta: ["结构扫描", "质量评估", "分析建议"],
        kpis: [
          { label: "样本行数", value: DI.data.fmtNum(baseMeta.rows), note: "records" },
          { label: "字段数量", value: String(baseMeta.columns), note: "columns" },
          { label: "缺失单元格", value: profile ? DI.data.fmtNum(profile.missingCells) : "—", note: profile ? DI.data.fmtPct(profile.missingRate) + " 缺失率" : "" },
          { label: "重复记录", value: profile ? DI.data.fmtNum(profile.duplicateRows) : "—", note: "完全重复行" }
        ],
        blocks: [
          { h: "数据结构", p: `${dataset ? dataset.name : "当前数据集"} 共 ${DI.data.fmtNum(baseMeta.rows)} 行、${baseMeta.columns} 个字段。数值型字段 ${profile ? profile.numericFields.length : 0} 个，可用于统计检验、回归与聚类；分类字段包括 ${quoteColumnNames(dataset, 4)} 等。` },
          { h: "数据质量", p: topMissing.length ? `缺失率最高的字段为 ${topMissing.map(function (f) { return f.name + "（" + DI.data.fmtPct(f.missingRate) + "）"; }).join("、")}。整体完整度 ${profile ? DI.data.fmtPct(profile.completeness) : "—"}，重复记录 ${profile ? profile.duplicateRows : 0} 条。建议先进入数据清洗处理缺失与重复。` : "未发现明显缺失与重复。" },
          { h: "推荐分析路径", p: "若关注组间差异，建议使用 T 检验；若关注影响因素，建议使用解释性回归；若需要客户分群，可先做聚类分析。所有分析会记录为独立任务，可在结果中心查看。" }
        ],
        caveat: "以上结论基于当前载入的数据版本；缺失值处理方式会改变后续统计结果。",
        followups: ["哪些字段缺失最严重？", "帮我比较两个渠道的客单价", "对客户做聚类分析"],
        chart: null
      };
    }

    if (intent === "quality") {
      const missingTop = profile ? profile.fields.slice().sort(function (a, b) { return b.missingRate - a.missingRate; }).slice(0, 3) : [];
      return {
        title: "数据质量与异常诊断",
        intent: intent,
        demo: false,
        meta: ["完整性", "重复性", "异常检测"],
        kpis: [
          { label: "完整度", value: profile ? DI.data.fmtPct(profile.completeness) : "—", note: "非缺失单元格占比" },
          { label: "重复行", value: profile ? String(profile.duplicateRows) : "—", note: "完全重复" },
          { label: "缺失单元格", value: profile ? DI.data.fmtNum(profile.missingCells) : "—", note: "全部字段合计" },
          { label: "一致性评分", value: profile ? DI.data.fmtPct(profile.consistency) : "—", note: "综合指标" }
        ],
        blocks: [
          { h: "缺失情况", p: missingTop.length ? `缺失率最高的三个字段为 ${missingTop.map(function (f) { return f.name + "（" + f.missing + " 个，占 " + DI.data.fmtPct(f.missingRate) + "）"; }).join("；")}。` : "当前版本没有检测到缺失值。" },
          { h: "异常与重复", p: profile ? `检测到 ${profile.duplicateRows} 条完全重复记录。数值字段的异常值需要选择字段并使用 IQR 或 Z-Score 方法检测，当前仅完成结构层面的诊断。` : "未载入数据集。" },
          { h: "处理建议", p: "缺失率低于 5% 的字段可优先使用中位数或众数填充；缺失率超过 30% 的字段建议评估是否保留。清洗操作会生成新的数据版本，原始数据不会被覆盖。" }
        ],
        caveat: "异常值不一定是错误数据，需结合业务含义判断。所有清洗操作应保留可追溯记录。",
        followups: ["帮我处理缺失值", "检测 revenue 的异常值", "删除重复记录"],
        chart: null
      };
    }

    return {
      title: result.title,
      intent: intent,
      demo: true,
      meta: [result.method, "演示结果解读"],
      kpis: result.metrics.slice(0, 4).map(function (m) {
        return { label: m.label, value: m.value, note: m.note };
      }),
      blocks: result.interpretation.sections.map(function (s) {
        return { h: s.h, p: s.p };
      }),
      caveat: result.interpretation.caveat,
      followups: result.interpretation.followups,
      chart: { kind: result.charts[0].kind, resultKey: result.key },
      source: result
    };
  }

  const ai = {
    async chat(question, datasetId) {
      if (API_CONFIG.mode === "live") {
        const dataset = datasetId ? DI.data.Store.get(datasetId) : null;
        const profile = dataset ? DI.data.profile(dataset) : null;
        const distributions = {};
        if (dataset) {
          const typeMap = {};
          (profile ? profile.fields : []).forEach(function (field) { typeMap[field.name] = field.type; });
          dataset.columns.slice(0, 24).forEach(function (col) {
            const type = col.type || typeMap[col.name];
            const values = [];
            for (let i = 0; i < dataset.rows.length; i += 1) {
              const value = dataset.rows[i][col.name];
              if (value !== null && value !== undefined && value !== "") values.push(value);
            }
            if (!values.length) return;
            if (type === "number") {
              const nums = values.map(Number).filter(function (n) { return isFinite(n); });
              if (!nums.length) return;
              nums.sort(function (a, b) { return a - b; });
              const mid = Math.floor(nums.length / 2);
              const sum = nums.reduce(function (a, b) { return a + b; }, 0);
              distributions[col.name] = {
                type: "number",
                count: nums.length,
                min: nums[0],
                max: nums[nums.length - 1],
                mean: Number((sum / nums.length).toFixed(2)),
                median: nums.length % 2 ? nums[mid] : Number(((nums[mid - 1] + nums[mid]) / 2).toFixed(2))
              };
            } else {
              const counts = {};
              values.forEach(function (value) {
                const key = String(value);
                counts[key] = (counts[key] || 0) + 1;
              });
              const top = Object.keys(counts).map(function (key) {
                return { value: key, count: counts[key] };
              }).sort(function (a, b) { return b.count - a.count; }).slice(0, 8);
              distributions[col.name] = {
                type: "text",
                count: values.length,
                unique: Object.keys(counts).length,
                top: top
              };
            }
          });
        }
        const payload = {
          question: question,
          dataset: dataset ? {
            id: dataset.id,
            name: dataset.name,
            rows: dataset.rows.length,
            columns: dataset.columns.length,
            fields: (profile ? profile.fields : []).slice(0, 60).map(function (field) {
              return {
                name: field.name,
                type: field.type,
                missing: field.missing,
                missingRate: field.missingRate
              };
            }),
            sample: dataset.rows.slice(0, 5),
            distributions: distributions
          } : null
        };
        const res = await request(ENDPOINTS.aiChat, {
          method: "POST",
          body: JSON.stringify(payload)
        });
        return ok(res.data, res.message);
      }

      await delay(700);
      const answer = buildAnswer(question, datasetId);
      return ok(answer);
    },
    async interpret(payload) {
      await delay(400);
      const result = DI.mockResults.get(payload && payload.type ? payload.type : "ttest");
      return ok({
        demo: true,
        title: "结果解读",
        blocks: result.interpretation.sections,
        caveat: result.interpretation.caveat
      });
    },
    async report(payload) {
      await delay(600);
      return ok({
        id: "RPT-" + Date.now().toString().slice(-6),
        title: "DATA / INTELLIGENCE 分析报告",
        createdAt: DI.data.nowLocal(),
        sections: ["分析背景", "数据集概况", "数据质量", "分析方法", "核心结论", "局限与建议", "后续建议"],
        demo: true
      }, "报告草稿已生成（演示）");
    }
  };

  /* ---------------- 任务 ---------------- */

  const tasks = {
    async list() {
      return ok(DI.data.Store.tasks());
    },
    async add(task) {
      DI.data.Store.addTask(task);
      return ok(task);
    }
  };

  DI.api = {
    config: API_CONFIG,
    endpoints: ENDPOINTS,
    request: request,
    datasets: datasets,
    cleaning: cleaning,
    analysis: { run: runAnalysis, path: analysisPath },
    ai: ai,
    tasks: tasks,
    datasetSummary: datasetSummary
  };
})(window);
