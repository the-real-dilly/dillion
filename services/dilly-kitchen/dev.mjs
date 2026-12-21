// In-memory kitchen for Sites preview only. No real identity, files or orders.
import { createServer } from "node:http";
import { fixture } from "./fixture.mjs";
import worker from "./dist/server/index.js";
const env = fixture();
const port = Number(process.env.PORT || process.argv[process.argv.indexOf("--port") + 1]) || 5173;
createServer(async (req, res) => {
  const headers = new Headers(req.headers);
  headers.set("oai-authenticated-user-id", "preview");
  headers.set("oai-authenticated-user-email", env.KITCHEN_OWNER_EMAIL);
  const origin = "http://" + req.headers.host;
  const request = new Request(origin + req.url, {
    method: req.method,
    headers,
    ...(req.method === "POST" ? { body: req, duplex: "half" } : {}),
  });
  const response = await worker.fetch(request, env);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}).listen(port, "0.0.0.0");
