// Use the same pointer and selection path for a mouse, a pen and a finger.
// Capturing the original target preserves ordinary label taps below the threshold.
export function ingredientDrag(root, idleHint, onDrop) {
  const controller = new AbortController();
  const { signal } = controller;
  let drag,
    feedbackTimer,
    suppressClick = false;
  function start(e) {
    if (drag || !e.isPrimary || e.button !== 0) return;
    suppressClick = false;
    const source = e.target.closest("[data-ingredient], .layer-handle");
    if (!source) return;
    const removal = source.classList.contains("layer-handle");
    const key = removal ? source.parentElement.dataset.name : source.dataset.ingredient;
    const tile = root.querySelector(`[data-ingredient="${key}"]`);
    if (!tile) return;
    const stage = root.querySelector(".showcase");
    const input = tile.querySelector("input");
    const name = tile.querySelector(".food-name").textContent;
    drag = {
      id: e.pointerId,
      origin: e.target,
      x: e.clientX,
      y: e.clientY,
      source,
      input,
      stage,
      name,
      removal,
      tile,
      target: removal ? stage.querySelector(".viewer") : stage,
      hint: stage.querySelector(".drag-hint"),
    };
    clearTimeout(feedbackTimer);
    drag.hint.textContent = idleHint();
    e.target.setPointerCapture(e.pointerId);
  }
  function lift(d) {
    const ghost = document.createElement("div");
    ghost.className = "flying-food";
    ghost.setAttribute("aria-hidden", "true");
    const img = d.tile.querySelector("img").cloneNode();
    const label = document.createElement("b");
    label.textContent = d.name;
    ghost.append(img, label);
    document.body.append(ghost);
    d.ghost = ghost;
    d.source.classList.add("lifted");
    d.stage.classList.add(d.removal ? "take-off" : "put-on");
    d.stage.querySelector(".bin").textContent = "Drop here to remove " + d.name;
    document.body.classList.add("carrying-food");
  }
  function over(d, e) {
    return d.target.contains(document.elementFromPoint(e.clientX, e.clientY));
  }
  function move(e) {
    const d = drag;
    if (!d || d.id !== e.pointerId) return;
    if (!d.ghost) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 7) return;
      lift(d);
    }
    e.preventDefault();
    const valid = over(d, e);
    const x = Math.max(75, Math.min(innerWidth - 75, e.clientX));
    const y = Math.max(50, e.clientY - (e.pointerType === "touch" ? 60 : 18));
    d.ghost.style.transform = `translate3d(${x}px, ${y}px,0) translate(-50%, -50%)`;
    if (d.valid === valid) return;
    d.valid = valid;
    d.stage.classList.toggle("over-deli", valid);
    d.hint.textContent = d.removal
      ? "Drag to the remove area below"
      : valid
        ? d.input.checked
          ? d.name + " is already on your sub"
          : "Release to add " + d.name
        : "Drop " + d.name + " onto your sub";
  }
  function finish(e) {
    const d = drag;
    if (!d || (e?.pointerId != null && d.id !== e.pointerId)) return;
    drag = null;
    if (d.origin.hasPointerCapture(d.id)) d.origin.releasePointerCapture(d.id);
    if (!d.ghost) return;
    // A captured pointer can generate a label click even when released elsewhere.
    suppressClick = true;
    const accepted = e?.type === "pointerup" && over(d, e);
    d.ghost.remove();
    d.source.classList.remove("lifted");
    d.stage.classList.remove("take-off", "put-on", "over-deli");
    d.hint.textContent = idleHint();
    document.body.classList.remove("carrying-food");
    if (accepted && onDrop(d.input, d.removal)) {
      d.hint.textContent = d.name + (d.removal ? " removed" : " added");
      feedbackTimer = setTimeout(() => {
        d.hint.textContent = idleHint();
      }, 1600);
    }
  }
  root.addEventListener("pointerdown", start, { signal });
  root.addEventListener("pointermove", move, { signal });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
    root.addEventListener(type, finish, { signal });
  root.addEventListener(
    "click",
    (e) => {
      if (suppressClick && e.detail > 0) {
        suppressClick = false;
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    { capture: true, signal },
  );
  window.addEventListener("blur", finish, { signal });
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape") finish();
    },
    { signal },
  );
  return () => {
    clearTimeout(feedbackTimer);
    finish();
    controller.abort();
  };
}
