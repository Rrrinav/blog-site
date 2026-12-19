(() => {
  const article = document.getElementById('post-content');
  const toggle = document.getElementById('select-element');
  const status = document.getElementById('picker-status');
  const dialog = document.getElementById('change-request');
  const form = dialog.querySelector('form');
  const submit = form.querySelector('button[type="submit"]');
  const parent = document.getElementById('request-parent');
  const message = form.querySelector('[role="status"]');
  const version = document.querySelector('meta[name="article-version"]').content;
  let picking = false;
  let highlighted;
  let selected;
  let selectedTarget;
  let requestKey;

  function highlight(element) {
    if (highlighted === element) return;
    highlighted?.removeAttribute('data-review-highlight');
    element?.setAttribute('data-review-highlight', '');
    highlighted = element;
  }

  function setPicking(active) {
    picking = active;
    toggle.setAttribute('aria-pressed', String(active));
    toggle.textContent = active ? 'Cancel selection' : 'Select element';
    article.classList.toggle('picking-element', active);
    highlight(null);
    status.textContent = active ? 'Select an element in the article.' : '';
  }

  function describe(element) {
    const path = [];
    let node = element;
    while (!node.id && node.parentElement) {
      const siblings = [...node.parentElement.children].filter(sibling => sibling.localName === node.localName);
      path.unshift(`${CSS.escape(node.localName)}:nth-of-type(${siblings.indexOf(node) + 1})`);
      node = node.parentElement;
    }
    path.unshift(`#${CSS.escape(node.id)}`);
    const source = element.closest('[data-review-source]');

    return {
      selector: path.join(' > '),
      tag: element.localName,
      id: element.id,
      anchor: source?.id || node.id,
      source: source?.dataset.reviewSource || '',
      text: (element.getAttribute('aria-label') || element.textContent).trim().replace(/\s+/g, ' ').slice(0, 300),
      step: element.closest('[data-review-step]')?.dataset.reviewStep || '',
    };
  }

  function select(element) {
    selected = element;
    requestKey = `request-${crypto.randomUUID()}`;
    selectedTarget = describe(element);
    const step = selectedTarget.step === '' ? '' : ` · step ${Number(selectedTarget.step) + 1}`;
    document.getElementById('request-target').textContent = `${selectedTarget.selector}${step}`;
    parent.disabled = element.parentElement === article;
    highlight(element);
  }

  function pickTarget(element) {
    return element instanceof Element && element !== article && !element.closest('details.annotation') ? element : null;
  }

  function openRequest(element) {
    setPicking(false);
    form.reset();
    message.textContent = '';
    select(element);
    dialog.showModal();
    form.elements.instructions.focus();
  }

  toggle.addEventListener('click', () => setPicking(!picking));
  article.addEventListener('pointerover', event => {
    if (picking) highlight(pickTarget(event.target));
  });
  article.addEventListener('pointerleave', () => {
    if (picking) highlight(null);
  });
  article.addEventListener('click', event => {
    if (!picking) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const target = pickTarget(event.target);
    if (target) openRequest(target);
  }, true);

  document.addEventListener('keydown', event => {
    if (!picking) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      setPicking(false);
      toggle.focus({ preventScroll: true });
    }
    if (event.key === 'Enter' && article.contains(event.target)) {
      const target = pickTarget(event.target);
      if (target) {
        event.preventDefault();
        event.stopImmediatePropagation();
        openRequest(target);
      }
    }
  }, true);

  parent.addEventListener('click', () => select(selected.parentElement));
  document.getElementById('request-cancel').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    highlight(null);
    toggle.focus({ preventScroll: true });
  });
  dialog.addEventListener('cancel', event => {
    if (submit.disabled) event.preventDefault();
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const instructions = form.elements.instructions.value.trim();
    if (!instructions) {
      message.textContent = 'Enter a change request.';
      return;
    }

    const buttons = [...form.querySelectorAll('button')];
    buttons.forEach(button => { button.disabled = true; });
    message.textContent = 'Saving…';
    try {
      const response = await fetch('/review/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: requestKey, version, target: selectedTarget, instructions }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not save the change request.');
      dialog.close();
      status.textContent = 'Request queued. Run --apply-review in your agent session.';
    } catch (error) {
      message.textContent = error.message;
    } finally {
      buttons.forEach(button => { button.disabled = false; });
      parent.disabled = selected.parentElement === article;
    }
  });
})();
