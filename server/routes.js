// Definición de los endpoints de la API REST.
import { db, transaccion } from './db.js';
import { HttpError } from './errors.js';
import { hashPassword, verifyPassword, crearToken } from './auth.js';
import { validar, CATEGORIAS, PRIORIDADES, ESTADOS } from './validators.js';

export const routes = [];
// auth: requiere sesión. roles: lista de roles permitidos (si se omite, cualquiera autenticado).
const ruta = (method, path, opciones, handler) => {
  const regex = new RegExp('^' + path.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$');
  routes.push({ method, regex, ...opciones, handler });
};

const ahora = () => new Date().toISOString();
const publico = (u) => ({ id: u.id, nombre: u.nombre, email: u.email, rol: u.rol });

function idDe(params) {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'El id debe ser un número entero positivo');
  return id;
}

// ---------- Autenticación ----------

ruta('POST', '/api/auth/register', {}, ({ body }) => {
  const datos = validar(body, ['nombre', 'email', 'password']);
  const email = datos.email.toLowerCase();
  if (db.prepare('SELECT id FROM usuarios WHERE email = ?').get(email)) {
    throw new HttpError(409, 'Ya existe un usuario registrado con ese email', { email: 'Email ya registrado' });
  }
  // El registro público siempre crea empleados: los administradores no se pueden auto-registrar.
  const { lastInsertRowid } = db
    .prepare('INSERT INTO usuarios (nombre, email, password_hash, rol, creado_en) VALUES (?, ?, ?, ?, ?)')
    .run(datos.nombre, email, hashPassword(datos.password), 'empleado', ahora());
  const usuario = db.prepare('SELECT * FROM usuarios WHERE id = ?').get(Number(lastInsertRowid));
  return [201, { token: crearToken(usuario), usuario: publico(usuario) }];
});

ruta('POST', '/api/auth/login', {}, ({ body }) => {
  const { email, password } = body;
  if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
    throw new HttpError(400, 'Ingresá email y contraseña');
  }
  const usuario = db.prepare('SELECT * FROM usuarios WHERE email = ?').get(email.trim().toLowerCase());
  // Mismo mensaje para email inexistente y contraseña incorrecta (no revela qué falló).
  if (!usuario || !verifyPassword(password, usuario.password_hash)) {
    throw new HttpError(401, 'Email o contraseña incorrectos');
  }
  return [200, { token: crearToken(usuario), usuario: publico(usuario) }];
});

ruta('GET', '/api/auth/me', { auth: true }, ({ user }) => [200, { usuario: publico(user) }]);

// Lista de administradores (técnicos) para poder asignarles incidencias.
ruta('GET', '/api/tecnicos', { auth: true, roles: ['administrador'] }, () => [
  200,
  db.prepare("SELECT id, nombre FROM usuarios WHERE rol = 'administrador' ORDER BY nombre").all(),
]);

// ---------- Incidencias ----------

const SELECT_INCIDENCIA = `
  SELECT i.*, c.nombre AS creador_nombre, a.nombre AS asignado_nombre
  FROM incidencias i
  JOIN usuarios c ON c.id = i.creador_id
  LEFT JOIN usuarios a ON a.id = i.asignado_a`;

function obtenerIncidencia(id, user) {
  const inc = db.prepare(`${SELECT_INCIDENCIA} WHERE i.id = ?`).get(id);
  if (!inc) throw new HttpError(404, 'La incidencia no existe');
  if (user.rol === 'empleado' && inc.creador_id !== user.id) {
    throw new HttpError(403, 'Solo podés acceder a tus propias incidencias');
  }
  return inc;
}

function registrarHistorial(incidenciaId, usuarioId, anterior, nuevo) {
  db.prepare(
    'INSERT INTO historial_estados (incidencia_id, usuario_id, estado_anterior, estado_nuevo, fecha) VALUES (?, ?, ?, ?, ?)',
  ).run(incidenciaId, usuarioId, anterior, nuevo, ahora());
}

// Listado con búsqueda y filtros: ?q=texto&categoria=&prioridad=&estado=
ruta('GET', '/api/incidencias', { auth: true }, ({ user, query }) => {
  const where = [];
  const valores = [];
  if (user.rol === 'empleado') {
    where.push('i.creador_id = ?');
    valores.push(user.id);
  }
  const filtros = { categoria: CATEGORIAS, prioridad: PRIORIDADES, estado: ESTADOS };
  for (const [campo, permitidos] of Object.entries(filtros)) {
    if (query[campo]) {
      if (!permitidos.includes(query[campo])) throw new HttpError(400, `Filtro "${campo}" inválido`);
      where.push(`i.${campo} = ?`);
      valores.push(query[campo]);
    }
  }
  if (query.q && query.q.trim()) {
    where.push('(i.titulo LIKE ? OR i.descripcion LIKE ?)');
    valores.push(`%${query.q.trim()}%`, `%${query.q.trim()}%`);
  }
  const sql = `${SELECT_INCIDENCIA} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY i.fecha DESC, i.id DESC`;
  return [200, db.prepare(sql).all(...valores)];
});

ruta('GET', '/api/incidencias/:id', { auth: true }, ({ user, params }) => {
  const inc = obtenerIncidencia(idDe(params), user);
  const historial = db
    .prepare(
      `SELECT h.id, h.estado_anterior, h.estado_nuevo, h.fecha, u.nombre AS usuario_nombre
       FROM historial_estados h JOIN usuarios u ON u.id = h.usuario_id
       WHERE h.incidencia_id = ? ORDER BY h.fecha ASC, h.id ASC`,
    )
    .all(inc.id);
  return [200, { ...inc, historial }];
});

// Solo los empleados reportan incidencias.
ruta('POST', '/api/incidencias', { auth: true, roles: ['empleado'] }, ({ user, body }) => {
  const datos = validar(body, ['titulo', 'descripcion', 'categoria', 'prioridad']);
  const id = transaccion(() => {
    const fecha = ahora();
    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO incidencias (titulo, descripcion, categoria, prioridad, estado, fecha, actualizada_en, creador_id)
         VALUES (?, ?, ?, ?, 'pendiente', ?, ?, ?)`,
      )
      .run(datos.titulo, datos.descripcion, datos.categoria, datos.prioridad, fecha, fecha, user.id);
    registrarHistorial(Number(lastInsertRowid), user.id, null, 'pendiente');
    return Number(lastInsertRowid);
  });
  return [201, obtenerIncidencia(id, user)];
});

// Campos que puede modificar cada rol.
const CAMPOS_EDITABLES = {
  empleado: ['titulo', 'descripcion', 'categoria', 'prioridad'],
  administrador: ['prioridad', 'estado', 'asignado_a'],
};

ruta('PUT', '/api/incidencias/:id', { auth: true }, ({ user, params, body }) => {
  const inc = obtenerIncidencia(idDe(params), user);
  const permitidos = CAMPOS_EDITABLES[user.rol];

  if (user.rol === 'empleado' && inc.estado !== 'pendiente') {
    throw new HttpError(403, 'Solo podés modificar incidencias que estén pendientes');
  }
  const enviados = Object.keys(body).filter((k) => body[k] !== undefined);
  const noPermitidos = enviados.filter((k) => !permitidos.includes(k));
  if (noPermitidos.length) {
    throw new HttpError(403, `No tenés permiso para modificar: ${noPermitidos.join(', ')}`);
  }
  if (!enviados.length) throw new HttpError(400, 'No se enviaron campos para modificar');

  const cambios = validar(body, permitidos.filter((c) => c !== 'asignado_a'), { obligatorios: false });
  if (enviados.includes('asignado_a')) {
    const idAsignado = body.asignado_a;
    if (idAsignado !== null) {
      const tecnico = Number.isInteger(idAsignado)
        ? db.prepare("SELECT id FROM usuarios WHERE id = ? AND rol = 'administrador'").get(idAsignado)
        : null;
      if (!tecnico) throw new HttpError(400, 'Hay datos inválidos', { asignado_a: 'Debe ser un administrador existente' });
    }
    cambios.asignado_a = idAsignado;
  }

  transaccion(() => {
    const columnas = Object.keys(cambios);
    const sql = `UPDATE incidencias SET ${columnas.map((c) => `${c} = ?`).join(', ')}, actualizada_en = ? WHERE id = ?`;
    db.prepare(sql).run(...columnas.map((c) => cambios[c]), ahora(), inc.id);
    if (cambios.estado && cambios.estado !== inc.estado) {
      registrarHistorial(inc.id, user.id, inc.estado, cambios.estado);
    }
  });
  return [200, obtenerIncidencia(inc.id, user)];
});

ruta('DELETE', '/api/incidencias/:id', { auth: true }, ({ user, params }) => {
  const inc = obtenerIncidencia(idDe(params), user);
  if (user.rol === 'empleado' && inc.estado !== 'pendiente') {
    throw new HttpError(403, 'Solo podés eliminar incidencias que estén pendientes');
  }
  db.prepare('DELETE FROM incidencias WHERE id = ?').run(inc.id); // el historial se borra en cascada
  return [204, null];
});

// ---------- Estadísticas (solo administradores) ----------

ruta('GET', '/api/estadisticas', { auth: true, roles: ['administrador'] }, () => {
  const contar = (columna, valores) => {
    const filas = db.prepare(`SELECT ${columna} AS clave, COUNT(*) AS cantidad FROM incidencias GROUP BY ${columna}`).all();
    return Object.fromEntries(valores.map((v) => [v, filas.find((f) => f.clave === v)?.cantidad ?? 0]));
  };
  const porEstado = contar('estado', ESTADOS);
  const porPrioridad = contar('prioridad', PRIORIDADES);
  const total = Object.values(porEstado).reduce((a, b) => a + b, 0);
  const porcentajeResueltas = total ? Math.round((porEstado.resuelta / total) * 1000) / 10 : 0;
  return [200, { total, porEstado, porPrioridad, porcentajeResueltas }];
});
