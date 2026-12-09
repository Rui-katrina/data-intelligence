# DATA / INTELLIGENCE

**FROM DATA TO INTELLIGENCE.**  
一个 Swiss Editorial 风格的智能数据分析平台前端原型：数据导入 → 清洗 → 六项分析 → 可视化结果 → AI 解读 → 报告导出。

**Live Demo:** https://rui-katrina.github.io/data-intelligence/

[![License: MIT](https://img.shields.io/badge/license-MIT-3547B8.svg)](LICENSE)

> 当前为**纯前端演示版本**。所有模型相关数值均标记为 `DEMO`，不代表真实统计计算结果；描述性统计（行数、缺失、字段类型、完整度）由浏览器对当前数据实时计算。

---

## 1. 启动

无需构建，直接使用任意静态服务器：

```bash
# 在项目根目录
python -m http.server 5173
```

打开：

```
http://127.0.0.1:5173/index.html
```

也可以使用 `npx serve .` 或 VS Code Live Server。建议使用 Chrome / Edge 现代版本。

> 不要直接双击 `file://` 打开：字体、CSV 解析与本地存储建议在 http 环境下运行。

### 在线预览

已通过 GitHub Pages 发布：

**https://rui-katrina.github.io/data-intelligence/**

推送到 `main` 分支后会自动重新构建。

---

## 2. 页面

| 页面 | 文件 | 说明 |
| --- | --- | --- |
| Dashboard | `index.html` | 品牌主视觉、数据概览、最近数据集与任务、六个方法入口 |
| Data Center | `data-center.html` | 拖拽上传、CSV/XLSX 解析、字段识别、预览、质量画像 |
| Cleaning | `cleaning.html` | 缺失 / 重复 / 异常 / 字段处理，版本与清洗日志 |
| Analysis Studio | `analysis.html` | 六项分析的变量选择、参数配置、执行进度与结果预览 |
| AI Intelligence | `ai.html` | 自然语言提问、数据集上下文、报告式回答、报告导出 |
| Results | `results.html` | 指标、图表、系数表、混淆矩阵、聚类结果、AI 解读与导出 |

六项分析通过 `analysis.html?type=` 与 `results.html?task=` 深链：

`ttest` · `chi` · `explanatory` · `predictive` · `classification` · `clustering`

---

## 3. 目录

```
.
├── index.html
├── data-center.html
├── cleaning.html
├── analysis.html
├── ai.html
├── results.html
├── reset.html             # 本地数据重置工具（?reset=1 同样可用）
├── PRD.md                 # 产品需求文档
├── LICENSE
├── backend/               # 最小 FastAPI AI 代理（不参与 GitHub Pages 静态托管）
│   ├── app.py
│   ├── requirements.txt
│   ├── Dockerfile
│   └── .env.example
└── assets/
    ├── css/
    │   ├── fonts.css      # 内嵌 Base64 字体，无需外部字体文件
    │   ├── base.css       # 设计系统：色彩、字体、布局、组件
    │   └── pages.css      # 各页面与模块样式
    ├── vendor/
    │   └── echarts.min.js # 本地 ECharts 5.5.1
    ├── favicon.svg
    └── js/
        ├── data.js        # 演示数据生成、CSV 解析、Store、清洗引擎、画像
        ├── mock-results.js# 六项分析的演示结果结构
        ├── api.js         # API 接入层（mock / live）
        ├── charts.js      # ECharts 主题与图表工厂
        ├── app.js         # 导航、页脚、设置、Toast、动效
        └── page-*.js      # 各页面逻辑
```

---

## 4. 演示数据与真实计算边界

- 内置 4 个确定性生成的演示数据集：零售销售、客户流失、A/B 实验、员工流失。
- 上传的 CSV 通过浏览器真实解析；XLSX / XLS 依赖 CDN 动态加载 SheetJS（无网络时请改用 CSV）。
- 数据清洗是**真实的前端操作**：缺失填充/删除、重复删除、IQR/Z-Score 异常检测、字段重命名/删除/类型转换，结果写入 `sessionStorage`。
- 分析结果与 AI 中涉及统计量、模型指标的内容均为 `mock-results.js` 中的演示数据，并在界面中以 `DEMO` 标签明确标识。
- AI 回答中的字段结构、行数、缺失率等描述性信息由 `data.js` 实时计算。

---

## 5. FastAPI 接口预留

切换位置：`assets/js/api.js`

```js
const API_CONFIG = {
  mode: "mock",                          // 改为 "live"
  baseUrl: "http://127.0.0.1:8000/api",
  timeout: 60000
};
```

也可以在 URL 上临时覆盖：

```
ai.html?api=live&apiBase=http://127.0.0.1:8000/api
```

已预留的端点：

| 方法 | 端点 | 用途 |
| --- | --- | --- |
| GET | `/api/datasets` | 数据集列表 |
| POST | `/api/datasets/upload` | 上传与解析文件 |
| GET | `/api/datasets/{id}/preview` | 分页预览 |
| POST | `/api/cleaning/*` | 缺失 / 重复 / 异常 / 字段处理 |
| POST | `/api/analysis/ttest` | T 检验 |
| POST | `/api/analysis/chi-square` | 卡方检验 |
| POST | `/api/analysis/explanatory-regression` | 解释性回归 |
| POST | `/api/analysis/predictive-regression` | 预测性回归 |
| POST | `/api/analysis/classification` | 分类模型 |
| POST | `/api/analysis/clustering` | 聚类分析 |
| POST | `/api/ai/chat` | 自然语言分析 |
| POST | `/api/ai/interpret` | 结果解读 |
| POST | `/api/ai/report` | 报告生成 |
| GET | `/api/tasks` | 任务列表 |
| GET | `/api/results/{id}` | 结果详情 |

统一响应格式：

```json
{
  "success": true,
  "message": "分析完成",
  "data": {}
}
```

分析结果建议保持前端当前结构：

```json
{
  "type": "ttest",
  "title": "渠道 × 客单价差异检验",
  "method": "Welch 独立样本 t 检验",
  "variables": "revenue ~ channel",
  "metrics": [{ "label": "t 统计量", "value": "4.82", "note": "", "tone": "blue" }],
  "tables": [{ "title": "描述统计", "columns": [], "rows": [], "numeric": [1, 2] }],
  "charts": [{ "id": "ttest-box", "kind": "boxplot", "title": "", "caption": "", "height": "lg" }],
  "interpretation": {
    "summary": "",
    "sections": [{ "h": "", "p": "" }],
    "caveat": "",
    "followups": []
  }
}
```

前端图表类型见 `assets/js/charts.js` 的 `kinds`：`boxplot`、`chiHeatmap`、`residual`、`residualHist`、`actualPredicted`、`importance`、`confusion`、`roc`、`cluster`、`clusterSize`、`histogram`。

---

## 6. 真实 AI 代理（backend/）

`backend/` 提供一个最小 FastAPI 代理，模型密钥只保存在服务端。当前实现：

- `POST /api/ai/chat`：接收问题与数据集上下文，调用 OpenAI 兼容模型，返回前端现有的结构化答案
- `GET /api/health`：检查服务状态与密钥是否配置
- CORS 白名单、每分钟请求限制、问题长度限制
- 默认适配 DeepSeek，也兼容其他 OpenAI 兼容接口

### 本地启动

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
# 编辑 .env：填入 LLM_API_KEY，并把 LLM_MOCK 改为 0
uvicorn app:app --reload --port 8000
```

先用 mock 验证连通性时，保持 `LLM_MOCK=1`，不需要密钥。

### 本地开源模型（Ollama）

已用 Qwen2.5 1.5B 验证通过。安装 Ollama 后拉取模型：

```bash
ollama pull qwen2.5:1.5b
```

`backend/.env`：

```env
LLM_BASE_URL=http://127.0.0.1:11434/v1
LLM_MODEL=qwen2.5:1.5b
LLM_API_KEY=ollama
LLM_MOCK=0
LLM_JSON_MODE=0
LLM_TIMEOUT=180
LLM_MAX_TOKENS=700
```

1.5B 适合 16GB 内存、无独立显卡的机器，首次加载会慢一些；需要更高质量可换 `qwen2.5:3b` 或 `qwen2.5:7b`，但 CPU 推理会更慢。

### 前端切换

临时验证：

```
ai.html?api=live&apiBase=http://127.0.0.1:8000/api
```

正式部署时把 `assets/js/api.js` 中的 `mode` 改为 `live`，`baseUrl` 改为你的后端地址，再重新推送。

### 部署

后端不能运行在 GitHub Pages 上。可部署到 Render / Railway / Fly.io / 云服务器，并配置相同的环境变量；把实际域名加入 `ALLOWED_ORIGINS`。

### 安全边界

- `LLM_API_KEY` 只放后端 `.env` 或平台环境变量，绝不能写进前端
- 使用本地 Ollama 时，数据不会发送到云端模型提供方，但会经过本机 FastAPI 代理
- LIVE 模式会把问题、字段结构和最近 5 行样本发送给后端与模型提供方
- 公开代理建议再加登录鉴权或网关限流；当前仅提供基础内存限流

---

## 7. 设计规范

- 背景 `#F4F1E9` · 主文字 `#171717` · 次级文字 `#77736C`
- 主强调 `#3547B8` · 辅助强调 `#E94B35` · 边框 `#D8D4CA` · 内容面 `#FAF9F5`
- 字体以 Base64 内嵌于 `fonts.css`，ECharts 本地托管，不依赖运行时 CDN。
- 响应式断点：1180 / 1100 / 1020 / 900 / 720 / 640 px；支持桌面、平板与手机。

---

## 8. 技术栈

- HTML5 / CSS3 / 原生 JavaScript（ES2017+）
- ECharts 5.5.1（本地）
- SheetJS（仅 XLSX/XLS 解析时按需从 CDN 加载）
- FastAPI + httpx（可选 AI 代理）
- 前端无构建步骤，可直接部署到 GitHub Pages；后端单独部署

---

## 9. 许可证

[MIT](LICENSE) © 2026 Rui-katrina
