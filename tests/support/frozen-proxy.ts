import { connect, createServer, type Server, type Socket } from 'node:net';

/**
 * Proxy TCP que pode congelar: o banco "pendurado" sem derrubar a conexao.
 *
 * Congelado, o proxy para de repassar bytes nos dois sentidos e mantem os sockets abertos, que e o
 * que acontece com a rede travada ou o banco num failover: o cliente nao recebe erro, so silencio.
 */
export class FrozenProxy {
  private server: Server | undefined;
  private frozen = false;
  private readonly sockets = new Set<Socket>();

  constructor(
    private readonly upstreamHost: string,
    private readonly upstreamPort: number,
  ) {}

  get port(): number {
    const address = this.server?.address();
    if (address === null || address === undefined || typeof address === 'string') {
      throw new Error('FrozenProxy is not listening');
    }
    return address.port;
  }

  async start(): Promise<this> {
    this.server = createServer((client) => {
      const upstream = connect(this.upstreamPort, this.upstreamHost);
      for (const [source, target] of [
        [client, upstream],
        [upstream, client],
      ] as const) {
        this.sockets.add(source);
        source.on('error', () => undefined);
        source.on('data', (data) => {
          if (!this.frozen) target.write(data);
        });
        source.on('close', () => target.destroy());
      }
    });
    await new Promise<void>((resolve) => this.server?.listen(0, '127.0.0.1', resolve));
    return this;
  }

  freeze(): void {
    this.frozen = true;
  }

  async close(): Promise<void> {
    for (const socket of this.sockets) socket.destroy();
    const server = this.server;
    if (server === undefined) return;
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
  }
}
