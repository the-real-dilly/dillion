// Drifting, backlit steam. Use a small noise field and only run on visible hot dishes.
export function atmosphere() {
  const canvas = document.querySelector(".steam");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  if (!canvas || reduced.matches) return () => {};
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};
  const w = (canvas.width = 172),
    h = (canvas.height = 78);
  const frame = ctx.createImageData(w, h);
  const table = Float32Array.from({ length: 16384 }, () => Math.random());
  const at = (x, y) => table[(x & 127) + (y & 127) * 128];
  function noise(x, y) {
    const i = Math.floor(x),
      j = Math.floor(y);
    let a = x - i,
      b = y - j;
    a *= a * (3 - 2 * a);
    b *= b * (3 - 2 * b);
    return (
      (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) +
      (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
    );
  }
  let time = 0,
    visible = true;
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
  });
  observer.observe(canvas);
  const handle = setInterval(() => {
    if (!visible || document.hidden || reduced.matches || document.querySelector("dialog[open]")) return;
    time += 0.016;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = (x + y * w) * 4,
          u = x / w,
          v = y / h,
          wind = noise(u * 5 + time * 0.7, v * 2 + time);
        const tx = u * 13 + wind * 2,
          ty = v * 2.4 + time;
        const n = noise(tx, ty) * 0.56 + noise(tx * 2, ty * 2.4) * 0.29 + noise(tx * 5, ty * 4.3) * 0.15;
        const opacity = Math.max(0, n - 0.48) * Math.sin(Math.PI * u) * Math.sin(Math.PI * v);
        frame.data.set([255, 230, 202, opacity * 160], i);
      }
    ctx.putImageData(frame, 0, 0);
  }, 65);
  return () => {
    clearInterval(handle);
    observer.disconnect();
  };
}
