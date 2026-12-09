import { createReadStream, existsSync, statSync } from 'fs';
import { createServer } from 'http';
import { extname, join, normalize } from 'path';
import { buildConsumerHost } from './build-consumer-host.mjs';

const TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.map': 'application/json; charset=utf-8',
};

const port = Number(process.argv[2] ?? 4178);
const root = buildConsumerHost();

createServer((request, response) => {
    const path = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;
    // Normalised and confirmed inside the served directory before anything is read from disk.
    const file = normalize(join(root, path === '/' ? 'index.html' : path));
    if (!file.startsWith(root + '/') && file !== join(root, 'index.html')) {
        response.writeHead(403).end('Forbidden');
        return;
    }
    if (!existsSync(file) || !statSync(file).isFile()) {
        response.writeHead(404).end('Not found');
        return;
    }

    response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(response);
}).listen(port, '127.0.0.1', () => {
    process.stdout.write(`The consumer host is served from ${root} on ${port}\n`);
});
