(() => {
  const article = document.getElementById('post-content');
  const revision = document.getElementById('preview-revision')?.dataset.revision ?? null;
  const version = document.querySelector('meta[name="article-version"]')?.content;
  const stateKey = 'blogPreviewRestore';
  const detailSelector = '#td, #post-content details[id]';
  const saved = history.state?.[stateKey];

  function restorePosition(state) {
    const anchor = state.anchor && document.getElementById(state.anchor.id);
    const top = anchor ? scrollY + anchor.getBoundingClientRect().top - state.anchor.top : state.y;
    window.scrollTo({ left: state.x, top, behavior: 'instant' });
  }

  if (saved) {
    const state = { ...history.state };
    delete state[stateKey];
    history.replaceState(state, '');

    for (const [id, open] of saved.details) {
      const element = document.getElementById(id);
      if (element instanceof HTMLDetailsElement) element.open = open;
    }
    for (const [id, step] of saved.steps) {
      const element = document.getElementById(id);
      if (element?.hasAttribute('data-review-step')) {
        element.dispatchEvent(new CustomEvent('preview:restore-step', { detail: { step } }));
      }
    }

    requestAnimationFrame(() => {
      restorePosition(saved);
      history.scrollRestoration = saved.scrollRestoration;
      const restoredY = scrollY;
      document.fonts.ready.then(() => {
        if (Math.abs(scrollY - restoredY) < 1) restorePosition(saved);
      });
    });
  }

  function rememberPosition() {
    const headerBottom = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
    const outsideClosedDetails = element => !element.closest('details:not([open])');
    const anchors = [...article.querySelectorAll('[id][data-review-source]')].filter(outsideClosedDetails);
    const anchor = anchors.findLast(element => element.getBoundingClientRect().top <= headerBottom);
    const steps = [...article.querySelectorAll('[id][data-review-step]')]
      .filter(outsideClosedDetails)
      .map(element => [element.id, Number(element.dataset.reviewStep)])
      .filter(([, step]) => Number.isSafeInteger(step) && step >= 0);
    const details = [...document.querySelectorAll(detailSelector)].map(element => [element.id, element.open]);
    const position = {
      x: scrollX,
      y: scrollY,
      anchor: anchor ? { id: anchor.id, top: anchor.getBoundingClientRect().top } : null,
      steps,
      details,
      scrollRestoration: history.scrollRestoration,
    };

    history.replaceState({ ...history.state, [stateKey]: position }, '');
    history.scrollRestoration = 'manual';
  }

  function reviewing() {
    if (document.querySelector('#change-request[open], .picking-element, details.annotation form:not([hidden]) button:disabled')) return true;
    return [...article.querySelectorAll('details.annotation[open] form:not([hidden]) textarea')]
      .some(field => field.value.trim());
  }

  async function checkRevision() {
    try {
      const response = await fetch('/review/revision');
      if (response.ok) {
        const latest = await response.json();
        if ((latest.revision !== revision || (latest.version && latest.version !== version)) && !reviewing()) {
          rememberPosition();
          location.reload();
          return;
        }
      }
    } catch {
      // The preview can stay open while the local server restarts.
    }
    setTimeout(checkRevision, 1250);
  }

  setTimeout(checkRevision, 1250);
})();
