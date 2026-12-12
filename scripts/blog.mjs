import MarkdownIt from 'markdown-it';
import { readdir, readFile, writeFile, mkdir, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';

const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const markdown = new MarkdownIt({ html: false, linkify: true, typographer: false });

function parsePost(source, filename) {
  const match = source.replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) throw new Error(`${filename}: start with a metadata block between --- lines.`);
  const meta = {};
  for (const line of match[1].split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const entry = line.match(/^([a-z]+):\s*(.+)$/);
    if (!entry) throw new Error(`${filename}: invalid metadata line: ${line}`);
    const [, key, raw] = entry;
    if (!['title', 'date', 'summary', 'tags', 'draft', 'lang'].includes(key) || key in meta) throw new Error(`${filename}: unknown or duplicate field ${key}.`);
    try { meta[key] = /^(?:"|\[|true$|false$)/.test(raw) ? JSON.parse(raw) : raw; }
    catch { throw new Error(`${filename}: invalid value for ${key}. Use double quotes around text.`); }
  }
  if (typeof meta.title !== 'string' || !meta.title.trim()) throw new Error(`${filename}: title is required.`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(meta.date ?? '') || new Date(`${meta.date}T00:00:00Z`).toISOString().slice(0, 10) !== meta.date) throw new Error(`${filename}: date must be a real YYYY-MM-DD date.`);
  if (typeof meta.draft !== 'boolean') throw new Error(`${filename}: explicitly set draft: true or draft: false.`);
  if (meta.summary !== undefined && typeof meta.summary !== 'string') throw new Error(`${filename}: summary must be text.`);
  if (meta.tags !== undefined && (!Array.isArray(meta.tags) || meta.tags.some(tag => typeof tag !== 'string'))) throw new Error(`${filename}: tags must be a JSON string array.`);
  if (!['en', 'zh-Hans', 'zh-CN'].includes(meta.lang ?? 'zh-Hans')) throw new Error(`${filename}: use en or zh-Hans for lang.`);
  const slug = filename.replace(/\.md$/, '');
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) throw new Error(`${filename}: use an English filename with letters, numbers, and hyphens.`);
  if (!meta.draft && !match[2].trim()) throw new Error(`${filename}: published posts need body text.`);
  return { ...meta, slug, body: match[2], tags: meta.tags ?? [], lang: meta.lang ?? 'zh-Hans' };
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
  ui,
  langSwitchHtml = ''
}) {
  const alternateTags = alternates.map(alt => `  <link rel="alternate" hreflang="${escape(alt.hreflang)}" href="${escape(alt.href)}">`).join('\n');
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
</head>
<body>
  <a class="skip-link" href="#main">${escape(ui.skipToContent)}</a>
  <div class="page blog-page">
    <div class="blog-top">
      <nav class="blog-nav" aria-label="${escape(ui.siteNavLabel)}"><a href="${escape(homeHref)}">← ${escape(profile.name)}</a><a href="${escape(blogHref)}">${escape(ui.blogLabel)}</a></nav>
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
    subtitle: 'Research notes, technical write-ups, and things I am learning.',
    emptyTitle: 'No posts yet.',
    emptyBody: 'Notes on circuits, design automation, and research will appear here.',
    backToBlog: '← All posts',
    description: name => `Research notes and writing by ${name}.`
  },
  zh: {
    skipToContent: '跳至正文',
    siteNavLabel: '站点',
    langNavLabel: '语言切换',
    blogLabel: '博客',
    homepageLabel: '学术主页',
    subtitle: '研究笔记、技术随笔与学习记录。',
    emptyTitle: '暂无文章。',
    emptyBody: '关于电路设计、设计自动化与科研的随笔将陆续发布在这里。',
    backToBlog: '← 全部文章',
    description: name => `${name}的研究笔记与技术随笔。`
  }
};

export async function buildBlog({ root, outputPath, profile, zhProfile = profile, postsPath = resolve(root, 'content/posts') }) {
  const files = (await readdir(postsPath)).filter(filename => filename.endsWith('.md') && !filename.startsWith('_'));
  const posts = [];
  for (const filename of files) {
    const post = parsePost(await readFile(resolve(postsPath, filename), 'utf8'), filename);
    if (!post.draft) posts.push(post);
  }
  posts.sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));

  const blogPath = resolve(outputPath, 'blog');
  const zhBlogPath = resolve(outputPath, 'zh/blog');
  await mkdir(blogPath, { recursive: true });
  await mkdir(zhBlogPath, { recursive: true });

  const desiredFiles = new Set(['index.html', ...posts.map(post => `${post.slug}.html`)]);
  for (const item of await readdir(blogPath, { withFileTypes: true })) {
    if (item.isFile() && /^[a-z0-9-]+\.html$/.test(item.name) && !desiredFiles.has(item.name)) await unlink(resolve(blogPath, item.name));
  }

  const enBlogUrl = new URL('blog/', profile.siteUrl).href;
  const zhBlogUrl = new URL('zh/blog/', profile.siteUrl).href;
  const blogAlternates = [
    { hreflang: 'en', href: enBlogUrl },
    { hreflang: 'zh-Hans', href: zhBlogUrl },
    { hreflang: 'x-default', href: enBlogUrl }
  ];

  const tags = post => post.tags.map(tag => `<span>${escape(tag)}</span>`).join('');
  const renderIndexContent = (ui, postHrefPrefix) =>
    `<header class="blog-header"><h1>${escape(ui.blogLabel)}</h1><p>${escape(ui.subtitle)}</p></header>${posts.length ? `<ol class="post-list">${posts.map(post => `<li lang="${escape(post.lang)}"><time datetime="${post.date}">${post.date}</time><h2><a href="${postHrefPrefix}${post.slug}.html">${escape(post.title)}</a></h2>${post.summary ? `<p>${escape(post.summary)}</p>` : ''}<div class="post-tags">${tags(post)}</div></li>`).join('\n')}</ol>` : `<div class="empty-blog"><p>${escape(ui.emptyTitle)}</p><p>${escape(ui.emptyBody)}</p></div>`}`;

  await writeFile(resolve(blogPath, 'index.html'), page({
    title: BLOG_UI.en.blogLabel,
    description: BLOG_UI.en.description(profile.name),
    canonical: enBlogUrl,
    alternates: blogAlternates,
    profile,
    content: renderIndexContent(BLOG_UI.en, ''),
    lang: 'en',
    assetPrefix: '../',
    homeHref: '../',
    blogHref: './',
    ui: BLOG_UI.en,
    langSwitchHtml: langSwitch({ active: 'en', enHref: './', zhHref: '../zh/blog/', ariaLabel: BLOG_UI.en.langNavLabel })
  }));

  await writeFile(resolve(zhBlogPath, 'index.html'), page({
    title: BLOG_UI.zh.blogLabel,
    description: BLOG_UI.zh.description(zhProfile.name),
    canonical: zhBlogUrl,
    alternates: blogAlternates,
    profile: zhProfile,
    content: renderIndexContent(BLOG_UI.zh, '../../blog/'),
    lang: 'zh-Hans',
    assetPrefix: '../../',
    homeHref: '../',
    blogHref: './',
    ui: BLOG_UI.zh,
    langSwitchHtml: langSwitch({ active: 'zh', enHref: '../../blog/', zhHref: './', ariaLabel: BLOG_UI.zh.langNavLabel })
  }));

  for (const post of posts) {
    const isZh = post.lang !== 'en';
    const postUi = isZh ? BLOG_UI.zh : BLOG_UI.en;
    const postProfile = isZh ? zhProfile : profile;
    const homeHref = isZh ? '../zh/' : '../';
    const blogHref = isZh ? '../zh/blog/' : './';
    const content = `<article class="blog-article"><header class="post-header"><time datetime="${post.date}">${post.date}</time><h1>${escape(post.title)}</h1>${post.summary ? `<p class="post-summary">${escape(post.summary)}</p>` : ''}<div class="post-tags">${tags(post)}</div></header><div class="post-body">${markdown.render(post.body)}</div></article><p class="back-to-blog"><a href="${escape(blogHref)}">${escape(postUi.backToBlog)}</a></p>`;
    await writeFile(resolve(blogPath, `${post.slug}.html`), page({
      title: post.title,
      description: post.summary ?? post.title,
      canonical: new URL(`blog/${post.slug}.html`, profile.siteUrl).href,
      profile: postProfile,
      content,
      lang: post.lang,
      assetPrefix: '../',
      homeHref,
      blogHref,
      ui: postUi,
      langSwitchHtml: langSwitch({ active: isZh ? 'zh' : 'en', enHref: '../', zhHref: '../zh/', ariaLabel: postUi.langNavLabel })
    }));
  }
  return posts.map(post => ({ url: new URL(`blog/${post.slug}.html`, profile.siteUrl).href, date: post.date }));
}
