// Spike for issue #482: forward ports on the container's loopback to the host,
// so a browser on a bridge network can open the addresses it would open on the
// host. Raw TCP, so the Broker's TLS, SNI and certificate pass through as they
// are.
//
//   node forward.mjs <target host> <port> [<port>...]

import net from "node:net";

const [target, ...ports] = process.argv.slice(2);

for (const port of ports.map(Number)) {
  net
    .createServer((client) => {
      const upstream = net.connect(port, target);
      client.pipe(upstream).pipe(client);
      const end = () => {
        client.destroy();
        upstream.destroy();
      };
      client.on("error", end);
      upstream.on("error", end);
    })
    .listen(port, "127.0.0.1", () =>
      console.log(`[forward] 127.0.0.1:${port} -> ${target}:${port}`),
    );
}
