/* ============================================================
   DATA / INTELLIGENCE — 图表层（ECharts）
   统一图表语言：细线、无渐变、方角、暖纸底色
   ============================================================ */

(function (global) {
  "use strict";

  const DI = global.DI || (global.DI = {});
  const FONT = "'Inter Tight', 'Helvetica Neue', 'PingFang SC', 'Microsoft YaHei', Arial, sans-serif";
  const MONO = "'IBM Plex Mono', 'SFMono-Regular', Consolas, monospace";
  const C = {
    ink: "#171717",
    muted: "#77736C",
    line: "#D8D4CA",
    blue: "#3547B8",
    red: "#E94B35",
    surface: "#FAF9F5",
    bg: "#F4F1E9",
    olive: "#8C8577",
    green: "#3E7A4E"
  };

  const instances = [];

  function isReady() {
    return typeof global.echarts !== "undefined";
  }

  function fallback(el, text) {
    el.innerHTML = '<div style="height:100%;display:flex;align-items:center;justify-content:center;' +
      'font-family:' + MONO + ';font-size:9px;letter-spacing:.08em;color:#77736C;text-align:center;padding:20px;">' +
      (text || "图表库未加载 · 请检查网络后刷新") + "</div>";
  }

  function init(el, option) {
    if (!el) return null;
    if (!isReady()) {
      fallback(el);
      return null;
    }
    const existing = global.echarts.getInstanceByDom(el);
    const chart = existing || global.echarts.init(el, null, { renderer: "canvas" });
    chart.setOption(option, true);
    if (instances.indexOf(chart) < 0) instances.push(chart);
    return chart;
  }

  global.addEventListener("resize", function () {
    instances.forEach(function (chart) {
      try { chart.resize(); } catch (e) { /* ignore */ }
    });
  });

  /* ---------------- 基础样式 ---------------- */

  function axis(extra) {
    return Object.assign({
      axisLine: { lineStyle: { color: C.line, width: 1 } },
      axisTick: { show: false },
      axisLabel: { color: C.muted, fontSize: 9, fontFamily: MONO, margin: 10 },
      splitLine: { lineStyle: { color: "#E7E2D7", width: 1 } },
      nameTextStyle: { color: C.muted, fontSize: 9, fontFamily: MONO }
    }, extra || {});
  }

  function base(extra) {
    return Object.assign({
      animationDuration: 520,
      animationEasing: "cubicOut",
      textStyle: { fontFamily: FONT, color: C.ink },
      color: [C.blue, C.red, C.ink, C.olive, C.green],
      grid: { left: 46, right: 20, top: 26, bottom: 34, containLabel: true },
      tooltip: {
        trigger: "axis",
        backgroundColor: C.surface,
        borderColor: C.ink,
        borderWidth: 1,
        padding: [8, 11],
        textStyle: { color: C.ink, fontSize: 11, fontFamily: FONT },
        extraCssText: "border-radius:0;box-shadow:none;",
        axisPointer: { type: "line", lineStyle: { color: C.ink, width: 1, type: "solid" } }
      }
    }, extra || {});
  }

  function categoryAxis(data, extra) {
    return axis(Object.assign({
      type: "category",
      data: data,
      boundaryGap: true,
      splitLine: { show: false }
    }, extra || {}));
  }

  function valueAxis(extra) {
    return axis(Object.assign({ type: "value" }, extra || {}));
  }

  /* ---------------- 图表实现 ---------------- */

  const kinds = {
    boxplot: function (el, result) {
      const names = result.groups.map(function (g) { return g.name; });
      return init(el, base({
        grid: { left: 52, right: 22, top: 26, bottom: 42, containLabel: true },
        tooltip: Object.assign(base().tooltip, {
          formatter: function (p) {
            const v = p.data;
            return `<b>${p.name}</b><br/>最大值 ${v[5]}<br/>Q3 ${v[4]}<br/>中位数 ${v[3]}<br/>Q1 ${v[2]}<br/>最小值 ${v[1]}`;
          }
        }),
        xAxis: categoryAxis(names, { axisLabel: { color: C.ink, fontSize: 10, fontFamily: FONT } }),
        yAxis: valueAxis({
          scale: true,
          axisLabel: {
            color: C.muted, fontSize: 9, fontFamily: MONO,
            formatter: function (v) { return v >= 1000 ? v / 1000 + "k" : v; }
          }
        }),
        series: [{
          type: "boxplot",
          data: result.boxData,
          boxWidth: [18, 44],
          itemStyle: { color: C.surface, borderColor: C.blue, borderWidth: 1.2 },
          emphasis: { itemStyle: { borderColor: C.red, borderWidth: 1.5 } }
        }]
      }));
    },

    chiHeatmap: function (el, result) {
      const rows = result.contingency.rowLabels;
      const cols = result.contingency.colLabels;
      const obs = result.contingency.observed;
      const exp = result.contingency.expected;
      const data = [];
      for (let i = 0; i < rows.length; i += 1) {
        for (let j = 0; j < cols.length; j += 1) {
          data.push([j, i, obs[i][j], exp[i][j]]);
        }
      }
      return init(el, base({
        grid: { left: 96, right: 30, top: 34, bottom: 30, containLabel: true },
        tooltip: {
          trigger: "item",
          backgroundColor: C.surface,
          borderColor: C.ink,
          borderWidth: 1,
          textStyle: { color: C.ink, fontSize: 11 },
          extraCssText: "border-radius:0;box-shadow:none;",
          formatter: function (p) {
            return `<b>${rows[p.data[1]]} · ${cols[p.data[0]]}</b><br/>观察频数 ${p.data[2]}<br/>期望频数 ${p.data[3]}`;
          }
        },
        xAxis: categoryAxis(cols, { type: "category", splitLine: { show: false } }),
        yAxis: categoryAxis(rows, { type: "category", splitLine: { show: false } }),
        visualMap: {
          show: false,
          min: 20,
          max: 170,
          inRange: { color: ["#FAF9F5", "#C9CEEA", C.blue] }
        },
        series: [{
          type: "heatmap",
          data: data,
          label: {
            show: true,
            fontFamily: MONO,
            fontSize: 11,
            color: C.ink,
            formatter: function (p) { return p.data[2] + "\n(" + p.data[3] + ")"; },
            lineHeight: 15
          },
          itemStyle: { borderColor: C.bg, borderWidth: 4 },
          emphasis: { itemStyle: { borderColor: C.ink, borderWidth: 1 } }
        }]
      }));
    },

    residual: function (el, result) {
      const pts = [];
      // 演示散点：依据固定随机种子，结果稳定
      let s = 98173;
      const rand = function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
      for (let i = 0; i < 180; i += 1) {
        const fitted = 40 + rand() * 320;
        const u = Math.max(rand(), 0.0001);
        const v = Math.max(rand(), 0.0001);
        const noise = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) * 44;
        pts.push([Math.round(fitted), Math.round(noise)]);
      }
      return init(el, base({
        grid: { left: 46, right: 20, top: 22, bottom: 38, containLabel: true },
        tooltip: {
          trigger: "item",
          backgroundColor: C.surface, borderColor: C.ink, borderWidth: 1,
          textStyle: { color: C.ink, fontSize: 11 }, extraCssText: "border-radius:0;box-shadow:none;",
          formatter: function (p) { return `拟合值 ${p.value[0]}<br/>残差 ${p.value[1]}`; }
        },
        xAxis: valueAxis({ name: "拟合值", scale: true }),
        yAxis: valueAxis({ name: "残差", scale: true }),
        series: [{
          type: "scatter",
          data: pts,
          symbolSize: 5,
          itemStyle: { color: C.blue, opacity: 0.45 },
          markLine: {
            silent: true,
            symbol: "none",
            lineStyle: { color: C.ink, width: 1, type: "dashed" },
            data: [{ yAxis: 0 }]
          }
        }]
      }));
    },

    residualHist: function (el) {
      const bins = [];
      const values = [];
      let s = 4417;
      const rand = function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
      for (let i = 0; i < 180; i += 1) {
        const u = Math.max(rand(), 0.0001);
        const v = Math.max(rand(), 0.0001);
        values.push(Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) * 44);
      }
      const min = -160;
      const step = 16;
      const counts = new Array(21).fill(0);
      values.forEach(function (x) {
        const idx = Math.min(20, Math.max(0, Math.floor((x - min) / step)));
        counts[idx] += 1;
      });
      for (let i = 0; i < 21; i += 1) {
        bins.push(String(min + i * step));
      }
      return init(el, base({
        grid: { left: 38, right: 16, top: 18, bottom: 30, containLabel: true },
        xAxis: categoryAxis(bins, { axisLabel: { color: C.muted, fontSize: 8, fontFamily: MONO, interval: 4 } }),
        yAxis: valueAxis({ splitLine: { show: false } }),
        series: [{
          type: "bar",
          data: counts,
          barCategoryGap: "12%",
          itemStyle: { color: C.blue },
          emphasis: { itemStyle: { color: C.red } }
        }]
      }));
    },

    actualPredicted: function (el, result) {
      let s = 551907;
      const rand = function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
      const pts = [];
      for (let i = 0; i < 140; i += 1) {
        const actual = Math.round((35 + rand() * 105) * 10) / 10;
        const u = Math.max(rand(), 0.0001);
        const v = Math.max(rand(), 0.0001);
        const noise = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) * 13.5;
        pts.push([actual, Math.max(20, Math.round((actual + noise) * 10) / 10)]);
      }
      return init(el, base({
        grid: { left: 46, right: 20, top: 22, bottom: 38, containLabel: true },
        tooltip: {
          trigger: "item",
          backgroundColor: C.surface, borderColor: C.ink, borderWidth: 1,
          textStyle: { color: C.ink, fontSize: 11 }, extraCssText: "border-radius:0;box-shadow:none;",
          formatter: function (p) { return `真实 ${p.value[0]}<br/>预测 ${p.value[1]}`; }
        },
        xAxis: valueAxis({ name: "真实值", scale: true }),
        yAxis: valueAxis({ name: "预测值", scale: true }),
        series: [
          {
            type: "scatter",
            data: pts,
            symbolSize: 5,
            itemStyle: { color: C.blue, opacity: 0.5 }
          },
          {
            type: "line",
            data: [[20, 20], [140, 140]],
            symbol: "none",
            lineStyle: { color: C.red, width: 1, type: "dashed" },
            silent: true
          }
        ]
      }));
    },

    importance: function (el, result) {
      const items = result.importance || [];
      const names = items.map(function (i) { return i.name; }).slice().reverse();
      const values = items.map(function (i) { return Math.round(i.value * 100); }).reverse();
      return init(el, base({
        grid: { left: 108, right: 44, top: 14, bottom: 20, containLabel: true },
        tooltip: {
          trigger: "axis",
          backgroundColor: C.surface, borderColor: C.ink, borderWidth: 1,
          textStyle: { color: C.ink, fontSize: 11 }, extraCssText: "border-radius:0;box-shadow:none;",
          axisPointer: { type: "shadow", shadowStyle: { color: "rgba(53,71,184,.06)" } },
          formatter: function (p) { return `${p[0].name}<br/>重要性 ${p[0].value}%`; }
        },
        xAxis: valueAxis({ splitLine: { show: true }, axisLabel: { color: C.muted, fontSize: 8, fontFamily: MONO, formatter: "{value}%" } }),
        yAxis: categoryAxis(names, {
          axisLabel: { color: C.ink, fontSize: 9.5, fontFamily: MONO, width: 96, overflow: "truncate" },
          axisLine: { show: false }
        }),
        series: [{
          type: "bar",
          data: values,
          barWidth: 9,
          itemStyle: { color: C.blue },
          label: { show: true, position: "right", color: C.muted, fontSize: 8, fontFamily: MONO, formatter: "{c}%" }
        }]
      }));
    },

    confusion: function (el, result) {
      const labels = result.confusion.labels;
      const m = result.confusion.matrix;
      const data = [
        [0, 0, m[0][0]], [1, 0, m[0][1]],
        [0, 1, m[1][0]], [1, 1, m[1][1]]
      ];
      return init(el, base({
        grid: { left: 70, right: 24, top: 30, bottom: 30, containLabel: true },
        tooltip: {
          trigger: "item",
          backgroundColor: C.surface, borderColor: C.ink, borderWidth: 1,
          textStyle: { color: C.ink, fontSize: 11 }, extraCssText: "border-radius:0;box-shadow:none;",
          formatter: function (p) {
            return `真实：${labels[p.data[1]]}<br/>预测：${labels[p.data[0]]}<br/>样本数：${p.data[2]}`;
          }
        },
        xAxis: Object.assign(categoryAxis(["预测 " + labels[0], "预测 " + labels[1]], { splitLine: { show: false } })),
        yAxis: categoryAxis(["真实 " + labels[0], "真实 " + labels[1]], { splitLine: { show: false } }),
        visualMap: {
          show: false, min: 0, max: 140,
          inRange: { color: ["#FAF9F5", "#AEB6E0", C.blue] }
        },
        series: [{
          type: "heatmap",
          data: data,
          label: {
            show: true,
            fontSize: 20,
            fontFamily: FONT,
            color: C.ink,
            fontWeight: 500
          },
          itemStyle: { borderColor: C.bg, borderWidth: 4 },
          emphasis: { itemStyle: { borderColor: C.ink, borderWidth: 1 } }
        }]
      }));
    },

    roc: function (el, result) {
      return init(el, base({
        grid: { left: 44, right: 20, top: 22, bottom: 38, containLabel: true },
        tooltip: {
          trigger: "axis",
          backgroundColor: C.surface, borderColor: C.ink, borderWidth: 1,
          textStyle: { color: C.ink, fontSize: 11 }, extraCssText: "border-radius:0;box-shadow:none;",
          formatter: function (p) {
            const row = p[0];
            return `FPR ${row.value[0]}<br/>TPR ${row.value[1]}`;
          }
        },
        xAxis: valueAxis({ name: "FPR", min: 0, max: 1, splitNumber: 2 }),
        yAxis: valueAxis({ name: "TPR", min: 0, max: 1, splitNumber: 2 }),
        series: [
          {
            type: "line",
            data: result.roc,
            symbol: "circle",
            symbolSize: 3,
            smooth: false,
            lineStyle: { color: C.blue, width: 1.6 },
            itemStyle: { color: C.blue },
            areaStyle: { color: "rgba(53,71,184,0.07)" }
          },
          {
            type: "line",
            data: [[0, 0], [1, 1]],
            symbol: "none",
            lineStyle: { color: C.muted, width: 1, type: "dashed" },
            silent: true
          }
        ]
      }));
    },

    cluster: function (el, result) {
      const clusters = result.clusters;
      const groups = clusters.map(function (c) { return []; });
      result.clusterPoints.forEach(function (p) {
        groups[p.cluster].push(p.value);
      });
      return init(el, base({
        grid: { left: 44, right: 22, top: 20, bottom: 56, containLabel: true },
        legend: {
          bottom: 0,
          icon: "rect",
          itemWidth: 7,
          itemHeight: 7,
          itemGap: 16,
          textStyle: { color: C.muted, fontSize: 9, fontFamily: FONT }
        },
        tooltip: {
          trigger: "item",
          backgroundColor: C.surface, borderColor: C.ink, borderWidth: 1,
          textStyle: { color: C.ink, fontSize: 11 }, extraCssText: "border-radius:0;box-shadow:none;",
          formatter: function (p) { return `${p.seriesName}<br/>PC1 ${p.value[0]} · PC2 ${p.value[1]}`; }
        },
        xAxis: valueAxis({ name: "PC1", scale: true, nameTextStyle: { color: C.muted, fontSize: 8, fontFamily: MONO } }),
        yAxis: valueAxis({ name: "PC2", scale: true, nameTextStyle: { color: C.muted, fontSize: 8, fontFamily: MONO } }),
        series: clusters.map(function (c, i) {
          return {
            name: c.name,
            type: "scatter",
            data: groups[i],
            symbolSize: 5,
            itemStyle: { color: c.color, opacity: 0.72 },
            emphasis: { itemStyle: { opacity: 1, borderColor: C.ink, borderWidth: 1 } }
          };
        })
      }));
    },

    clusterSize: function (el, result) {
      const names = result.clusters.map(function (c) { return c.name; });
      const values = result.clusters.map(function (c) { return c.n; });
      return init(el, base({
        grid: { left: 40, right: 22, top: 26, bottom: 56, containLabel: true },
        tooltip: {
          trigger: "axis",
          backgroundColor: C.surface, borderColor: C.ink, borderWidth: 1,
          textStyle: { color: C.ink, fontSize: 11 }, extraCssText: "border-radius:0;box-shadow:none;",
          axisPointer: { type: "shadow", shadowStyle: { color: "rgba(53,71,184,.06)" } }
        },
        xAxis: categoryAxis(names, {
          axisLabel: {
            color: C.muted, fontSize: 8.5, fontFamily: FONT, interval: 0, width: 74, overflow: "break", lineHeight: 12
          }
        }),
        yAxis: valueAxis({ splitLine: { show: true } }),
        series: [{
          type: "bar",
          data: values,
          barWidth: "42%",
          itemStyle: {
            color: function (params) { return result.clusters[params.dataIndex].color; }
          },
          label: { show: true, position: "top", color: C.muted, fontSize: 8, fontFamily: MONO }
        }]
      }));
    },

    histogram: function (el, values, opts) {
      const options = opts || {};
      const min = Math.min.apply(null, values);
      const max = Math.max.apply(null, values);
      const bins = options.bins || 16;
      const step = (max - min) / bins || 1;
      const counts = new Array(bins).fill(0);
      const labels = [];
      for (let i = 0; i < bins; i += 1) labels.push(String(Math.round(min + i * step)));
      values.forEach(function (v) {
        const idx = Math.min(bins - 1, Math.max(0, Math.floor((v - min) / step)));
        counts[idx] += 1;
      });
      const lower = options.lower;
      const upper = options.upper;
      const colors = counts.map(function (_, i) {
        const center = min + (i + 0.5) * step;
        if (lower != null && center < lower) return C.red;
        if (upper != null && center > upper) return C.red;
        return C.blue;
      });
      return init(el, base({
        grid: { left: 36, right: 14, top: 16, bottom: 28, containLabel: true },
        tooltip: {
          trigger: "axis",
          backgroundColor: C.surface, borderColor: C.ink, borderWidth: 1,
          textStyle: { color: C.ink, fontSize: 11 }, extraCssText: "border-radius:0;box-shadow:none;",
          axisPointer: { type: "shadow", shadowStyle: { color: "rgba(23,23,23,.05)" } }
        },
        xAxis: categoryAxis(labels, { axisLabel: { color: C.muted, fontSize: 8, fontFamily: MONO, interval: 2 } }),
        yAxis: valueAxis({ splitLine: { show: false } }),
        series: [{
          type: "bar",
          data: counts.map(function (v, i) { return { value: v, itemStyle: { color: colors[i] } }; }),
          barCategoryGap: "8%"
        }]
      }));
    },

    miniBars: function (el, values, labels) {
      return init(el, base({
        grid: { left: 8, right: 8, top: 8, bottom: 18, containLabel: false },
        tooltip: { show: false },
        xAxis: { type: "category", data: labels || values.map(function (_, i) { return i; }), show: false },
        yAxis: { type: "value", show: false },
        series: [{
          type: "bar",
          data: values,
          barWidth: "45%",
          itemStyle: { color: C.blue }
        }]
      }));
    }
  };

  DI.charts = {
    colors: C,
    init: init,
    kinds: kinds,
    render: function (el, kind, result) {
      if (!el) return;
      const fn = kinds[kind];
      if (!fn) {
        fallback(el, "未知图表类型");
        return;
      }
      fn(el, result);
    },
    resizeAll: function () {
      instances.forEach(function (c) { try { c.resize(); } catch (e) { /* ignore */ } });
    }
  };
})(window);
