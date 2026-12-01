// Conexión a la base de datos relacional (SQLite) y creación del esquema.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { hashPassword } from './auth.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const dbPath = config.dbPath === ':memory:' ? ':memory:' : path.resolve(root, config.dbPath);
if (dbPath !== ':memory:') mkdirSync(path.dirname(dbPath), { recursive: true });

export const db = new DatabaseSync(dbPath);
db.exec('PRAGMA foreign_keys = ON');
db.exec(readFileSync(path.join(root, 'database', 'schema.sql'), 'utf8'));

// Ejecuta varias sentencias como una sola operación: o se guardan todas o ninguna.
export function transaccion(fn) {
  db.exec('BEGIN');
  try {
    const resultado = fn();
    db.exec('COMMIT');
    return resultado;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

// Crea el administrador inicial si todavía no existe ninguno.
export function crearAdminInicial() {
  const { email, password, nombre } = config.admin;
  if (!email || !password) return;
  const hay = db.prepare("SELECT id FROM usuarios WHERE rol = 'administrador' LIMIT 1").get();
  if (hay) return;
  db.prepare('INSERT INTO usuarios (nombre, email, password_hash, rol, creado_en) VALUES (?, ?, ?, ?, ?)')
    .run(nombre, email.toLowerCase(), hashPassword(password), 'administrador', new Date().toISOString());
  console.log(`Administrador inicial creado: ${email}`);
}
