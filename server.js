const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const server = http.createServer((req, res) => {
  let filePath = req.url === "/" ? "/index.html" : req.url;

  // Evitar rutas raras
  filePath = decodeURIComponent(filePath);

  const ext = path.extname(filePath);
  const contentType = MIME_TYPES[ext] || "application/octet-stream";

  const fullPath = path.join(PUBLIC_DIR, filePath);

  fs.readFile(fullPath, (err, content) => {
    if (err) {
      // Si el archivo no existe
      if (err.code === "ENOENT") {
        fs.readFile(path.join(PUBLIC_DIR, "index.html"), (err2, data) => {
          res.writeHead(404, { "Content-Type": "text/html" });
          res.end(data || "<h1>404 - Not Found</h1>");
        });
      } else {
        res.writeHead(500);
        res.end("Error interno del servidor");
      }
    } else {
      res.writeHead(200, { "Content-Type": contentType });
      res.end(content);
    }
  });
});


const PORT = process.env.PORT || 3000;
const DB_PATH = path.join(__dirname, 'db.json');
const PUBLIC_DIR = __dirname;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

const sessions = new Map();

const PLACEHOLDER_IMAGE = `data:image/svg+xml;utf8,${encodeURIComponent(`
<svg xmlns='http://www.w3.org/2000/svg' width='640' height='480' viewBox='0 0 640 480'>
  <defs>
    <linearGradient id='g' x1='0' y1='0' x2='1' y2='1'>
      <stop offset='0%' stop-color='#f3e8ff'/>
      <stop offset='100%' stop-color='#ddd6fe'/>
    </linearGradient>
  </defs>
  <rect width='640' height='480' fill='url(#g)'/>
  <text x='50%' y='46%' dominant-baseline='middle' text-anchor='middle' fill='#5b21b6' font-size='40' font-family='Arial'>Producto</text>
  <text x='50%' y='57%' dominant-baseline='middle' text-anchor='middle' fill='#7c3aed' font-size='25' font-family='Arial'>Sin imagen</text>
</svg>
`)}`;

function makeDefaultDb() {
  return {
    users: [
      { id: 'u-admin', username: 'judith', password: 'admin', role: 'admin' }
    ],
    products: [
      { id: crypto.randomUUID(), category: 'cakes', name: 'Torta de Chocolate', description: 'Bizcocho húmedo de cacao con ganache.', price: 22000, image: PLACEHOLDER_IMAGE },
      { id: crypto.randomUUID(), category: 'cakes', name: 'Torta Tres Leches', description: 'Suave, húmeda y cubierta con crema chantilly.', price: 20000, image: PLACEHOLDER_IMAGE },
      { id: crypto.randomUUID(), category: 'accessories', name: 'Topper Feliz Cumpleaños', description: 'Topper dorado reutilizable.', price: 9000, image: PLACEHOLDER_IMAGE },
      { id: crypto.randomUUID(), category: 'accessories', name: 'Vela Numérica', description: 'Vela decorativa de número para torta.', price: 4500, image: PLACEHOLDER_IMAGE }
    ]
  };
}

function ensureDb() {
  if (!fs.existsSync(DB_PATH)) {
    fs.writeFileSync(DB_PATH, JSON.stringify(makeDefaultDb(), null, 2));
  }
}

function readDb() {
  ensureDb();
  return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
}

function writeDb(db) {
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

function json(res, code, payload) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function notFound(res) {
  json(res, 404, { error: 'Not found' });
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 10 * 1024 * 1024) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
  });
}

function auth(req) {
  const token = req.headers['x-auth-token'];
  if (!token || !sessions.has(token)) return null;
  return sessions.get(token);
}

function serveStatic(req, res, pathname) {
  let filePath = path.join(PUBLIC_DIR, pathname === '/' ? 'index.html' : pathname.slice(1));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404);
    return res.end('Not found');
  }

  const ext = path.extname(filePath).toLowerCase();
  const type = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const { pathname } = url;

  if (req.method === 'GET' && pathname === '/api/catalog') {
    const db = readDb();
    return json(res, 200, { products: db.products });
  }

  if (req.method === 'POST' && pathname === '/api/login') {
    try {
      const body = await parseBody(req);
      const db = readDb();
      const user = db.users.find(
        (u) => u.username === String(body.username || '').trim() && u.password === String(body.password || '')
      );

      if (!user) return json(res, 401, { error: 'Credenciales inválidas' });

      const token = crypto.randomUUID();
      sessions.set(token, { userId: user.id, username: user.username, role: user.role });
      return json(res, 200, { token, username: user.username });
    } catch {
      return json(res, 400, { error: 'Solicitud inválida' });
    }
  }

  if (req.method === 'POST' && pathname === '/api/logout') {
    const token = req.headers['x-auth-token'];
    if (token) sessions.delete(token);
    return json(res, 200, { ok: true });
  }

  if (pathname.startsWith('/api/admin/')) {
    const session = auth(req);
    if (!session) return json(res, 401, { error: 'No autorizado' });

    if (req.method === 'GET' && pathname === '/api/admin/products') {
      const db = readDb();
      return json(res, 200, { products: db.products });
    }

    if (req.method === 'POST' && pathname === '/api/admin/products') {
      try {
        const body = await parseBody(req);
        const db = readDb();
        const product = {
          id: crypto.randomUUID(),
          category: body.category === 'accessories' ? 'accessories' : 'cakes',
          name: String(body.name || '').trim(),
          description: String(body.description || '').trim(),
          price: Number(body.price) || 0,
          image: String(body.image || '')
        };
        db.products.push(product);
        writeDb(db);
        return json(res, 201, { product });
      } catch {
        return json(res, 400, { error: 'Solicitud inválida' });
      }
    }

    if (req.method === 'PUT' && pathname.startsWith('/api/admin/products/')) {
      try {
        const id = pathname.split('/').pop();
        const body = await parseBody(req);
        const db = readDb();
        const index = db.products.findIndex((p) => p.id === id);
        if (index === -1) return notFound(res);

        db.products[index] = {
          ...db.products[index],
          category: body.category === 'accessories' ? 'accessories' : 'cakes',
          name: String(body.name || '').trim(),
          description: String(body.description || '').trim(),
          price: Number(body.price) || 0,
          image: String(body.image || '')
        };
        writeDb(db);
        return json(res, 200, { product: db.products[index] });
      } catch {
        return json(res, 400, { error: 'Solicitud inválida' });
      }
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/admin/products/')) {
      const id = pathname.split('/').pop();
      const db = readDb();
      const before = db.products.length;
      db.products = db.products.filter((p) => p.id !== id);
      if (db.products.length === before) return notFound(res);
      writeDb(db);
      return json(res, 200, { ok: true });
    }

    return notFound(res);
  }

  if (pathname.startsWith('/api/')) return notFound(res);
  return serveStatic(req, res, pathname);
});

ensureDb();

server.listen(PORT, () => {
  console.log("Servidor corriendo en puerto", PORT);
});
