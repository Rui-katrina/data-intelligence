"""Minimal AI proxy for DATA / INTELLIGENCE.

The browser never sees the model API key. This service accepts a compact
dataset profile plus a question, calls an OpenAI-compatible chat model, and
returns the same structured answer shape the frontend already renders.

Run:
    uvicorn app:app --reload --port 8000

Configure via backend/.env (see .env.example).
"""

from __future__ import annotations

import json
import os
import re
import time
from collections import defaultdict, deque
from pathlib import Path
from typing import Any, Deque, Dict, List, Optional

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator

from analysis import run_analysis
from cleaning import run_cleaning

load_dotenv(Path(__file__).with_name(".env"))

LLM_BASE_URL = os.getenv("LLM_BASE_URL", "https://api.deepseek.com/v1").rstrip("/")
LLM_API_KEY = os.getenv("LLM_API_KEY", "").strip()
LLM_MODEL = os.getenv("LLM_MODEL", "deepseek-chat").strip()
LLM_TIMEOUT = float(os.getenv("LLM_TIMEOUT", "60"))
LLM_MAX_TOKENS = int(os.getenv("LLM_MAX_TOKENS", "700"))
LLM_MOCK = os.getenv("LLM_MOCK", "0").strip() == "1"
LLM_JSON_MODE = os.getenv("LLM_JSON_MODE", "1").strip() == "1"
RATE_LIMIT = int(os.getenv("RATE_LIMIT_PER_MINUTE", "20"))

_ORIGINS = os.getenv(
    "ALLOWED_ORIGINS",
    "http://127.0.0.1:5173,http://localhost:5173,https://rui-katrina.github.io",
)
ALLOWED_ORIGINS = [o.strip().rstrip("/") for o in _ORIGINS.split(",") if o.strip()]

app = FastAPI(title="DATA / INTELLIGENCE API", version="1.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_origin_regex=r"https?://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type"],
)


class FieldInfo(BaseModel):
    name: str
    type: str = "unknown"
    missing: int = 0
    missingRate: float = 0.0


class DatasetContext(BaseModel):
    id: Optional[str] = None
    name: str = "当前数据集"
    rows: int = 0
    columns: int = 0
    fields: List[FieldInfo] = Field(default_factory=list)
    sample: List[Dict[str, Any]] = Field(default_factory=list)
    distributions: Dict[str, Any] = Field(default_factory=dict)


class ChatRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    dataset: Optional[DatasetContext] = None

    @field_validator("question")
    @classmethod
    def question_not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("question is empty")
        return value


SYSTEM_PROMPT = """你是 DATA / INTELLIGENCE 的数据分析助手。
规则：
1. 只使用用户提供的数据集结构、字段统计、分布统计和样本行进行回答，不要编造数据。
2. 不要编造 t 值、p 值、回归系数、R²、准确率、混淆矩阵等统计结果。用户要求这些时，说明需要到“分析工作室”运行对应方法，并给出下一步建议。
3. 先直接回答用户提出的问题，再补充必要的背景或建议。不要每个问题都输出“数据集初步诊断”式的固定模板，title 要概括本次问题。
4. 上下文的 distributions 是当前数据版本的字段分布统计（分类字段含取值计数，数值字段含均值/中位数/极值），可以直接用于回答计数、占比、均值等问题，并说明依据是当前数据版本。
5. 回答使用中文，简洁、专业、可执行。
6. 只输出一个 JSON 对象，不要输出 Markdown 代码围栏或额外解释。
JSON 结构：
{
  "title": "一句话标题",
  "intent": "overview|quality|ttest|chi|explanatory|predictive|classification|clustering",
  "meta": ["最多 3 个短标签"],
  "kpis": [{"label": "指标名", "value": "值", "note": "说明"}],
  "blocks": [{"h": "小标题", "p": "段落"}],
  "caveat": "局限或风险提示",
  "followups": ["最多 3 个后续问题"]
}
kpis 最多 4 个，blocks 2-4 个，followups 最多 3 个。没有可靠数字时 value 使用“—”。"""

_RATE: Dict[str, Deque[float]] = defaultdict(deque)


def check_rate(ip: str) -> None:
    if RATE_LIMIT <= 0:
        return
    now = time.time()
    bucket = _RATE[ip]
    while bucket and now - bucket[0] > 60:
        bucket.popleft()
    if len(bucket) >= RATE_LIMIT:
        raise HTTPException(status_code=429, detail="请求过于频繁，请稍后再试。")
    bucket.append(now)


def compact_dataset(dataset: Optional[DatasetContext]) -> Dict[str, Any]:
    if not dataset:
        return {"name": "未选择数据集", "rows": 0, "columns": 0, "fields": [], "sample": []}
    fields = [f.model_dump() for f in dataset.fields[:60]]
    sample: List[Dict[str, str]] = []
    for row in dataset.sample[:5]:
        sample.append(
            {
                str(key)[:40]: (str(value)[:120] if value is not None else None)
                for key, value in list(row.items())[:30]
            }
        )
    return {
        "name": dataset.name[:120],
        "rows": dataset.rows,
        "columns": dataset.columns,
        "fields": fields,
        "sample": sample,
        "distributions": dict(list((dataset.distributions or {}).items())[:24]),
    }


def mock_answer() -> Dict[str, Any]:
    return {
        "title": "AI 代理连接成功（MOCK）",
        "intent": "overview",
        "meta": ["LLM_MOCK=1", "未调用真实模型"],
        "kpis": [
            {"label": "代理状态", "value": "OK", "note": "浏览器已请求 FastAPI"},
            {"label": "模型调用", "value": "OFF", "note": "当前为 mock"},
        ],
        "blocks": [
            {
                "h": "连接状态",
                "p": "浏览器已通过 CORS 成功请求 /api/ai/chat，代理返回了结构化 JSON。页面渲染、错误处理和标签逻辑均可用。",
            },
            {
                "h": "切换真实模型",
                "p": "在 backend/.env 中填入 LLM_API_KEY，把 LLM_MOCK 改为 0，然后重启后端。模型输出会被规范化为当前前端使用的结构。",
            },
        ],
        "caveat": "当前是本地 mock 响应，不代表真实模型输出。",
        "followups": ["帮我分析这份数据", "哪些字段缺失最严重？"],
    }


def strip_code_fences(text: str) -> str:
    text = text.strip()
    text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.IGNORECASE)
    text = re.sub(r"\s*```$", "", text)
    return text.strip()


def normalize_answer(raw: str, source: str) -> Dict[str, Any]:
    try:
        parsed = json.loads(strip_code_fences(raw))
        if not isinstance(parsed, dict):
            raise ValueError
    except Exception:
        parsed = {
            "title": "AI 解读",
            "blocks": [{"h": "回答", "p": raw.strip()[:4000]}],
        }

    title = str(parsed.get("title") or "AI 解读")[:80]
    intent = str(parsed.get("intent") or "overview")
    meta = parsed.get("meta") if isinstance(parsed.get("meta"), list) else []
    kpis = parsed.get("kpis") if isinstance(parsed.get("kpis"), list) else []
    blocks = parsed.get("blocks") if isinstance(parsed.get("blocks"), list) else []
    followups = parsed.get("followups") if isinstance(parsed.get("followups"), list) else []

    clean_kpis = []
    for item in kpis[:4]:
        if isinstance(item, dict):
            clean_kpis.append(
                {
                    "label": str(item.get("label", ""))[:30],
                    "value": str(item.get("value", "—"))[:40],
                    "note": str(item.get("note", ""))[:40],
                }
            )

    clean_blocks = []
    for item in blocks[:4]:
        if isinstance(item, dict):
            clean_blocks.append(
                {
                    "h": str(item.get("h", ""))[:40],
                    "p": str(item.get("p", ""))[:2000],
                }
            )
    if not clean_blocks:
        clean_blocks = [{"h": "回答", "p": raw.strip()[:2000]}]

    result = {
        "title": title,
        "intent": intent,
        "meta": [str(x)[:40] for x in meta][:3],
        "kpis": clean_kpis,
        "blocks": clean_blocks,
        "caveat": str(parsed.get("caveat", ""))[:500],
        "followups": [str(x)[:80] for x in followups][:3],
        "source": source,
        "demo": source != "ai",
    }
    result["meta"].append(LLM_MODEL if source == "ai" else "MOCK")
    return result


async def call_llm(messages: List[Dict[str, str]]) -> str:
    if LLM_MOCK:
        return json.dumps(mock_answer(), ensure_ascii=False)

    if not LLM_API_KEY:
        raise HTTPException(
            status_code=503,
            detail="服务端未配置 LLM_API_KEY。请在 backend/.env 中填写后重启。",
        )

    payload: Dict[str, Any] = {
        "model": LLM_MODEL,
        "messages": messages,
        "temperature": 0.2,
        "max_tokens": LLM_MAX_TOKENS,
    }
    if LLM_JSON_MODE:
        payload["response_format"] = {"type": "json_object"}

    headers = {
        "Authorization": f"Bearer {LLM_API_KEY}",
        "Content-Type": "application/json",
    }
    url = f"{LLM_BASE_URL}/chat/completions"

    async with httpx.AsyncClient(timeout=LLM_TIMEOUT) as client:
        response = await client.post(url, headers=headers, json=payload)
        if response.status_code == 400 and LLM_JSON_MODE:
            # Some OpenAI-compatible providers reject response_format.
            payload.pop("response_format", None)
            response = await client.post(url, headers=headers, json=payload)

        if response.status_code >= 400:
            raise HTTPException(
                status_code=502,
                detail=f"模型接口返回 {response.status_code}，请检查模型配置。",
            )

        try:
            data = response.json()
            return data["choices"][0]["message"]["content"]
        except (KeyError, IndexError, TypeError, ValueError):
            raise HTTPException(status_code=502, detail="模型返回格式异常。")


@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException):
    return JSONResponse(
        status_code=exc.status_code,
        content={"success": False, "message": str(exc.detail)},
    )


@app.get("/api/health")
async def health():
    return {
        "success": True,
        "data": {
            "ok": True,
            "model": LLM_MODEL,
            "mock": LLM_MOCK,
            "configured": bool(LLM_API_KEY),
        },
    }


@app.post("/api/ai/chat")
async def ai_chat(req: ChatRequest, request: Request):
    check_rate(request.client.host if request.client else "unknown")
    context = compact_dataset(req.dataset)
    messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {
            "role": "user",
            "content": "数据集上下文：\n"
            + json.dumps(context, ensure_ascii=False)
            + "\n\n用户问题："
            + req.question,
        },
    ]
    raw = await call_llm(messages)
    answer = normalize_answer(raw, "mock" if LLM_MOCK else "ai")
    return {"success": True, "message": "分析完成", "data": answer}


# ---------------------------------------------------------------- 统计分析
# 前端在 live 模式下把当前数据版本（列定义 + 行）随请求发送，
# 后端不持久化数据，只做真实统计计算并返回与结果面板同构的 JSON。

class ColumnSpec(BaseModel):
    name: str
    type: str = "text"


class AnalysisRequest(BaseModel):
    datasetId: Optional[str] = None
    datasetName: str = "dataset"
    variables: str = ""
    columns: List[ColumnSpec] = Field(default_factory=list)
    rows: List[Dict[str, Any]] = Field(default_factory=list)
    params: Dict[str, Any] = Field(default_factory=dict)


@app.post("/api/analysis/{kind}")
async def analysis(kind: str, req: AnalysisRequest):
    result = run_analysis(kind, req.model_dump())
    return {"success": True, "message": "分析完成", "data": result}


@app.post("/api/cleaning/{action}")
async def cleaning(action: str, req: Dict[str, Any]):
    result = run_cleaning(action, req)
    return {"success": True, "message": "清洗完成", "data": result}
