# Blog 写作与发布指南

Blog 地址：https://yichen-long.github.io/blog/（中文入口：https://yichen-long.github.io/zh/blog/）

博客页面在学术主页的纸感与学院蓝（`#416e91`）基础上，配有独立长文排版样式（`public/assets/blog.css`）和轻量交互脚本（`public/assets/blog.js`）：

- **阅读版式**：正文自动收束至 `700px` 最佳行宽，自动估算阅读时长，页顶附纯 CSS 滚动阅读进度线；正文有 2 个及以上 `## / ###` 小节时，桌面端自动在右侧生成吸顶目录（移动端自动收拢为可折叠目录）。
- **数据表与代码块**：Markdown 表格自动渲染为学术三线表（等宽对齐数字 `tabular-nums`，窄屏可键盘横向滚动）；代码块自动带语言标识与无障碍一键复制按钮。
- **防爬虫文末交流卡**：默认在文末生成防爬虫邮箱卡片（HTML 源码不含明文 `@`，读者点击一键复制）。

## 最简单的写作流程

1. 复制 `content/posts/_template.md`。
2. 改为简短英文文件名（例如 `architecture-to-silicon.md`），仍放在 `content/posts/`。
3. 填写顶部元数据与正文。
4. 写好后将 `draft: true` 改为 `draft: false`，先本地预览并跑校验再决定是否提交推送。

> 注意：仓库为公开仓库，`draft: true` 仅控制不生成网页，提交到 Git 的源文件仍公开；未定稿建议先留在本地，定稿后再提交。

## 顶部元数据字段

```yaml
---
title: "文章标题"
date: "2026-12-15"
summary: "文章列表和页首导语展示的一两句简介。"
tags: ["EDA", "3D IC"]
draft: true
lang: "zh-Hans"
pair: "english-version-slug"
scripts: ["assets/blog/widgets/my-demo.js"]
contact: true
---
```

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `title` | 是 | 文章标题，英文双引号包围 |
| `date` | 是 | 发布日期，`YYYY-MM-DD` |
| `draft` | 是 | `true` 不发布，`false` 发布 |
| `summary` | 建议 | 列表摘要与页首导语 |
| `tags` | 可选 | JSON 字符串数组，如 `["EDA", "SRAM"]` |
| `lang` | 可选 | 中文填 `zh-Hans`，英文填 `en`（默认 `zh-Hans`） |
| `pair` | 可选 | 对应另一语言版本的文章文件名（不含 `.md`），填后文章页右上角 `EN / 中文` 直接互切译文 |
| `scripts` | 可选 | 本地交互脚本数组，仅允许 `assets/blog/*.js` 相对路径 |
| `contact` | 可选 | 是否显示文末防爬虫邮箱交流卡（默认 `true`） |

## 扩展排版组件（纯 Markdown 写法，无需写原始 HTML）

### 1. 语义提示框（Callout）

在引用块首行写入 `[!NOTE]`、`[!TIP]`、`[!QUESTION]`、`[!IMPORTANT]` 或 `[!WARNING]`（同行可加自定义标题）：

```markdown
> [!QUESTION] 核心问题
> 在架构还改得动的时候，哪些底层细节足以让我们改选另一个方案？
```

### 2. 实验 / 方法步骤卡（`:::steps`）

```markdown
:::steps
1. **先把答案藏起来。** 跑完所有候选方案的物理与热评估，筛选时只开放早期信息。
2. **给不同方法同样的预算。** 对比不同早期代理指标的筛选结果。
:::
```

### 3. 可折叠补充说明（`:::details`）

```markdown
:::details 展开查看仿真参数与灵敏度分析
这里可以放较长的参数表、推导或补充说明，不打断正文主线。
:::
```

### 4. 交互式组件槽位（`:::widget`）

保持 `markdown-it` 的 `html: false` 安全策略，交互图通过白名单槽位 + `public/assets/blog/widgets/*.js` 挂载，槽位内的 Markdown 自动作为无 JS 静态降级内容：

```markdown
:::widget stack-3d-thermal | 图 1：3D 堆叠顺序与核心散热路径 | 点击按钮切换堆叠方式，对比计算核心到散热顶盖的热阻路径。
此处可放静态说明文字或静态 SVG 图，关闭脚本时仍可正常阅读。
:::
```

在脚本中通过 `window.BlogWidgets.register('sram-redundancy', el => { ... })` 接管 `.widget-stage` 即可，配套按钮样式（`.widget-btn`、`.widget-controls`、`.widget-metrics`）已在 `blog.css` 中预置。

### 5. 独立配图

图片放 `public/assets/blog/`，单独成段的 `![图注说明](../assets/blog/fig.svg)` 会自动包裹为带边框与图注的 `<figure class="blog-figure">` 并开启懒加载。

## 本地预览与发布前检查

```powershell
npm run preview
```

打开 `http://127.0.0.1:4173/blog/`（中文入口 `http://127.0.0.1:4173/zh/blog/`）。发布前运行静态自检：

```powershell
npm run check
```
