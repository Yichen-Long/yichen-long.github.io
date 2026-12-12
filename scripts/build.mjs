import { readFile, writeFile, mkdir, cp } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildBlog } from './blog.mjs';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));

function safeUrl(value, assetPrefix = '') {
  const url = String(value ?? '').trim();
  if (!url || /[\u0000-\u0020\\]/.test(url)) throw new Error(`Invalid URL: ${url}`);
  if (/^https?:\/\//i.test(url)) {
    const parsed = new URL(url);
    if (parsed.username || parsed.password) throw new Error('URLs must not include credentials.');
    return escape(url);
  }
  if (/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(url)) return escape(url);
  if (/^(?:assets|files)\/[a-z0-9_./-]+$/i.test(url) && !url.includes('..')) return escape(`${assetPrefix}${url}`);
  throw new Error(`Use an https URL or a relative assets/ or files/ path: ${url}`);
}

function link(label, url, attributes = '', assetPrefix = '') {
  return url ? `<a href="${safeUrl(url, assetPrefix)}"${attributes}>${escape(label)}</a>` : escape(label);
}

function section(id, title, content) {
  return content ? { id, title, html: `<section id="${id}" aria-labelledby="${id}-heading">\n<h2 id="${id}-heading">${title}</h2>\n${content}\n</section>` } : null;
}

function list(items, render) {
  return items?.length ? `<ul>\n${items.map(item => `<li>${render(item)}</li>`).join('\n')}\n</ul>` : '';
}

const LOCALES = {
  en: {
    lang: 'en',
    siteSuffix: 'Academic Homepage',
    skipToContent: 'Skip to content',
    langNavLabel: 'Language',
    sectionNavLabel: 'On this page',
    profileLinksLabel: 'Profile links',
    advisorLabel: 'Advisor: ',
    emailLabel: 'Email: ',
    portraitAlt: name => `Portrait of ${name}`,
    initialsLabel: name => `${name} initials`,
    blogLabel: 'Blog',
    blogHref: 'blog/',
    updatedPrefix: 'Updated',
    backToTop: 'Back to top ↑',
    sections: {
      biography: 'Biography',
      research: 'Research Interests',
      publications: 'Publications',
      conference: 'Conference Papers',
      journal: 'Journal Papers',
      preprints: 'Preprints',
      education: 'Education',
      experience: 'Experience',
      teaching: 'Teaching',
      awards: 'Awards'
    },
    formatEducation: (item, assetPrefix) =>
      `<div>${escape(item.degree)}${item.field ? ` in ${escape(item.field)}` : ''}, ${link(item.institution, item.url, '', assetPrefix)}<span class="period">${escape(item.period)}</span></div>${item.note ? `<div class="entry-note">${escape(item.note)}</div>` : ''}`,
    formatExperience: (item, assetPrefix) =>
      `<div>${escape(item.role)}, ${link(item.organization, item.url, '', assetPrefix)}<span class="period">${escape(item.period)}</span></div>${item.description ? `<div class="entry-note">${escape(item.description)}</div>` : ''}`,
    formatStatus: status => status,
    formatLinkLabel: label => label,
    separator: '; ',
    nameJoin: (p) => `${escape(p.name)}${p.chineseName ? ` <span class="alt-name" lang="zh-Hans">(${escape(p.chineseName)})</span>` : ''}`,
    titleName: (p) => `${p.name}${p.chineseName ? ` · ${p.chineseName}` : ''}`,
    description: (p) => `${p.name}${p.chineseName ? ` (${p.chineseName})` : ''} — ${p.role}, ${p.university.name}. ${p.researchInterests.map(item => item.name).join('; ')}.`
  },
  zh: {
    lang: 'zh-Hans',
    siteSuffix: '学术主页',
    skipToContent: '跳至正文',
    langNavLabel: '语言切换',
    sectionNavLabel: '页面目录',
    profileLinksLabel: '个人链接',
    advisorLabel: '导师：',
    emailLabel: '邮箱：',
    portraitAlt: name => `${name}头像`,
    initialsLabel: name => `${name}姓名缩略`,
    blogLabel: '博客',
    blogHref: 'blog/',
    updatedPrefix: '更新于',
    backToTop: '返回顶部 ↑',
    sections: {
      biography: '个人简介',
      research: '研究方向',
      publications: '论文发表',
      conference: '会议论文',
      journal: '期刊论文',
      preprints: '预印本',
      education: '教育背景',
      experience: '实习经历',
      teaching: '教学经历',
      awards: '荣誉奖项'
    },
    formatEducation: (item, assetPrefix) =>
      `<div>${escape(item.field ? `${item.field} ${item.degree}` : item.degree)}，${link(item.institution, item.url, '', assetPrefix)}<span class="period">${escape(item.period)}</span></div>${item.note ? `<div class="entry-note">${escape(item.note)}</div>` : ''}`,
    formatExperience: (item, assetPrefix) =>
      `<div>${escape(item.role)}，${link(item.organization, item.url, '', assetPrefix)}<span class="period">${escape(item.period)}</span></div>${item.description ? `<div class="entry-note">${escape(item.description)}</div>` : ''}`,
    formatStatus: status => ({ Published: '已发表', Preprint: '预印本', Accepted: '已录用', 'Under Review': '审稿中' }[status] ?? status),
    formatLinkLabel: label => ({ Paper: '论文', Slides: '幻灯片', Code: '代码', Poster: '海报' }[label] ?? label),
    separator: '；',
    nameJoin: (p) => `${escape(p.name)}${p.englishName ? ` <span class="alt-name" lang="en">(${escape(p.englishName)})</span>` : ''}`,
    titleName: (p) => `${p.name}${p.englishName ? ` · ${p.englishName}` : ''}`,
    description: (p) => `${p.name}${p.englishName ? ` (${p.englishName})` : ''} — ${p.university.name}${p.role}。研究方向：${p.researchInterests.map(item => item.name).join('、')}。`
  }
};

function publicationGroup(items, heading, aliases, locale, assetPrefix, translatedTitles = {}) {
  if (!items?.length) return '';
  const sorted = [...items].sort((a, b) => Number(b.year) - Number(a.year) || Number(b.order ?? 0) - Number(a.order ?? 0));
  const articleLang = locale.lang === 'zh-Hans' ? ' lang="en"' : '';
  return `<h3>${heading}</h3>${list(sorted, (paper) => {
    if (!paper.title || !paper.authors?.length || !paper.year) throw new Error('Each publication needs title, authors, and year.');
    const authors = paper.authors.map(author => {
      const name = typeof author === 'string' ? author : author.name;
      const mark = typeof author === 'string' ? '' : author.mark ?? '';
      return `${aliases.includes(name) ? `<strong>${escape(name)}</strong>` : escape(name)}${mark ? `<sup>${escape(mark)}</sup>` : ''}`;
    }).join(', ');
    const links = (paper.links ?? []).map(item => `[${link(locale.formatLinkLabel(item.label), item.url, '', assetPrefix)}]`).join(' ');
    const label = paper.id ? `${escape(paper.id)}. ` : '';
    const translated = paper.id ? translatedTitles?.[paper.id] : '';
    const translatedHtml = translated ? `<div class="paper-title-translated" lang="${escape(locale.lang)}">${escape(translated)}</div>` : '';
    const venue = [paper.venue, paper.year].filter(Boolean).map(escape).join(', ');
    const statusText = paper.status ? locale.formatStatus(paper.status) : '';
    const statusLang = locale.lang === 'zh-Hans' && statusText !== paper.status ? ' lang="zh-Hans"' : '';
    return `<article class="publication"${articleLang}><div>${label}<span class="paper-title">${link(paper.title, paper.url, '', assetPrefix)}</span></div>${translatedHtml}<div>${authors}</div><div class="venue">${venue}.${statusText ? ` <span class="status"${statusLang}>${escape(statusText)}</span>` : ''}</div>${paper.note ? `<div class="entry-note">${escape(paper.note)}</div>` : ''}${links ? `<div class="paper-links"${locale.lang === 'zh-Hans' ? ' lang="zh-Hans"' : ''}>${links}</div>` : ''}</article>`;
  })}`;
}

export function renderLangSwitch({ active, enHref, zhHref, ariaLabel }) {
  const enItem = active === 'en'
    ? `<span class="lang-option" lang="en" aria-current="page">EN</span>`
    : `<a class="lang-option" href="${escape(enHref)}" lang="en" hreflang="en">EN</a>`;
  const zhItem = active === 'zh'
    ? `<span class="lang-option" lang="zh-Hans" aria-current="page">中文</span>`
    : `<a class="lang-option" href="${escape(zhHref)}" lang="zh-Hans" hreflang="zh-Hans">中文</a>`;
  return `<nav class="lang-switch" aria-label="${escape(ariaLabel)}">${enItem}<span class="lang-sep" aria-hidden="true">/</span>${zhItem}</nav>`;
}

function renderProfilePage({ p, localeKey, assetPrefix, canonicalUrl, alternates, langSwitchHtml }) {
  const L = LOCALES[localeKey];
  const description = L.description(p);
  const sections = [
    section('biography', L.sections.biography, p.biography.map(paragraph => `<p>${escape(paragraph)}</p>`).join('\n')),
    section('research', L.sections.research, list(p.researchInterests, item => `${escape(item.name)}${item.description ? `<span class="interest-description">${escape(item.description)}</span>` : ''}`)),
    section('publications', L.sections.publications, [
      publicationGroup(p.publications.conference, L.sections.conference, p.authorNames ?? [p.name], L, assetPrefix, p.publicationTitles),
      publicationGroup(p.publications.journal, L.sections.journal, p.authorNames ?? [p.name], L, assetPrefix, p.publicationTitles),
      publicationGroup(p.publications.preprints, L.sections.preprints, p.authorNames ?? [p.name], L, assetPrefix, p.publicationTitles)
    ].join('\n').trim()),
    section('education', L.sections.education, list(p.education, item => L.formatEducation(item, assetPrefix))),
    section('experience', L.sections.experience, list(p.experience, item => L.formatExperience(item, assetPrefix))),
    section('teaching', L.sections.teaching, list(p.teaching, item => `<div>${link([item.code, item.title].filter(Boolean).join(' · '), item.url, '', assetPrefix)}<span class="period">${escape(item.period)}</span></div>${item.role ? `<div class="entry-note">${escape(item.role)}</div>` : ''}`)),
    section('awards', L.sections.awards, list(p.awards, item => `<div>${link(item.title, item.url, '', assetPrefix)}<span class="period">${escape(item.year)}</span></div>${item.description ? `<div class="entry-note">${escape(item.description)}</div>` : ''}`))
  ].filter(Boolean);

  const socialLinks = [
    ...(p.links ?? []),
    ...(p.lab?.url ? [{ label: p.lab.name, url: p.lab.url }] : [])
  ];
  const portrait = p.portrait
    ? `<img class="portrait" src="${safeUrl(p.portrait, assetPrefix)}" alt="${escape(L.portraitAlt(p.name))}" width="160" height="200" fetchpriority="high">`
    : `<div class="portrait portrait-monogram" role="img" aria-label="${escape(L.initialsLabel(p.name))}"><span>${escape(p.name.split(/\s+/).map(word => word[0]).join(''))}</span></div>`;
  const fullName = L.nameJoin(p);
  const nav = sections.map(item => `<a href="#${item.id}">${item.title}</a>`).join('\n') + `\n<a href="${L.blogHref}">${L.blogLabel}</a>`;
  const alternateTags = alternates.map(alt => `  <link rel="alternate" hreflang="${escape(alt.hreflang)}" href="${safeUrl(alt.href)}">`).join('\n');
  const schema = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: p.name,
    alternateName: localeKey === 'en' ? p.chineseName : p.englishName,
    url: canonicalUrl,
    jobTitle: p.role,
    affiliation: { '@type': 'CollegeOrUniversity', name: p.university.name, url: p.university.url },
    sameAs: (p.links ?? []).filter(item => /^https?:/.test(item.url)).map(item => item.url)
  }).replace(/</g, '\\u003c');

  const html = `<!doctype html>
<html lang="${escape(L.lang)}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="${escape(description)}">
  <meta name="theme-color" content="#f1f2f3">
  <meta property="og:type" content="profile">
  <meta property="og:title" content="${escape(p.name)} | ${escape(L.siteSuffix)}">
  <meta property="og:description" content="${escape(description)}">
  <meta property="og:url" content="${safeUrl(canonicalUrl)}">
  <title>${escape(L.titleName(p))} | ${escape(L.siteSuffix)}</title>
  <link rel="canonical" href="${safeUrl(canonicalUrl)}">
${alternateTags}
  <link rel="icon" href="${safeUrl('assets/favicon.svg', assetPrefix)}" type="image/svg+xml">
  <link rel="stylesheet" href="${safeUrl('assets/style.css', assetPrefix)}">
  <script type="application/ld+json">${schema}</script>
</head>
<body>
  <a class="skip-link" href="#main">${escape(L.skipToContent)}</a>
  <div class="page">
    <div class="top-bar">${langSwitchHtml}</div>
    <header class="profile" id="top">
      ${portrait}
      <div class="profile-text">
        <h1>${fullName}</h1>
        <p class="role">${escape(p.role)}</p>
        ${p.department?.name ? `<p>${link(p.department.name, p.department.url, '', assetPrefix)}</p>` : ''}
        <p>${link(p.university.name, p.university.url, '', assetPrefix)}</p>
        ${p.program ? `<p class="program">${escape(p.program)}</p>` : ''}
        ${p.advisor?.name ? `<p class="advisor"><span class="label">${escape(L.advisorLabel)}</span>${link(p.advisor.name, p.advisor.url, '', assetPrefix)}</p>` : ''}
        ${p.email ? `<p><span class="label">${escape(L.emailLabel)}</span>${link(p.email, `mailto:${p.email}`, '', assetPrefix)}</p>` : ''}
        <nav class="profile-links" aria-label="${escape(L.profileLinksLabel)}">${socialLinks.map(item => link(item.label, item.url, '', assetPrefix)).join('<span aria-hidden="true"> / </span>')}</nav>
      </div>
    </header>
    <nav class="section-nav" aria-label="${escape(L.sectionNavLabel)}">${nav}</nav>
    <main id="main">${sections.map(item => item.html).join('\n')}</main>
    <footer><span>© ${escape(p.updated.slice(0, 4))} ${escape(p.name)}</span><span>${escape(L.updatedPrefix)} <time datetime="${escape(p.updated)}">${escape(p.updated)}</time></span><a href="#top">${escape(L.backToTop)}</a></footer>
  </div>
</body>
</html>
`;
  return { html, sectionCount: sections.length };
}

function mergeProfile(base, override) {
  return {
    ...base,
    ...override,
    university: override.university ?? base.university,
    department: override.department ?? base.department,
    lab: override.lab ?? base.lab,
    advisor: override.advisor ?? base.advisor,
    publications: override.publications ?? base.publications,
    links: override.links ?? base.links,
    authorNames: override.authorNames ?? base.authorNames
  };
}

function validateProfile(p, label) {
  for (const key of ['name', 'role', 'biography', 'education']) {
    if (!p[key] || (Array.isArray(p[key]) && !p[key].length)) throw new Error(`${label}: missing required content: ${key}`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.updated)) throw new Error(`${label}: updated must use YYYY-MM-DD.`);
  if (p.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)) throw new Error(`${label}: invalid public email address.`);
}

export async function buildSite({
  dataPath = resolve(root, 'content/profile.json'),
  zhDataPath = resolve(root, 'content/profile.zh.json'),
  outputPath = resolve(root, 'dist')
} = {}) {
  const enProfile = JSON.parse(await readFile(dataPath, 'utf8'));
  validateProfile(enProfile, 'profile.json');

  const zhRaw = JSON.parse(await readFile(zhDataPath, 'utf8'));
  const zhProfile = mergeProfile(enProfile, zhRaw);
  validateProfile(zhProfile, 'profile.zh.json');

  const enUrl = new URL('./', enProfile.siteUrl).href;
  const zhUrl = new URL('zh/', enProfile.siteUrl).href;
  const alternates = [
    { hreflang: 'en', href: enUrl },
    { hreflang: 'zh-Hans', href: zhUrl },
    { hreflang: 'x-default', href: enUrl }
  ];

  const enPage = renderProfilePage({
    p: enProfile,
    localeKey: 'en',
    assetPrefix: '',
    canonicalUrl: enUrl,
    alternates,
    langSwitchHtml: renderLangSwitch({ active: 'en', enHref: './', zhHref: 'zh/', ariaLabel: LOCALES.en.langNavLabel })
  });

  const zhPage = renderProfilePage({
    p: zhProfile,
    localeKey: 'zh',
    assetPrefix: '../',
    canonicalUrl: zhUrl,
    alternates,
    langSwitchHtml: renderLangSwitch({ active: 'zh', enHref: '../', zhHref: './', ariaLabel: LOCALES.zh.langNavLabel })
  });

  await mkdir(outputPath, { recursive: true });
  await mkdir(resolve(outputPath, 'zh'), { recursive: true });
  await cp(resolve(root, 'public'), outputPath, { recursive: true });
  await writeFile(resolve(outputPath, 'index.html'), enPage.html);
  await writeFile(resolve(outputPath, 'zh/index.html'), zhPage.html);
  await writeFile(resolve(outputPath, '.nojekyll'), '');

  const posts = await buildBlog({ root, outputPath, profile: enProfile, zhProfile });

  await writeFile(resolve(outputPath, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${enProfile.siteUrl.replace(/\/$/, '')}/sitemap.xml\n`);
  const sitemapEntries = [
    { url: enUrl, date: enProfile.updated },
    { url: zhUrl, date: zhProfile.updated },
    { url: new URL('blog/', enProfile.siteUrl).href, date: enProfile.updated },
    { url: new URL('zh/blog/', enProfile.siteUrl).href, date: zhProfile.updated },
    ...posts
  ];
  await writeFile(resolve(outputPath, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapEntries.map(item => `  <url><loc>${escape(item.url)}</loc><lastmod>${item.date}</lastmod></url>`).join('\n')}\n</urlset>\n`);
  console.log(`Built ${enPage.sectionCount} EN sections, ${zhPage.sectionCount} ZH sections, and ${posts.length} blog posts → ${outputPath}`);
  return { html: enPage.html, zhHtml: zhPage.html, profile: enProfile, zhProfile, outputPath };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await buildSite();
