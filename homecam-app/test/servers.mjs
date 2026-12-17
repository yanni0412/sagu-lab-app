// 시험용 서버 두 개: 앱 파일(www) 서버 + 로컬 MQTT(WebSocket) 중계 서버
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { WebSocketServer, createWebSocketStream } from 'ws';

const require = createRequire(import.meta.url);
const aedesFactory = require('aedes');
const here = path.dirname(fileURLToPath(import.meta.url));
const WWW = path.resolve(here, '..', 'www');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.png': 'image/png' };

export async function startServers({ webPort = 18080, mqttPort = 18830 } = {}) {
  const web = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    let p = path.normalize(path.join(WWW, decodeURIComponent(u.pathname)));
    if (!p.startsWith(WWW)) return res.writeHead(403).end();
    if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
    if (!fs.existsSync(p)) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(p).pipe(res);
  });
  await new Promise((r) => web.listen(webPort, '127.0.0.1', r));

  const broker = typeof aedesFactory === 'function' ? aedesFactory() : await aedesFactory.createBroker();
  const stats = { published: 0, bytes: 0, topics: new Set(), sizes: new Set() };
  broker.on('publish', (packet, client) => {
    if (!client) return;
    stats.published++;
    stats.bytes += packet.payload.length;
    stats.topics.add(packet.topic);
    stats.sizes.add(packet.payload.length);
    stats.lastPayload = Buffer.from(packet.payload);
  });
  const mqttHttp = http.createServer();
  const wss = new WebSocketServer({ server: mqttHttp });
  wss.on('connection', (ws) => broker.handle(createWebSocketStream(ws)));
  await new Promise((r) => mqttHttp.listen(mqttPort, '127.0.0.1', r));

  return {
    web: `http://localhost:${webPort}`,
    relay: `ws://localhost:${mqttPort}/mqtt`,
    stats,
    async close() {
      wss.clients.forEach((c) => c.terminate());
      await new Promise((r) => wss.close(r));
      await new Promise((r) => mqttHttp.close(r));
      await new Promise((r) => broker.close(r));
      await new Promise((r) => web.close(r));
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = await startServers();
  console.log(`앱: ${s.web}  중계: ${s.relay}  (Ctrl+C 로 끄기)`);
}
