import ws from "k6/ws";
import { check } from "k6";

export const options = {
  vus: 10,
  duration: "30s",
};

const WS_URL = __ENV.WS_URL || "ws://localhost:8080/ws/docs/demo-doc";

export default function () {
  const res = ws.connect(WS_URL, {}, function (socket) {
    socket.on("open", function () {
      socket.close();
    });
  });

  check(res, { "connected (or expected 501 stub)": (r) => r && (r.status === 101 || r.status === 501) });
}
