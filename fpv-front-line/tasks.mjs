import { dist, clamp, event } from "./world.mjs?v=1";

// The civilian council exchanges local reports for relief and an intact village.
export function council(w) {
  return w.trust >= 60 ? "Cooperating" : w.trust < 30 ? "Withholding supplies" : "Neutral";
}
export function assignment(w, players) {
  const job = w.job,
    team = w.teams[0];
  if (job) {
    const post = w.posts[job.sector];
    const complete =
      job.type === "relief"
        ? post.stock > job.stock
        : job.type === "defend"
          ? w.t >= job.end && post.side === 1
          : post.side === 1;
    if (complete) {
      team.stock += 5;
      team.score += 3;
      for (const p of players) p.xp += 10;
      w.trust = clamp(w.trust + 5, 0, 100);
      event(w, "completed", post, job.title);
    } else if (w.t >= job.end || (job.type === "defend" && post.side !== 1)) {
      w.trust = clamp(w.trust - 4, 0, 100);
    } else return;
    w.job = null;
    w.nextJob = w.t + 6;
  }
  if (w.t < (w.nextJob || 0)) return;
  const choices = w.posts.map((p, sector) => {
    const danger = w.units.filter((u) => u.side < 0 && u.hp && dist(u, p) < 48).length;
    const relief = p.side === 1 && p.stock < 7;
    const type = relief ? "relief" : p.side === 1 ? "defend" : "take";
    const priority = relief
      ? 3 - p.stock * 0.12
      : type === "defend"
        ? 0.38 * danger
        : 1.5 - Math.abs(p.control) * 0.4;
    return {
      sector,
      type,
      priority,
      stock: p.stock,
      title: { defend: "Hold ", relief: "Resupply ", take: "Capture " }[type] + p.name,
    };
  });
  w.job = { ...choices.sort((a, b) => b.priority - a.priority)[0], end: w.t + 55 };
}
