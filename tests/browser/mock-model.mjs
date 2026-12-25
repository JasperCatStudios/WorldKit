// A stand-in for a model: remembers every request and answers with what /say was given.
import http from 'node:http';
let say = 'A plain answer.'; let log = [];
http.createServer((q, r) => { let b = ''; q.on('data', d => { b += d; }); q.on('end', () => {
  const json = (o) => { r.setHeader('content-type', 'application/json'); r.end(JSON.stringify(o)); };
  if (q.url === '/say') { say = b; return json({}); } if (q.url === '/log') { const o = log; log = []; return json(o); }
  if (q.url.endsWith('/models')) return json({ data: [{ id: 'mock' }] });
  let o = {}; try { o = JSON.parse(b); } catch {} log.push(o);
  if (o.stream) { r.setHeader('content-type', 'text/event-stream'); r.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: say } }] })}\n\n`); r.end('data: [DONE]\n\n'); return; }
  json({ id: 'x', object: 'chat.completion', choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: say } }], usage: {} });
}); }).listen(8198, '127.0.0.1');
