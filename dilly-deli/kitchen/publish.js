// A post and its uploads land together in a single fast-forward-only commit.
const api = "https://api.github.com/repos/the-real-dilly/dillion";
const catalog = "dilly-deli/posts.json";
const headers = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
export async function publish({ token, original, entry, uploads, report }) {
  async function request(path, method = "GET", data) {
    const res = await fetch(api + path, {
      method,
      cache: "no-store",
      redirect: "error",
      credentials: "omit",
      headers: { ...headers, Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: data ? JSON.stringify(data) : undefined,
    });
    if (!res.ok) {
      if (res.status === 401) throw Error("GitHub rejected the token. Check its expiration and try again.");
      if (res.status === 403 || res.status === 404)
        throw Error(
          "Check that your token has Contents read and write access to the-real-dilly/dillion and permission to update main.",
        );
      if (res.status === 409 || res.status === 422)
        throw Error(
          "GitHub declined the update. Check for newer edits or branch restrictions and reopen the post before retrying.",
        );
      throw Error(
        "GitHub did not complete this request (HTTP " +
          res.status +
          "). Check the repository before retrying.",
      );
    }
    return res.json();
  }
  report("Checking the latest posts on GitHub…");
  const head = await request("/git/ref/heads/main");
  const parent = head.object.sha;
  const base = await request("/git/commits/" + parent);
  const data = await request("/contents/" + catalog + "?ref=" + parent);
  if (!data.content) throw Error("The catalog could not be loaded. No changes were published.");
  const raw = Uint8Array.from(atob(data.content), (c) => c.charCodeAt(0));
  const list = JSON.parse(new TextDecoder().decode(raw));
  const id = (original || entry).id;
  const index = list.findIndex((p) => p.id === id);
  if (original ? index < 0 || JSON.stringify(original) !== JSON.stringify(list[index]) : index !== -1)
    throw Error(
      "This post changed on GitHub. Copy your edits, refresh the editor and compare with the newest version before publishing.",
    );
  if (index >= 0) list.splice(index, 1);
  if (entry) {
    const at = !original || (!original.featured && entry.featured) ? 0 : index;
    list.splice(at, 0, entry);
  }
  const tree = [];
  for (const { path, file } of uploads) {
    report("Uploading " + file.name + "…");
    const content = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(Error("Could not read the selected file."));
      reader.onload = () => resolve(reader.result.split(",")[1]);
      reader.readAsDataURL(file);
    });
    const blob = await request("/git/blobs", "POST", { encoding: "base64", content });
    tree.push({ path: "dilly-deli/" + path, mode: "100644", type: "blob", sha: blob.sha });
  }
  tree.push({ path: catalog, mode: "100644", type: "blob", content: JSON.stringify(list, null, 2) + "\n" });
  report("Saving the post and media together…");
  const root = await request("/git/trees", "POST", { base_tree: base.tree.sha, tree });
  const message =
    (entry ? (original ? "Update" : "Publish") : "Remove") +
    " Dilly Deli post — " +
    (entry || original).title;
  const commit = await request("/git/commits", "POST", { tree: root.sha, parents: [parent], message });
  await request("/git/refs/heads/main", "PATCH", { sha: commit.sha, force: false });
  return { list, sha: commit.sha };
}
