// Loaded in the disposable build and its Node workers, never in the application.
import http from "node:http";
import https from "node:https";
import net from "node:net";
import tls from "node:tls";
import http2 from "node:http2";
import { syncBuiltinESMExports } from "node:module";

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
net.Socket.prototype.connect = deny;
tls.connect = deny;
http2.connect = deny;
syncBuiltinESMExports();
