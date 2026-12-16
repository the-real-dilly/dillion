// The chart uses the same one-pixel-per-metre projection as waypoint selection.
function drawChart(ctx) {
  const tau = 2 * PI;
  ctx.save();
  const paper = ctx.createRadialGradient(300, 220, 32, 300, 220, 437);
  paper.addColorStop(0, "#f4deab");
  paper.addColorStop(0.78, "#d6ad73");
  paper.addColorStop(1, "#8f5429");
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 640, 530);
  ctx.strokeStyle = "#66451948";
  ctx.lineWidth = 0.75;
  for (let a = 0; a < 640; a += 40) {
    ctx.beginPath();
    ctx.moveTo(a, 0);
    ctx.lineTo(a, 530);
    ctx.moveTo(0, a);
    ctx.lineTo(640, a);
    ctx.stroke();
  }
  ctx.textAlign = "center";
  function circle(x, y, r) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, tau);
    ctx.stroke();
  }
  ctx.save();
  ctx.translate(95, 106);
  for (const r of [29, 35, 44, 66]) circle(0, 0, r);
  for (let j = 0; j < 16; j++) {
    ctx.rotate(PI / 8);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 850);
    ctx.stroke();
    if (j % 2) continue;
    ctx.beginPath();
    ctx.moveTo(-5, 0);
    ctx.lineTo(0, j % 4 ? -31 : -51);
    ctx.lineTo(5, 0);
    ctx.lineTo(0, 9);
    ctx.fillStyle = "#754222b0";
    ctx.fill();
  }
  ctx.restore();
  ctx.font = "700 17px Cinzel,Georgia";
  ctx.fillStyle = "#593c22";
  ctx.fillText("N", 95, 45);
  const dest = islands[goal];
  ctx.strokeStyle = "#893e2b";
  ctx.setLineDash([9, 6]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + 320, z + 423);
  ctx.lineTo(dest.x + 320, dest.z + 423);
  ctx.stroke();
  ctx.setLineDash([]);
  islands.forEach((i, k) => {
    const u = i.x + 320,
      v = i.z + 423;
    ctx.strokeStyle = "#966032";
    for (let r = 3; r >= 0; r--) {
      ctx.beginPath();
      for (let j = 0; j < 80; j++) {
        let a = (j * tau) / 80,
          rad = i.r + r * 5 + 3 * sin(a * 6 + k) + 2 * cos(a * 9 + k);
        ctx.lineTo(u + rad * cos(a), v + rad * sin(a));
      }
      ctx.closePath();
      ctx.lineWidth = r ? 0.7 : 2;
      ctx.stroke();
      if (!r) {
        ctx.fillStyle =
          mask & (1 << k) ? "#527361" : k === goal ? "#9b3823" : "#846134";
        ctx.fill();
      }
    }
    ctx.font = "700 18px Cinzel,Georgia";
    ctx.fillStyle = "#392316";
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#eccb93";
    ctx.strokeText(i.name, u, v + i.r + 29);
    ctx.fillText(i.name, u, v + i.r + 29);
    ctx.fillStyle = "#ffe5b2";
    ctx.font = "bold 26px Georgia";
    ctx.fillText(mask & (1 << k) ? "✓" : k === 3 ? "♛" : "✦", u, v + 9);
  });
  ctx.strokeStyle = "#71491b";
  ctx.lineWidth = 2;
  ctx.strokeRect(9, 9, 622, 512);
  ctx.translate(x + 320, z + 423);
  ctx.rotate(-heading);
  ctx.strokeStyle = "#fff3c6";
  ctx.fillStyle = "#0b3448";
  ctx.beginPath();
  ctx.moveTo(0, -18);
  ctx.lineTo(-11, 13);
  ctx.lineTo(0, 6);
  ctx.lineTo(11, 13);
  ctx.closePath();
  ctx.stroke();
  ctx.fill();
  ctx.restore();
}
