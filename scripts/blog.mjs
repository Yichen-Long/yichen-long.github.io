import MarkdownIt from 'markdown-it';
import { readdir, readFile, writeFile, mkdir, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';

const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));

const CALLOUT_LABELS = {
  zh: { NOTE: '说明', TIP: '提示', IMPORTANT: '重要', WARNING: '注意', QUESTION: '核心问题' },
  en: { NOTE: 'Note', TIP: 'Tip', IMPORTANT: 'Important', WARNING: 'Warning', QUESTION: 'Key Question' }
};

const ALLOWED_META = new Set(['title', 'date', 'summary', 'tags', 'draft', 'lang', 'pair', 'scripts', 'contact']);

function parsePost(source, filename) {
  const match = source.replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) throw new Error(`${filename}: start with a metadata block between --- lines.`);
  const meta = {};
  for (const line of match[1].split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const entry = line.match(/^([a-z]+):\s*(.+)$/);
    if (!entry) throw new Error(`${filename}: invalid metadata line: ${line}`);
    const [, key, raw] = entry;
    if (!ALLOWED_META.has(key) || key in meta) throw new Error(`${filename}: unknown or duplicate field ${key}.`);
    try { meta[key] = /^(?:"|\[|true$|false$)/.test(raw) ? JSON.parse(raw) : raw; }
    catch { throw new Error(`${filename}: invalid value for ${key}. Use double quotes around text.`); }
  }
  if (typeof meta.title !== 'string' || !meta.title.trim()) throw new Error(`${filename}: title is required.`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(meta.date ?? '') || new Date(`${meta.date}T00:00:00Z`).toISOString().slice(0, 10) !== meta.date) {
    throw new Error(`${filename}: date must be a real YYYY-MM-DD date.`);
  }
  if (typeof meta.draft !== 'boolean') throw new Error(`${filename}: explicitly set draft: true or draft: false.`);
  if (meta.summary !== undefined && typeof meta.summary !== 'string') throw new Error(`${filename}: summary must be text.`);
  if (meta.tags !== undefined && (!Array.isArray(meta.tags) || meta.tags.some(tag => typeof tag !== 'string'))) {
    throw new Error(`${filename}: tags must be a JSON string array.`);
  }
  if (meta.pair !== undefined && (typeof meta.pair !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(meta.pair))) {
    throw new Error(`${filename}: pair must be a valid post slug.`);
  }
  if (meta.scripts !== undefined) {
    if (!Array.isArray(meta.scripts) || meta.scripts.some(s => typeof s !== 'string' || !/^assets\/blog\/[a-z0-9_./-]+\.js$/i.test(s) || s.includes('..'))) {
      throw new Error(`${filename}: scripts must be local assets/blog/*.js paths.`);
    }
  }
  if (meta.contact !== undefined && typeof meta.contact !== 'boolean') {
    throw new Error(`${filename}: contact must be true or false.`);
  }
  if (!['en', 'zh-Hans', 'zh-CN'].includes(meta.lang ?? 'zh-Hans')) {
    throw new Error(`${filename}: use en or zh-Hans for lang.`);
  }
  const slug = filename.replace(/\.md$/, '');
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) {
    throw new Error(`${filename}: use an English filename with letters, numbers, and hyphens.`);
  }
  if (!meta.draft && !match[2].trim()) throw new Error(`${filename}: published posts need body text.`);
  return {
    ...meta,
    slug,
    body: match[2],
    tags: meta.tags ?? [],
    scripts: meta.scripts ?? [],
    contact: meta.contact ?? true,
    lang: meta.lang ?? 'zh-Hans'
  };
}

function estimateReadingMinutes(markdownText) {
  const plain = markdownText
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/:::[a-z-]+[^\n]*\n?/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[#>*_`~|-]/g, ' ');
  const cjkCount = (plain.match(/[\u3400-\u9fff\uf900-\ufaff]/g) ?? []).length;
  const latinWords = (plain.replace(/[\u3400-\u9fff\uf900-\ufaff]/g, ' ').match(/[A-Za-z0-9_'-]+/g) ?? []).length;
  return Math.max(1, Math.round(cjkCount / 420 + latinWords / 240));
}

function createMarkdownRenderer(localeKey, ui) {
  const md = new MarkdownIt({ html: false, linkify: true, typographer: false });
  const toc = [];
  let headingSeq = 0;
  let codeSeq = 0;

  // Register safe fenced editorial blocks: :::details, :::steps, :::widget
  md.block.ruler.before('fence', 'editorial_container', (state, startLine, endLine, silent) => {
    const startPos = state.bMarks[startLine] + state.tShift[startLine];
    const maxPos = state.eMarks[startLine];
    const firstLine = state.src.slice(startPos, maxPos);
    const openMatch = firstLine.match(/^:::(details|steps|widget)(?:\s+(.*))?$/);
    if (!openMatch) return false;
    if (silent) return true;

    let nextLine = startLine + 1;
    let foundClose = false;
    while (nextLine < endLine) {
      const pos = state.bMarks[nextLine] + state.tShift[nextLine];
      const max = state.eMarks[nextLine];
      if (state.src.slice(pos, max).trim() === ':::') {
        foundClose = true;
        break;
      }
      nextLine++;
    }
    if (!foundClose) return false;

    const kind = openMatch[1];
    const info = (openMatch[2] ?? '').trim();
    const oldParent = state.parentType;
    const oldLineMax = state.lineMax;
    state.parentType = 'container';
    state.lineMax = nextLine;

    const openToken = state.push(`editorial_${kind}_open`, 'div', 1);
    openToken.info = info;
    openToken.map = [startLine, nextLine];

    state.md.block.tokenize(state, startLine + 1, nextLine);

    const closeToken = state.push(`editorial_${kind}_close`, 'div', -1);
    closeToken.info = info;

    state.parentType = oldParent;
    state.lineMax = oldLineMax;
    state.line = nextLine + 1;
    return true;
  });

  // Transform [!NOTE] / [!TIP] / [!IMPORTANT] / [!WARNING] / [!QUESTION] blockquotes into semantic callouts
  md.core.ruler.after('inline', 'callout_blockquotes', (state) => {
    const tokens = state.tokens;
    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i].type !== 'blockquote_open') continue;
      // Find matching close at same nesting level
      let depth = 0;
      let closeIdx = -1;
      for (let j = i; j < tokens.length; j++) {
        if (tokens[j].type === 'blockquote_open') depth++;
        else if (tokens[j].type === 'blockquote_close') {
          depth--;
          if (depth === 0) { closeIdx = j; break; }
        }
      }
      if (closeIdx < 0) continue;
      const firstInline = tokens[i + 2];
      if (!firstInline || tokens[i + 1]?.type !== 'paragraph_open' || firstInline.type !== 'inline') continue;
      const m = firstInline.content.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|QUESTION)\](?:[ \t]+([^\n]+))?(?:\n([\s\S]*))?$/i);
      if (!m) continue;

      const kind = m[1].toUpperCase();
      const customTitle = (m[2] ?? '').trim();
      const rest = (m[3] ?? '').trim();
      const titleText = customTitle || CALLOUT_LABELS[localeKey][kind] || kind;

      tokens[i].type = 'callout_open';
      tokens[i].tag = 'aside';
      tokens[i].meta = { kind: kind.toLowerCase(), title: titleText };
      tokens[closeIdx].type = 'callout_close';
      tokens[closeIdx].tag = 'aside';

      if (rest) {
        firstInline.content = rest;
        firstInline.children = [];
        state.md.inline.parse(rest, state.md, state.env, firstInline.children);
      } else {
        // Remove empty first paragraph
        tokens.splice(i + 1, 3);
      }
    }
  });

  // Mark ordered lists inside :::steps so they render as step-flow cards
  md.core.ruler.after('callout_blockquotes', 'editorial_step_lists', (state) => {
    const tokens = state.tokens;
    let inSteps = 0;
    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i].type === 'editorial_steps_open') inSteps++;
      else if (tokens[i].type === 'editorial_steps_close') inSteps = Math.max(0, inSteps - 1);
      else if (inSteps > 0 && tokens[i].type === 'ordered_list_open') {
        tokens[i].attrJoin('class', 'step-flow');
        tokens[i].meta = { ...(tokens[i].meta ?? {}), stepFlow: true };
      } else if (inSteps > 0 && tokens[i].type === 'list_item_open') {
        tokens[i].meta = { ...(tokens[i].meta ?? {}), stepItem: true };
      } else if (inSteps > 0 && tokens[i].type === 'list_item_close') {
        tokens[i].meta = { ...(tokens[i].meta ?? {}), stepItem: true };
      }
    }
  });

  // Assign unique IDs to h2/h3 headings and collect TOC entries
  md.core.ruler.after('editorial_step_lists', 'heading_toc', (state) => {
    const tokens = state.tokens;
    let inDetails = 0;
    let inWidget = 0;
    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i].type === 'editorial_details_open') inDetails++;
      else if (tokens[i].type === 'editorial_details_close') inDetails = Math.max(0, inDetails - 1);
      else if (tokens[i].type === 'editorial_widget_open') inWidget++;
      else if (tokens[i].type === 'editorial_widget_close') inWidget = Math.max(0, inWidget - 1);
      if (tokens[i].type !== 'heading_open' || inDetails > 0 || inWidget > 0) continue;
      const level = Number(tokens[i].tag.slice(1));
      if (level !== 2 && level !== 3) continue;
      const inline = tokens[i + 1];
      const text = (inline?.children ?? [])
        .filter(t => ['text', 'code_inline'].includes(t.type))
        .map(t => t.content)
        .join('')
        .trim();
      if (!text) continue;
      headingSeq++;
      const id = `sec-${headingSeq}`;
      tokens[i].attrSet('id', id);
      toc.push({ id, level, text });
    }
  });

  // Renderers
  md.renderer.rules.callout_open = (tokens, idx) => {
    const { kind, title } = tokens[idx].meta;
    return `<aside class="callout callout-${escape(kind)}"><p class="callout-title">${escape(title)}</p>\n`;
  };
  md.renderer.rules.callout_close = () => `</aside>\n`;

  md.renderer.rules.editorial_details_open = (tokens, idx) => {
    const summary = tokens[idx].info || ui.detailsDefault;
    return `<details class="blog-details"><summary>${escape(summary)}</summary><div class="details-body">\n`;
  };
  md.renderer.rules.editorial_details_close = () => `</div></details>\n`;

  md.renderer.rules.editorial_steps_open = () => '';
  md.renderer.rules.editorial_steps_close = () => '';

  const defaultLiOpen = md.renderer.rules.list_item_open || ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));
  const defaultLiClose = md.renderer.rules.list_item_close || ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));
  md.renderer.rules.list_item_open = (tokens, idx, options, env, self) => {
    const out = defaultLiOpen(tokens, idx, options, env, self);
    return tokens[idx].meta?.stepItem ? `${out}<div>` : out;
  };
  md.renderer.rules.list_item_close = (tokens, idx, options, env, self) => {
    const out = defaultLiClose(tokens, idx, options, env, self);
    return tokens[idx].meta?.stepItem ? `</div>${out}` : out;
  };

  md.renderer.rules.editorial_widget_open = (tokens, idx) => {
    const parts = (tokens[idx].info || '').split('|').map(s => s.trim());
    const widgetId = (parts[0] || '').replace(/[^a-z0-9_-]/gi, '') || 'custom';
    const heading = parts.length >= 3 ? parts[1] : (parts[1] || ui.interactiveLabel);
    const caption = parts.length >= 3 ? parts.slice(2).join(' | ').trim() : '';
    tokens[idx].meta = { caption };
    return `<figure class="interactive-widget" data-widget="${escape(widgetId)}"><div class="widget-head"><span class="widget-title">${escape(heading)}</span></div><div class="widget-stage">\n`;
  };
  md.renderer.rules.editorial_widget_close = (tokens, idx) => {
    // Match corresponding open token's caption via scan backward
    let caption = '';
    for (let j = idx - 1; j >= 0; j--) {
      if (tokens[j].type === 'editorial_widget_open') {
        caption = tokens[j].meta?.caption || '';
        break;
      }
    }
    return `</div>${caption ? `<figcaption>${escape(caption)}</figcaption>` : ''}</figure>\n`;
  };

  // Accessible responsive table wrapper
  md.renderer.rules.table_open = () =>
    `<div class="table-wrapper" tabindex="0" role="region" aria-label="${escape(ui.tableRegionLabel)}"><table>\n`;
  md.renderer.rules.table_close = () => `</table></div>\n`;

  // Code blocks with accessible copy button (Invoker Commands + click fallback)
  md.renderer.rules.fence = (tokens, idx) => {
    const token = tokens[idx];
    const lang = (token.info || '').trim().split(/\s+/)[0] || 'text';
    codeSeq++;
    const codeId = `code-${codeSeq}`;
    const copyLabel = ui.copyCodeAria(lang);
    return `<div class="code-block"><div class="code-block-bar"><span class="code-lang">${escape(lang)}</span><span class="copy-wrap"><button type="button" class="copy-button" command="--copy" commandfor="${codeId}" aria-label="${escape(copyLabel)}">${escape(ui.copyLabel)}</button><span class="copy-tip" role="status"></span></span></div><pre tabindex="0"><code id="${codeId}">${escape(token.content)}</code></pre></div>\n`;
  };

  // Wrap standalone images in semantic <figure class="blog-figure">
  const defaultParaOpen = md.renderer.rules.paragraph_open || ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));
  const defaultParaClose = md.renderer.rules.paragraph_close || ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));
  md.renderer.rules.paragraph_open = (tokens, idx, options, env, self) => {
    const inline = tokens[idx + 1];
    if (inline?.type === 'inline' && inline.children?.length === 1 && inline.children[0].type === 'image') {
      tokens[idx].meta = { isFigure: true };
      tokens[idx + 2].meta = { isFigure: true, alt: inline.children[0].content };
      return '<figure class="blog-figure">';
    }
    return defaultParaOpen(tokens, idx, options, env, self);
  };
  md.renderer.rules.paragraph_close = (tokens, idx, options, env, self) => {
    if (tokens[idx].meta?.isFigure) {
      const alt = (tokens[idx].meta.alt ?? '').trim();
      return `${alt ? `<figcaption>${escape(alt)}</figcaption>` : ''}</figure>\n`;
    }
    return defaultParaClose(tokens, idx, options, env, self);
  };

  const defaultImage = md.renderer.rules.image || ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));
  md.renderer.rules.image = (tokens, idx, options, env, self) => {
    tokens[idx].attrSet('loading', 'lazy');
    tokens[idx].attrSet('decoding', 'async');
    return defaultImage(tokens, idx, options, env, self);
  };

  return { md, toc };
}

function langSwitch({ active, enHref, zhHref, ariaLabel }) {
  const enItem = active === 'en'
    ? `<span class="lang-option" lang="en" aria-current="page">EN</span>`
    : `<a class="lang-option" href="${escape(enHref)}" lang="en" hreflang="en">EN</a>`;
  const zhItem = active === 'zh'
    ? `<span class="lang-option" lang="zh-Hans" aria-current="page">中文</span>`
    : `<a class="lang-option" href="${escape(zhHref)}" lang="zh-Hans" hreflang="zh-Hans">中文</a>`;
  return `<nav class="lang-switch" aria-label="${escape(ariaLabel)}">${enItem}<span class="lang-sep" aria-hidden="true">/</span>${zhItem}</nav>`;
}

function page({
  title,
  description,
  canonical,
  alternates = [],
  profile,
  content,
  lang = 'en',
  assetPrefix = '../',
  homeHref = '../',
  blogHref = './',
  isBlogIndex = false,
  ui,
  langSwitchHtml = '',
  showProgress = false,
  extraScripts = []
}) {
  const alternateTags = alternates.map(alt => `  <link rel="alternate" hreflang="${escape(alt.hreflang)}" href="${escape(alt.href)}">`).join('\n');
  const scriptTags = extraScripts
    .map(src => `  <script src="${escape(src)}" defer></script>`)
    .join('\n');
  return `<!doctype html>
<html lang="${escape(lang)}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="${escape(description)}">
  <title>${escape(title)} | ${escape(profile.name)}</title>
  <link rel="canonical" href="${escape(canonical)}">
${alternateTags ? `${alternateTags}\n` : ''}  <link rel="icon" href="${escape(assetPrefix)}assets/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="${escape(assetPrefix)}assets/style.css">
  <link rel="stylesheet" href="${escape(assetPrefix)}assets/blog.css">
${scriptTags ? `${scriptTags}\n` : ''}</head>
<body>
  <a class="skip-link" href="#main">${escape(ui.skipToContent)}</a>
${showProgress ? '  <div class="reading-progress" aria-hidden="true"></div>\n' : ''}  <div class="page blog-page">
    <div class="blog-top">
      <nav class="blog-nav" aria-label="${escape(ui.siteNavLabel)}"><a href="${escape(homeHref)}">← ${escape(profile.name)}</a><a href="${escape(blogHref)}"${isBlogIndex ? ' aria-current="page"' : ''}>${escape(ui.blogLabel)}</a></nav>
      ${langSwitchHtml}
    </div>
    <main id="main">${content}</main>
    <footer><span>© ${escape(profile.updated.slice(0, 4))} ${escape(profile.name)}</span><a href="${escape(homeHref)}">${escape(ui.homepageLabel)}</a></footer>
  </div>
</body>
</html>\n`;
}

const BLOG_UI = {
  en: {
    skipToContent: 'Skip to content',
    siteNavLabel: 'Site',
    langNavLabel: 'Language',
    blogLabel: 'Blog',
    homepageLabel: 'Academic homepage',
    subtitle: 'Research notes, technical essays, and interactive explorations in EDA, 3D-IC, and computer architecture.',
    emptyTitle: 'No posts yet.',
    emptyBody: 'Notes on circuits, design automation, and research will appear here.',
    backToBlog: '← All posts',
    backToTop: 'Back to top ↑',
    tocHeading: 'On this page',
    tocMobileLabel: 'Contents',
    detailsDefault: 'Technical note',
    interactiveLabel: 'Interactive',
    tableRegionLabel: 'Data table',
    copyLabel: 'Copy',
    copyCodeAria: lang => `Copy ${lang} code`,
    readTime: mins => `${mins} min read`,
    endnotePrompt: 'Have thoughts, counterexamples, or related results to share? Feel free to get in touch:',
    copyEmailBtn: 'Copy email',
    emailCopiedText: 'Copied',
    description: name => `Research notes and technical writing by ${name}.`
  },
  zh: {
    skipToContent: '跳至正文',
    siteNavLabel: '站点',
    langNavLabel: '语言切换',
    blogLabel: '博客',
    homepageLabel: '学术主页',
    subtitle: '关于 EDA、3D-IC、存储系统与计算机体系结构的研究笔记与技术随笔。',
    emptyTitle: '暂无文章。',
    emptyBody: '关于电路设计、设计自动化与科研的随笔将陆续发布在这里。',
    backToBlog: '← 全部文章',
    backToTop: '返回顶部 ↑',
    tocHeading: '目录',
    tocMobileLabel: '文章目录',
    detailsDefault: '展开补充说明',
    interactiveLabel: '交互演示',
    tableRegionLabel: '数据表',
    copyLabel: '复制',
    copyCodeAria: lang => `复制 ${lang} 代码`,
    readTime: mins => `约 ${mins} 分钟阅读`,
    endnotePrompt: '如果你有相关的讨论、反例或实践经验，欢迎发邮件交流：',
    copyEmailBtn: '复制邮箱',
    emailCopiedText: '已复制',
    description: name => `${name}的研究笔记与技术随笔。`
  }
};

function renderTocList(toc) {
  return `<ol class="toc-list">${toc
    .map(item => `<li class="${item.level === 3 ? 'toc-sub' : 'toc-h2'}"><a href="#${escape(item.id)}">${escape(item.text)}</a></li>`)
    .join('')}</ol>`;
}

function renderEndnote(email, ui) {
  if (!email || !email.includes('@')) return '';
  const [user, domain] = email.split('@');
  const masked = `${user} [at] ${domain}`;
  return `<section class="post-endnote" aria-label="${escape(ui.copyEmailBtn)}"><p>${escape(ui.endnotePrompt)}</p><div class="contact-actions"><span class="contact-email-mask" data-email-display>${escape(masked)}</span><span class="copy-wrap"><button type="button" class="copy-button" data-email-u="${escape(user)}" data-email-d="${escape(domain)}">${escape(ui.copyEmailBtn)}</button><span class="copy-tip" role="status"></span></span></div></section>`;
}

export function renderPostHtml({
  post,
  profile,
  zhProfile = profile,
  allPostsBySlug = new Map(),
  assetPrefix = '../'
}) {
  const isZh = post.lang !== 'en';
  const localeKey = isZh ? 'zh' : 'en';
  const postUi = BLOG_UI[localeKey];
  const postProfile = isZh ? zhProfile : profile;
  const homeHref = isZh ? '../zh/' : '../';
  const blogHref = isZh ? '../zh/blog/' : './';
  const mins = estimateReadingMinutes(post.body);
  const { md, toc } = createMarkdownRenderer(localeKey, postUi);
  const bodyHtml = md.render(post.body);
  const hasToc = toc.length >= 2;

  const tagsHtml = post.tags.length
    ? `<div class="post-tags">${post.tags.map(tag => `<span>${escape(tag)}</span>`).join('')}</div>`
    : '';
  const tocListHtml = hasToc ? renderTocList(toc) : '';
  const mobileTocHtml = hasToc
    ? `<details class="toc-mobile"><summary>${escape(postUi.tocMobileLabel)}</summary>${tocListHtml}</details>`
    : '';
  const railTocHtml = hasToc
    ? `<aside class="toc-rail" aria-label="${escape(postUi.tocHeading)}"><p class="toc-title">${escape(postUi.tocHeading)}</p>${tocListHtml}</aside>`
    : '';
  const endnoteHtml = post.contact ? renderEndnote(profile.email, postUi) : '';

  const content = `<div class="article-layout${hasToc ? ' has-toc' : ''}" id="top">
  <div class="article-column">
    <article class="blog-article">
      <header class="post-header">
        <div class="post-meta-row"><time datetime="${post.date}">${post.date}</time><span class="post-meta-sep" aria-hidden="true">·</span><span>${escape(postUi.readTime(mins))}</span></div>
        <h1>${escape(post.title)}</h1>
        ${post.summary ? `<p class="post-summary">${escape(post.summary)}</p>` : ''}
        ${tagsHtml}
      </header>
      ${mobileTocHtml}
      <div class="post-body">${bodyHtml}</div>
      ${endnoteHtml}
    </article>
    <p class="back-to-blog"><a href="${escape(blogHref)}">${escape(postUi.backToBlog)}</a><a href="#top">${escape(postUi.backToTop)}</a></p>
  </div>
  ${railTocHtml}
</div>`;

  // Link directly to paired EN/ZH translation if declared via `pair`
  const paired = post.pair ? allPostsBySlug.get(post.pair) : null;
  let enHref = '../';
  let zhHref = '../zh/';
  const alternates = [];
  const selfUrl = new URL(`blog/${post.slug}.html`, profile.siteUrl).href;
  if (paired) {
    const pairHref = `${paired.slug}.html`;
    const pairUrl = new URL(`blog/${paired.slug}.html`, profile.siteUrl).href;
    if (isZh) {
      enHref = pairHref;
      zhHref = `${post.slug}.html`;
      alternates.push({ hreflang: 'en', href: pairUrl }, { hreflang: 'zh-Hans', href: selfUrl });
    } else {
      enHref = `${post.slug}.html`;
      zhHref = pairHref;
      alternates.push({ hreflang: 'en', href: selfUrl }, { hreflang: 'zh-Hans', href: pairUrl });
    }
  }

  const extraScripts = [`${assetPrefix}assets/blog.js`, ...post.scripts.map(s => `${assetPrefix}${s}`)];

  return page({
    title: post.title,
    description: post.summary ?? post.title,
    canonical: selfUrl,
    alternates,
    profile: postProfile,
    content,
    lang: post.lang,
    assetPrefix,
    homeHref,
    blogHref,
    ui: postUi,
    langSwitchHtml: langSwitch({ active: isZh ? 'zh' : 'en', enHref, zhHref, ariaLabel: postUi.langNavLabel }),
    showProgress: true,
    extraScripts
  });
}

export async function buildBlog({ root, outputPath, profile, zhProfile = profile, postsPath = resolve(root, 'content/posts') }) {
  const files = (await readdir(postsPath)).filter(filename => filename.endsWith('.md') && !filename.startsWith('_'));
  const posts = [];
  for (const filename of files) {
    const post = parsePost(await readFile(resolve(postsPath, filename), 'utf8'), filename);
    if (!post.draft) posts.push(post);
  }
  posts.sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
  const postsBySlug = new Map(posts.map(p => [p.slug, p]));

  const blogPath = resolve(outputPath, 'blog');
  const zhBlogPath = resolve(outputPath, 'zh/blog');
  await mkdir(blogPath, { recursive: true });
  await mkdir(zhBlogPath, { recursive: true });

  const desiredFiles = new Set(['index.html', ...posts.map(post => `${post.slug}.html`)]);
  for (const item of await readdir(blogPath, { withFileTypes: true })) {
    if (item.isFile() && /^[a-z0-9-]+\.html$/.test(item.name) && !desiredFiles.has(item.name)) {
      await unlink(resolve(blogPath, item.name));
    }
  }

  const enBlogUrl = new URL('blog/', profile.siteUrl).href;
  const zhBlogUrl = new URL('zh/blog/', profile.siteUrl).href;
  const blogAlternates = [
    { hreflang: 'en', href: enBlogUrl },
    { hreflang: 'zh-Hans', href: zhBlogUrl },
    { hreflang: 'x-default', href: enBlogUrl }
  ];

  const tags = post => post.tags.map(tag => `<span>${escape(tag)}</span>`).join('');
  const selectIndexPosts = (targetLocale) => posts.filter(post => {
    const isZhPost = post.lang !== 'en';
    const paired = post.pair ? postsBySlug.get(post.pair) : null;
    if (!paired) return true;
    return targetLocale === 'zh' ? isZhPost : !isZhPost;
  });
  const renderIndexContent = (ui, postHrefPrefix, localeKey) => {
    const visiblePosts = selectIndexPosts(localeKey);
    const listHtml = visiblePosts.length
      ? `<ol class="post-list">${visiblePosts.map(post => {
          const mins = estimateReadingMinutes(post.body);
          const langBadge = post.lang === 'en' ? 'EN' : '中文';
          return `<li lang="${escape(post.lang)}"><div class="post-meta-row"><time datetime="${post.date}">${post.date}</time><span class="post-meta-sep" aria-hidden="true">·</span><span>${escape(ui.readTime(mins))}</span><span class="post-lang-badge">${langBadge}</span></div><h2><a href="${postHrefPrefix}${post.slug}.html">${escape(post.title)}</a></h2>${post.summary ? `<p>${escape(post.summary)}</p>` : ''}${post.tags.length ? `<div class="post-tags">${tags(post)}</div>` : ''}</li>`;
        }).join('\n')}</ol>`
      : `<div class="empty-blog"><p>${escape(ui.emptyTitle)}</p><p>${escape(ui.emptyBody)}</p></div>`;
    return `<div class="blog-index-shell"><header class="blog-header"><h1>${escape(ui.blogLabel)}</h1><p>${escape(ui.subtitle)}</p></header>${listHtml}</div>`;
  };

  await writeFile(resolve(blogPath, 'index.html'), page({
    title: BLOG_UI.en.blogLabel,
    description: BLOG_UI.en.description(profile.name),
    canonical: enBlogUrl,
    alternates: blogAlternates,
    profile,
    content: renderIndexContent(BLOG_UI.en, '', 'en'),
    lang: 'en',
    assetPrefix: '../',
    homeHref: '../',
    blogHref: './',
    isBlogIndex: true,
    ui: BLOG_UI.en,
    langSwitchHtml: langSwitch({ active: 'en', enHref: './', zhHref: '../zh/blog/', ariaLabel: BLOG_UI.en.langNavLabel })
  }));

  await writeFile(resolve(zhBlogPath, 'index.html'), page({
    title: BLOG_UI.zh.blogLabel,
    description: BLOG_UI.zh.description(zhProfile.name),
    canonical: zhBlogUrl,
    alternates: blogAlternates,
    profile: zhProfile,
    content: renderIndexContent(BLOG_UI.zh, '../../blog/', 'zh'),
    lang: 'zh-Hans',
    assetPrefix: '../../',
    homeHref: '../',
    blogHref: './',
    isBlogIndex: true,
    ui: BLOG_UI.zh,
    langSwitchHtml: langSwitch({ active: 'zh', enHref: '../../blog/', zhHref: './', ariaLabel: BLOG_UI.zh.langNavLabel })
  }));

  for (const post of posts) {
    const html = renderPostHtml({ post, profile, zhProfile, allPostsBySlug: postsBySlug, assetPrefix: '../' });
    await writeFile(resolve(blogPath, `${post.slug}.html`), html);
  }
  return posts.map(post => ({ url: new URL(`blog/${post.slug}.html`, profile.siteUrl).href, date: post.date }));
}
