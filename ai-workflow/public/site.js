(() => {
  const article = document.querySelector('.doc');
  const toc = document.getElementById('td');
  const navigation = document.getElementById('tn');
  const progress = document.getElementById('pp');
  const progressBar = document.getElementById('pb');
  const headings = [...article.querySelectorAll('h1, h2, h3')];
  const title = article.querySelector('h1')?.textContent.trim();
  const topic = article.querySelector('[data-topic]')?.dataset.topic.trim();
  const siteName = document.querySelector('meta[name="site-name"]')?.content;
  const readingTime = document.getElementById('rt');

  if (title && siteName && document.querySelector('meta[name="article-version"]')) {
    document.title = `${title} — ${siteName}`;
    document.getElementById('site-footer-title').textContent = `${siteName} — ${title}`;
  }

  const label = document.getElementById('site-topic');
  if (topic && label) {
    label.textContent = `/ ${topic}`;
    label.hidden = false;
  }

  if (readingTime) {
    const prose = [...article.querySelectorAll('p, h1, h2, h3')]
      .filter(element => !element.closest('details.annotation'))
      .map(element => element.textContent).join(' ');
    const wordCount = prose.match(/\S+/g)?.length ?? 0;
    readingTime.textContent = `${Math.ceil(wordCount / 220)} min`;
  }

  // Allow a post that provides its own index to own navigation and scrolling.
  if (getComputedStyle(article).getPropertyValue('--article-navigation').trim() === 'custom') return;

  if (!headings.length) {
    toc.hidden = true;
    return;
  }

  const usedIds = new Set([...document.querySelectorAll('[id]')].map(element => element.id));
  let currentSection;
  const entries = headings.map(heading => {
    const text = heading.textContent.trim();
    const level = Number(heading.tagName[1]);

    if (!heading.id) {
      const slug = text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'section';
      let id = slug;
      let suffix = 2;
      while (usedIds.has(id)) id = `${slug}-${suffix++}`;
      heading.id = id;
      usedIds.add(id);
    }

    const href = `#${encodeURIComponent(heading.id)}`;
    const anchor = document.createElement('a');
    anchor.className = 'an';
    anchor.href = href;
    anchor.textContent = '#';
    anchor.setAttribute('aria-label', 'Link to this heading');
    heading.prepend(anchor);

    const link = document.createElement('a');
    link.href = href;
    link.className = `h${level}`;
    link.dataset.h = '#'.repeat(level);
    link.textContent = text;
    navigation.append(link);

    if (level < 3) currentSection = heading.id;
    return { heading, level, link, section: currentSection };
  });

  function updateProgress() {
    let active;
    for (const entry of entries) {
      if (entry.heading.closest('details:not([open])')) continue;
      if (!active || entry.heading.getBoundingClientRect().top < 130) active = entry;
    }

    for (const entry of entries) {
      entry.link.classList.toggle('on', entry === active);
      entry.link.hidden = entry.level === 3 && entry.section !== active?.section;
    }

    const page = document.documentElement;
    const distance = page.scrollHeight - page.clientHeight;
    const percent = distance > 0 ? Math.min(100, Math.max(0, Math.floor(page.scrollTop / distance * 100))) : 0;
    progress.textContent = `${percent}%`;
    progressBar.style.width = `${percent}%`;
  }

  const desktop = matchMedia('(min-width: 900px)');
  const syncToc = () => { toc.open = desktop.matches; };
  desktop.addEventListener('change', syncToc);
  navigation.addEventListener('click', event => {
    if (!desktop.matches && event.target.closest('a')) toc.open = false;
  });
  window.addEventListener('scroll', updateProgress, { passive: true });
  window.addEventListener('resize', updateProgress);
  document.addEventListener('toggle', updateProgress, true);
  syncToc();
  updateProgress();
})();
