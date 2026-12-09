# -*- coding: utf-8 -*-
"""数据清洗服务：与前端清洗工作台一一对应的后端实现。

所有接口接收当前数据版本（列定义 + 行数据），返回处理后的完整数据版本，
前端拿到后写入工作区并生成新的清洗版本记录。
"""

from __future__ import annotations

import json
from typing import Any, Dict, List, Tuple

import numpy as np
import pandas as pd
from fastapi import HTTPException

from analysis import _frame


def _types_map(payload: Dict[str, Any]) -> Dict[str, str]:
    return {c["name"]: c.get("type", "text") for c in payload.get("columns") or []}


def _dump(df: pd.DataFrame, types: Dict[str, str]) -> Dict[str, Any]:
    out = df.copy()
    for name in out.columns:
        if pd.api.types.is_datetime64_any_dtype(out[name]):
            out[name] = out[name].dt.strftime("%Y-%m-%d")
        elif pd.api.types.is_numeric_dtype(out[name]):
            out[name] = out[name].astype(float)
        else:
            out[name] = out[name].astype("string")
    safe = out.astype(object).where(pd.notna(out), None)
    rows = json.loads(safe.to_json(orient="records", force_ascii=False))
    columns = []
    for name in out.columns:
        t = types.get(name)
        if t is None:
            if pd.api.types.is_numeric_dtype(out[name]):
                t = "number"
            elif pd.api.types.is_datetime64_any_dtype(out[name]):
                t = "date"
            else:
                t = "text"
        columns.append({"name": str(name), "type": t})
    return {"columns": columns, "rows": rows}


def _clean_types(types: Dict[str, str], df: pd.DataFrame) -> Dict[str, str]:
    return {str(c): types.get(str(c)) or ("number" if pd.api.types.is_numeric_dtype(df[c]) else "text")
            for c in df.columns}


def _numeric(df: pd.DataFrame, field: str) -> pd.Series:
    if field not in df.columns:
        raise HTTPException(400, f"字段不存在：{field}")
    s = pd.to_numeric(df[field], errors="coerce")
    return s.astype(float)


# ---------------------------------------------------------------- 缺失值

def _missing(df: pd.DataFrame, types: Dict[str, str], payload: Dict[str, Any]) -> Dict[str, Any]:
    field = payload.get("field")
    strategy = payload.get("strategy") or "mean"
    if not field or field not in df.columns:
        raise HTTPException(400, "请选择需要处理的字段。")
    before = len(df)
    missing_count = int(df[field].isna().sum())
    if missing_count == 0:
        raise HTTPException(400, "该字段当前没有缺失值。")

    if strategy == "drop-rows":
        df = df.dropna(subset=[field])
    elif strategy == "drop-column":
        df = df.drop(columns=[field])
        types.pop(field, None)
    else:
        if strategy in ("mean", "median"):
            s = _numeric(df, field)
            if s.notna().sum() == 0:
                raise HTTPException(400, "均值 / 中位数填充仅适用于数值字段。")
            fill = s.mean() if strategy == "mean" else s.median()
            fill = round(float(fill), 2)
        elif strategy == "mode":
            counts = df[field].dropna().astype(str).value_counts()
            if counts.empty:
                raise HTTPException(400, "该字段没有可用于计算众数的有效值。")
            fill = counts.index[0]
            if pd.api.types.is_numeric_dtype(df[field]):
                try:
                    fill = float(fill)
                except ValueError:
                    pass
        else:
            raw = str(payload.get("value") or "")
            if not raw.strip():
                raise HTTPException(400, "请输入自定义填充值。")
            if pd.api.types.is_numeric_dtype(df[field]):
                try:
                    fill = float(raw)
                except ValueError:
                    raise HTTPException(400, "该字段为数值类型，自定义填充值必须是数字。")
            else:
                fill = raw
        df = df.copy()
        df[field] = df[field].fillna(fill)

    stats = {"removed": before - len(df), "affected": missing_count}
    return {"df": df, "types": types, "stats": stats}


# ---------------------------------------------------------------- 重复值

def _duplicates(df: pd.DataFrame, types: Dict[str, str], payload: Dict[str, Any]) -> Dict[str, Any]:
    fields = [f for f in (payload.get("fields") or []) if f in df.columns]
    subset = fields or None
    before = len(df)
    df = df.drop_duplicates(subset=subset, keep="first")
    return {"df": df, "types": types, "stats": {"removed": before - len(df)}}


# ---------------------------------------------------------------- 异常值

def _outliers(df: pd.DataFrame, types: Dict[str, str], payload: Dict[str, Any]) -> Dict[str, Any]:
    action = payload.get("action") or "detect"
    if action == "remove":
        indices = [int(i) for i in (payload.get("indices") or [])]
        before = len(df)
        keep = np.ones(len(df), dtype=bool)
        for i in indices:
            if 0 <= i < len(df):
                keep[i] = False
        df = df.loc[keep].reset_index(drop=True)
        return {"df": df, "types": types, "stats": {"removed": before - len(df)}}

    field = payload.get("field")
    method = payload.get("method") or "iqr"
    threshold = float(payload.get("threshold") or 3)
    if not field or field not in df.columns:
        raise HTTPException(400, "请选择数值字段。")
    s = _numeric(df, field)
    valid = s.dropna()
    if valid.empty:
        raise HTTPException(400, "该字段没有可用于检测的数值。")
    if method == "z":
        mean = float(valid.mean())
        sd = float(valid.std(ddof=0))
        if sd == 0:
            raise HTTPException(400, "该字段方差为 0，无法计算 Z-Score。")
        lower = mean - threshold * sd
        upper = mean + threshold * sd
    else:
        q1 = float(valid.quantile(0.25))
        q3 = float(valid.quantile(0.75))
        iqr = q3 - q1
        lower = q1 - 1.5 * iqr
        upper = q3 + 1.5 * iqr
    mask = (s < lower) | (s > upper)
    indices = [int(i) for i in np.where(mask.to_numpy())[0]]
    return {
        "lower": round(lower, 2),
        "upper": round(upper, 2),
        "count": len(indices),
        "indices": indices,
        "mean": round(float(valid.mean()), 2),
        "sd": round(float(valid.std(ddof=0)), 2),
    }


# ---------------------------------------------------------------- 字段处理

def _columns(df: pd.DataFrame, types: Dict[str, str], payload: Dict[str, Any]) -> Dict[str, Any]:
    action = payload.get("action")
    frm = payload.get("from")
    if not frm or frm not in df.columns:
        raise HTTPException(400, "字段不存在。")
    if action == "drop":
        if len(df.columns) <= 1:
            raise HTTPException(400, "至少需要保留一个字段。")
        df = df.drop(columns=[frm])
        types.pop(frm, None)
        return {"df": df, "types": types, "stats": {}}

    if action == "update":
        to = str(payload.get("to") or frm).strip()
        new_type = payload.get("type") or types.get(frm)
        if not to:
            raise HTTPException(400, "字段名不能为空。")
        if to != frm and to in df.columns:
            raise HTTPException(400, f"已存在同名字段：{to}")
        df = df.copy()
        if to != frm:
            df = df.rename(columns={frm: to})
            types.pop(frm, None)
        if new_type == "number":
            df[to] = pd.to_numeric(df[to], errors="coerce")
        elif new_type == "date":
            df[to] = pd.to_datetime(df[to], errors="coerce")
        else:
            df[to] = df[to].astype("string")
        types[to] = new_type or "text"
        return {"df": df, "types": types, "stats": {}}

    raise HTTPException(400, "未知的字段处理操作。")


# ---------------------------------------------------------------- 分发

def run_cleaning(action: str, payload: Dict[str, Any]) -> Dict[str, Any]:
    df = _frame(payload)
    types = _types_map(payload)
    try:
        if action == "missing":
            out = _missing(df, types, payload)
        elif action == "duplicates":
            out = _duplicates(df, types, payload)
        elif action == "outliers":
            out = _outliers(df, types, payload)
        elif action == "columns":
            out = _columns(df, types, payload)
        else:
            raise HTTPException(400, f"未知的清洗操作：{action}")
        if "df" not in out:
            return out
        result = _dump(out["df"], _clean_types(out["types"], out["df"]))
        result["stats"] = out["stats"]
        return result
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(400, f"清洗计算失败：{exc}")
