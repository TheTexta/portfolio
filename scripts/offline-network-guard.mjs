import http from "node:http";
import https from "node:https";
import net from "node:net";
import tls from "node:tls";
import http2 from "node:http2";
import { syncBuiltinESMExports } from "node:module";
import { basename } from "node:path";

const deny = () => {
  throw new Error("Network disabled for offline verification");
};
globalThis.fetch = deny;
for (const transport of [http, https]) {
  transport.request = deny;
  transport.get = deny;
}
net.connect = deny;
net.createConnection = deny;
// Turbopack passes a loopback IPC port to its PostCSS and loader workers.
if (
  process.env.PORTFOLIO_TURBOPACK_IPC === "1" &&
  basename(process.argv[1] ?? "").startsWith("pool_entry-[turbopack-node]_")
) {
  const connect = net.Socket.prototype.connect;
  const port = Number(process.argv[2]);
  net.createConnection = (options) => {
    if (options?.host !== "127.0.0.1" || options.port !== port) deny();
    return connect.call(new net.Socket(), port, "127.0.0.1");
  };
}
net.Socket.prototype.connect = deny;
tls.connect = deny;
http2.connect = deny;
syncBuiltinESMExports();
