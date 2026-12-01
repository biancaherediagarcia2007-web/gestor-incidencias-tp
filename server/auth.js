// Hash de contraseñas (scrypt) y tokens firmados (formato JWT, HS256) con módulos nativos de Node.
import { randomBytes, scryptSync, timingSafeEqual, createHmac } from 'node:crypto';
import { config } from './config.js';
import { HttpError } from './errors.js';

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, guardado) {
  const [salt, hash] = guardado.split(':');
  const calculado = scryptSync(password, salt, 64);
  return timingSafeEqual(calculado, Buffer.from(hash, 'hex'));
}

const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const firmar = (data) => createHmac('sha256', config.jwtSecret).update(data).digest('base64url');

export function crearToken(usuario) {
  const ahora = Math.floor(Date.now() / 1000);
  const cuerpo = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({
    sub: usuario.id,
    rol: usuario.rol,
    iat: ahora,
    exp: ahora + config.jwtExpiresHours * 3600,
  })}`;
  return `${cuerpo}.${firmar(cuerpo)}`;
}

export function verificarToken(token) {
  const partes = token.split('.');
  if (partes.length !== 3) throw new Error('formato');
  const esperado = Buffer.from(firmar(`${partes[0]}.${partes[1]}`));
  const recibido = Buffer.from(partes[2]);
  if (esperado.length !== recibido.length || !timingSafeEqual(esperado, recibido)) throw new Error('firma');
  const payload = JSON.parse(Buffer.from(partes[1], 'base64url').toString());
  if (payload.exp < Math.floor(Date.now() / 1000)) throw new Error('expirado');
  return payload;
}

// Devuelve el id del usuario autenticado a partir del header "Authorization: Bearer <token>".
export function usuarioIdDesdeRequest(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) throw new HttpError(401, 'Debés iniciar sesión');
  try {
    return verificarToken(header.slice(7)).sub;
  } catch {
    throw new HttpError(401, 'Sesión inválida o vencida. Volvé a iniciar sesión');
  }
}
