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
    muted: "#5F5B54",
    line: "#D8D4CA",
    grid: "#E6E2D7",
    axis: "#4A463F",
    blue: "#3547B8",
    red: "#E94B35",
    teal: "#2C7A6F",
    amber: "#C08A3E",
    surface: "#FAF9F5",
    bg: "#F4F1E9",
    olive: "#8C8577",
    green: "#3E7A4E"
  };

  // 学术图表式配色：主蓝 / 青绿 / 琥珀，红仅用于强调与参考线
  const SERIES = [C.blue, C.teal, C.amber];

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
      axisLine: { show: true, lineStyle: { color: C.axis, width: 1 } },
      axisTick: { show: true, length: 3, lineStyle: { color: C.axis, width: 1 } },
      axisLabel: { color: C.muted, fontSize: 10, fontFamily: MONO, margin: 9 },
      splitLine: { show: true, lineStyle: { color: C.grid, width: 1 } },
      nameTextStyle: { color: C.muted, fontSize: 10.5, fontFamily: FONT }
    }, extra || {});
  }

  function legend(extra) {
    return Object.assign({
      top: 2,
      left: "center",
      icon: "roundRect",
      itemWidth: 16,
      itemHeight: 4,
      itemGap: 18,
      textStyle: { color: C.muted, fontSize: 10.5, fontFamily: FONT }
    }, extra || {});
  }

  function base(extra) {
    return Object.assign({
      animationDuration: 520,
      animationEasing: "cubicOut",
      textStyle: { fontFamily: FONT, color: C.ink },
      color: SERIES,
      grid: { left: 52, right: 24, top: 46, bottom: 44, containLabel: true },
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
      boundaryGap: true
    }, extra || {}));
  }

  function valueAxis(extra) {
    return axis(Object.assign({ type: "value" }, extra || {}));
  }

  /* ---------------- 图表实现 ---------------- */

  const kinds = {
    boxplot: function (el, result) {
      const names = result.groups.map(function (g) { return g.name; });
      const fills = ["rgba(53,71,184,0.07)", "rgba(44,122,111,0.08)", "rgba(192,138,62,0.10)"];
      const boxes = result.boxData.map(function (v, i) {
        return {
          value: v,
          itemStyle: {
            color: fills[i % fills.length],
            borderColor: SERIES[i % SERIES.length],
            borderWidth: 1.5
          }
        };
      });
      // 离群点：后端返回真实离群观测；演示模式下按箱线统计量稳定生成
      let outlierPts;
      if (Array.isArray(result.outliersByGroup)) {
        outlierPts = result.outliersByGroup;
      } else {
        outlierPts = [];
        let s = 70921;
        const rand = function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
        result.boxData.forEach(function (v, i) {
          const iqr = v[3] - v[1];
          const lowCount = 1 + Math.floor(rand() * 3);
          const highCount = 1 + Math.floor(rand() * 3);
          for (let k = 0; k < lowCount; k += 1) {
            outlierPts.push([i, Math.max(30, Math.round(v[0] - (0.15 + rand() * 0.45) * iqr))]);
          }
          for (let k = 0; k < highCount; k += 1) {
            outlierPts.push([i, Math.round(v[4] + (0.25 + rand() * 0.9) * iqr)]);
          }
        });
      }
      const meanPts = result.groups.map(function (g, i) { return [i, g.mean]; });
      return init(el, base({
        grid: { left: 58, right: 30, top: 46, bottom: 52, containLabel: true },
        legend: legend({ icon: "circle", itemWidth: 8, itemHeight: 8, itemGap: 22 }),
        tooltip: {
          trigger: "item",
          backgroundColor: C.surface, borderColor: C.ink, borderWidth: 1,
          textStyle: { color: C.ink, fontSize: 11 }, extraCssText: "border-radius:0;box-shadow:none;",
          formatter: function (p) {
            if (p.seriesName === "离群值") return `<b>${p.name}</b><br/>离群观测 ${p.value[1]}`;
            if (p.seriesName === "均值") return `<b>${p.name}</b><br/>均值 ${p.value[1]}`;
            const v = Array.isArray(p.data) ? p.data : p.data.value;
            return `<b>${p.name}</b><br/>最大值 ${v[4]}<br/>Q3 ${v[3]}<br/>中位数 ${v[2]}<br/>Q1 ${v[1]}<br/>最小值 ${v[0]}`;
          }
        },
        xAxis: categoryAxis(names, {
          name: "渠道",
          nameLocation: "middle",
          nameGap: 30,
          axisLabel: { color: C.ink, fontSize: 10.5, fontFamily: FONT }
        }),
        yAxis: valueAxis({
          name: "客单价（元）",
          nameLocation: "middle",
          nameGap: 46,
          nameRotate: 90,
          scale: true,
          axisLabel: {
            color: C.muted, fontSize: 9.5, fontFamily: MONO,
            formatter: function (v) { return v >= 1000 ? v / 1000 + "k" : v; }
          }
        }),
        series: [
          {
            name: "IQR 分布",
            type: "boxplot",
            data: boxes,
            boxWidth: [26, 62],
            itemStyle: { color: C.surface, borderColor: C.blue, borderWidth: 1.5 },
            emphasis: { itemStyle: { borderWidth: 2 } }
          },
          {
            name: "离群值",
            type: "scatter",
            data: outlierPts,
            symbolSize: 5,
            itemStyle: { color: C.surface, borderColor: C.blue, borderWidth: 1.2 },
            z: 3
          },
          {
            name: "均值",
            type: "scatter",
            data: meanPts,
            symbol: "diamond",
            symbolSize: 9,
            itemStyle: { color: C.red, borderColor: C.surface, borderWidth: 1 },
            z: 4
          }
        ]
      }));
    },

    chiHeatmap: function (el, result) {
      const rows = result.contingency.rowLabels;
      const cols = result.contingency.colLabels;
      const obs = result.contingency.observed;
      const exp = result.contingency.expected;
      const vars = String(result.variables || "").split(/\s*[×xX]\s*/);
      const rowName = vars[0] || "行变量";
      const colName = vars[1] || "列变量";
      const data = [];
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 0; i < rows.length; i += 1) {
        for (let j = 0; j < cols.length; j += 1) {
          data.push([j, i, obs[i][j], exp[i][j]]);
          lo = Math.min(lo, obs[i][j]);
          hi = Math.max(hi, obs[i][j]);
        }
      }
      return init(el, base({
        grid: { left: 104, right: 74, top: 40, bottom: 54, containLabel: true },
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
        xAxis: categoryAxis(cols, {
          name: colName,
          nameLocation: "middle",
          nameGap: 30,
          splitLine: { show: false },
          axisLabel: { color: C.ink, fontSize: 10.5, fontFamily: FONT }
        }),
        yAxis: categoryAxis(rows, {
          type: "category",
          name: rowName,
          nameLocation: "middle",
          nameGap: 82,
          nameRotate: 90,
          splitLine: { show: false },
          axisLabel: { color: C.ink, fontSize: 10.5, fontFamily: FONT }
        }),
        visualMap: {
          show: true,
          min: lo,
          max: hi,
          orient: "vertical",
          right: 12,
          top: "middle",
          itemWidth: 10,
          itemHeight: 90,
          text: ["高", "低"],
          textStyle: { color: C.muted, fontSize: 9, fontFamily: MONO },
          inRange: { color: ["#FAF9F5", "#AEB6E0", C.blue] }
        },
        series: [{
          type: "heatmap",
          data: data,
          label: {
            show: true,
            fontFamily: FONT,
            fontSize: 12,
            color: C.ink,
            formatter: function (p) { return p.data[2] + "\n(" + p.data[3] + ")"; },
            lineHeight: 17
          },
          itemStyle: { borderColor: C.surface, borderWidth: 2 },
          emphasis: { itemStyle: { borderColor: C.ink, borderWidth: 1.5 } }
        }]
      }));
    },

    residual: function (el, result) {
      let pts = result && Array.isArray(result.residualPoints) ? result.residualPoints : null;
      if (!pts) {
        pts = [];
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
      }
      return init(el, base({
        grid: { left: 58, right: 26, top: 46, bottom: 52, containLabel: true },
        legend: legend({ icon: "circle", itemWidth: 8, itemHeight: 8, left: "left" }),
        tooltip: {
          trigger: "item",
          backgroundColor: C.surface, borderColor: C.ink, borderWidth: 1,
          textStyle: { color: C.ink, fontSize: 11 }, extraCssText: "border-radius:0;box-shadow:none;",
          formatter: function (p) { return `拟合值 ${p.value[0]}<br/>残差 ${p.value[1]}`; }
        },
        xAxis: valueAxis({
          name: "拟合值",
          nameLocation: "middle",
          nameGap: 30,
          scale: true
        }),
        yAxis: valueAxis({
          name: "残差",
          nameLocation: "middle",
          nameGap: 44,
          nameRotate: 90,
          scale: true
        }),
        series: [{
          name: "残差",
          type: "scatter",
          data: pts,
          symbolSize: 5,
          itemStyle: { color: C.blue, opacity: 0.5 },
          markLine: {
            silent: true,
            symbol: "none",
            lineStyle: { color: C.muted, width: 1, type: "dashed" },
            label: { show: true, formatter: "0", position: "end", color: C.muted, fontSize: 9, fontFamily: MONO },
            data: [{ yAxis: 0 }]
          }
        }]
      }));
    },

    residualHist: function (el, result) {
      const real = result && result.residualHist;
      let bins;
      let counts;
      if (real && Array.isArray(real.labels) && Array.isArray(real.counts)) {
        bins = real.labels;
        counts = real.counts;
      } else {
        bins = [];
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
        counts = new Array(21).fill(0);
        values.forEach(function (x) {
          const idx = Math.min(20, Math.max(0, Math.floor((x - min) / step)));
          counts[idx] += 1;
        });
        for (let i = 0; i < 21; i += 1) {
          bins.push(String(min + i * step));
        }
      }
      return init(el, base({
        grid: { left: 52, right: 20, top: 26, bottom: 48, containLabel: true },
        tooltip: {
          trigger: "axis",
          backgroundColor: C.surface, borderColor: C.ink, borderWidth: 1,
          textStyle: { color: C.ink, fontSize: 11 }, extraCssText: "border-radius:0;box-shadow:none;",
          axisPointer: { type: "shadow", shadowStyle: { color: "rgba(23,23,23,.05)" } },
          formatter: function (p) { return `残差 ${p[0].name} 附近<br/>频数 ${p[0].value}`; }
        },
        xAxis: categoryAxis(bins, {
          name: "残差区间",
          nameLocation: "middle",
          nameGap: 28,
          axisLabel: { color: C.muted, fontSize: 9, fontFamily: MONO, interval: 3 }
        }),
        yAxis: valueAxis({ name: "频数", nameLocation: "end", nameGap: 12 }),
        series: [{
          name: "频数",
          type: "bar",
          data: counts,
          barCategoryGap: "10%",
          itemStyle: { color: C.blue, opacity: 0.85 },
          emphasis: { itemStyle: { color: C.blue, opacity: 1 } }
        }]
      }));
    },

    actualPredicted: function (el, result) {
      let pts = result && Array.isArray(result.actualPredicted) ? result.actualPredicted : null;
      if (!pts) {
        let s = 551907;
        const rand = function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
        pts = [];
        for (let i = 0; i < 140; i += 1) {
          const actual = Math.round((35 + rand() * 105) * 10) / 10;
          const u = Math.max(rand(), 0.0001);
          const v = Math.max(rand(), 0.0001);
          const noise = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) * 13.5;
          pts.push([actual, Math.max(20, Math.round((actual + noise) * 10) / 10)]);
        }
      }
      let lo = Infinity;
      let hi = -Infinity;
      pts.forEach(function (p) {
        lo = Math.min(lo, p[0], p[1]);
        hi = Math.max(hi, p[0], p[1]);
      });
      if (!isFinite(lo) || !isFinite(hi)) { lo = 0; hi = 1; }
      return init(el, base({
        grid: { left: 58, right: 28, top: 46, bottom: 52, containLabel: true },
        legend: legend({ icon: "circle", itemWidth: 8, itemHeight: 8, itemGap: 24 }),
        tooltip: {
          trigger: "item",
          backgroundColor: C.surface, borderColor: C.ink, borderWidth: 1,
          textStyle: { color: C.ink, fontSize: 11 }, extraCssText: "border-radius:0;box-shadow:none;",
          formatter: function (p) { return `真实 ${p.value[0]}<br/>预测 ${p.value[1]}`; }
        },
        xAxis: valueAxis({
          name: "真实值",
          nameLocation: "middle",
          nameGap: 30,
          scale: true
        }),
        yAxis: valueAxis({
          name: "预测值",
          nameLocation: "middle",
          nameGap: 44,
          nameRotate: 90,
          scale: true
        }),
        series: [
          {
            name: "预测值",
            type: "scatter",
            data: pts,
            symbolSize: 5,
            itemStyle: { color: C.blue, opacity: 0.55 }
          },
          {
            name: "y = x",
            type: "line",
            data: [[lo, lo], [hi, hi]],
            symbol: "none",
            lineStyle: { color: C.red, width: 1.2, type: "dashed" },
            silent: true
          }
        ]
      }));
    },

    importance: function (el, result) {
      const items = result.importance || [];
      const names = items.map(function (i) { return i.name; }).slice().reverse();
      const values = items.map(function (i) { return Math.round(i.value * 100); }).reverse();
      const max = Math.max.apply(null, values.concat([1]));
      return init(el, base({
        grid: { left: 116, right: 52, top: 26, bottom: 46, containLabel: true },
        tooltip: {
          trigger: "axis",
          backgroundColor: C.surface, borderColor: C.ink, borderWidth: 1,
          textStyle: { color: C.ink, fontSize: 11 }, extraCssText: "border-radius:0;box-shadow:none;",
          axisPointer: { type: "shadow", shadowStyle: { color: "rgba(53,71,184,.06)" } },
          formatter: function (p) { return `${p[0].name}<br/>重要性 ${p[0].value}%`; }
        },
        xAxis: valueAxis({
          name: "重要性（%）",
          nameLocation: "middle",
          nameGap: 28,
          axisLabel: { color: C.muted, fontSize: 9, fontFamily: MONO, formatter: "{value}%" }
        }),
        yAxis: categoryAxis(names, {
          axisLabel: { color: C.ink, fontSize: 10, fontFamily: FONT, width: 104, overflow: "truncate" }
        }),
        series: [{
          name: "重要性",
          type: "bar",
          data: values.map(function (v) {
            return {
              value: v,
              itemStyle: { color: C.blue, opacity: 0.35 + 0.65 * (v / max) }
            };
          }),
          barWidth: 10,
          label: { show: true, position: "right", color: C.ink, fontSize: 9.5, fontFamily: MONO, formatter: "{c}%" }
        }]
      }));
    },

    confusion: function (el, result) {
      const labels = result.confusion.labels || [];
      const m = result.confusion.matrix || [];
      const n = labels.length;
      const data = [];
      let maxV = 0;
      for (let i = 0; i < n; i += 1) {
        for (let j = 0; j < n; j += 1) {
          const v = (m[i] && m[i][j]) || 0;
          data.push([j, i, v]);
          if (v > maxV) maxV = v;
        }
      }
      const cellFont = n <= 2 ? 22 : n === 3 ? 15 : 11;
      const labelFont = n <= 2 ? 10.5 : n === 3 ? 9.5 : 8;
      return init(el, base({
        grid: { left: n > 3 ? 128 : 100, right: 78, top: 40, bottom: 58, containLabel: true },
        tooltip: {
          trigger: "item",
          backgroundColor: C.surface, borderColor: C.ink, borderWidth: 1,
          textStyle: { color: C.ink, fontSize: 11 }, extraCssText: "border-radius:0;box-shadow:none;",
          formatter: function (p) {
            return `真实：${labels[p.data[1]]}<br/>预测：${labels[p.data[0]]}<br/>样本数：${p.data[2]}`;
          }
        },
        xAxis: categoryAxis(labels.map(function (l) { return "预测 " + l; }), {
          name: "预测标签",
          nameLocation: "middle",
          nameGap: 32,
          splitLine: { show: false },
          axisLabel: {
            color: C.ink, fontSize: labelFont, fontFamily: FONT,
            interval: 0, width: 72, overflow: "break", lineHeight: 12
          }
        }),
        yAxis: categoryAxis(labels.map(function (l) { return "真实 " + l; }), {
          name: "真实标签",
          nameLocation: "middle",
          nameGap: n > 3 ? 110 : 84,
          nameRotate: 90,
          splitLine: { show: false },
          axisLabel: {
            color: C.ink, fontSize: labelFont, fontFamily: FONT,
            interval: 0, width: 72, overflow: "break", lineHeight: 12
          }
        }),
        visualMap: {
          show: true,
          min: 0,
          max: maxV || 1,
          orient: "vertical",
          right: 12,
          top: "middle",
          itemWidth: 10,
          itemHeight: 90,
          text: ["高", "低"],
          textStyle: { color: C.muted, fontSize: 9, fontFamily: MONO },
          inRange: { color: ["#FAF9F5", "#AEB6E0", C.blue] }
        },
        series: [{
          type: "heatmap",
          data: data,
          label: {
            show: true,
            fontSize: cellFont,
            fontFamily: FONT,
            color: C.ink,
            fontWeight: 500
          },
          itemStyle: { borderColor: C.surface, borderWidth: 2 },
          emphasis: { itemStyle: { borderColor: C.ink, borderWidth: 1.5 } }
        }]
      }));
    },

    roc: function (el, result) {
      return init(el, base({
        grid: { left: 58, right: 28, top: 46, bottom: 50, containLabel: true },
        legend: legend({ icon: "line", itemGap: 22 }),
        tooltip: {
          trigger: "axis",
          backgroundColor: C.surface, borderColor: C.ink, borderWidth: 1,
          textStyle: { color: C.ink, fontSize: 11 }, extraCssText: "border-radius:0;box-shadow:none;",
          formatter: function (p) {
            const row = p[0];
            return `FPR ${row.value[0]}<br/>TPR ${row.value[1]}`;
          }
        },
        xAxis: valueAxis({
          name: "假阳性率 FPR",
          nameLocation: "middle",
          nameGap: 30,
          min: 0,
          max: 1,
          splitNumber: 2
        }),
        yAxis: valueAxis({
          name: "真阳性率 TPR",
          nameLocation: "middle",
          nameGap: 44,
          nameRotate: 90,
          min: 0,
          max: 1,
          splitNumber: 2
        }),
        series: [
          {
            name: "ROC 曲线",
            type: "line",
            data: result.roc,
            symbol: "circle",
            symbolSize: 4,
            smooth: false,
            lineStyle: { color: C.blue, width: 2 },
            itemStyle: { color: C.blue },
            areaStyle: { color: "rgba(53,71,184,0.07)" }
          },
          {
            name: "随机基线",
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
        grid: { left: 56, right: 30, top: 46, bottom: 46, containLabel: true },
        legend: legend({ icon: "circle", itemWidth: 8, itemHeight: 8, itemGap: 18 }),
        tooltip: {
          trigger: "item",
          backgroundColor: C.surface, borderColor: C.ink, borderWidth: 1,
          textStyle: { color: C.ink, fontSize: 11 }, extraCssText: "border-radius:0;box-shadow:none;",
          formatter: function (p) { return `${p.seriesName}<br/>PC1 ${p.value[0]} · PC2 ${p.value[1]}`; }
        },
        xAxis: valueAxis({ name: "第一主成分 PC1", nameLocation: "middle", nameGap: 30, scale: true }),
        yAxis: valueAxis({ name: "第二主成分 PC2", nameLocation: "middle", nameGap: 44, nameRotate: 90, scale: true }),
        series: clusters.map(function (c, i) {
          return {
            name: c.name,
            type: "scatter",
            data: groups[i],
            symbolSize: 6,
            itemStyle: { color: c.color, opacity: 0.75 },
            emphasis: { itemStyle: { opacity: 1, borderColor: C.ink, borderWidth: 1 } }
          };
        })
      }));
    },

    clusterSize: function (el, result) {
      const names = result.clusters.map(function (c) { return c.name; });
      const values = result.clusters.map(function (c) { return c.n; });
      return init(el, base({
        grid: { left: 56, right: 26, top: 28, bottom: 50, containLabel: true },
        tooltip: {
          trigger: "axis",
          backgroundColor: C.surface, borderColor: C.ink, borderWidth: 1,
          textStyle: { color: C.ink, fontSize: 11 }, extraCssText: "border-radius:0;box-shadow:none;",
          axisPointer: { type: "shadow", shadowStyle: { color: "rgba(53,71,184,.06)" } },
          formatter: function (p) { return `${p[0].name}<br/>样本数 ${p[0].value}`; }
        },
        xAxis: categoryAxis(names, {
          name: "聚类",
          nameLocation: "middle",
          nameGap: 28,
          axisLabel: {
            color: C.ink, fontSize: 9.5, fontFamily: FONT, interval: 0, width: 78, overflow: "break", lineHeight: 13
          }
        }),
        yAxis: valueAxis({ name: "样本数", nameLocation: "end", nameGap: 12 }),
        series: [{
          name: "样本数",
          type: "bar",
          data: values,
          barWidth: "36%",
          itemStyle: {
            color: function (params) { return result.clusters[params.dataIndex].color; }
          },
          label: { show: true, position: "top", color: C.ink, fontSize: 9.5, fontFamily: MONO }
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
