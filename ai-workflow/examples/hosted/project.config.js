const assert = require('node:assert/strict');

const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');

module.exports = {
  blocks: {
    signal: {
      build(article, { spec: { data } }) {
        assert.equal(data.steps.length, 2);
        const captions = data.steps.map(step => step.caption);
        return `<figure id="signal" data-captions="${escape(JSON.stringify(captions))}">
  <canvas aria-hidden="true"></canvas>
  <figcaption>${escape(captions[0])}</figcaption>
  <button type="button" disabled>${escape(data.controls.previous)}</button>
  <button type="button">${escape(data.controls.next)}</button>
</figure>`;
      },
    },
  },
  checks: {
    async verify({ page, specs }) {
      const states = await page.evaluate(() => {
        const figure = document.querySelector('#signal');
        const [prev, next] = figure.querySelectorAll('button');
        const canvas = figure.querySelector('canvas');
        const caption = figure.querySelector('figcaption');
        function state(x) {
          const pixel = canvas.getContext('2d').getImageData(canvas.width * x, canvas.height / 2, 1, 1).data;
          return [caption.textContent, getComputedStyle(caption).color, ...pixel];
        }
        const start = state(.25);
        next.click();
        const end = state(.75);
        prev.click();
        return [start, end, state(.25)];
      });
      const { steps } = specs.find(spec => spec.id === 'signal');
      assert.deepEqual(states, [0, 1, 0].map(i => [steps[i].caption, 'rgb(20, 106, 98)', 20, 106, 98, 255]));
      console.log('PASS Host canvas, article caption styles and forward/backward controls.');
    },
  },
};
