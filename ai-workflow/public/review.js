(() => {
  const version = document.querySelector('meta[name="article-version"]')?.content;
  const template = document.getElementById('annotation-review');
  const annotations = [...document.querySelectorAll('#post-content details.annotation > script.annotation-data')];
  if (!version || !annotations.length) return;

  const endpoint = '/review/decisions';
  const statuses = {
    accept: 'Accepted. Run --apply-review in your agent session to apply this edit.',
    suggest: 'Feedback saved. Run --annotate in your agent session to request a revision.',
    reject: 'Rejected.',
  };

  async function readResponse(response) {
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'The review request failed.');
    return data;
  }

  const reviews = fetch(endpoint).then(readResponse).catch(() => null);

  for (const block of annotations) {
    const details = block.parentElement;
    let note;
    try {
      note = JSON.parse(block.textContent);
      if (!note?.id || !Number.isSafeInteger(note.revision)) throw new Error('Invalid annotation');
    } catch {
      const message = document.createElement('p');
      message.textContent = 'This annotation could not be read.';
      details.append(message);
      continue;
    }

    const content = template.content.cloneNode(true);
    if (details.hasAttribute('data-review-stale')) {
      const warning = document.createElement('p');
      warning.className = 'review-status';
      warning.textContent = document.getElementById(note.target)
        ? 'This target changed since the suggestion was written.'
        : 'The original target is no longer in the draft.';
      details.append(warning);
    }
    content.querySelector('[data-review-reason]').textContent = note.reason;
    content.querySelector('[data-review-proposal]').textContent = note.proposal;
    const form = content.querySelector('form');
    const buttons = [...form.querySelectorAll('button')];
    const feedbackGroup = form.querySelector('.review-feedback');
    const feedback = form.elements.feedback;
    const status = content.querySelector('.review-status');
    details.append(content);

    function showDecision(review) {
      form.hidden = true;
      const applied = Number.isSafeInteger(review.revision) ? `Applied in revision ${review.revision}.` : 'Applied.';
      const message = review.applied ? applied : statuses[review.decision];
      status.textContent = review.feedback ? `${message} ${review.feedback}` : message;
    }

    async function save(decision) {
      const comment = decision === 'suggest' ? feedback.value.trim() : '';
      if (decision === 'suggest' && !comment) {
        status.textContent = 'Enter your feedback first.';
        feedback.focus();
        return;
      }

      buttons.forEach(button => { button.disabled = true; });
      status.textContent = 'Saving…';
      try {
        const review = await readResponse(await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ version, id: note.id, revision: note.revision, decision, feedback: comment }),
        }));
        showDecision(review);
      } catch (error) {
        status.textContent = error.message;
      } finally {
        buttons.forEach(button => { button.disabled = false; });
      }
    }

    form.addEventListener('click', event => {
      const button = event.target.closest('button[type="button"]');
      if (!button) return;
      if (button.value === 'suggest') {
        feedbackGroup.hidden = false;
        feedback.focus();
      } else {
        save(button.value);
      }
    });

    form.addEventListener('submit', event => {
      event.preventDefault();
      save('suggest');
    });

    reviews.then(entries => {
      if (!entries) {
        if (!status.textContent) status.textContent = 'Could not load saved decisions.';
        return;
      }
      const previous = entries.find(review => review.key === `${note.id}@${note.revision}`);
      if (previous && Object.keys(previous.annotation).every(field => previous.annotation[field] === note[field])) {
        showDecision(previous);
      }
    });
  }
})();
