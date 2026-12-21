const $ = (sel) => document.querySelector(sel);
const res = await fetch("/enroll", { cache: "no-store" });
if (res.status === 403) {
  $("#sign").hidden = false;
  $("#hint").textContent = "Use the owner’s ChatGPT account to manage orders and posts.";
} else if (res.ok) {
  const { key, qr } = await res.json();
  if (key) {
    $("section").hidden = false;
    $("img").src = qr;
    $("code").textContent = key;
  }
  $("#hint").textContent = key
    ? "Scan this once with your authenticator app. Keep the setup key private."
    : "Enter your six-digit code to manage orders and posts.";
  $("form").hidden = false;
} else $("#hint").textContent = "Kitchen unavailable. Reload and try again.";
$("form").onsubmit = async (e) => {
  e.preventDefault();
  const button = $("button");
  button.disabled = true;
  const code = $("input").value;
  $("input").value = "";
  try {
    const res = await fetch("/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
    if (!res.ok) throw Error((await res.json()).error);
    location.replace("/kitchen/");
  } catch (error) {
    $("[role=alert]").textContent = error.message;
    button.disabled = false;
  }
};
