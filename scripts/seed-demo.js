// Carga datos de ejemplo para la demostración (usuarios, incidencias e historial).
// Uso: npm run seed   (usa la base definida en DB_PATH del .env)
import { db, crearAdminInicial, transaccion } from '../server/db.js';
import { hashPassword } from '../server/auth.js';

crearAdminInicial();
const admin = db.prepare("SELECT id FROM usuarios WHERE rol = 'administrador' ORDER BY id LIMIT 1").get();
if (!admin) throw new Error('No hay administrador: definí ADMIN_EMAIL y ADMIN_PASSWORD en el .env');
if (db.prepare('SELECT COUNT(*) AS n FROM incidencias').get().n > 0) {
  console.log('La base ya tiene incidencias; no se cargan datos de ejemplo.');
  process.exit(0);
}

const hoy = Date.now();
const hace = (dias) => new Date(hoy - dias * 86400000).toISOString();

const empleados = [
  ['Lucía Fernández', 'lucia@empresa.com'],
  ['Martín Gómez', 'martin@empresa.com'],
  ['Sofía Ramírez', 'sofia@empresa.com'],
].map(([nombre, email]) => {
  const { lastInsertRowid } = db
    .prepare('INSERT INTO usuarios (nombre, email, password_hash, rol, creado_en) VALUES (?, ?, ?, ?, ?)')
    .run(nombre, email, hashPassword('Empleado123'), 'empleado', hace(30));
  return Number(lastInsertRowid);
});

// [empleado, título, descripción, categoría, prioridad, estado final, días de antigüedad, asignada]
const incidencias = [
  [0, 'No enciende la computadora', 'La PC del puesto 12 no enciende desde esta mañana.', 'Hardware', 'alta', 'resuelta', 9, true],
  [0, 'Outlook pide contraseña todo el tiempo', 'Cada pocos minutos aparece la ventana de login del correo.', 'Cuentas y accesos', 'media', 'en_proceso', 4, true],
  [0, 'Mouse con doble clic', 'El mouse hace doble clic solo al hacer un clic.', 'Hardware', 'baja', 'pendiente', 1, false],
  [1, 'Sin internet en el piso 2', 'No hay conexión de red en toda el área de ventas.', 'Red', 'alta', 'en_proceso', 2, true],
  [1, 'Instalar el programa de facturación', 'Necesito el sistema de facturación en mi equipo nuevo.', 'Software', 'media', 'resuelta', 12, true],
  [1, 'Impresora no imprime', 'La impresora compartida muestra error de papel atascado pero está vacía.', 'Hardware', 'media', 'pendiente', 0, false],
  [2, 'Excel se cierra solo', 'Al abrir el archivo de presupuestos Excel se cierra sin avisar.', 'Software', 'media', 'resuelta', 7, true],
  [2, 'VPN no conecta desde casa', 'Trabajando remoto no puedo conectarme a la VPN de la empresa.', 'Red', 'alta', 'pendiente', 1, false],
];

transaccion(() => {
  for (const [e, titulo, descripcion, categoria, prioridad, estado, dias, asignada] of incidencias) {
    const creador = empleados[e];
    const fecha = hace(dias);
    const { lastInsertRowid } = db
      .prepare(`INSERT INTO incidencias (titulo, descripcion, categoria, prioridad, estado, fecha, actualizada_en, creador_id, asignado_a)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(titulo, descripcion, categoria, prioridad, estado, fecha, fecha, creador, asignada ? admin.id : null);
    const id = Number(lastInsertRowid);
    const paso = db.prepare('INSERT INTO historial_estados (incidencia_id, usuario_id, estado_anterior, estado_nuevo, fecha) VALUES (?, ?, ?, ?, ?)');
    paso.run(id, creador, null, 'pendiente', fecha);
    if (estado !== 'pendiente') paso.run(id, admin.id, 'pendiente', 'en_proceso', hace(Math.max(dias - 0.5, 0)));
    if (estado === 'resuelta') paso.run(id, admin.id, 'en_proceso', 'resuelta', hace(Math.max(dias - 1, 0)));
  }
});

console.log('Datos de ejemplo cargados. Empleados: lucia@empresa.com, martin@empresa.com, sofia@empresa.com (clave: Empleado123)');
