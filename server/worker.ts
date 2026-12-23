import { DurableObject } from 'cloudflare:workers';
import { Arcade, newPlayer, type Player, type Seat } from '../src/live/arcade';

interface Env { ARCADE: DurableObjectNamespace<LiveArcade> }
/** Only the real game may use it, and a copy running on a developer's own computer against a local server. */
const HOMES = ['https://plink-game.pages.dev', 'https://matthewbroatch.github.io'], LOCAL = /^http:\/\/([\w-]+\.)?localhost:\d+$/;
const MAX_PLAYERS = 1000;

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url), from = req.headers.get('Origin') ?? '', here = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    if (url.pathname !== '/live') return new Response('PLINK live races', { status: url.pathname === '/' ? 200 : 404 });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
    if (!HOMES.includes(from) && !(here && LOCAL.test(from))) return new Response('Not from here', { status: 403 });
    return env.ARCADE.get(env.ARCADE.idFromName('one')).fetch(req);
  },
};

/** One room for everybody: small enough that it never costs more than the free plan, even awake all day. It sleeps when nobody talks. */
export class LiveArcade extends DurableObject<Env> {
  private gone = new Set<WebSocket>();
  private seat = (ws: WebSocket): Seat => ({
    get: () => ws.deserializeAttachment() as Player, set: (p) => ws.serializeAttachment(p),
    tell: (m) => { try { ws.send(JSON.stringify(m)); } catch { /* hung up: close is on its way */ } },
    kick: (why) => { this.gone.add(ws); try { ws.close(1008, why); } catch { /* already gone */ } },
  });
  private arcade = new Arcade(() => this.ctx.getWebSockets().filter((w) => !this.gone.has(w)).map(this.seat));

  constructor(ctx: DurableObjectState, env: Env) { super(ctx, env); ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); }

  async fetch(): Promise<Response> {
    if (this.ctx.getWebSockets().length >= MAX_PLAYERS) return new Response('Full', { status: 503 });
    const { 0: client, 1: ws } = new WebSocketPair();
    this.ctx.acceptWebSocket(ws); ws.serializeAttachment(newPlayer(crypto.randomUUID()));
    return new Response(null, { status: 101, webSocket: client });
  }
  async webSocketMessage(ws: WebSocket, m: string | ArrayBuffer): Promise<void> { if (!this.gone.has(ws)) this.arcade.on(this.seat(ws), m); await this.clock(); }
  async webSocketClose(ws: WebSocket): Promise<void> { this.arcade.left(this.seat(ws)); this.gone.add(ws); try { ws.close(); } catch { /* closed already */ } await this.clock(); this.gone.delete(ws); }
  async webSocketError(ws: WebSocket): Promise<void> { this.arcade.left(this.seat(ws)); this.gone.add(ws); await this.clock(); }
  async alarm(): Promise<void> { await this.clock(); }
  private async clock(): Promise<void> {
    const next = this.arcade.tick(), set = await this.ctx.storage.getAlarm();
    if (next !== null && (set === null || next < set)) await this.ctx.storage.setAlarm(next + 50);
  }
}
