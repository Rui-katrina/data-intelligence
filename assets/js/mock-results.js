/* ============================================================
   DATA / INTELLIGENCE — 演示分析结果
   注意：以下为界面演示数据，不代表真实统计计算结果。
   接入 FastAPI 后，由 /api/analysis/* 返回真实结构化结果。
   ============================================================ */

(function (global) {
  "use strict";

  const DI = global.DI || (global.DI = {});

  function rng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function round(v, d) {
    const p = Math.pow(10, d == null ? 2 : d);
    return Math.round(v * p) / p;
  }

  function normal(r) {
    let u = 0;
    let v = 0;
    while (u === 0) u = r();
    while (v === 0) v = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  /* ---------------- 图表数据生成 ---------------- */

  function buildClusterPoints() {
    const r = rng(88021);
    const clusters = [
      { name: "高价值稳定客群", n: 248, cx: 2.1, cy: 1.7, spread: 0.62, color: "#3547B8" },
      { name: "价格敏感客群", n: 231, cx: -1.9, cy: 0.4, spread: 0.74, color: "#E94B35" },
      { name: "新客成长客群", n: 198, cx: 0.5, cy: -1.8, spread: 0.58, color: "#171717" },
      { name: "低活跃流失群", n: 183, cx: -0.7, cy: 2.4, spread: 0.68, color: "#8C8577" }
    ];
    const points = [];
    clusters.forEach(function (c, ci) {
      for (let i = 0; i < 60; i += 1) {
        points.push({
          value: [round(c.cx + normal(r) * c.spread, 2), round(c.cy + normal(r) * c.spread, 2)],
          cluster: ci,
          name: c.name
        });
      }
    });
    return { points: points, clusters: clusters };
  }

  function buildActualPredicted() {
    const r = rng(551907);
    const out = [];
    for (let i = 0; i < 150; i += 1) {
      const actual = round(35 + r() * 105, 2);
      const pred = round(actual + normal(r) * 13.5, 2);
      out.push([actual, Math.max(20, pred)]);
    }
    return out;
  }

  function buildResiduals() {
    const r = rng(92117);
    const out = [];
    const hist = new Array(21).fill(0);
    for (let i = 0; i < 200; i += 1) {
      const fitted = 40 + r() * 320;
      const residual = normal(r) * 42;
      out.push([round(fitted, 1), round(residual, 1)]);
      const bin = Math.min(20, Math.max(0, Math.floor((residual + 160) / 16)));
      hist[bin] += 1;
    }
    return { points: out, hist: hist };
  }

  function buildROC() {
    return [[0, 0], [0.02, 0.19], [0.05, 0.38], [0.09, 0.52], [0.14, 0.63], [0.22, 0.72], [0.32, 0.79], [0.45, 0.85], [0.6, 0.91], [0.78, 0.96], [1, 1]];
  }

  const clusterData = buildClusterPoints();
  const apData = buildActualPredicted();
  const residualData = buildResiduals();

  /* ---------------- 六项结果 ---------------- */

  const RESULTS = {
    ttest: {
      key: "ttest",
      no: "01",
      typeName: "T-TEST",
      name: "独立样本 t 检验",
      taskId: "TSK-2408",
      title: "渠道 × 客单价差异检验",
      subtitle: "比较不同销售渠道的订单客单价均值是否存在统计显著差异，并量化差异大小。",
      datasetId: "ds_retail_2024",
      datasetName: "retail_sales_2024.csv",
      variables: "revenue ~ channel",
      method: "Welch 独立样本 t 检验（α = 0.05，双侧）",
      completedAt: "2026-12-08 09:42",
      status: "COMPLETED",
      metrics: [
        { label: "t 统计量", value: "4.82", note: "Welch · df = 846.4", tone: "blue" },
        { label: "p 值", value: "< 0.001", note: "低于显著性水平 α = 0.05", tone: "red" },
        { label: "均值差", value: "+191.4", note: "95% CI [113.2, 269.6]", tone: "" },
        { label: "效应量", value: "0.47", note: "Cohen's d · 中等效应", tone: "" }
      ],
      groups: [
        { name: "线上商城", n: 428, mean: 1284.6, sd: 512.3, se: 24.8, ci: "1235.9 – 1333.3" },
        { name: "线下门店", n: 441, mean: 1093.2, sd: 498.7, se: 23.7, ci: "1046.6 – 1139.8" },
        { name: "分销渠道", n: 415, mean: 1187.4, sd: 505.1, se: 24.8, ci: "1138.7 – 1236.1" }
      ],
      boxData: [
        [612, 928, 1174, 1520, 2410],
        [498, 744, 1012, 1356, 2188],
        [540, 812, 1104, 1442, 2305]
      ],
      tables: [
        {
          title: "描述统计",
          columns: ["分组", "样本量 n", "均值", "标准差", "标准误", "95% 置信区间"],
          numeric: [1, 2, 3, 4, 5],
          rows: [
            ["线上商城", "428", "1,284.60", "512.30", "24.80", "1,235.9 – 1,333.3"],
            ["线下门店", "441", "1,093.20", "498.70", "23.70", "1,046.6 – 1,139.8"],
            ["分销渠道", "415", "1,187.40", "505.10", "24.80", "1,138.7 – 1,236.1"]
          ]
        }
      ],
      charts: [
        { id: "ttest-box", kind: "boxplot", title: "客单价分布 / 分组箱线图", caption: "箱体表示四分位距 IQR，须线延伸至 1.5 × IQR；散点为离群观测（演示生成），菱形为组均值。", height: "lg" }
      ],
      interpretation: {
        summary: "线上商城与线下门店的客单价均值差异具有统计显著性（p < 0.001），线上渠道平均高出约 191.4 元。",
        sections: [
          { h: "核心发现", p: "线上商城客单价均值 1,284.60 元，线下门店 1,093.20 元，差值为 +191.4 元（95% CI 113.2 – 269.6）。Welch t 检验的 t 值为 4.82，p < 0.001，在 α = 0.05 水平下拒绝均值相等的原假设。" },
          { h: "效应与解释", p: "Cohen's d = 0.47，属于中等效应。渠道与客单价之间存在可观察的关联，但该结果来自观察数据，不能直接解释为渠道导致客单价上升。" },
          { h: "注意事项", p: "三组比较未做多重比较校正；样本在区域、品类上的分布差异可能对均值造成影响。建议进一步按品类分层分析，或使用协方差分析控制混杂变量。" }
        ],
        caveat: "相关性不等于因果性。结果依赖当前样本与清洗版本，未控制品类结构、促销活动等潜在混杂因素。",
        followups: ["按品类分层再做一次 t 检验", "用回归控制品类与折扣的影响", "检查两组的方差齐性"]
      }
    },

    chi: {
      key: "chi",
      no: "02",
      typeName: "CHI-SQUARE",
      name: "卡方独立性检验",
      taskId: "TSK-2404",
      title: "实验分组 × 转化结果独立性",
      subtitle: "检验 A / B 两个实验分组的转化结果分布是否独立，评估实验版本是否与转化相关。",
      datasetId: "ds_experiment_ab",
      datasetName: "experiment_ab.csv",
      variables: "group × converted",
      method: "Pearson 卡方独立性检验（α = 0.05）",
      completedAt: "2026-12-05 15:12",
      status: "COMPLETED",
      metrics: [
        { label: "卡方统计量 χ²", value: "13.16", note: "df = 1", tone: "blue" },
        { label: "p 值", value: "< 0.001", note: "拒绝独立性假设", tone: "red" },
        { label: "Cramér's V", value: "0.179", note: "弱到中等关联", tone: "" },
        { label: "有效样本", value: "412", note: "无单元格期望频数 < 5", tone: "" }
      ],
      contingency: {
        rowLabels: ["A 组（对照）", "B 组（实验）"],
        colLabels: ["未转化", "转化"],
        observed: [[167, 39], [146, 60]],
        expected: [[156.5, 49.5], [156.5, 49.5]]
      },
      tables: [
        {
          title: "列联表 · 观察频数与期望频数",
          columns: ["分组", "未转化（观察 / 期望）", "转化（观察 / 期望）", "合计", "转化率"],
          numeric: [1, 2, 3, 4],
          rows: [
            ["A 组（对照）", "167 / 156.5", "39 / 49.5", "206", "18.9%"],
            ["B 组（实验）", "146 / 156.5", "60 / 49.5", "206", "29.1%"],
            ["合计", "313", "99", "412", "24.0%"]
          ]
        }
      ],
      charts: [
        { id: "chi-heat", kind: "chiHeatmap", title: "观察频数热力图", caption: "颜色深浅表示观察频数；括号内为期望频数。", height: "sm" }
      ],
      interpretation: {
        summary: "实验分组与转化结果不独立（χ² = 13.16，p < 0.001）。B 组转化率 29.1%，高于 A 组的 18.9%，相差 10.2 个百分点。",
        sections: [
          { h: "核心发现", p: "卡方统计量 13.16，自由度 1，p < 0.001，拒绝分组与转化相互独立的原假设。Cramér's V = 0.179，关联强度偏弱。" },
          { h: "业务含义", p: "在当前样本中，B 组版本的转化表现更好。但该检验只说明关联存在，不排除设备构成、用户活跃度等混杂因素的影响。" },
          { h: "注意事项", p: "412 个样本下，10.2 个百分点的绝对差异仍需结合置信区间评估。建议补充两比例 z 检验，并检查分流是否真正随机。" }
        ],
        caveat: "卡方检验要求观测相互独立且期望频数足够大。分组随机性与样本代表性需要另行验证。",
        followups: ["计算转化率差的置信区间", "按设备类型分层做卡方检验", "对 revenue 做分组 t 检验"]
      }
    },

    explanatory: {
      key: "explanatory",
      no: "03",
      typeName: "EXPLANATORY REGRESSION",
      name: "解释性回归",
      taskId: "TSK-2405",
      title: "客单价多元线性回归",
      subtitle: "识别与客单价相关的主要因素，估计各变量的边际关联强度并评估模型解释力。",
      datasetId: "ds_retail_2024",
      datasetName: "retail_sales_2024.csv",
      variables: "revenue ~ unit_price + quantity + discount + customer_age",
      method: "普通最小二乘（OLS）多元线性回归，含截距项",
      completedAt: "2026-12-06 11:37",
      status: "COMPLETED",
      metrics: [
        { label: "R²", value: "0.864", note: "解释 86.4% 的方差", tone: "blue" },
        { label: "调整后 R²", value: "0.863", note: "4 个自变量 · n = 1,284", tone: "" },
        { label: "F 统计量", value: "2,034", note: "p < 0.001", tone: "" },
        { label: "残差标准误", value: "189.6", note: "RMSE 同尺度", tone: "red" }
      ],
      coefficients: [
        { name: "截距项", estimate: "-41.26", se: "24.18", t: "-1.71", p: "0.088", ci: "-88.7 – 6.2", sig: "" },
        { name: "unit_price", estimate: "8.42", se: "0.21", t: "40.10", p: "< 0.001", ci: "8.01 – 8.83", sig: "pos" },
        { name: "quantity", estimate: "41.86", se: "1.94", t: "21.58", p: "< 0.001", ci: "38.05 – 45.67", sig: "pos" },
        { name: "discount", estimate: "-212.35", se: "58.71", t: "-3.62", p: "< 0.001", ci: "-327.4 – -97.3", sig: "neg" },
        { name: "customer_age", estimate: "1.27", se: "0.66", t: "1.92", p: "0.055", ci: "-0.03 – 2.57", sig: "" }
      ],
      tables: [
        {
          title: "回归系数与显著性",
          columns: ["变量", "系数估计", "标准误", "t 值", "p 值", "95% CI"],
          numeric: [1, 2, 3, 4, 5],
          rows: [
            ["截距项", "-41.26", "24.18", "-1.71", "0.088", "-88.7 – 6.2"],
            ["unit_price", "8.42", "0.21", "40.10", "< 0.001", "8.01 – 8.83"],
            ["quantity", "41.86", "1.94", "21.58", "< 0.001", "38.05 – 45.67"],
            ["discount", "-212.35", "58.71", "-3.62", "< 0.001", "-327.4 – -97.3"],
            ["customer_age", "1.27", "0.66", "1.92", "0.055", "-0.03 – 2.57"]
          ]
        }
      ],
      charts: [
        { id: "reg-resid", kind: "residual", title: "残差 vs 拟合值", caption: "残差围绕 0 随机分布，未见明显漏斗形态；极端值集中在高拟合区间。", height: "lg" },
        { id: "reg-hist", kind: "residualHist", title: "残差分布直方图", caption: "残差近似对称，均值接近 0。", height: "sm" }
      ],
      interpretation: {
        summary: "unit_price 与 quantity 与客单价呈稳定正相关，discount 与客单价负相关；模型解释了 86.4% 的客单价方差。",
        sections: [
          { h: "核心发现", p: "在控制其他变量后，单价每提高 1 元，客单价平均提高约 8.42 元（p < 0.001）；数量每增加 1 件，客单价平均提高约 41.86 元（p < 0.001）。折扣变量的系数为 -212.35，表明折扣与更低的客单价相关。" },
          { h: "模型解释力", p: "R² = 0.864，调整后 R² = 0.863，F 检验 p < 0.001。customer_age 的 p 值 0.055，在 α = 0.05 下边缘不显著。" },
          { h: "注意事项", p: "收入由单价、数量、折扣计算得来，存在构造性相关，系数大小不能直接作为业务弹性解读。建议改用不含恒等关系的目标变量，并检查多重共线性（VIF）。" }
        ],
        caveat: "回归系数描述条件关联，不构成因果结论。模型假设线性、误差独立同分布，需结合残差诊断判断。",
        followups: ["输出 VIF 共线性诊断", "加入品类哑变量重新估计", "改用对数收入检验弹性"]
      }
    },

    predictive: {
      key: "predictive",
      no: "04",
      typeName: "PREDICTIVE REGRESSION",
      name: "预测性回归",
      taskId: "TSK-2403",
      title: "客户月账单 Ridge 回归",
      subtitle: "基于合约与服务行为特征预测客户月账单金额，评估模型在留出集上的泛化误差。",
      datasetId: "ds_churn_2025",
      datasetName: "customer_churn.xlsx",
      variables: "monthly_charge ~ tenure_months + support_calls + age + satisfaction",
      method: "Ridge 回归（α = 1.0）· 80 / 20 训练测试划分 · seed = 42",
      completedAt: "2026-12-04 17:48",
      status: "COMPLETED",
      metrics: [
        { label: "MAE", value: "12.84", note: "测试集 · n = 172", tone: "" },
        { label: "RMSE", value: "17.92", note: "测试集 · 同单位", tone: "" },
        { label: "R²", value: "0.671", note: "测试集解释力", tone: "blue" },
        { label: "训练 / 测试", value: "688 / 172", note: "random_state = 42", tone: "" }
      ],
      importance: [
        { name: "tenure_months", value: 0.42 },
        { name: "support_calls", value: 0.27 },
        { name: "satisfaction", value: 0.19 },
        { name: "age", value: 0.12 }
      ],
      tables: [
        {
          title: "模型评估",
          columns: ["指标", "训练集", "测试集", "说明"],
          numeric: [1, 2],
          rows: [
            ["MAE", "11.92", "12.84", "平均绝对误差"],
            ["RMSE", "16.41", "17.92", "均方根误差"],
            ["R²", "0.694", "0.671", "决定系数"],
            ["MAPE", "18.4%", "19.7%", "平均绝对百分比误差"]
          ]
        }
      ],
      charts: [
        { id: "pred-scatter", kind: "actualPredicted", title: "真实值 vs 预测值", caption: "虚线为理想预测线 y = x；点越接近对角线表示误差越小。", height: "lg" },
        { id: "pred-imp", kind: "importance", title: "特征重要性（标准化系数）", caption: "Ridge 回归的标准化系数绝对值。", height: "sm" }
      ],
      interpretation: {
        summary: "Ridge 回归在测试集上取得 R² = 0.671，MAE = 12.84 元，能够解释约三分之二的月账单波动。",
        sections: [
          { h: "核心发现", p: "模型在留出测试集上的 RMSE 为 17.92 元，平均绝对误差 12.84 元。训练与测试指标差距有限，未见明显过拟合。" },
          { h: "主要预测因子", p: "tenure_months 与 support_calls 的标准化系数绝对值最大，是月账单的主要预测因子；satisfaction 与 age 的贡献相对较小。" },
          { h: "注意事项", p: "测试集仅 172 条，指标存在抽样波动。模型未处理类别特征 contract，且月账单分布右偏，建议做对数变换后复测。" }
        ],
        caveat: "预测性能不代表因果关系。模型在分布漂移或新客群上可能显著退化，上线前需进行时间外验证。",
        followups: ["加入 contract 哑变量对比模型", "绘制学习曲线检查样本量", "按 contract 分组评估误差"]
      }
    },

    classification: {
      key: "classification",
      no: "05",
      typeName: "CLASSIFICATION",
      name: "分类模型",
      taskId: "TSK-2406",
      title: "流失风险随机森林分类",
      subtitle: "预测客户是否会流失，评估分类性能、类别不平衡与关键风险因子。",
      datasetId: "ds_churn_2025",
      datasetName: "customer_churn.xlsx",
      variables: "churn ~ tenure_months + monthly_charge + support_calls + satisfaction + age",
      method: "Random Forest（n_estimators = 300，max_depth = 8）· 80 / 20 划分",
      completedAt: "2026-12-07 16:04",
      status: "COMPLETED",
      metrics: [
        { label: "Accuracy", value: "0.919", note: "测试集 · n = 172", tone: "blue" },
        { label: "Precision", value: "0.806", note: "流失类 · 正类", tone: "" },
        { label: "Recall", value: "0.758", note: "流失类 · 正类", tone: "" },
        { label: "F1-Score", value: "0.781", note: "AUC = 0.902", tone: "red" }
      ],
      confusion: {
        labels: ["未流失", "流失"],
        matrix: [[133, 6], [8, 25]],
        note: "测试集 172 条；流失样本占比约 19.2%，存在类别不平衡。"
      },
      classReport: [
        { label: "未流失", precision: "0.943", recall: "0.957", f1: "0.950", support: "139" },
        { label: "流失", precision: "0.806", recall: "0.758", f1: "0.781", support: "33" },
        { label: "加权平均", precision: "0.916", recall: "0.919", f1: "0.917", support: "172" }
      ],
      importance: [
        { name: "tenure_months", value: 0.28 },
        { name: "support_calls", value: 0.24 },
        { name: "monthly_charge", value: 0.18 },
        { name: "satisfaction", value: 0.17 },
        { name: "age", value: 0.13 }
      ],
      roc: buildROC(),
      tables: [
        {
          title: "分类报告",
          columns: ["类别", "Precision", "Recall", "F1-Score", "Support"],
          numeric: [1, 2, 3, 4],
          rows: [
            ["未流失", "0.943", "0.957", "0.950", "139"],
            ["流失", "0.806", "0.758", "0.781", "33"],
            ["加权平均", "0.916", "0.919", "0.917", "172"]
          ]
        }
      ],
      charts: [
        { id: "clf-cm", kind: "confusion", title: "混淆矩阵（测试集）", caption: "行表示真实类别，列表示预测类别。", height: "sm" },
        { id: "clf-roc", kind: "roc", title: "ROC 曲线 · AUC = 0.902", caption: "对角线为随机猜测基线。", height: "sm" },
        { id: "clf-imp", kind: "importance", title: "特征重要性", caption: "基于不纯度下降的平均重要性。", height: "sm" }
      ],
      interpretation: {
        summary: "模型整体准确率 91.9%，AUC 0.902；流失类召回率 75.8%，在类别不平衡下仍会漏判约四分之一的潜在流失客户。",
        sections: [
          { h: "核心发现", p: "整体 Accuracy = 0.919，AUC = 0.902，模型具备较好的排序能力。tenure_months 与 support_calls 是重要性最高的特征。" },
          { h: "类别不平衡", p: "测试集中流失样本仅占 19.2%。混淆矩阵显示流失类召回率为 0.758，有 8 个流失客户被漏判；若业务目标是尽量识别潜在流失客户，应优先提升 Recall 或下调决策阈值。" },
          { h: "注意事项", p: "当前指标来自单次划分，方差较大。建议使用分层 K 折交叉验证，并报告 PR-AUC。特征重要性不代表因果效应。" }
        ],
        caveat: "类别不平衡场景下，Accuracy 可能高估模型价值。模型未进行概率校准，输出概率不宜直接作为业务风险分数。",
        followups: ["使用 class_weight 平衡后重训", "输出阈值 - Recall 曲线", "做 5 折分层交叉验证"]
      }
    },

    clustering: {
      key: "clustering",
      no: "06",
      typeName: "CLUSTERING",
      name: "聚类分析",
      taskId: "TSK-2407",
      title: "客户价值 K-Means 聚类",
      subtitle: "基于租期、月账单、服务呼叫与满意度对客户分群，识别可运营的客户结构。",
      datasetId: "ds_churn_2025",
      datasetName: "customer_churn.xlsx",
      variables: "tenure_months + monthly_charge + support_calls + satisfaction",
      method: "K-Means（k = 4，n_init = 20，标准化后训练）",
      completedAt: "2026-12-07 18:20",
      status: "COMPLETED",
      metrics: [
        { label: "聚类数 K", value: "4", note: "由肘部法确定", tone: "" },
        { label: "轮廓系数", value: "0.58", note: "中等聚类质量", tone: "blue" },
        { label: "样本量", value: "860", note: "无缺失特征行", tone: "" },
        { label: "迭代次数", value: "18", note: "已收敛", tone: "" }
      ],
      clusters: clusterData.clusters,
      clusterPoints: clusterData.points,
      clusterMeans: [
        { name: "高价值稳定客群", size: 248, tenure: 48.2, charge: 86.4, calls: 1.2, satisfaction: 4.3 },
        { name: "价格敏感客群", size: 231, tenure: 21.6, charge: 42.8, calls: 2.1, satisfaction: 3.4 },
        { name: "新客成长客群", size: 198, tenure: 6.4, charge: 58.1, calls: 0.9, satisfaction: 3.9 },
        { name: "低活跃流失群", size: 183, tenure: 33.7, charge: 64.5, calls: 5.8, satisfaction: 2.4 }
      ],
      tables: [
        {
          title: "各簇特征均值",
          columns: ["簇 / 客群", "样本数", "租期（月）", "月账单", "服务呼叫", "满意度"],
          numeric: [1, 2, 3, 4, 5],
          rows: [
            ["高价值稳定客群", "248", "48.2", "86.4", "1.2", "4.3"],
            ["价格敏感客群", "231", "21.6", "42.8", "2.1", "3.4"],
            ["新客成长客群", "198", "6.4", "58.1", "0.9", "3.9"],
            ["低活跃流失群", "183", "33.7", "64.5", "5.8", "2.4"]
          ]
        }
      ],
      charts: [
        { id: "clu-scatter", kind: "cluster", title: "聚类分布（二维投影）", caption: "使用前两个主成分投影；颜色表示簇标签。", height: "lg" },
        { id: "clu-bar", kind: "clusterSize", title: "各簇样本量", caption: "四个簇规模相对均衡。", height: "sm" }
      ],
      interpretation: {
        summary: "客户被分为四类，其中「低活跃流失群」服务呼叫最高、满意度最低，是最需要优先干预的群体。",
        sections: [
          { h: "核心发现", p: "轮廓系数 0.58，聚类结构具备一定区分度。四簇规模分别为 248 / 231 / 198 / 183，整体较为均衡。" },
          { h: "客群画像", p: "高价值稳定客群租期长、月账单高、满意度高；低活跃流失群服务呼叫 5.8 次、满意度仅 2.4，流失风险突出；新客成长客群租期不足 7 个月，是促活的重点对象。" },
          { h: "注意事项", p: "K-Means 假设簇为凸形且对量纲敏感，当前已标准化。聚类标签是描述性结果，需结合业务验证后再用于分层运营。" }
        ],
        caveat: "聚类不提供统计显著性，k 的选择带有主观性。二维投影会损失部分结构信息，不宜据此判断簇间边界。",
        followups: ["输出肘部法与轮廓系数曲线", "比较 DBSCAN 聚类结果", "将簇标签作为分类特征"]
      }
    }
  };

  /* ---------------- 任务类型的展示信息 ---------------- */

  const TYPES = [
    { key: "ttest", no: "01", name: "T 检验", en: "T-TEST", cn: "两组均值差异", desc: "比较两组样本均值是否存在统计显著差异，支持单样本、独立样本、配对与 Welch 检验。", outputs: "t 值 · p 值 · 置信区间" },
    { key: "chi", no: "02", name: "卡方检验", en: "CHI-SQUARE", cn: "分类变量关联", desc: "检验分类变量之间是否独立，输出列联表、期望频数与 Cramér's V。", outputs: "χ² · 列联表 · 效应量" },
    { key: "explanatory", no: "03", name: "解释性回归", en: "EXPLANATORY REGRESSION", cn: "因素解释", desc: "用线性模型解释目标变量的变化来源，关注系数、显著性与模型诊断。", outputs: "系数 · R² · 残差" },
    { key: "predictive", no: "04", name: "预测性回归", en: "PREDICTIVE REGRESSION", cn: "连续值预测", desc: "训练线性、Ridge、Lasso 或随机森林模型，预测连续目标并评估泛化误差。", outputs: "MAE · RMSE · R²" },
    { key: "classification", no: "05", name: "分类模型", en: "CLASSIFICATION", cn: "类别预测", desc: "预测样本所属类别，输出混淆矩阵、分类报告与 ROC-AUC，并提示类别不平衡。", outputs: "Accuracy · F1 · AUC" },
    { key: "clustering", no: "06", name: "聚类分析", en: "CLUSTERING", cn: "结构发现", desc: "使用 K-Means、层次聚类或 DBSCAN 发现潜在群体，输出簇画像与轮廓系数。", outputs: "簇标签 · 轮廓系数" }
  ];

  DI.mockResults = {
    types: TYPES,
    all: RESULTS,
    get: function (key) { return RESULTS[key] || RESULTS.ttest; },
    meta: function (key) {
      const r = RESULTS[key] || RESULTS.ttest;
      return { key: r.key, no: r.no, name: r.name, typeName: r.typeName, taskId: r.taskId, title: r.title, datasetId: r.datasetId, datasetName: r.datasetName, completedAt: r.completedAt };
    }
  };
})(window);
