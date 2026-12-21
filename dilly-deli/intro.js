import { brand, icon } from "./icons.js?v=1";

export function intro(replay = false) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  if (document.querySelector("#opening") || reduced.matches) return;
  if (!replay) {
    if ((location.hash && location.hash !== "#home") || navigator.connection?.saveData) return;
    try {
      if (sessionStorage.getItem("deli.opened")) return;
    } catch {}
  }
  const frame = document.createElement("dialog");
  frame.id = "opening";
  frame.setAttribute("aria-label", "Dilly Deli opening film");
  frame.innerHTML = `<div class="marquee"><div class="brand">${brand}</div><span>Rome ${icon("star")} New York</span></div>
    <video aria-hidden="true" muted playsinline preload="auto" src="media/sub.mp4?v=1"></video>
    <div class="cue"><div class="reel"><i></i></div><b>Freshly baked</b></div>
    <button autofocus>Skip intro ${icon("next")}</button>`;
  document.body.append(frame);
  const movie = frame.querySelector("video"),
    bar = frame.querySelector("i"),
    caption = frame.querySelector("b");
  let tick,
    done = false;
  const exit = () => {
    if (done) return;
    done = true;
    clearTimeout(timeout);
    cancelAnimationFrame(tick);
    movie.pause();
    window.removeEventListener("hashchange", exit);
    reduced.removeEventListener("change", exit);
    frame.classList.add("curtain");
    setTimeout(
      () => {
        frame.close();
        frame.remove();
      },
      reduced.matches ? 0 : 350,
    );
  };
  function animate() {
    const t = movie.currentTime;
    bar.style.transform = "scaleX(" + Math.min(1, t / 3.02) + ")";
    const label =
      t < 0.57
        ? "Freshly baked"
        : t < 1.25
          ? "Sliced to order"
          : t < 1.95
            ? "Add the crunch"
            : t < 2.55
              ? "The finishing touch"
              : "Fresh from the deli";
    if (caption.textContent !== label) caption.textContent = label;
    if (!done) tick = requestAnimationFrame(animate);
  }
  const timeout = setTimeout(exit, 4800);
  frame.querySelector("button").onclick = movie.onended = exit;
  frame.oncancel = (e) => {
    e.preventDefault();
    exit();
  };
  window.addEventListener("hashchange", exit);
  reduced.addEventListener("change", exit);
  frame.showModal();
  movie.muted = true;
  // A cached 404 can outlive a Pages deployment. Retry the stable media URL once.
  async function start() {
    try {
      await movie.play();
    } catch {
      if (done || !movie.error) return exit();
      movie.src = "media/sub.mp4";
      try {
        await movie.play();
      } catch {
        return exit();
      }
    }
    if (done) return;
    try {
      sessionStorage.setItem("deli.opened", "yes");
    } catch {}
    movie.onerror = exit;
    animate();
  }
  start();
}
