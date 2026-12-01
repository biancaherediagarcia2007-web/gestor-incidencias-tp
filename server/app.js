// Servidor HTTP: enruta /api/* hacia los endpoints y sirve el frontend estático de /public.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { routes } from './routes.js';
import { db } from './db.js';
import { HttpError } from './errors.js';
import { usuarioIdDesdeRequest } from './auth.js';

const publicDir = fileURLToPath(new URL('../public', import.meta.url));
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
};

function enviarJson(res, status, data) {
  const cuerpo = data === null ? '' : JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(cuerpo);
}

function enviarError(res, err) {
  if (err instanceof HttpError) {
    return enviarJson(res, err.status, { error: err.message, ...(err.detalles && { detalles: err.detalles }) });
  }
  console.error(err);
  enviarJson(res, 500, { error: 'Error interno del servidor' });
}

async function leerBody(req) {
  const LIMITE = 100 * 1024;
  let tamano = 0;
  const partes = [];
  for await (const parte of req) {
    tamano += parte.length;
    if (tamano > LIMITE) throw new HttpError(413, 'El cuerpo de la petición es demasiado grande');
    partes.push(parte);
  }
  if (!partes.length) return {};
  try {
    const body = JSON.parse(Buffer.concat(partes).toString('utf8'));
    if (body === null || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    return body;
  } catch {
    throw new HttpError(400, 'El cuerpo debe ser un JSON válido (objeto)');
  }
}

async function manejarApi(req, res, url) {
  const coincidentes = routes.filter((r) => r.regex.test(url.pathname));
  if (!coincidentes.length) throw new HttpError(404, 'Endpoint no encontrado');
  const ruta = coincidentes.find((r) => r.method === req.method);
  if (!ruta) throw new HttpError(405, 'Método no permitido');

  let user = null;
  if (ruta.auth) {
    // El usuario se vuelve a leer de la base en cada petición, así el rol siempre es el real.
    user = db.prepare('SELECT * FROM usuarios WHERE id = ?').get(usuarioIdDesdeRequest(req));
    if (!user) throw new HttpError(401, 'El usuario ya no existe');
    if (ruta.roles && !ruta.roles.includes(user.rol)) {
      throw new HttpError(403, 'No tenés permisos para realizar esta acción');
    }
  }
  const body = ['POST', 'PUT'].includes(req.method) ? await leerBody(req) : {};
  const params = ruta.regex.exec(url.pathname).groups ?? {};
  const [status, data] = await ruta.handler({ user, params, body, query: Object.fromEntries(url.searchParams) });
  enviarJson(res, status, data);
}

async function servirEstatico(req, res, url) {
  if (req.method !== 'GET') throw new HttpError(405, 'Método no permitido');
  const pedido = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
  const archivo = path.join(publicDir, path.normalize(pedido));
  if (!archivo.startsWith(publicDir)) throw new HttpError(403, 'Acceso denegado');
  try {
    const contenido = await readFile(archivo);
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(archivo)] ?? 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(contenido);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Página no encontrada');
  }
}

export function crearServidor() {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) await manejarApi(req, res, url);
      else await servirEstatico(req, res, url);
    } catch (err) {
      enviarError(res, err);
    }
  });
}
