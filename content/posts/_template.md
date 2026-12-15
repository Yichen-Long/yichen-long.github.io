---
title: "填写文章标题"
date: "2026-12-15"
summary: "用一两句话概括核心问题与结论，会显示在文章列表和页首导语区。"
tags: ["EDA", "3D IC"]
draft: true
lang: "zh-Hans"
# pair: "english-slug"
# scripts: ["assets/blog/widgets/example.js"]
# contact: true
---

## 这篇文章讨论什么

在这里写正文。复制本文件，改成英文文件名（例如 `architecture-to-silicon.md`）后开始写作。桌面端正文会自动收束在最舒适的 700px 行宽，并在右侧生成吸顶目录（正文包含 2 个及以上小节时自动开启）。

> [!QUESTION] 核心问题
> 可以在引用块首行写 `[!NOTE]`、`[!TIP]`、`[!QUESTION]`、`[!IMPORTANT]` 或 `[!WARNING]`，自动渲染为对应配色的学术提示框。

## 方法与实验流程

:::steps
1. **第一步标题。** 用编号列表放在 `:::steps` 容器里，会自动渲染为带 `01 / 02 / 03` 编号徽章的实验步骤卡片。
2. **第二步标题。** 适合写实验设定、方法流程或设计取舍要点。
:::

| 方案 | 指标 A | 指标 B |
| --- | ---: | ---: |
| 基准方案 | 5.81 | 63.3 |
| 改进方案 | 4.95 | 89.3 |

:::details 展开查看补充推导或实验参数
这里的内容会编译为原生 `<details>` 折叠块，不打断主线阅读，同时支持浏览器页内搜索。
:::

```python
print("A research note with one-click copy button")
```

## 参考资料

使用 Markdown 链接填写真实资料来源。完成后将 `draft` 改为 `false` 并运行 `npm run check` 校验；以 `_` 开头的文件始终作为模板忽略。
