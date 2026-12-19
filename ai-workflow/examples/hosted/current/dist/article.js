(() => {
  const figure = document.getElementById('signal');
  const [previous, next] = figure.querySelectorAll('button');
  const caption = figure.querySelector('figcaption');
  const steps = JSON.parse(figure.dataset.captions);
  const redraw = Blog.createCanvas(figure.querySelector('canvas'), (context, width, height) => {
    context.fillStyle = getComputedStyle(figure).getPropertyValue('--accent');
    context.beginPath();
    context.arc(width * (figure.dataset.step === '1' ? .75 : .25), height / 2, 12, 0, 2 * Math.PI);
    context.fill();
  });
  function show(index) {
    figure.dataset.step = index;
    caption.textContent = steps[index];
    previous.disabled = index === 0;
    next.disabled = index === 1;
    redraw();
  }
  previous.onclick = () => show(0);
  next.onclick = () => show(1);
  show(0);
})();
