// k6 run -e TOKEN=... -e DOC_ID=... loadtest/ws-sync.js
import ws from "k6/ws";
import { check } from "k6";

export const options = { vus: 10, duration: "30s" };

const WS_URL = `${__ENV.WS_URL || "ws://localhost:8080"}/ws/docs/${__ENV.DOC_ID}`;
const params = { headers: { "Sec-WebSocket-Protocol": `collabspace, token.${__ENV.TOKEN}` } };

export default function () {
  const res = ws.connect(WS_URL, params, (socket) => {
    socket.on("message", () => socket.close());
    socket.setTimeout(() => socket.close(), 5000);
  });
  check(res, { connected: (r) => r && r.status === 101 });
}
