import { createConnection, createServer } from "node:net";
import { once } from "node:events";
// Interrupt only the disposable test clients. The Redis process and other
// connections are never modified.
export async function brokerLink() {
  let available = true;
  const sockets = new Set();
  const relay = createServer((socket) => {
    if (!available) {
      socket.destroy();
      return;
    }
    const upstream = createConnection(16379, "127.0.0.1");
    const close = () => {
      socket.destroy();
      upstream.destroy();
      sockets.delete(socket);
    };
    sockets.add(socket);
    for (const s of [upstream, socket]) {
      s.on("error", close);
      s.on("close", close);
    }
    socket.pipe(upstream).pipe(socket);
  });
  relay.listen(0, "127.0.0.1");
  await once(relay, "listening");
  return {
    url: "redis://127.0.0.1:" + relay.address().port,
    outage() {
      available = false;
      for (const sock of sockets) sock.destroy();
    },
    restore() {
      available = true;
    },
    close() {
      this.outage();
      relay.close();
    },
  };
}
