export const service = "https://dilly-deli-counter.boiledchipmunk16.chatgpt.site";
// Keep the static catalog available while the hosted counter is owner-only.
export const connected = false;
export async function api(path, data) {
  const response = await fetch(service + "/api/" + path, {
    method: data ? "POST" : "GET",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    redirect: "error",
    cache: "no-store",
    ...(data ? { body: JSON.stringify(data), headers: { "Content-Type": "application/json" } } : {}),
    signal: AbortSignal.timeout(data ? 16000 : 4500),
  });
  const json = await response.json();
  if (!response.ok) throw Error(json.error || "The kitchen is offline.");
  return json;
}
