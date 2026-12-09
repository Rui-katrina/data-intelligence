# -*- coding: utf-8 -*-
"""DATA / INTELLIGENCE 分析引擎。

接收前端上传并清洗后的数据集（列定义 + 行数据）与分析方法参数，
使用 scipy / statsmodels / scikit-learn 做真实统计计算，返回与前端
结果面板完全一致的结构：metrics / tables / charts / interpretation。
"""

from __future__ import annotations

import math
import time
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd
import statsmodels.api as sm
from fastapi import HTTPException
from scipy import stats
from sklearn.cluster import DBSCAN, AgglomerativeClustering, KMeans
from sklearn.compose import ColumnTransformer
from sklearn.decomposition import PCA
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.impute import SimpleImputer
from sklearn.linear_model import Lasso, LinearRegression, LogisticRegression, Ridge
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    mean_absolute_error,
    mean_squared_error,
    precision_score,
    r2_score,
    recall_score,
    roc_auc_score,
    roc_curve,
    silhouette_score,
)
from sklearn.model_selection import train_test_split
from sklearn.neighbors import KNeighborsClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.tree import DecisionTreeClassifier

COLORS = ["#3547B8", "#E94B35", "#171717", "#8C8577", "#2C7A6F", "#C08A3E"]

METHOD_META = {
    "ttest": {"no": "01", "typeName": "T-TEST", "name": "T 检验"},
    "chi": {"no": "02", "typeName": "CHI-SQUARE", "name": "卡方检验"},
    "explanatory": {"no": "03", "typeName": "EXPLANATORY REGRESSION", "name": "解释性回归"},
    "predictive": {"no": "04", "typeName": "PREDICTIVE REGRESSION", "name": "预测性回归"},
    "classification": {"no": "05", "typeName": "CLASSIFICATION", "name": "分类模型"},
    "clustering": {"no": "06", "typeName": "CLUSTERING", "name": "聚类分析"},
}


# ---------------------------------------------------------------- 基础工具

def _now() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M")


def _f(x: Any, d: int = 2) -> str:
    try:
        v = float(x)
    except (TypeError, ValueError):
        return "—"
    if not np.isfinite(v):
        return "—"
    return f"{v:,.{d}f}"


def _p(p: Any) -> str:
    try:
        v = float(p)
    except (TypeError, ValueError):
        return "—"
    if not np.isfinite(v):
        return "—"
    return "< 0.001" if v < 0.001 else f"{v:.3f}"


def _pct(x: Any, d: int = 1) -> str:
    try:
        return f"{float(x) * 100:.{d}f}%"
    except (TypeError, ValueError):
        return "—"


def _ci(lo: float, hi: float, d: int = 2) -> str:
    return f"{lo:,.{d}f} – {hi:,.{d}f}"


def _require(cond: bool, msg: str) -> None:
    if not cond:
        raise HTTPException(status_code=400, detail=msg)


def _effect_label(d: float) -> str:
    a = abs(d)
    if a < 0.2:
        return "微小效应"
    if a < 0.5:
        return "小效应"
    if a < 0.8:
        return "中等效应"
    return "大效应"


def _task_id() -> str:
    return "TSK-" + str(int(time.time()))[-4:]


def _frame(payload: Dict[str, Any]) -> pd.DataFrame:
    rows = payload.get("rows") or []
    columns = payload.get("columns") or []
    _require(bool(rows), "没有可分析的数据行，请先在数据中心上传数据集。")
    if len(rows) > 50000:
        rows = rows[:50000]
    df = pd.DataFrame(rows)
    for col in columns:
        name = col.get("name")
        if not name or name not in df.columns:
            continue
        ctype = col.get("type")
        if ctype == "number":
            df[name] = pd.to_numeric(df[name], errors="coerce")
        elif ctype == "date":
            df[name] = pd.to_datetime(df[name], errors="coerce")
        else:
            df[name] = df[name].astype("string")
    df = df.replace("", pd.NA)
    return df


def _num(df: pd.DataFrame, name: str) -> pd.Series:
    _require(name in df.columns, f"字段不存在：{name}")
    s = pd.to_numeric(df[name], errors="coerce").astype(float)
    s = s.replace([np.inf, -np.inf], np.nan)
    return s


def _text(df: pd.DataFrame, name: str) -> pd.Series:
    _require(name in df.columns, f"字段不存在：{name}")
    s = df[name].astype("string").str.strip()
    return s.where(~s.isin(["", "nan", "None", "NaN", "<NA>"]))


def _group_series(df: pd.DataFrame, name: str) -> pd.Series:
    _require(name in df.columns, f"字段不存在：{name}")
    if pd.api.types.is_numeric_dtype(df[name]):
        return df[name].map(lambda v: "—" if pd.isna(v) else str(v))
    return _text(df, name)


def _box(values: np.ndarray) -> Tuple[List[float], List[float]]:
    x = np.asarray(values, dtype=float)
    x = x[np.isfinite(x)]
    if x.size == 0:
        return [], []
    q1, med, q3 = np.percentile(x, [25, 50, 75])
    iqr = q3 - q1
    lo_fence = q1 - 1.5 * iqr
    hi_fence = q3 + 1.5 * iqr
    inner = x[(x >= lo_fence) & (x <= hi_fence)]
    lo = float(inner.min()) if inner.size else float(x.min())
    hi = float(inner.max()) if inner.size else float(x.max())
    outliers = x[(x < lo_fence) | (x > hi_fence)]
    box = [round(float(lo), 2), round(float(q1), 2), round(float(med), 2),
           round(float(q3), 2), round(float(hi), 2)]
    return box, [round(float(v), 2) for v in outliers]


def _describe(values: np.ndarray, name: str) -> Dict[str, Any]:
    x = np.asarray(values, dtype=float)
    x = x[np.isfinite(x)]
    n = int(x.size)
    mean = float(x.mean()) if n else float("nan")
    sd = float(x.std(ddof=1)) if n > 1 else float("nan")
    se = sd / math.sqrt(n) if n > 1 else float("nan")
    if n > 1:
        tcrit = float(stats.t.ppf(0.975, n - 1))
        ci = (mean - tcrit * se, mean + tcrit * se)
    else:
        ci = (float("nan"), float("nan"))
    return {"name": name, "n": n, "mean": mean, "sd": sd, "se": se, "ci": ci}


def _envelope(kind: str, payload: Dict[str, Any], title: str, subtitle: str,
              method: str, metrics: List[Dict[str, Any]], charts: List[Dict[str, Any]],
              tables: List[Dict[str, Any]], interpretation: Dict[str, Any],
              extra: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    meta = METHOD_META[kind]
    result: Dict[str, Any] = {
        "key": kind,
        "no": meta["no"],
        "typeName": meta["typeName"],
        "name": meta["name"],
        "taskId": _task_id(),
        "title": title,
        "subtitle": subtitle,
        "datasetId": payload.get("datasetId") or "",
        "datasetName": payload.get("datasetName") or "dataset",
        "variables": payload.get("variables") or "",
        "method": method,
        "completedAt": _now(),
        "status": "COMPLETED",
        "metrics": metrics,
        "charts": charts,
        "tables": tables,
        "interpretation": interpretation,
    }
    if extra:
        result.update(extra)
    return result


# ---------------------------------------------------------------- T 检验

def _ttest(df: pd.DataFrame, params: Dict[str, Any], payload: Dict[str, Any]) -> Dict[str, Any]:
    test_type = params.get("test_type") or "welch"
    alpha = float(params.get("alpha") or 0.05)
    target = params.get("target")
    _require(bool(target), "请选择目标变量。")
    y = _num(df, target)

    if test_type in ("paired", "one-sample"):
        if test_type == "paired":
            pair = params.get("pair")
            _require(bool(pair) and pair != target, "配对检验需要两个不同的数值变量。")
            paired = pd.DataFrame({"a": y, "b": _num(df, pair)}).dropna()
            _require(len(paired) >= 5, "配对样本不足 5 条，无法进行检验。")
            a = paired["a"].to_numpy(float)
            b = paired["b"].to_numpy(float)
            diff = a - b
            res = stats.ttest_rel(a, b)
            groups = [_describe(diff, f"{target} − {pair}")]
            box, outliers = _box(diff)
            box_data = [box]
            outlier_points = [[0, v] for v in outliers[:60]]
            mean_diff = float(diff.mean())
            sd_diff = float(diff.std(ddof=1))
            se_diff = sd_diff / math.sqrt(len(diff))
            tcrit = float(stats.t.ppf(1 - alpha / 2, len(diff) - 1))
            ci_lo, ci_hi = mean_diff - tcrit * se_diff, mean_diff + tcrit * se_diff
            d = mean_diff / sd_diff if sd_diff else float("nan")
            method = f"配对样本 t 检验（α = {alpha}，双侧，n = {len(diff)}）"
            subtitle = f"检验 {target} 与 {pair} 的配对差值是否显著不为 0。"
            title = f"{target} × {pair} 配对差异检验"
            var_label = f"{target} ~ {pair}（配对）"
            display_groups = [{"name": "配对差值", "n": len(diff), "mean": round(mean_diff, 2),
                               "sd": round(sd_diff, 2), "se": round(se_diff, 2),
                               "ci": _ci(groups[0]["ci"][0], groups[0]["ci"][1])}]
            cmp_note = "配对差值"
        else:
            mu = float(params.get("mu") or 0)
            x = y.dropna().to_numpy(float)
            _require(len(x) >= 5, "样本量不足 5 条，无法进行单样本 t 检验。")
            res = stats.ttest_1samp(x, mu)
            stat = _describe(x, target)
            groups = [stat]
            box, outliers = _box(x)
            box_data = [box]
            outlier_points = [[0, v] for v in outliers[:60]]
            mean_diff = float(x.mean() - mu)
            se = stat["se"]
            tcrit = float(stats.t.ppf(1 - alpha / 2, len(x) - 1))
            ci_lo, ci_hi = mean_diff - tcrit * se, mean_diff + tcrit * se
            d = mean_diff / stat["sd"] if stat["sd"] else float("nan")
            method = f"单样本 t 检验（α = {alpha}，双侧，μ₀ = {mu}，n = {len(x)}）"
            subtitle = f"检验 {target} 的均值是否显著偏离总体均值 μ₀ = {mu}。"
            title = f"{target} × 单样本均值检验"
            var_label = f"{target} ~ μ₀ = {mu}"
            display_groups = [{"name": target, "n": len(x), "mean": round(stat["mean"], 2),
                               "sd": round(stat["sd"], 2), "se": round(se, 2),
                               "ci": _ci(stat["ci"][0], stat["ci"][1])}]
            cmp_note = f"相对 μ₀ = {mu}"
        p_value = float(res.pvalue)
        t_stat = float(res.statistic)
    else:
        group = params.get("group")
        _require(bool(group), "请选择分组变量。")
        g = _group_series(df, group)
        data = pd.DataFrame({"y": y, "g": g}).dropna()
        counts = data["g"].value_counts()
        _require(counts.size >= 2, "分组变量至少需要两个有效类别。")
        names = list(counts.index[:3])
        display_groups = []
        box_data = []
        outlier_points = []
        for idx, name in enumerate(names):
            vals = data.loc[data["g"] == name, "y"].to_numpy(float)
            st = _describe(vals, name)
            display_groups.append({
                "name": name, "n": st["n"], "mean": round(st["mean"], 2),
                "sd": round(st["sd"], 2), "se": round(st["se"], 2),
                "ci": _ci(st["ci"][0], st["ci"][1]),
            })
            box, outliers = _box(vals)
            box_data.append(box)
            outlier_points.extend([[idx, v] for v in outliers[:40]])
        g1_name, g2_name = names[0], names[1]
        g1 = data.loc[data["g"] == g1_name, "y"].to_numpy(float)
        g2 = data.loc[data["g"] == g2_name, "y"].to_numpy(float)
        _require(len(g1) >= 5 and len(g2) >= 5, "两组样本量均需不少于 5 条。")
        equal_var = test_type == "independent"
        res = stats.ttest_ind(g1, g2, equal_var=equal_var)
        t_stat = float(res.statistic)
        p_value = float(res.pvalue)
        n1, n2 = len(g1), len(g2)
        m1, m2 = float(g1.mean()), float(g2.mean())
        s1, s2 = float(g1.std(ddof=1)), float(g2.std(ddof=1))
        mean_diff = m1 - m2
        if equal_var:
            sp = math.sqrt(((n1 - 1) * s1 ** 2 + (n2 - 1) * s2 ** 2) / (n1 + n2 - 2))
            se_diff = sp * math.sqrt(1 / n1 + 1 / n2)
            dfree = n1 + n2 - 2
            pooled = sp
        else:
            se_diff = math.sqrt(s1 ** 2 / n1 + s2 ** 2 / n2)
            a, b = s1 ** 2 / n1, s2 ** 2 / n2
            dfree = (a + b) ** 2 / (a ** 2 / (n1 - 1) + b ** 2 / (n2 - 1))
            pooled = math.sqrt(((n1 - 1) * s1 ** 2 + (n2 - 1) * s2 ** 2) / (n1 + n2 - 2))
        tcrit = float(stats.t.ppf(1 - alpha / 2, dfree))
        ci_lo, ci_hi = mean_diff - tcrit * se_diff, mean_diff + tcrit * se_diff
        d = mean_diff / pooled if pooled else float("nan")
        label = "Welch 独立样本 t 检验" if not equal_var else "独立样本 t 检验"
        method = f"{label}（α = {alpha}，双侧；{g1_name} vs {g2_name}）"
        subtitle = f"比较 {target} 在 {g1_name} 与 {g2_name} 两组之间的均值差异。"
        title = f"{group} × {target} 差异检验"
        var_label = f"{target} ~ {group}"
        cmp_note = f"{g1_name} vs {g2_name}"
        if counts.size > 2:
            cmp_note += f"（共 {counts.size} 组，比较样本量最大的两组）"

    significant = p_value < alpha
    p_tone = "red"
    metrics = [
        {"label": "t 统计量", "value": _f(t_stat, 2),
         "note": cmp_note if test_type not in ("paired", "one-sample") else cmp_note,
         "tone": "blue"},
        {"label": "p 值", "value": _p(p_value),
         "note": ("低于显著性水平 α = " + str(alpha)) if significant else ("未达显著性水平 α = " + str(alpha)),
         "tone": p_tone},
        {"label": "均值差", "value": ("+" if mean_diff >= 0 else "") + _f(mean_diff, 2),
         "note": f"{int((1 - alpha) * 100)}% CI [{_f(ci_lo, 1)}, {_f(ci_hi, 1)}]", "tone": ""},
        {"label": "效应量", "value": _f(d, 2),
         "note": f"Cohen's d · {_effect_label(d)}", "tone": ""},
    ]

    table_rows = []
    for grp in display_groups:
        table_rows.append([
            grp["name"], str(grp["n"]), _f(grp["mean"]), _f(grp["sd"]),
            _f(grp["se"]), grp["ci"],
        ])
    tables = [{
        "title": "描述统计",
        "columns": ["分组", "样本量 n", "均值", "标准差", "标准误", "95% 置信区间"],
        "numeric": [1, 2, 3, 4, 5],
        "rows": table_rows,
    }]

    charts = [{
        "id": "ttest-box",
        "kind": "boxplot",
        "title": f"{target} 分布 / 分组箱线图",
        "caption": "箱体表示四分位距 IQR，须线延伸至 1.5 × IQR；散点为离群观测，菱形为组均值。",
        "height": "lg",
    }]

    if significant:
        summary = (f"{cmp_note} 的均值差异具有统计显著性（p = {_p(p_value)}），"
                   f"差值为 {_f(mean_diff)}（{int((1 - alpha) * 100)}% CI {_f(ci_lo, 1)} – {_f(ci_hi, 1)}）。")
    else:
        summary = (f"{cmp_note} 的均值差异未达到统计显著性（p = {_p(p_value)}，α = {alpha}），"
                   f"观测差值为 {_f(mean_diff)}，尚不足以拒绝均值相等假设。")
    interpretation = {
        "summary": summary,
        "sections": [
            {"h": "核心发现",
             "p": f"检验统计量 t = {_f(t_stat, 2)}，p = {_p(p_value)}。样本均值差为 {_f(mean_diff)}，"
                  f"{int((1 - alpha) * 100)}% 置信区间为 [{_f(ci_lo, 2)}, {_f(ci_hi, 2)}]，"
                  + ("区间不包含 0，差异显著。" if significant else "区间包含 0，差异不显著。")},
            {"h": "效应与解释",
             "p": f"Cohen's d = {_f(d, 2)}，属于{_effect_label(d)}。"
                  "该结果描述样本间的关联，观察数据不能直接推出因果关系；"
                  "组间差异可能同时受其他变量影响。"},
            {"h": "注意事项",
             "p": "检验假设观测相互独立。若分组数超过两组，本次仅比较前两组，未做多重比较校正；"
                  "建议按关键协变量分层复核。"},
        ],
        "caveat": "相关性不等于因果性。结果依赖当前数据版本与缺失值处理方式。",
        "followups": ["按另一分类变量分层再做一次检验", "输出各组方差与 Levene 检验", "用回归控制混杂变量"],
    }

    extra = {
        "groups": display_groups,
        "boxData": box_data,
        "outliersByGroup": outlier_points,
    }
    return _envelope("ttest", dict(payload, variables=var_label), title, subtitle, method,
                     metrics, charts, tables, interpretation, extra)


# ---------------------------------------------------------------- 卡方检验

def _chi(df: pd.DataFrame, params: Dict[str, Any], payload: Dict[str, Any]) -> Dict[str, Any]:
    test_type = params.get("test_type") or "independence"
    alpha = float(params.get("alpha") or 0.05)

    if test_type == "goodness":
        var = params.get("var1")
        _require(bool(var), "请选择分类变量。")
        s = _text(df, var)
        counts = s.value_counts()
        _require(counts.size >= 2, "该变量有效类别不足 2 个。")
        ratio_raw = str(params.get("ratio") or "").strip()
        if ratio_raw:
            try:
                weights = [float(x) for x in ratio_raw.replace("，", ":").split(":") if x.strip()]
            except ValueError:
                raise HTTPException(400, "期望比例格式无效，请使用 1:1:1 形式。")
            _require(len(weights) == counts.size,
                     f"期望比例需要 {counts.size} 个数值，与类别数一致。")
        else:
            weights = [1.0] * counts.size
        total_w = sum(weights)
        observed = counts.to_numpy(float)
        expected = np.array([w / total_w * observed.sum() for w in weights])
        res = stats.chisquare(observed, f_exp=expected)
        chi2 = float(res.statistic)
        p_value = float(res.pvalue)
        dof = counts.size - 1
        note_small = int(np.sum(expected < 5))
        contingency = {
            "rowLabels": ["观察频数"],
            "colLabels": [str(x) for x in counts.index],
            "observed": [[int(v) for v in observed]],
            "expected": [[round(float(v), 1) for v in expected]],
        }
        table_rows = [[str(counts.index[i]), str(int(observed[i])), _f(expected[i], 1),
                       _pct(observed[i] / observed.sum())] for i in range(counts.size)]
        table_rows.append(["合计", str(int(observed.sum())), _f(expected.sum(), 1), "100.0%"])
        tables = [{
            "title": "拟合优度 · 观察频数与期望频数",
            "columns": ["类别", "观察频数", "期望频数", "占比"],
            "numeric": [1, 2, 3],
            "rows": table_rows,
        }]
        metrics = [
            {"label": "卡方统计量 χ²", "value": _f(chi2, 2), "note": f"df = {dof}", "tone": "blue"},
            {"label": "p 值", "value": _p(p_value),
             "note": ("拒绝期望分布假设" if p_value < alpha else "未拒绝期望分布假设"),
             "tone": "red"},
            {"label": "有效样本", "value": str(int(observed.sum())),
             "note": f"{note_small} 个类别期望频数 < 5" if note_small else "所有类别期望频数 ≥ 5", "tone": ""},
            {"label": "类别数", "value": str(counts.size), "note": "observed categories", "tone": ""},
        ]
        title = f"{var} 的分布拟合优度检验"
        subtitle = f"检验 {var} 的观察频数分布是否偏离设定期望比例。"
        method = f"Pearson 拟合优度卡方检验（α = {alpha}，df = {dof}）"
        var_label = var
        significant = p_value < alpha
        summary = (f"{var} 的观察分布与期望比例的差异"
                   + ("具有统计显著性" if significant else "未达到统计显著性")
                   + f"（χ² = {_f(chi2, 2)}，p = {_p(p_value)}）。")
        sections = [
            {"h": "核心发现",
             "p": f"卡方统计量 {_f(chi2, 2)}，自由度 {dof}，p = {_p(p_value)}。"
                  + ("在 α 水平下拒绝观察分布等于期望分布的假设。" if significant
                     else "在 α 水平下无法拒绝观察分布等于期望分布的假设。")},
            {"h": "类别结构",
             "p": "观察频数占比最高的类别为 "
                  f"{counts.index[0]}（{_pct(counts.iloc[0] / counts.sum())}）。"
                  + (f"有 {note_small} 个类别期望频数小于 5，卡方近似可能不稳定。" if note_small
                     else "所有类别期望频数均不小于 5。")},
            {"h": "注意事项",
             "p": "拟合优度检验要求观测相互独立，且期望比例应在分析前确定，"
                  "不应根据观察频数反复调整。"},
        ]
        caveat = "卡方检验只能判断分布是否偏离，不能说明偏离的业务原因。"
        followups = ["按另一变量分层做独立性检验", "输出标准化残差", "用精确检验复核小样本类别"]
        charts = [{"id": "chi-heat", "kind": "chiHeatmap", "title": "观察频数热力图",
                   "caption": "颜色深浅表示观察频数；括号内为期望频数。", "height": "sm"}]
        interpretation = {"summary": summary, "sections": sections, "caveat": caveat,
                          "followups": followups}
        return _envelope("chi", dict(payload, variables=var_label), title, subtitle, method,
                         metrics, charts, tables, interpretation, {"contingency": contingency})

    var1 = params.get("var1")
    var2 = params.get("var2")
    _require(bool(var1) and bool(var2) and var1 != var2, "请选择两个不同的分类变量。")
    s1 = _text(df, var1)
    s2 = _text(df, var2)
    data = pd.DataFrame({"a": s1, "b": s2}).dropna()
    _require(len(data) >= 10, "有效样本不足 10 条。")
    _require(data["a"].nunique() >= 2 and data["b"].nunique() >= 2,
             "两个变量都需要至少两个有效类别。")
    _require(data["a"].nunique() <= 20 and data["b"].nunique() <= 20,
             "类别数过多（超过 20），不适合直接做列联表分析。")
    ct = pd.crosstab(data["a"], data["b"])
    chi2, p_value, dof, expected = stats.chi2_contingency(ct.to_numpy())
    n = int(ct.to_numpy().sum())
    v = math.sqrt(chi2 / (n * (min(ct.shape) - 1))) if min(ct.shape) > 1 else float("nan")
    small = int(np.sum(expected < 5))
    row_labels = [str(x) for x in ct.index]
    col_labels = [str(x) for x in ct.columns]
    observed = ct.to_numpy(int).tolist()
    expected_list = np.round(expected, 1).tolist()
    metrics = [
        {"label": "卡方统计量 χ²", "value": _f(chi2, 2), "note": f"df = {dof}", "tone": "blue"},
        {"label": "p 值", "value": _p(p_value),
         "note": ("拒绝独立性假设" if p_value < alpha else "未拒绝独立性假设"), "tone": "red"},
        {"label": "Cramér's V", "value": _f(v, 3),
         "note": ("弱关联" if v < 0.3 else "中等关联" if v < 0.5 else "较强关联"), "tone": ""},
        {"label": "有效样本", "value": str(n),
         "note": f"{small} 个单元格期望频数 < 5" if small else "无单元格期望频数 < 5", "tone": ""},
    ]
    table_rows = []
    for i, rl in enumerate(row_labels):
        row_total = int(ct.iloc[i].sum())
        cells = []
        for j in range(len(col_labels)):
            cells.append(f"{observed[i][j]} / {expected_list[i][j]}")
        table_rows.append([rl] + cells + [str(row_total),
                                          _pct(observed[i][0] / row_total if row_total else 0)])
    col_totals = [str(int(ct.iloc[:, j].sum())) for j in range(len(col_labels))]
    table_rows.append(["合计"] + col_totals + [str(n), "100.0%"])
    tables = [{
        "title": "列联表 · 观察频数与期望频数",
        "columns": ["类别"] + [f"{c}（观察 / 期望）" for c in col_labels]
                   + ["合计", f"{col_labels[0]} 占比"],
        "numeric": list(range(1, len(col_labels) + 3)),
        "rows": table_rows,
    }]
    charts = [{"id": "chi-heat", "kind": "chiHeatmap", "title": "观察频数热力图",
               "caption": "颜色深浅表示观察频数；括号内为期望频数。", "height": "sm"}]
    significant = p_value < alpha
    top_row = row_labels[0]
    summary = (f"{var1} 与 {var2} "
               + ("不独立" if significant else "未发现显著关联")
               + f"（χ² = {_f(chi2, 2)}，p = {_p(p_value)}，Cramér's V = {_f(v, 3)}）。")
    sections = [
        {"h": "核心发现",
         "p": f"卡方统计量 {_f(chi2, 2)}，自由度 {dof}，p = {_p(p_value)}，"
              f"Cramér's V = {_f(v, 3)}。"
              + ("在 α 水平下拒绝两个变量相互独立的原假设。" if significant
                 else "在 α 水平下不能拒绝两个变量相互独立的原假设。")},
        {"h": "列联结构",
         "p": f"共 {n} 条有效记录，{var1} 有 {len(row_labels)} 个类别，"
              f"{var2} 有 {len(col_labels)} 个类别。"
              + (f"{small} 个单元格期望频数小于 5，检验近似可能偏乐观。" if small
                 else "所有单元格期望频数均不小于 5。")},
        {"h": "注意事项",
         "p": "卡方检验说明变量间存在关联，但不指示关联方向或因果机制；"
              "类别较多时建议结合标准化残差定位主要贡献单元格。"},
    ]
    caveat = "卡方检验要求观测相互独立。分类口径变化会改变列联表结构。"
    followups = ["计算标准化残差定位异常单元格", "按第三个变量分层检验", "用 Cramér's V 比较不同分组的关联强度"]
    interpretation = {"summary": summary, "sections": sections, "caveat": caveat,
                      "followups": followups}
    extra = {"contingency": {"rowLabels": row_labels, "colLabels": col_labels,
                             "observed": observed, "expected": expected_list}}
    method = (f"Pearson 卡方独立性检验（α = {alpha}，df = {dof}）")
    title = f"{var1} × {var2} 独立性检验"
    subtitle = f"检验 {var1} 与 {var2} 的分布是否独立。"
    return _envelope("chi", dict(payload, variables=f"{var1} × {var2}"), title, subtitle,
                     method, metrics, charts, tables, interpretation, extra)


# ---------------------------------------------------------------- 解释性回归

def _explanatory(df: pd.DataFrame, params: Dict[str, Any], payload: Dict[str, Any]) -> Dict[str, Any]:
    target = params.get("target")
    features = [f for f in (params.get("features") or []) if f and f != target]
    alpha = float(params.get("alpha") or 0.05)
    _require(bool(target), "请选择目标变量。")
    _require(bool(features), "请至少选择一个自变量。")
    data = pd.DataFrame({"__y": _num(df, target)})
    for f in features:
        data[f] = _num(df, f)
    data = data.dropna()
    _require(len(data) >= len(features) + 5, "有效样本不足，无法估计回归模型。")
    y = data["__y"].to_numpy(float)
    X = data[features].to_numpy(float)
    Xc = sm.add_constant(X, has_constant="add")
    model = sm.OLS(y, Xc).fit()
    resid = model.resid
    fitted = model.fittedvalues
    r2 = float(model.rsquared)
    adj = float(model.rsquared_adj)
    fvalue = float(model.fvalue) if model.fvalue is not None else float("nan")
    fpvalue = float(model.f_pvalue) if model.f_pvalue is not None else float("nan")
    rmse = float(np.sqrt(model.mse_resid))

    coef_rows = []
    coefficients = [
        {"name": "截距项", "estimate": _f(model.params[0]), "se": _f(model.bse[0]),
         "t": _f(model.tvalues[0]), "p": _p(model.pvalues[0]),
         "ci": _ci(model.conf_int(alpha=alpha)[0][0], model.conf_int(alpha=alpha)[0][1]),
         "sig": ""}
    ]
    coef_rows.append([coefficients[0]["name"], coefficients[0]["estimate"], coefficients[0]["se"],
                      coefficients[0]["t"], coefficients[0]["p"], coefficients[0]["ci"]])
    for i, f in enumerate(features, start=1):
        pval = float(model.pvalues[i])
        est = float(model.params[i])
        sig = ("pos" if est > 0 else "neg") if pval < alpha else ""
        item = {
            "name": f, "estimate": _f(est), "se": _f(model.bse[i]),
            "t": _f(model.tvalues[i]), "p": _p(pval),
            "ci": _ci(model.conf_int(alpha=alpha)[i][0], model.conf_int(alpha=alpha)[i][1]),
            "sig": sig,
        }
        coefficients.append(item)
        coef_rows.append([f, item["estimate"], item["se"], item["t"], item["p"], item["ci"]])

    tables = [{
        "title": "回归系数与显著性",
        "columns": ["变量", "系数估计", "标准误", "t 值", "p 值", "95% CI"],
        "numeric": [1, 2, 3, 4, 5],
        "rows": coef_rows,
    }]

    idx = np.linspace(0, len(resid) - 1, min(len(resid), 400)).astype(int)
    residual_points = [[round(float(fitted[i]), 2), round(float(resid[i]), 2)] for i in idx]
    counts, edges = np.histogram(resid, bins=20)
    hist_labels = [str(int(round(edges[i]))) for i in range(len(edges) - 1)]
    charts = [
        {"id": "reg-resid", "kind": "residual", "title": "残差 vs 拟合值",
         "caption": "残差围绕 0 随机分布；若出现漏斗状或曲线趋势，说明线性假设可能不成立。",
         "height": "lg"},
        {"id": "reg-hist", "kind": "residualHist", "title": "残差分布直方图",
         "caption": "残差近似对称、均值接近 0 时，线性模型假设较为合理。", "height": "sm"},
    ]

    sig_features = [c["name"] for c in coefficients[1:] if c["sig"]]
    top = max(coefficients[1:], key=lambda c: abs(float(c["estimate"].replace(",", "") or 0)))
    metrics = [
        {"label": "R²", "value": _f(r2, 3), "note": f"解释 {_pct(r2)} 的方差", "tone": "blue"},
        {"label": "调整后 R²", "value": _f(adj, 3),
         "note": f"{len(features)} 个自变量 · n = {len(data):,}", "tone": ""},
        {"label": "F 统计量", "value": _f(fvalue, 1), "note": f"p = {_p(fpvalue)}", "tone": ""},
        {"label": "残差标准误", "value": _f(rmse), "note": "RMSE 同尺度", "tone": "red"},
    ]

    summary = (f"模型解释了 {_pct(r2)} 的 {target} 方差，"
               + (f"{len(sig_features)} 个变量在 α = {alpha} 下显著" if sig_features
                  else "没有变量在设定显著性水平下显著")
               + f"，其中系数绝对值最大的变量为 {top['name']}（{top['estimate']}）。")
    sections = [
        {"h": "核心发现",
         "p": f"R² = {_f(r2, 3)}，调整后 R² = {_f(adj, 3)}，F = {_f(fvalue, 1)}（p = {_p(fpvalue)}）。"
              + ("模型整体显著，至少一个自变量与目标变量存在线性关联。" if fpvalue < alpha
                 else "模型整体未达显著，线性关联证据不足。")},
        {"h": "系数解释",
         "p": "在控制其他变量后，"
              + "；".join([f"{c['name']} 每增加 1 个单位，{target} 平均变化 {c['estimate']}"
                          for c in coefficients[1:] if c["sig"]][:3] or ["没有显著系数可解释"])
              + "。系数表示条件关联，不等同于因果效应。"},
        {"h": "注意事项",
         "p": "模型假设线性关系、误差独立同分布、自变量无严重共线性。"
              "若目标或特征由其他字段计算而来，可能产生构造性相关，建议检查 VIF 与残差结构。"},
    ]
    caveat = "回归系数描述条件关联，不能直接作为业务弹性或因果结论。"
    followups = ["输出 VIF 共线性诊断", "加入分类变量哑变量重新估计", "对目标做对数变换检验弹性"]
    interpretation = {"summary": summary, "sections": sections, "caveat": caveat,
                      "followups": followups}
    extra = {"coefficients": coefficients, "residualPoints": residual_points,
             "residualHist": {"labels": hist_labels, "counts": [int(c) for c in counts]}}
    method = f"普通最小二乘（OLS）多元线性回归，含截距项（n = {len(data):,}）"
    title = f"{target} 多元线性回归"
    subtitle = f"识别 {target} 与所选变量的线性关联，并评估模型解释力。"
    return _envelope("explanatory", dict(payload, variables=f"{target} ~ " + " + ".join(features)),
                     title, subtitle, method, metrics, charts, tables, interpretation, extra)


# ---------------------------------------------------------------- 预测性回归

def _predictive(df: pd.DataFrame, params: Dict[str, Any], payload: Dict[str, Any]) -> Dict[str, Any]:
    target = params.get("target")
    features = [f for f in (params.get("features") or []) if f and f != target]
    model_name = params.get("model") or "ridge"
    test_size = float(params.get("test_size") or 0.2)
    seed = int(params.get("seed") or 42)
    _require(bool(target), "请选择目标变量。")
    _require(bool(features), "请至少选择一个预测变量。")
    data = pd.DataFrame({"__y": _num(df, target)})
    for f in features:
        data[f] = _num(df, f)
    data = data.dropna()
    _require(len(data) >= 20, "有效样本不足 20 条，无法进行训练/测试划分。")
    _require(0.1 <= test_size <= 0.5, "测试集比例需在 0.1 到 0.5 之间。")
    X = data[features].to_numpy(float)
    y = data["__y"].to_numpy(float)
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=test_size, random_state=seed)

    if model_name == "linear":
        estimator = Pipeline([("sc", StandardScaler()), ("model", LinearRegression())])
        label = "线性回归 · LINEAR"
    elif model_name == "lasso":
        estimator = Pipeline([("sc", StandardScaler()), ("model", Lasso(alpha=0.1, max_iter=20000))])
        label = "Lasso 回归 · L1"
    elif model_name == "forest":
        estimator = RandomForestRegressor(n_estimators=200, max_depth=8, random_state=seed, n_jobs=-1)
        label = "随机森林回归"
    else:
        estimator = Pipeline([("sc", StandardScaler()), ("model", Ridge(alpha=1.0))])
        label = "Ridge 回归 · L2"

    estimator.fit(X_train, y_train)
    pred_train = estimator.predict(X_train)
    pred_test = estimator.predict(X_test)

    def metrics_of(yt: np.ndarray, yp: np.ndarray) -> Dict[str, float]:
        mae = float(mean_absolute_error(yt, yp))
        rmse = float(np.sqrt(mean_squared_error(yt, yp)))
        r2 = float(r2_score(yt, yp)) if len(yt) > 1 else float("nan")
        mask = np.abs(yt) > 1e-9
        mape = float(np.mean(np.abs((yt[mask] - yp[mask]) / yt[mask]))) if mask.any() else float("nan")
        return {"mae": mae, "rmse": rmse, "r2": r2, "mape": mape}

    mt = metrics_of(y_train, pred_train)
    ms = metrics_of(y_test, pred_test)

    if model_name == "forest":
        raw = estimator.feature_importances_
    else:
        raw = np.abs(estimator.named_steps["model"].coef_)
    total = float(np.sum(raw)) or 1.0
    importance = sorted(
        [{"name": f, "value": round(float(raw[i]) / total, 4)} for i, f in enumerate(features)],
        key=lambda x: x["value"], reverse=True)

    tables = [{
        "title": "模型评估",
        "columns": ["指标", "训练集", "测试集", "说明"],
        "numeric": [1, 2],
        "rows": [
            ["MAE", _f(mt["mae"]), _f(ms["mae"]), "平均绝对误差"],
            ["RMSE", _f(mt["rmse"]), _f(ms["rmse"]), "均方根误差"],
            ["R²", _f(mt["r2"], 3), _f(ms["r2"], 3), "决定系数"],
            ["MAPE", _pct(mt["mape"]), _pct(ms["mape"]), "平均绝对百分比误差"],
        ],
    }]
    idx = np.linspace(0, len(y_test) - 1, min(len(y_test), 300)).astype(int)
    ap_points = [[round(float(y_test[i]), 2), round(float(pred_test[i]), 2)] for i in idx]

    metrics = [
        {"label": "MAE", "value": _f(ms["mae"]), "note": f"测试集 · n = {len(y_test)}", "tone": ""},
        {"label": "RMSE", "value": _f(ms["rmse"]), "note": "测试集 · 同单位", "tone": ""},
        {"label": "R²", "value": _f(ms["r2"], 3), "note": "测试集解释力", "tone": "blue"},
        {"label": "训练 / 测试", "value": f"{len(y_train)} / {len(y_test)}",
         "note": f"random_state = {seed}", "tone": ""},
    ]
    charts = [
        {"id": "pred-scatter", "kind": "actualPredicted", "title": "真实值 vs 预测值",
         "caption": "虚线为理想预测线 y = x；点越接近对角线表示误差越小。", "height": "lg"},
        {"id": "pred-imp", "kind": "importance", "title": "特征重要性（标准化）",
         "caption": "线性类模型取标准化系数绝对值，随机森林取不纯度下降。", "height": "sm"},
    ]
    top = importance[0] if importance else {"name": "—", "value": 0}
    gap = abs(ms["r2"] - mt["r2"])
    summary = (f"{label} 在测试集上 R² = {_f(ms['r2'], 3)}，MAE = {_f(ms['mae'])}，"
               f"主要预测因子为 {top['name']}。")
    sections = [
        {"h": "核心发现",
         "p": f"测试集 RMSE = {_f(ms['rmse'])}，MAE = {_f(ms['mae'])}，R² = {_f(ms['r2'], 3)}。"
              f"训练集与测试集 R² 相差 {_f(gap, 3)}，"
              + ("未见明显过拟合。" if gap < 0.08 else "存在一定过拟合迹象，建议简化模型或增加样本。")},
        {"h": "主要预测因子",
         "p": "标准化重要性排序前三位为 "
              + "、".join([f"{i['name']}（{_pct(i['value'])}）" for i in importance[:3]])
              + "。重要性反映模型内的预测贡献，不代表因果影响。"},
        {"h": "注意事项",
         "p": "当前为单次随机划分，指标存在抽样波动；分布漂移或新客群可能显著降低表现。"
              "上线前应进行时间外验证或交叉验证。"},
    ]
    caveat = "预测性能不代表因果关系，模型在分布变化时可能退化。"
    followups = ["改用时间序列划分重新评估", "绘制学习曲线检查样本量", "对比不同模型的测试误差"]
    interpretation = {"summary": summary, "sections": sections, "caveat": caveat,
                      "followups": followups}
    extra = {"importance": importance, "actualPredicted": ap_points}
    method = (f"{label} · 标准化 · {int((1 - test_size) * 100)} / {int(test_size * 100)} 训练测试划分"
              f" · seed = {seed}")
    title = f"{target} 预测模型"
    subtitle = f"使用 {len(features)} 个特征预测 {target}，并在留出集上评估泛化误差。"
    return _envelope("predictive", dict(payload, variables=f"{target} ~ " + " + ".join(features)),
                     title, subtitle, method, metrics, charts, tables, interpretation, extra)


# ---------------------------------------------------------------- 分类

def _classification(df: pd.DataFrame, params: Dict[str, Any], payload: Dict[str, Any]) -> Dict[str, Any]:
    target = params.get("target")
    features = [f for f in (params.get("features") or []) if f and f != target]
    model_name = params.get("model") or "forest"
    test_size = float(params.get("test_size") or 0.2)
    seed = int(params.get("seed") or 42)
    balanced = bool(params.get("class_weight"))
    _require(bool(target), "请选择目标类别变量。")
    _require(bool(features), "请至少选择一个特征变量。")
    y_raw = _text(df, target)
    data = pd.DataFrame({"__y": y_raw})
    num_feats, cat_feats = [], []
    for f in features:
        _require(f in df.columns, f"字段不存在：{f}")
        numeric = pd.to_numeric(df[f], errors="coerce")
        if numeric.notna().sum() >= max(3, int(len(df[f].dropna()) * 0.6)):
            data[f] = numeric
            num_feats.append(f)
        else:
            data[f] = _text(df, f)
            cat_feats.append(f)
    data = data.dropna(subset=["__y"])
    _require(len(data) >= 30, "有效样本不足 30 条，无法训练分类模型。")
    classes = sorted(data["__y"].dropna().unique().tolist())
    _require(2 <= len(classes) <= 10, "目标类别需要 2 到 10 个类别。")

    X = data[features]
    y = data["__y"].astype(str)
    stratify = y if y.value_counts().min() >= 2 else None
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=test_size, random_state=seed, stratify=stratify)

    transformers = []
    if num_feats:
        transformers.append(("num", Pipeline([
            ("imp", SimpleImputer(strategy="median")),
            ("sc", StandardScaler()),
        ]), num_feats))
    if cat_feats:
        transformers.append(("cat", Pipeline([
            ("imp", SimpleImputer(strategy="most_frequent")),
            ("oh", OneHotEncoder(handle_unknown="ignore", sparse_output=False)),
        ]), cat_feats))
    _require(bool(transformers), "没有可用特征。")
    pre = ColumnTransformer(transformers, remainder="drop")

    cw = "balanced" if balanced else None
    if model_name == "logistic":
        clf = LogisticRegression(max_iter=3000, class_weight=cw)
        label = "逻辑回归 · LOGISTIC"
    elif model_name == "tree":
        clf = DecisionTreeClassifier(max_depth=6, random_state=seed, class_weight=cw)
        label = "决策树 · DECISION TREE"
    elif model_name == "knn":
        clf = KNeighborsClassifier(n_neighbors=5)
        label = "K 近邻 · KNN"
    else:
        clf = RandomForestClassifier(n_estimators=200, max_depth=8, random_state=seed,
                                     class_weight=cw, n_jobs=-1)
        label = "随机森林 · RANDOM FOREST"
    pipe = Pipeline([("pre", pre), ("model", clf)])
    pipe.fit(X_train, y_train)
    pred = pipe.predict(X_test)

    labels = sorted(y.unique().tolist())
    n_classes = len(labels)
    cm = confusion_matrix(y_test, pred, labels=labels)
    acc = float(accuracy_score(y_test, pred))
    if n_classes == 2:
        pos_label = labels[1]
        prec = float(precision_score(y_test, pred, pos_label=pos_label, zero_division=0))
        rec = float(recall_score(y_test, pred, pos_label=pos_label, zero_division=0))
        f1 = float(f1_score(y_test, pred, pos_label=pos_label, zero_division=0))
        avg_name = f"正类「{pos_label}」"
    else:
        prec = float(precision_score(y_test, pred, average="weighted", zero_division=0))
        rec = float(recall_score(y_test, pred, average="weighted", zero_division=0))
        f1 = float(f1_score(y_test, pred, average="weighted", zero_division=0))
        avg_name = "加权平均"

    roc_points = None
    auc = None
    if n_classes == 2 and hasattr(pipe.named_steps["model"], "predict_proba"):
        try:
            proba = pipe.predict_proba(X_test)
            pos_index = list(pipe.named_steps["model"].classes_).index(labels[1])
            y_bin = (y_test == labels[1]).astype(int).to_numpy()
            auc = float(roc_auc_score(y_bin, proba[:, pos_index]))
            fpr, tpr, _ = roc_curve(y_bin, proba[:, pos_index])
            step = max(1, len(fpr) // 60)
            roc_points = [[round(float(fpr[i]), 3), round(float(tpr[i]), 3)]
                          for i in range(0, len(fpr), step)]
            if roc_points[-1] != [1.0, 1.0]:
                roc_points.append([1.0, 1.0])
        except Exception:
            roc_points = None
            auc = None

    importance = []
    if hasattr(pipe.named_steps["model"], "feature_importances_"):
        raw = pipe.named_steps["model"].feature_importances_
    elif hasattr(pipe.named_steps["model"], "coef_"):
        coef = pipe.named_steps["model"].coef_
        raw = np.abs(coef).mean(axis=0) if coef.ndim > 1 else np.abs(coef)
    else:
        raw = None
    if raw is not None:
        try:
            names = list(pipe.named_steps["pre"].get_feature_names_out())
        except Exception:
            names = [f"f{i}" for i in range(len(raw))]
        agg: Dict[str, float] = {}
        for nm, w in zip(names, raw):
            if nm.startswith("num__"):
                key = nm[5:]
            elif nm.startswith("cat__"):
                rest = nm[5:]
                key = next((c for c in cat_feats if rest == c or rest.startswith(c + "_")), rest)
            else:
                key = nm
            agg[key] = agg.get(key, 0.0) + abs(float(w))
        total = sum(agg.values()) or 1.0
        importance = sorted([{"name": k, "value": round(v / total, 4)} for k, v in agg.items()],
                            key=lambda x: x["value"], reverse=True)

    report_rows = []
    for i, lb in enumerate(labels):
        tp = cm[i, i]
        support = int(cm[i, :].sum())
        p_i = tp / cm[:, i].sum() if cm[:, i].sum() else 0.0
        r_i = tp / support if support else 0.0
        f_i = 2 * p_i * r_i / (p_i + r_i) if (p_i + r_i) else 0.0
        report_rows.append([lb, _f(p_i, 3), _f(r_i, 3), _f(f_i, 3), str(support)])
    report_rows.append([avg_name, _f(prec, 3), _f(rec, 3), _f(f1, 3), str(len(y_test))])
    tables = [{
        "title": "分类报告",
        "columns": ["类别", "Precision", "Recall", "F1-Score", "Support"],
        "numeric": [1, 2, 3, 4],
        "rows": report_rows,
    }]

    metrics = [
        {"label": "Accuracy", "value": _f(acc, 3), "note": f"测试集 · n = {len(y_test)}", "tone": "blue"},
        {"label": "Precision", "value": _f(prec, 3), "note": avg_name, "tone": ""},
        {"label": "Recall", "value": _f(rec, 3), "note": avg_name, "tone": ""},
        {"label": "F1-Score", "value": _f(f1, 3),
         "note": (f"AUC = {_f(auc, 3)}" if auc is not None else avg_name), "tone": "red"},
    ]
    charts = [{
        "id": "clf-cm", "kind": "confusion", "title": "混淆矩阵（测试集）",
        "caption": "行表示真实类别，列表示预测类别；对角线为正确分类。",
        "height": "lg" if n_classes > 2 else "sm",
    }]
    if roc_points:
        charts.append({"id": "clf-roc", "kind": "roc",
                       "title": f"ROC 曲线 · AUC = {_f(auc, 3)}",
                       "caption": "对角线为随机猜测基线。", "height": "sm"})
    if importance:
        charts.append({"id": "clf-imp", "kind": "importance", "title": "特征重要性",
                       "caption": "基于模型不纯度下降或系数绝对值归一化。", "height": "sm"})

    imbalance = min(y.value_counts(normalize=True)) if len(y) else 0
    summary = (f"模型整体准确率 {_pct(acc)}"
               + (f"，AUC {_f(auc, 3)}" if auc is not None else "")
               + f"；{avg_name} 的 F1 为 {_f(f1, 3)}。")
    sections = [
        {"h": "核心发现",
         "p": f"测试集 Accuracy = {_f(acc, 3)}，Precision = {_f(prec, 3)}，"
              f"Recall = {_f(rec, 3)}，F1 = {_f(f1, 3)}。"
              + (f"特征重要性最高的是 {importance[0]['name']}。" if importance else "")},
        {"h": "类别结构",
         "p": f"目标变量有 {n_classes} 个类别，最小类别占比 {_pct(imbalance)}。"
              + ("存在类别不平衡，Accuracy 可能高估模型价值，应结合 Recall 与 F1 判断。"
                 if imbalance < 0.3 else "类别分布相对均衡。")},
        {"h": "注意事项",
         "p": "当前指标来自单次划分，方差较大；建议使用分层 K 折交叉验证。"
              "特征重要性不代表因果效应，模型概率未做校准前不宜直接作为业务分数。"},
    ]
    caveat = "类别不平衡时 Accuracy 可能高估模型价值，模型输出需业务验证。"
    followups = ["启用 class_weight 平衡后重训", "输出阈值 - Recall 曲线", "做 5 折分层交叉验证"]
    interpretation = {"summary": summary, "sections": sections, "caveat": caveat,
                      "followups": followups}
    extra = {
        "confusion": {
            "labels": labels,
            "matrix": cm.tolist(),
            "note": f"测试集 {len(y_test)} 条；最小类别占比约 {_pct(imbalance)}。",
        },
        "importance": importance,
    }
    if roc_points:
        extra["roc"] = roc_points
    method = f"{label} · {int((1 - test_size) * 100)} / {int(test_size * 100)} 划分 · seed = {seed}"
    title = f"{target} 分类模型"
    subtitle = f"使用 {len(features)} 个特征预测 {target}，评估分类性能与关键因子。"
    return _envelope("classification", dict(payload, variables=f"{target} ~ " + " + ".join(features)),
                     title, subtitle, method, metrics, charts, tables, interpretation, extra)


# ---------------------------------------------------------------- 聚类

def _clustering(df: pd.DataFrame, params: Dict[str, Any], payload: Dict[str, Any]) -> Dict[str, Any]:
    features = [f for f in (params.get("features") or []) if f]
    algorithm = params.get("algorithm") or "kmeans"
    k = int(params.get("k") or 4)
    eps = float(params.get("eps") or 0.8)
    min_samples = int(params.get("min_samples") or 5)
    standardize = bool(params.get("standardize", True))
    _require(len(features) >= 2, "聚类至少需要两个数值特征。")
    data = pd.DataFrame({f: _num(df, f) for f in features}).dropna()
    _require(len(data) >= 20, "有效样本不足 20 条，无法进行聚类。")
    _require(2 <= k <= 8, "聚类数 K 需在 2 到 8 之间。")
    X = data[features].to_numpy(float)
    if standardize:
        X = StandardScaler().fit_transform(X)

    iterations = None
    if algorithm == "hierarchical":
        model = AgglomerativeClustering(n_clusters=k, linkage="ward")
        labels = model.fit_predict(X)
        label = "层次聚类（WARD）"
    elif algorithm == "dbscan":
        model = DBSCAN(eps=eps, min_samples=min_samples)
        labels = model.fit_predict(X)
        label = f"DBSCAN（eps = {eps}, min_samples = {min_samples}）"
    else:
        model = KMeans(n_clusters=k, n_init=20, random_state=42)
        labels = model.fit_predict(X)
        iterations = int(getattr(model, "n_iter_", 0) or 0)
        label = "K-Means"

    unique = sorted(set(int(x) for x in labels))
    _require(len(unique) >= 2, "当前参数只形成 1 个簇或全是噪声，请调整 K / eps。")
    sil = None
    if len(unique) <= len(X) - 1:
        try:
            sil = float(silhouette_score(X, labels))
        except Exception:
            sil = None

    pca = PCA(n_components=2, random_state=42)
    coords = pca.fit_transform(X)
    clusters = []
    points = []
    for ci, lab in enumerate(unique):
        mask = labels == lab
        n = int(mask.sum())
        name = "噪声点" if lab == -1 else f"簇 {ci + 1}"
        clusters.append({"name": name, "n": n, "color": COLORS[ci % len(COLORS)]})
        idx = np.where(mask)[0]
        take = idx[:200]
        for i in take:
            points.append({
                "value": [round(float(coords[i, 0]), 2), round(float(coords[i, 1]), 2)],
                "cluster": ci,
                "name": name,
            })

    table_rows = []
    for ci, lab in enumerate(unique):
        mask = labels == lab
        row = [clusters[ci]["name"], str(int(mask.sum()))]
        for f in features[:6]:
            row.append(_f(float(data.loc[mask, f].mean()), 2))
        table_rows.append(row)
    columns = ["簇 / 分组", "样本数"] + [f"{f} 均值" for f in features[:6]]
    tables = [{"title": "各簇特征均值", "columns": columns,
               "numeric": list(range(1, len(columns))), "rows": table_rows}]

    metrics = [
        {"label": "聚类数 K", "value": str(len(unique)), "note": label, "tone": ""},
        {"label": "轮廓系数", "value": ("—" if sil is None else _f(sil, 3)),
         "note": ("—" if sil is None else ("结构清晰" if sil >= 0.5 else "中等区分度" if sil >= 0.25 else "区分度较弱")),
         "tone": "blue"},
        {"label": "样本量", "value": f"{len(data):,}", "note": "无缺失特征行", "tone": ""},
        {"label": "迭代次数", "value": (str(iterations) if iterations is not None else "—"),
         "note": ("已收敛" if iterations is not None else "不适用"), "tone": ""},
    ]
    charts = [
        {"id": "clu-scatter", "kind": "cluster", "title": "聚类分布（PCA 二维投影）",
         "caption": "使用前两个主成分投影；颜色表示簇标签。投影会损失部分结构信息。", "height": "lg"},
        {"id": "clu-bar", "kind": "clusterSize", "title": "各簇样本量",
         "caption": "柱高表示每个簇包含的样本数。", "height": "sm"},
    ]
    largest = max(clusters, key=lambda c: c["n"])
    summary = (f"样本被分为 {len(unique)} 个分组，轮廓系数 {('—' if sil is None else _f(sil, 3))}；"
               f"规模最大的分组为 {largest['name']}（{largest['n']} 条）。")
    sections = [
        {"h": "核心发现",
         "p": f"采用 {label}，在 {len(data):,} 条有效样本上得到 {len(unique)} 个分组。"
              + (f"轮廓系数 {_f(sil, 3)}，" + ("聚类结构具备区分度。" if sil >= 0.25
                                              else "簇之间重叠较多，解释需谨慎。")
                 if sil is not None else "当前参数下无法计算有效轮廓系数。")},
        {"h": "分组画像",
         "p": "各分组规模：" + "、".join([f"{c['name']} {c['n']} 条" for c in clusters])
              + "。各组特征均值见统计表，可据此为分组命名并设计运营策略。"},
        {"h": "注意事项",
         "p": "聚类对特征选择、标准化与距离度量敏感；标签是描述性结果，不提供统计显著性，"
              "需要结合业务含义验证后再用于分群运营。"},
    ]
    caveat = "聚类结果依赖参数与特征选择，二维投影不代表真实高维距离。"
    followups = ["输出肘部法与轮廓系数曲线", "对比 DBSCAN 聚类结果", "将簇标签作为分类特征"]
    interpretation = {"summary": summary, "sections": sections, "caveat": caveat,
                      "followups": followups}
    extra = {"clusters": clusters, "clusterPoints": points}
    method = (f"{label} · " + ("标准化后训练" if standardize else "原始量纲训练")
              + (f" · k = {k}" if algorithm != "dbscan" else ""))
    title = f"{' + '.join(features[:3])} 聚类分析"
    subtitle = f"基于 {len(features)} 个数值特征发现潜在群体结构。"
    return _envelope("clustering", dict(payload, variables=" + ".join(features)),
                     title, subtitle, method, metrics, charts, tables, interpretation, extra)


# ---------------------------------------------------------------- 分发

RUNNERS = {
    "ttest": _ttest,
    "chi": _chi,
    "explanatory": _explanatory,
    "predictive": _predictive,
    "classification": _classification,
    "clustering": _clustering,
}

# 前端 API 端点名与内部方法键的映射
ENDPOINT_ALIASES = {
    "chi-square": "chi",
    "explanatory-regression": "explanatory",
    "predictive-regression": "predictive",
}


def run_analysis(kind: str, payload: Dict[str, Any]) -> Dict[str, Any]:
    kind = ENDPOINT_ALIASES.get(kind, kind)
    runner = RUNNERS.get(kind)
    if runner is None:
        raise HTTPException(status_code=400, detail=f"未知的分析类型：{kind}")
    df = _frame(payload)
    params = payload.get("params") or {}
    try:
        return runner(df, params, payload)
    except HTTPException:
        raise
    except Exception as exc:  # 兜底：把计算异常转为可读错误
        raise HTTPException(status_code=400, detail=f"分析计算失败：{exc}")
