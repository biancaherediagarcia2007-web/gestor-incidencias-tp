// Frontend: consume la API REST con fetch (asincrónico, JSON) y arma la interfaz.
const CATEGORIAS = ['Hardware', 'Software', 'Red', 'Cuentas y accesos', 'Otro'];
const PRIORIDADES = ['baja', 'media', 'alta'];
const ESTADOS = ['pendiente', 'en_proceso', 'resuelta'];
const ETIQUETA_ESTADO = { pendiente: 'Pendiente', en_proceso: 'En proceso', resuelta: 'Resuelta' };
const ETIQUETA_PRIORIDAD = { baja: 'Baja', media: 'Media', alta: 'Alta' };

const $ = (sel) => document.querySelector(sel);
const sesion = {
  token: localStorage.getItem('token'),
  usuario: JSON.parse(localStorage.getItem('usuario') || 'null'),
};
let incidenciaEnEdicion = null; // null = creando una nueva
let modalForm, modalDetalle;

// ---------- Utilidades ----------

// Escapa texto antes de insertarlo como HTML (evita XSS con datos cargados por usuarios).
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fecha = (iso) => new Date(iso).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' });
const toast = (msg, clase = 'green') => M.toast({ html: esc(msg), classes: clase });
const chipEstado = (e) => `<span class="chip-estado e-${e}">${ETIQUETA_ESTADO[e]}</span>`;
const chipPrioridad = (p) => `<span class="chip-prio p-${p}">${ETIQUETA_PRIORIDAD[p]}</span>`;

function llenarSelect(select, opciones, textoVacio, etiquetas = {}) {
  select.innerHTML =
    (textoVacio !== null ? `<option value="">${textoVacio}</option>` : '') +
    opciones.map((o) => `<option value="${o}">${etiquetas[o] ?? o}</option>`).join('');
}

// Llamada a la API: agrega el token, parsea JSON y convierte los errores HTTP en excepciones.
async function api(ruta, { method = 'GET', body } = {}) {
  const res = await fetch('/api' + ruta, {
    method,
    headers: { 'Content-Type': 'application/json', ...(sesion.token && { Authorization: `Bearer ${sesion.token}` }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && sesion.token) {
      cerrarSesion();
      toast('Tu sesión venció. Iniciá sesión de nuevo.', 'orange');
    }
    const err = new Error(data?.error || 'Error inesperado del servidor');
    err.status = res.status;
    err.detalles = data?.detalles || {};
    throw err;
  }
  return data;
}

// ---------- Validaciones del frontend (replican las del backend para dar feedback inmediato) ----------

const validaciones = {
  nombre: (v) => (v.trim().length >= 2 && v.trim().length <= 60 ? '' : 'El nombre debe tener entre 2 y 60 caracteres'),
  email: (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) ? '' : 'Ingresá un email válido'),
  password: (v) => (v.length >= 8 && /[A-Za-z]/.test(v) && /\d/.test(v) ? '' : 'Mínimo 8 caracteres, con letras y números'),
  loginPassword: (v) => (v ? '' : 'Ingresá tu contraseña'),
  titulo: (v) => (v.trim().length >= 5 && v.trim().length <= 100 ? '' : 'El título debe tener entre 5 y 100 caracteres'),
  descripcion: (v) => (v.trim().length >= 10 && v.trim().length <= 1000 ? '' : 'La descripción debe tener entre 10 y 1000 caracteres'),
  categoria: (v) => (CATEGORIAS.includes(v) ? '' : 'Elegí una categoría'),
  prioridad: (v) => (PRIORIDADES.includes(v) ? '' : 'Elegí una prioridad'),
};

// Muestra los errores bajo cada campo (data-error="campo") dentro del formulario. Devuelve true si no hay errores.
function mostrarErrores(form, errores) {
  form.querySelectorAll('[data-error]').forEach((el) => (el.textContent = errores[el.dataset.error] || ''));
  return Object.values(errores).every((e) => !e);
}

// ---------- Sesión y vistas ----------

function guardarSesion({ token, usuario }) {
  sesion.token = token;
  sesion.usuario = usuario;
  localStorage.setItem('token', token);
  localStorage.setItem('usuario', JSON.stringify(usuario));
}

function cerrarSesion() {
  sesion.token = null;
  sesion.usuario = null;
  localStorage.removeItem('token');
  localStorage.removeItem('usuario');
  mostrarVista();
}

const esAdmin = () => sesion.usuario?.rol === 'administrador';

function mostrarVista() {
  const logueado = Boolean(sesion.token && sesion.usuario);
  $('#vista-auth').hidden = logueado;
  $('#vista-app').hidden = !logueado;
  $('#nav-usuario').hidden = !logueado;
  if (!logueado) return cambiarTab(true); // al cerrar sesión se vuelve al formulario de login

  $('#nav-nombre').textContent = sesion.usuario.nombre;
  $('#nav-rol').textContent = esAdmin() ? 'Administrador' : 'Empleado';
  $('#panel-stats').hidden = !esAdmin();
  $('#btn-nueva').hidden = esAdmin();
  $('#titulo-lista').textContent = esAdmin() ? 'Todas las incidencias' : 'Mis incidencias';
  $('#th-creador').hidden = !esAdmin();
  cargarIncidencias();
  if (esAdmin()) cargarEstadisticas();
}

// ---------- Autenticación ----------

function cambiarTab(login) {
  $('#form-login').hidden = !login;
  $('#form-registro').hidden = login;
  $('#tab-login').classList.toggle('activo', login);
  $('#tab-registro').classList.toggle('activo', !login);
}

$('#tab-login').addEventListener('click', (e) => { e.preventDefault(); cambiarTab(true); });
$('#tab-registro').addEventListener('click', (e) => { e.preventDefault(); cambiarTab(false); });
$('#btn-salir').addEventListener('click', (e) => { e.preventDefault(); cerrarSesion(); });

$('#form-login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const email = $('#login-email').value;
  const password = $('#login-password').value;
  $('#login-error').textContent = '';
  if (!mostrarErrores(form, { email: validaciones.email(email), password: validaciones.loginPassword(password) })) return;
  try {
    guardarSesion(await api('/auth/login', { method: 'POST', body: { email, password } }));
    form.reset();
    mostrarVista();
  } catch (err) {
    $('#login-error').textContent = err.message;
  }
});

$('#form-registro').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const datos = { nombre: $('#reg-nombre').value, email: $('#reg-email').value, password: $('#reg-password').value };
  $('#registro-error').textContent = '';
  const errores = { nombre: validaciones.nombre(datos.nombre), email: validaciones.email(datos.email), password: validaciones.password(datos.password) };
  if (!mostrarErrores(form, errores)) return;
  try {
    guardarSesion(await api('/auth/register', { method: 'POST', body: datos }));
    form.reset();
    mostrarVista();
    toast('¡Cuenta creada!');
  } catch (err) {
    mostrarErrores(form, err.detalles);
    $('#registro-error').textContent = err.message;
  }
});

// ---------- Listado, búsqueda y filtros ----------

let temporizador;
async function cargarIncidencias() {
  const params = new URLSearchParams();
  for (const [id, campo] of [['#f-q', 'q'], ['#f-categoria', 'categoria'], ['#f-prioridad', 'prioridad'], ['#f-estado', 'estado']]) {
    if ($(id).value.trim()) params.set(campo, $(id).value.trim());
  }
  try {
    const lista = await api('/incidencias?' + params);
    renderTabla(lista);
  } catch (err) {
    if (err.status !== 401) toast(err.message, 'red');
  }
}

function renderTabla(lista) {
  $('#sin-resultados').hidden = lista.length > 0;
  $('#tbody').innerHTML = lista
    .map((i) => {
      const editable = !esAdmin() && i.estado === 'pendiente';
      return `<tr>
        <td>${i.id}</td>
        <td>${esc(i.titulo)}</td>
        <td>${esc(i.categoria)}</td>
        <td>${chipPrioridad(i.prioridad)}</td>
        <td>${chipEstado(i.estado)}</td>
        <td>${fecha(i.fecha)}</td>
        ${esAdmin() ? `<td>${esc(i.creador_nombre)}</td>` : ''}
        <td>${esc(i.asignado_nombre ?? '—')}</td>
        <td style="white-space:nowrap">
          <a href="#" class="btn-flat btn-small" data-accion="ver" data-id="${i.id}" title="Ver detalle"><i class="material-icons">visibility</i></a>
          ${editable ? `<a href="#" class="btn-flat btn-small" data-accion="editar" data-id="${i.id}" title="Editar"><i class="material-icons">edit</i></a>
          <a href="#" class="btn-flat btn-small red-text" data-accion="eliminar" data-id="${i.id}" title="Eliminar"><i class="material-icons">delete</i></a>` : ''}
        </td></tr>`;
    })
    .join('');
}

$('#tbody').addEventListener('click', async (e) => {
  const boton = e.target.closest('[data-accion]');
  if (!boton) return;
  e.preventDefault();
  const id = boton.dataset.id;
  if (boton.dataset.accion === 'ver') abrirDetalle(id);
  if (boton.dataset.accion === 'editar') abrirFormulario(await api('/incidencias/' + id).catch((er) => toast(er.message, 'red')));
  if (boton.dataset.accion === 'eliminar' && confirm('¿Eliminar esta incidencia? No se puede deshacer.')) {
    try {
      await api('/incidencias/' + id, { method: 'DELETE' });
      toast('Incidencia eliminada');
      cargarIncidencias();
    } catch (err) { toast(err.message, 'red'); }
  }
});

$('#f-q').addEventListener('input', () => { clearTimeout(temporizador); temporizador = setTimeout(cargarIncidencias, 300); });
['#f-categoria', '#f-prioridad', '#f-estado'].forEach((id) => $(id).addEventListener('change', cargarIncidencias));
$('#btn-limpiar').addEventListener('click', () => {
  ['#f-q', '#f-categoria', '#f-prioridad', '#f-estado'].forEach((id) => ($(id).value = ''));
  cargarIncidencias();
});

// ---------- Crear / editar incidencia (empleado) ----------

function abrirFormulario(incidencia = null) {
  if (incidencia === undefined) return; // falló la carga
  incidenciaEnEdicion = incidencia;
  const form = $('#form-incidencia');
  mostrarErrores(form, {});
  $('#form-error').textContent = '';
  $('#modal-form-titulo').textContent = incidencia ? `Editar incidencia #${incidencia.id}` : 'Nueva incidencia';
  $('#i-titulo').value = incidencia?.titulo ?? '';
  $('#i-descripcion').value = incidencia?.descripcion ?? '';
  $('#i-categoria').value = incidencia?.categoria ?? 'Hardware';
  $('#i-prioridad').value = incidencia?.prioridad ?? 'media';
  modalForm.open();
}

$('#btn-nueva').addEventListener('click', () => abrirFormulario());

$('#form-incidencia').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const datos = {
    titulo: $('#i-titulo').value,
    descripcion: $('#i-descripcion').value,
    categoria: $('#i-categoria').value,
    prioridad: $('#i-prioridad').value,
  };
  const errores = Object.fromEntries(Object.keys(datos).map((c) => [c, validaciones[c](datos[c])]));
  if (!mostrarErrores(form, errores)) return;
  try {
    if (incidenciaEnEdicion) await api('/incidencias/' + incidenciaEnEdicion.id, { method: 'PUT', body: datos });
    else await api('/incidencias', { method: 'POST', body: datos });
    modalForm.close();
    toast(incidenciaEnEdicion ? 'Incidencia actualizada' : 'Incidencia registrada');
    cargarIncidencias();
  } catch (err) {
    mostrarErrores(form, err.detalles);
    $('#form-error').textContent = err.message;
  }
});

// ---------- Detalle, historial y gestión (administrador) ----------

async function abrirDetalle(id) {
  try {
    const i = await api('/incidencias/' + id);
    const tecnicos = esAdmin() ? await api('/tecnicos') : [];
    const opciones = (lista, actual, etiquetas) =>
      lista.map((o) => `<option value="${o}" ${o === actual ? 'selected' : ''}>${etiquetas[o]}</option>`).join('');

    $('#detalle-contenido').innerHTML = `
      <h5>#${i.id} · ${esc(i.titulo)}</h5>
      <dl class="detalle-grid">
        <dt>Categoría</dt><dd>${esc(i.categoria)}</dd>
        <dt>Prioridad</dt><dd>${chipPrioridad(i.prioridad)}</dd>
        <dt>Estado</dt><dd>${chipEstado(i.estado)}</dd>
        <dt>Fecha</dt><dd>${fecha(i.fecha)}</dd>
        <dt>Reportó</dt><dd>${esc(i.creador_nombre)}</dd>
        <dt>Asignada a</dt><dd>${esc(i.asignado_nombre ?? 'Sin asignar')}</dd>
      </dl>
      <div class="descripcion">${esc(i.descripcion)}</div>

      ${esAdmin() ? `
      <h6 style="margin-top:24px">Gestionar</h6>
      <div class="row" style="margin-bottom:0">
        <div class="col s12 m4"><label>Estado</label><select id="g-estado" class="browser-default">${opciones(ESTADOS, i.estado, ETIQUETA_ESTADO)}</select></div>
        <div class="col s12 m4"><label>Prioridad</label><select id="g-prioridad" class="browser-default">${opciones(PRIORIDADES, i.prioridad, ETIQUETA_PRIORIDAD)}</select></div>
        <div class="col s12 m4"><label>Asignar a</label><select id="g-asignado" class="browser-default">
          <option value="">Sin asignar</option>
          ${tecnicos.map((t) => `<option value="${t.id}" ${t.id === i.asignado_a ? 'selected' : ''}>${esc(t.nombre)}</option>`).join('')}
        </select></div>
      </div>
      <button class="btn indigo darken-3" id="g-guardar" style="margin-top:12px">Guardar cambios</button>
      <button class="btn-flat red-text" id="g-eliminar" style="margin-top:12px">Eliminar</button>` : ''}

      <h6 style="margin-top:24px">Historial de estados</h6>
      <ul class="historial">
        ${i.historial.map((h) => `<li>${fecha(h.fecha)} — <b>${esc(h.usuario_nombre)}</b>:
          ${h.estado_anterior ? `${chipEstado(h.estado_anterior)} → ` : 'Creada como '}${chipEstado(h.estado_nuevo)}</li>`).join('')}
      </ul>`;

    if (esAdmin()) {
      $('#g-guardar').addEventListener('click', async () => {
        const asignado = $('#g-asignado').value;
        try {
          await api('/incidencias/' + i.id, {
            method: 'PUT',
            body: { estado: $('#g-estado').value, prioridad: $('#g-prioridad').value, asignado_a: asignado ? Number(asignado) : null },
          });
          toast('Cambios guardados');
          abrirDetalle(i.id);
          cargarIncidencias();
          cargarEstadisticas();
        } catch (err) { toast(err.message, 'red'); }
      });
      $('#g-eliminar').addEventListener('click', async () => {
        if (!confirm('¿Eliminar esta incidencia y su historial?')) return;
        try {
          await api('/incidencias/' + i.id, { method: 'DELETE' });
          modalDetalle.close();
          toast('Incidencia eliminada');
          cargarIncidencias();
          cargarEstadisticas();
        } catch (err) { toast(err.message, 'red'); }
      });
    }
    modalDetalle.open();
  } catch (err) {
    toast(err.message, 'red');
  }
}

// ---------- Estadísticas ----------

function barras(datos, total, colores, etiquetas) {
  return Object.entries(datos)
    .map(([clave, cantidad]) => {
      const pct = total ? (cantidad / total) * 100 : 0;
      return `<div class="barra-fila"><div>${etiquetas[clave]}: <b>${cantidad}</b> (${Math.round(pct)}%)</div>
        <div class="barra-fondo"><div class="barra" style="width:${pct}%;background:${colores[clave]}"></div></div></div>`;
    })
    .join('');
}

async function cargarEstadisticas() {
  try {
    const s = await api('/estadisticas');
    $('#stat-total').textContent = s.total;
    $('#stat-pct').textContent = s.porcentajeResueltas + '%';
    $('#stat-estado').innerHTML = barras(s.porEstado, s.total, { pendiente: '#f9a825', en_proceso: '#1e88e5', resuelta: '#43a047' }, ETIQUETA_ESTADO);
    $('#stat-prioridad').innerHTML = barras(s.porPrioridad, s.total, { baja: '#78909c', media: '#fb8c00', alta: '#e53935' }, ETIQUETA_PRIORIDAD);
  } catch (err) {
    if (err.status !== 401) toast(err.message, 'red');
  }
}

// ---------- Inicio ----------

llenarSelect($('#f-categoria'), CATEGORIAS, 'Todas');
llenarSelect($('#f-prioridad'), PRIORIDADES, 'Todas', ETIQUETA_PRIORIDAD);
llenarSelect($('#f-estado'), ESTADOS, 'Todos', ETIQUETA_ESTADO);
llenarSelect($('#i-categoria'), CATEGORIAS, null);
llenarSelect($('#i-prioridad'), PRIORIDADES, null, ETIQUETA_PRIORIDAD);
modalForm = M.Modal.init($('#modal-form'));
modalDetalle = M.Modal.init($('#modal-detalle'));
mostrarVista();
