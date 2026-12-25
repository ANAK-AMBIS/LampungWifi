// Server production untuk Next. Tugas tambahannya satu: mencatat alamat pengunjung
// yang sebenarnya, karena Next menerima X-Forwarded-For apa pun dari pengunjung.
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import nextEnv from "@next/env";
import next from "next";
import { CLIENT_IP_HEADER, checkServerEnv, visitorIp } from "./src/lib/clientIp.js";

process.env.NODE_ENV = "production";
const dir = path.dirname(fileURLToPath(import.meta.url));
nextEnv.loadEnvConfig(dir, false);

const problems = checkServerEnv(process.env);
if (problems.length) {
  console.error("[env] Server tidak dijalankan:", problems.join("; "));
  process.exit(1);
}

const hops = Number(process.env.TRUSTED_PROXY_HOPS);
const port = Number(process.env.PORT ?? 3000);
process.env.BALAM_CLIENT_IP_READY = "1";

const app = next({ dev: false, dir, port });
const handle = app.getRequestHandler();
await app.prepare();

const server = createServer((request, response) => {
  const ip = visitorIp(request.headers["x-forwarded-for"], request.socket.remoteAddress, hops);
  request.headers[CLIENT_IP_HEADER] = ip;
  request.headers["x-forwarded-for"] = ip;
  handle(request, response);
});

server.listen(port, () => {
  console.log(`BalamWiFi web running on http://localhost:${port}`);
});

for (const signal of ["SIGTERM", "SIGINT"]) {
  process.once(signal, () => {
    server.close(() => process.exit(0));
    server.closeIdleConnections();
    setTimeout(() => process.exit(0), 5000).unref();
  });
}
