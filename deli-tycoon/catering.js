// One optional hands-on contract per day. Shop time is paused during assembly.
import { icon } from "./icons.js?v=1";
const menu = ["Ham", "Cheddar", "Lettuce", "Tomato", "Pickles", "Onion"];
const art = ["ham", "cheddar", "lettuce", "tomato", "pickles", "onion"];
const photo = (i) => `<img src="../dilly-deli/media/layers/${art[i]}.webp" alt="">`;
export const bonus = (s) => s.cities * 75 + s.menu * 25;
export function catering({ show, close, game, save, chime, refresh }) {
  let left = 0,
    order = 0,
    position = 0,
    recipe = [],
    startedAt = 0,
    running = false;
  const $ = (q) => document.querySelector(q);
  function offer() {
    if (game().catered) return;
    show(
      "offer",
      "Catering call",
      "Today's special",
      `
    <div class="ingredients">${menu.map((n, i) => photo(i)).join("")}</div>
    <p>Make three custom subs in 18 seconds. Pick the pictured ingredients in order, from left to right. A wrong pick costs one second.</p>
    <p>Earn <b>$${bonus(game())}</b> for a complete order. One attempt per day. The shop clock pauses while you cook.</p>`,
      '<button data-act="close">Later</button><button class="green" data-act="accept">Accept order</button>',
    );
  }
  function next() {
    recipe = [];
    const options = [0, 1, 2, 3, 4, 5];
    while (recipe.length < 3) recipe.push(...options.splice(Math.floor(Math.random() * options.length), 1));
    position = 0;
    $("#modal-title").textContent = "Sub " + (order + 1) + " of 3";
    $("#recipe").innerHTML = recipe.map((i) => `<span>${menu[i]}</span>`).join(icon("next"));
  }
  function begin() {
    const s = game();
    if (s.catered) return;
    s.catered = true;
    save();
    left = 18;
    order = 0;
    running = true;
    show(
      "kitchen",
      "Sub 1 of 3",
      "Catering · +$" + bonus(s),
      `
   <output id="seconds">18.0s</output>
   <progress id="seconds-bar" max="18" value="18"></progress>
   <div id="recipe"></div>
   <div id="prep">${menu.map((name, i) => `<button data-ingredient="${i}">${photo(i)}<b>${name}</b></button>`).join("")}</div>`,
      '<button data-act="forfeit">Forfeit order</button>',
      false,
    );
    next();
    chime(524, 740);
    startedAt = performance.now();
  }
  function finish(success) {
    if (!running) return;
    running = false;
    const s = game();
    if (success) {
      const prize = bonus(s);
      s.cash += prize;
      s.book.prizes += prize;
      chime(523, 659, 783, 1046);
    }
    show(
      "result",
      success ? "Order up!" : "Order missed",
      "Catering",
      success
        ? `<p>All three subs delivered. You earned <b>$${bonus(s)}</b> for the shop.</p>`
        : "<p>No charge. A new order arrives tomorrow.</p>",
      '<button data-act="close" class="green">Back to shop</button>',
    );
    refresh();
  }
  function step(now) {
    if (!running) return;
    if (!document.hidden) left -= Math.max(0, now - startedAt) / 1000;
    startedAt = now;
    if (left <= 0) return finish(false);
    $("#seconds").textContent = left.toFixed(1) + "s";
    $("#seconds-bar").value = left;
  }
  function pick(i) {
    step(performance.now());
    if (!running) return;
    if (i !== recipe[position]) {
      left--;
      chime(141);
      step(performance.now());
      return;
    }
    chime(490 + position * 130);
    $("#recipe").querySelectorAll("span")[position].classList.add("done");
    if (++position === 3) {
      if (++order === 3) finish(true);
      else next();
    }
  }
  document.addEventListener("visibilitychange", () => {
    startedAt = performance.now();
  });
  return { offer, begin, pick, step, forfeit: () => finish(false) };
}
