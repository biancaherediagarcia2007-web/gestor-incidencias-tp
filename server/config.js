// Lee la configuración sensible desde variables de entorno (archivo .env).
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const envPath = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(envPath)) process.loadEnvFile(envPath);

export const config = {
  port: Number(process.env.PORT) || 3000,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresHours: Number(process.env.JWT_EXPIRES_HOURS) || 8,
  dbPath: process.env.DB_PATH || './database/incidencias.db',
  admin: {
    nombre: process.env.ADMIN_NOMBRE || 'Administrador',
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
  },
};

if (!config.jwtSecret || config.jwtSecret.length < 16) {
  throw new Error('Falta JWT_SECRET (mínimo 16 caracteres). Copiá .env.example a .env y completalo.');
}
