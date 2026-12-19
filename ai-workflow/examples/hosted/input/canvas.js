window.Blog = {
  createCanvas(canvas, paint) {
    const context = canvas.getContext('2d');
    function redraw() {
      const { width, height } = canvas.getBoundingClientRect();
      canvas.width = Math.round(width * devicePixelRatio);
      canvas.height = Math.round(height * devicePixelRatio);
      context.scale(devicePixelRatio, devicePixelRatio);
      paint(context, width, height);
    }
    new ResizeObserver(redraw).observe(canvas);
    redraw();
    return redraw;
  },
};
