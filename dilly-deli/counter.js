import { icon, esc } from "./icons.js?v=1";
import { ingredientDrag } from "./drag.js?v=1";
import { api, connected } from "./service.js?v=1";
import { cost, money, defaults, groups, ingredients, normalize, states, slotLabel } from "./menu.js?v=1";
const preset = () => ({
  size: "whole",
  bread: "sesame",
  meats: ["ham", "salami"],
  cheese: "provolone",
  toppings: ["tomato", "onion", "lettuce"],
  sauce: "mayo",
  qty: 1,
});
const storage = "dilly.bag.1";
function load(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}
let bag = [];
try {
  bag = load(storage, []).map(normalize);
} catch {}
let sub = preset(),
  edit = -1;
const amount = () => bag.reduce((n, i) => n + i.qty, 0);
const file = (k) => "media/layers/" + k + ".webp?v=1";
const multiple = (k) => k === "meats" || k === "toppings";
const weight = {
  base: 7,
  grain: 7,
  ham: 4.9,
  salami: 4.9,
  turkey: 4.9,
  cheddar: 2.3,
  provolone: 2.3,
  tomato: 3.3,
  lettuce: 3.6,
  pickles: 2.25,
  onion: 1.75,
  mayo: 1.75,
  mustard: 1.75,
  white: 12,
  wheat: 12,
  sesame: 12,
};
function choice(key, k, name) {
  const type = multiple(key) ? "checkbox" : "radio";
  const checked = multiple(key) ? sub[key].includes(k) : sub[key] === k;
  const tile = weight[k] ? `data-ingredient="${k}"` : "";
  const photo = tile
    ? `<i class="food-photo" aria-hidden="true"><img alt="" draggable="false" src="${file(k)}"></i>`
    : "";
  return `<label ${tile}><input type="${type}" name="${key}" value="${k}" ${checked ? "checked" : ""}><span>${photo}<span class="food-name">${name}</span>${key === "size" ? ` <b data-price="${k}"></b>` : ""}</span></label>`;
}
export function counter(main, message) {
  let m = { ...defaults, slots: [] },
    cancelled = false,
    spread = false,
    active = false,
    tracking,
    beforeClear;
  const $ = (s) => main.querySelector(s);
  const total = () => bag.reduce((a, b) => a + cost(b, m), 0);
  const hint = () =>
    spread ? "Drag a filling down to remove it" : "Drag ingredients here or tap to choose";
  const bar = () => `<div class="counter-head"><a href="#home" class="more">${icon("left")} Dilly Deli</a>
  <div>${load("dilly.ticket", null) ? '<button data-act="track">Track order</button>' : ""}
  <button class="btn red" data-act="bag">Bag (${amount()})</button></div></div>`;
  function build() {
    clearTimeout(tracking);
    beforeClear = null;
    main.innerHTML = `<section class="wrap counter">${bar()}<div class="studio">
    <aside class="showcase"><div class="eyebrow">${icon("star")} Dilly Deli ${icon("star")}</div>
    <h1>Build your sub</h1>
    <p class="drag-hint" role="status">${hint()}</p><div class="spotlight"><div class="stack" role="img"></div></div>
    <div class="viewer"><button data-act="clear">Clear fillings</button><button data-act="play">${icon("play")} Watch it stack</button><button data-act="layers" aria-pressed="${spread}">${spread ? "Close layers" : "Split layers"}</button><span class="bin"></span></div></aside>
    <div class="pick"><div class="notice" role="status"></div>
      ${Object.entries(groups)
        .map(
          ([key, [label, options]]) => `<fieldset data-group="${key}"><legend>${label}</legend>
      ${key === "meats" ? '<small class="extra"></small>' : ""}
      <div class="choices">${Object.entries(options)
        .map(([k, name]) => choice(key, k, name))
        .join("")}</div></fieldset>`,
        )
        .join("")}
    <div class="add"><div class="qty"><button data-act="less" aria-label="One fewer sub">−</button><output>${sub.qty}</output><button data-act="more" aria-label="One more sub">+</button></div>
    <button class="btn red" data-act="add"></button></div></div>
    </div></section>`;
    update();
    stack(true);
  }
  function update() {
    $(".notice").textContent =
      m.open && m.slots.length
        ? "Pickup at " + m.address
        : connected
          ? "Pickup is closed. Try the builder and save a bag for later."
          : "Menu preview · Sample prices. Pickup ordering is closed.";
    $(".extra").textContent = "One included · " + money(m.extra) + " per additional meat";
    for (const size of ["half", "whole"]) $('[data-price="' + size + '"]').textContent = money(m[size]);
    const clear = $('[data-act="clear"]');
    clear.textContent = beforeClear ? "Undo clear" : "Clear fillings";
    clear.disabled =
      !beforeClear &&
      !sub.meats.length &&
      !sub.toppings.length &&
      sub.cheese === "none" &&
      sub.sauce === "dry";
    $("output").textContent = sub.qty;
    $('[data-act="add"]').textContent =
      (edit < 0 ? "Add to bag" : "Update bag") + " · " + money(cost(sub, m));
    $('[data-act="less"]').disabled = sub.qty === 1;
    $('[data-act="more"]').disabled = sub.qty === 8;
  }
  function stack(replay = false) {
    const scene = $(".stack");
    const order = [
      sub.bread === "wheat" ? "grain" : "base",
      ...sub.meats,
      sub.cheese,
      ...["tomato", "pickles", "onion", "lettuce"].filter((k) => sub.toppings.includes(k)),
      sub.sauce,
      sub.bread,
    ].filter((k) => weight[k]);
    const height = order.reduce((v, k) => v + weight[k], 0);
    const gap = spread ? Math.min(7, (72 - height) / (order.length - 1)) : 0;
    let y = (height + gap * (order.length - 1)) / 2;
    scene.setAttribute("aria-label", ingredients(sub));
    scene.classList.toggle("small", sub.size === "half");
    scene.classList.toggle("spread", spread);
    if (replay) scene.replaceChildren();
    for (const node of Array.from(scene.children)) if (!order.includes(node.dataset.name)) node.remove();
    order.forEach((k, i) => {
      const old = scene.querySelector('[data-name="' + k + '"]');
      const node = old || document.createElement("div");
      node.style.zIndex = i + 1;
      if (i === 0) y -= weight[k];
      else if (i !== order.length - 1) y -= weight[k] / 2;
      node.style.top = 50 + y / 0.9 + "%";
      if (!old) {
        node.dataset.name = k;
        node.innerHTML = `<img alt="" draggable="false" src="${file(k)}" style="--wait:${replay ? i * 0.155 : 0}s">`;
        if (i > 0 && i < order.length - 1) {
          const grip = document.createElement("i");
          grip.className = "layer-handle";
          grip.title = "Drag to remove " + $('[data-ingredient="' + k + '"] .food-name').textContent;
          node.append(grip);
        }
        scene.append(node);
      }
      // Limit the grab area to this ingredient's visible band. Layer images overlap.
      const grip = node.querySelector(".layer-handle");
      if (grip) grip.style.height = ((weight[k] + gap) * 770) / 364 + "%";
      y -= (i === 0 ? 0 : weight[k] / 2) + gap;
    });
  }
  function checkout() {
    clearTimeout(tracking);
    const open = m.open && m.slots.length;
    main.innerHTML = `<section class="wrap counter bag">${bar()}<h1>Your bag</h1>
    ${
      bag
        .map(
          (s, i) => `<article><div><h3>${s.qty} × Custom sub</h3><p>${ingredients(s)}</p>
    <button class="more" data-act="edit" data-i="${i}">Edit</button> <button class="more" data-act="remove" data-i="${i}">Remove</button></div><strong>${money(cost(s, m))}</strong></article>`,
        )
        .join("") || "<p>Your bag is empty.</p>"
    }
    <button class="more" data-act="new">＋ Build another sub</button>
    ${
      !bag.length
        ? ""
        : `<h2>Total · ${money(total())}</h2>${
            open
              ? `<form id="checkout">
    <h3>Pickup at ${esc(m.address)}</h3><p>Pay at pickup. The kitchen will review your request. Please contact the deli about allergies before ordering.</p>
    <label>Pickup time<select name="pickup" required><option value="">Choose a time</option>${m.slots.map((t) => `<option value="${esc(t)}">${esc(slotLabel(t))}</option>`).join("")}</select></label>
    <label>Name<input name="name" required maxlength="70" autocomplete="name"></label>
    <label>Phone number<input type="tel" name="phone" required autocomplete="tel" maxlength="24"></label>
    <label>Kitchen instructions (optional)<textarea name="note" maxlength="240"></textarea></label>
    <p>Only the kitchen sees your contact details. This device saves your order number for tracking.</p>
    <button class="btn red">Place pickup order · ${money(total())}</button><p role="alert"></p></form>`
              : '<div class="notice">Pickup is closed. Your bag is saved on this device. No order has been sent.</div>'
          }`
    }
    </section>`;
    window.scrollTo(0, 0);
    const form = $("#checkout");
    if (form)
      form.onsubmit = async (e) => {
        e.preventDefault();
        if (active) return;
        active = true;
        const id = load("dilly.pending", null) || crypto.randomUUID();
        save("dilly.pending", id);
        form.querySelector("button").disabled = true;
        form.querySelector('[role="alert"]').textContent = "Sending to the kitchen…";
        try {
          const data = await api("orders", {
            ...Object.fromEntries(new FormData(form)),
            items: bag,
            total: total(),
            revision: m.revision,
            id,
          });
          save("dilly.ticket", id);
          save("dilly.pending", null);
          save(storage, (bag = []));
          sub = preset();
          edit = -1;
          if (!cancelled) track(data);
        } catch (error) {
          form.querySelector('[role="alert"]').textContent =
            error.message + " Retry here to check the same order.";
          form.querySelector("button").disabled = false;
        } finally {
          active = false;
        }
      };
  }
  async function track(result) {
    clearTimeout(tracking);
    main.innerHTML = `<section class="wrap counter bag">${bar()}<h1>Order status</h1><div class="progress" role="status">Checking the kitchen…</div><button data-act="new" class="more">Build a sub</button></section>`;
    const target = $(".progress");
    try {
      const order = result || (await api("track", { id: load("dilly.ticket", null) }));
      if (cancelled || !target.isConnected) return;
      target.innerHTML = `<h2>#${esc(order.ticket)} · ${esc(states[order.status])}</h2><p>${esc(slotLabel(order.pickup))} · ${money(order.total)}</p><button class="more" data-act="track">Refresh status</button>`;
      if (!["picked", "cancelled"].includes(order.status)) tracking = setTimeout(() => track(), 20000);
    } catch {
      target.textContent = "Unable to check this order. Try again later.";
    }
  }
  const endDragging = ingredientDrag(main, hint, (input, removing) => {
    if (removing && !multiple(input.name)) {
      input = $(input.name === "cheese" ? 'input[value="none"]' : 'input[value="dry"]');
    }
    const checked = !(removing && multiple(input.name));
    if (input.checked === checked) return;
    input.checked = checked;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  });
  main.onchange = (e) => {
    const { name, value, checked } = e.target;
    if (!Object.hasOwn(groups, name)) return;
    if (name !== "size" && name !== "bread") beforeClear = null;
    sub[name] = multiple(name)
      ? checked
        ? [...sub[name], value]
        : sub[name].filter((v) => v !== value)
      : value;
    update();
    stack();
  };
  main.onclick = (e) => {
    const b = e.target.closest("[data-act]");
    if (!b || active) return;
    const act = b.dataset.act,
      i = Number(b.dataset.i);
    if (act === "clear") {
      if (beforeClear) {
        Object.assign(sub, beforeClear);
        beforeClear = null;
      } else {
        const { meats, toppings, sauce, cheese } = sub;
        beforeClear = { meats, toppings, sauce, cheese };
        Object.assign(sub, { meats: [], toppings: [], sauce: "dry", cheese: "none" });
      }
      for (const input of main.querySelectorAll(".choices input")) {
        const value = sub[input.name];
        input.checked = multiple(input.name) ? value.includes(input.value) : value === input.value;
      }
      update();
      stack();
    }
    if (act === "layers") {
      spread = !spread;
      b.setAttribute("aria-pressed", spread);
      b.textContent = spread ? "Close layers" : "Split layers";
      $(".drag-hint").textContent = hint();
      stack();
    }
    if (act === "play") stack(true);
    if (act === "less" || act === "more") {
      sub.qty += act === "less" ? -1 : 1;
      update();
    }
    if (act === "add") {
      try {
        normalize(sub);
      } catch (error) {
        return message(error.message);
      }
      if (amount() + sub.qty - (bag[edit]?.qty || 0) > 8) return message("Up to 8 subs per order");
      if (edit < 0) bag.push(sub);
      else bag[edit] = sub;
      save(storage, bag);
      edit = -1;
      sub = preset();
      checkout();
    }
    if (act === "bag") checkout();
    if (act === "track") track();
    if (act === "remove") {
      bag.splice(i, 1);
      save(storage, bag);
      edit = -1;
      checkout();
    }
    if (act === "edit" || act === "new") {
      edit = act === "edit" ? i : -1;
      sub = edit < 0 ? preset() : structuredClone(bag[i]);
      build();
      window.scrollTo(0, 0);
    }
  };
  build();
  if (connected)
    api("menu")
      .then((menu) => {
        if (cancelled) return;
        m = menu;
        if ($(".stack")) update();
        else if ($(".bag") && !$(".progress")) checkout();
      })
      .catch(() => message("Pickup is offline. You can still build a sub."));
  return () => {
    cancelled = true;
    endDragging();
    clearTimeout(tracking);
    main.onchange = main.onclick = null;
  };
}
