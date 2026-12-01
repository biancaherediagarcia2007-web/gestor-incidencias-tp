// Pruebas de integración de la API (usa una base de datos en memoria).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET = 'clave-de-prueba-muy-larga-123';
process.env.DB_PATH = ':memory:';
process.env.ADMIN_EMAIL = 'admin@test.com';
process.env.ADMIN_PASSWORD = 'Admin1234';

const { crearServidor } = await import('../server/app.js');
const { crearAdminInicial } = await import('../server/db.js');

let servidor, base;
before(async () => {
  crearAdminInicial();
  servidor = crearServidor();
  await new Promise((ok) => servidor.listen(0, ok));
  base = `http://localhost:${servidor.address().port}`;
});
after(() => servidor.close());

async function api(ruta, { method = 'GET', body, token } = {}) {
  const res = await fetch(base + ruta, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  const texto = await res.text();
  return { status: res.status, data: texto ? JSON.parse(texto) : null };
}

const incidencia = { titulo: 'No anda el mouse', descripcion: 'El mouse dejó de responder hoy', categoria: 'Hardware', prioridad: 'media' };
let empleado, otro, admin;

test('registro valida datos y crea empleados', async () => {
  let r = await api('/api/auth/register', { method: 'POST', body: { nombre: 'A', email: 'x', password: '123' } });
  assert.equal(r.status, 400);
  assert.ok(r.data.detalles.email && r.data.detalles.password && r.data.detalles.nombre);

  r = await api('/api/auth/register', { method: 'POST', body: { nombre: 'Ana', email: 'ana@test.com', password: 'Clave1234', rol: 'administrador' } });
  assert.equal(r.status, 201);
  assert.equal(r.data.usuario.rol, 'empleado'); // no se puede auto-registrar como admin
  empleado = r.data.token;

  r = await api('/api/auth/register', { method: 'POST', body: { nombre: 'Ana 2', email: 'ANA@test.com', password: 'Clave1234' } });
  assert.equal(r.status, 409);

  r = await api('/api/auth/register', { method: 'POST', body: { nombre: 'Beto', email: 'beto@test.com', password: 'Clave1234' } });
  otro = r.data.token;
});

test('login correcto e incorrecto', async () => {
  let r = await api('/api/auth/login', { method: 'POST', body: { email: 'admin@test.com', password: 'mala' } });
  assert.equal(r.status, 401);
  r = await api('/api/auth/login', { method: 'POST', body: { email: 'admin@test.com', password: 'Admin1234' } });
  assert.equal(r.status, 200);
  assert.equal(r.data.usuario.rol, 'administrador');
  admin = r.data.token;
});

test('rutas protegidas exigen token válido', async () => {
  assert.equal((await api('/api/incidencias')).status, 401);
  assert.equal((await api('/api/incidencias', { token: 'basura.basura.basura' })).status, 401);
  assert.equal((await api('/api/incidencias', { token: empleado.slice(0, -2) + 'xx' })).status, 401);
});

test('errores de formato y rutas inexistentes', async () => {
  assert.equal((await api('/api/auth/login', { method: 'POST', body: '{roto' })).status, 400);
  assert.equal((await api('/api/nada')).status, 404);
  assert.equal((await api('/api/auth/login')).status, 405);
});

test('empleado crea incidencia (con validación) y queda historial inicial', async () => {
  let r = await api('/api/incidencias', { method: 'POST', token: empleado, body: { ...incidencia, titulo: 'x', prioridad: 'urgente' } });
  assert.equal(r.status, 400);
  assert.ok(r.data.detalles.titulo && r.data.detalles.prioridad);

  r = await api('/api/incidencias', { method: 'POST', token: empleado, body: incidencia });
  assert.equal(r.status, 201);
  assert.equal(r.data.estado, 'pendiente');

  r = await api('/api/incidencias/1', { token: empleado });
  assert.equal(r.data.historial.length, 1);
  assert.equal(r.data.historial[0].estado_anterior, null);
  assert.equal(r.data.historial[0].estado_nuevo, 'pendiente');

  assert.equal((await api('/api/incidencias', { method: 'POST', token: admin, body: incidencia })).status, 403);
});

test('un empleado no ve ni toca incidencias ajenas', async () => {
  assert.equal((await api('/api/incidencias/1', { token: otro })).status, 403);
  assert.equal((await api('/api/incidencias/1', { method: 'PUT', token: otro, body: { titulo: 'Hackeado!!' } })).status, 403);
  assert.equal((await api('/api/incidencias/1', { method: 'DELETE', token: otro })).status, 403);
  assert.deepEqual((await api('/api/incidencias', { token: otro })).data, []);
  assert.equal((await api('/api/incidencias/999', { token: empleado })).status, 404);
  assert.equal((await api('/api/incidencias/abc', { token: empleado })).status, 400);
});

test('empleado edita la suya mientras está pendiente, pero no estado ni asignación', async () => {
  let r = await api('/api/incidencias/1', { method: 'PUT', token: empleado, body: { titulo: 'El mouse no responde' } });
  assert.equal(r.status, 200);
  assert.equal(r.data.titulo, 'El mouse no responde');
  r = await api('/api/incidencias/1', { method: 'PUT', token: empleado, body: { estado: 'resuelta' } });
  assert.equal(r.status, 403);
  r = await api('/api/incidencias/1', { method: 'PUT', token: empleado, body: { asignado_a: 1 } });
  assert.equal(r.status, 403);
});

test('administrador asigna, cambia prioridad y estado; se registra el historial', async () => {
  const tecnicos = (await api('/api/tecnicos', { token: admin })).data;
  assert.equal(tecnicos.length, 1);

  let r = await api('/api/incidencias/1', { method: 'PUT', token: admin, body: { estado: 'cualquiera' } });
  assert.equal(r.status, 400);
  r = await api('/api/incidencias/1', { method: 'PUT', token: admin, body: { titulo: 'No debería' } });
  assert.equal(r.status, 403);
  r = await api('/api/incidencias/1', { method: 'PUT', token: admin, body: { asignado_a: 999 } });
  assert.equal(r.status, 400);

  r = await api('/api/incidencias/1', { method: 'PUT', token: admin, body: { estado: 'en_proceso', prioridad: 'alta', asignado_a: tecnicos[0].id } });
  assert.equal(r.status, 200);
  assert.equal(r.data.prioridad, 'alta');
  assert.equal(r.data.asignado_nombre, 'Administrador');

  await api('/api/incidencias/1', { method: 'PUT', token: admin, body: { estado: 'resuelta' } });
  await api('/api/incidencias/1', { method: 'PUT', token: admin, body: { estado: 'resuelta' } }); // sin cambio: no suma historial

  const { historial } = (await api('/api/incidencias/1', { token: admin })).data;
  assert.deepEqual(
    historial.map((h) => [h.estado_anterior, h.estado_nuevo, h.usuario_nombre]),
    [[null, 'pendiente', 'Ana'], ['pendiente', 'en_proceso', 'Administrador'], ['en_proceso', 'resuelta', 'Administrador']],
  );
});

test('el empleado ya no puede modificar ni borrar una incidencia que no está pendiente', async () => {
  assert.equal((await api('/api/incidencias/1', { method: 'PUT', token: empleado, body: { titulo: 'Otro título' } })).status, 403);
  assert.equal((await api('/api/incidencias/1', { method: 'DELETE', token: empleado })).status, 403);
});

test('búsqueda y filtros', async () => {
  await api('/api/incidencias', { method: 'POST', token: otro, body: { titulo: 'Sin internet en piso 2', descripcion: 'No hay conexión de red hace una hora', categoria: 'Red', prioridad: 'alta' } });
  const todas = (await api('/api/incidencias', { token: admin })).data;
  assert.equal(todas.length, 2);
  assert.equal((await api('/api/incidencias?categoria=Red', { token: admin })).data.length, 1);
  assert.equal((await api('/api/incidencias?estado=resuelta', { token: admin })).data.length, 1);
  assert.equal((await api('/api/incidencias?prioridad=alta&estado=pendiente', { token: admin })).data.length, 1);
  assert.equal((await api('/api/incidencias?q=internet', { token: admin })).data.length, 1);
  assert.equal((await api('/api/incidencias?estado=otro', { token: admin })).status, 400);
  assert.equal((await api('/api/incidencias?q=mouse', { token: empleado })).data.length, 1);
  assert.equal((await api('/api/incidencias?q=internet', { token: empleado })).data.length, 0); // no ve las de otros
});

test('estadísticas solo para administradores', async () => {
  assert.equal((await api('/api/estadisticas', { token: empleado })).status, 403);
  const r = await api('/api/estadisticas', { token: admin });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data, {
    total: 2,
    porEstado: { pendiente: 1, en_proceso: 0, resuelta: 1 },
    porPrioridad: { baja: 0, media: 0, alta: 2 },
    porcentajeResueltas: 50,
  });
});

test('empleado elimina la suya pendiente; el admin puede eliminar cualquiera', async () => {
  assert.equal((await api('/api/incidencias/2', { method: 'DELETE', token: otro })).status, 204);
  assert.equal((await api('/api/incidencias/2', { token: admin })).status, 404);
  assert.equal((await api('/api/incidencias/1', { method: 'DELETE', token: admin })).status, 204);
});

test('el frontend se sirve y no se puede salir de /public', async () => {
  const r = await fetch(base + '/');
  assert.equal(r.status, 200);
  const t = await fetch(base + '/..%2f..%2fpackage.json');
  assert.notEqual(t.status, 200);
});
