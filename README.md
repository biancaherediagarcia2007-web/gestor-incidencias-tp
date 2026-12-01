# Gestor de Incidencias Informáticas

Sistema web para que los **empleados** de una empresa reporten problemas informáticos y los **administradores** (personal técnico) gestionen su resolución.

- **Backend:** Node.js (módulos nativos `http`, `crypto` y `node:sqlite`) – API REST en JSON.
- **Base de datos:** SQLite (relacional) – esquema en [`database/schema.sql`](database/schema.sql).
- **Frontend:** HTML + JavaScript (`fetch`, asincrónico) + Materialize CSS.
- **Sin dependencias de npm:** no hace falta `npm install`.

## Requisitos

- [Node.js](https://nodejs.org) **22.13 o superior** (`node -v` para verificar).
- Git.

## Instalación y configuración

```bash
git clone <URL-DEL-REPOSITORIO>
cd gestor-incidencias
cp .env.example .env        # en Windows: copy .env.example .env
```

Abrí el archivo `.env` y completá los valores (el `.env` **no se sube a GitHub**):

| Variable | Descripción |
|---|---|
| `PORT` | Puerto del servidor (por defecto 3000) |
| `JWT_SECRET` | Clave secreta para firmar los tokens de sesión (mín. 16 caracteres) |
| `JWT_EXPIRES_HOURS` | Duración de la sesión en horas |
| `DB_PATH` | Ruta del archivo de la base de datos SQLite |
| `ADMIN_NOMBRE`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Administrador inicial, que se crea solo al primer arranque |

## Ejecución

```bash
npm start                   # inicia el servidor en http://localhost:3000
npm run seed                # (opcional) carga usuarios e incidencias de ejemplo
npm test                    # ejecuta las pruebas automáticas de la API
```

La base de datos y sus tablas se crean automáticamente la primera vez que arranca el servidor.

### Usuarios de prueba (después de `npm run seed`)

| Rol | Email | Contraseña |
|---|---|---|
| Administrador | el definido en `ADMIN_EMAIL` (ej. `admin@empresa.com`) | el definido en `ADMIN_PASSWORD` |
| Empleado | `lucia@empresa.com`, `martin@empresa.com`, `sofia@empresa.com` | `Empleado123` |

## Roles y permisos

| Acción | Empleado | Administrador |
|---|---|---|
| Registrarse (público) | Siempre crea cuentas de empleado | – (se crea con las variables de entorno) |
| Crear incidencias | ✅ | ❌ |
| Ver incidencias | Solo las propias | Todas |
| Editar título, descripción, categoría y prioridad | Solo las propias **y pendientes** | ❌ |
| Eliminar incidencias | Solo las propias **y pendientes** | ✅ |
| Cambiar prioridad, estado y asignar | ❌ | ✅ |
| Ver historial de estados | De las propias | De todas |
| Panel de estadísticas | ❌ | ✅ |

Los permisos se validan **en el servidor** en cada petición (el frontend solo oculta botones).

## API REST

Todas las rutas usan JSON. Las protegidas requieren el header `Authorization: Bearer <token>`.

| Método | Ruta | Descripción | Acceso |
|---|---|---|---|
| POST | `/api/auth/register` | Registro de empleado | Público |
| POST | `/api/auth/login` | Inicio de sesión (devuelve token) | Público |
| GET | `/api/auth/me` | Usuario actual | Autenticado |
| GET | `/api/incidencias?q=&categoria=&prioridad=&estado=` | Listado con búsqueda y filtros | Autenticado |
| GET | `/api/incidencias/:id` | Detalle con historial de estados | Dueño / admin |
| POST | `/api/incidencias` | Crear incidencia | Empleado |
| PUT | `/api/incidencias/:id` | Modificar (campos según rol) | Dueño pendiente / admin |
| DELETE | `/api/incidencias/:id` | Eliminar | Dueño pendiente / admin |
| GET | `/api/tecnicos` | Administradores disponibles para asignar | Admin |
| GET | `/api/estadisticas` | Totales por estado y prioridad, % resueltas | Admin |

**Códigos de respuesta:** `200` OK · `201` creado · `204` eliminado · `400` datos inválidos (con detalle por campo) · `401` sin sesión / token inválido · `403` sin permiso · `404` no existe · `405` método no permitido · `409` email ya registrado · `413` cuerpo demasiado grande · `500` error interno.

Ejemplo de error de validación:

```json
{ "error": "Hay datos inválidos", "detalles": { "titulo": "El título debe tener entre 5 y 100 caracteres" } }
```

## Modelo de datos

```
usuarios (id, nombre, email UNIQUE, password_hash, rol, creado_en)
   │1                                   │1
   │ creador_id                         │ asignado_a (opcional)
   ▼N                                   ▼N
incidencias (id, titulo, descripcion, categoria, prioridad, estado, fecha, actualizada_en, creador_id, asignado_a)
   │1
   ▼N   (ON DELETE CASCADE)
historial_estados (id, incidencia_id, usuario_id, estado_anterior, estado_nuevo, fecha)
```

- `categoria`: Hardware, Software, Red, Cuentas y accesos, Otro.
- `prioridad`: baja, media, alta. `estado`: pendiente, en_proceso, resuelta.
- Cada cambio de estado (y la creación) agrega una fila en `historial_estados` con el usuario responsable, la fecha y el estado anterior y posterior. Se guarda en la misma transacción que el cambio.

## Seguridad

- Contraseñas con hash **scrypt** + salt (nunca se guardan en texto plano).
- Sesión con token firmado (HS256) que vence; el rol se vuelve a leer de la base en cada petición.
- Consultas SQL parametrizadas (sin inyección SQL) y texto escapado en el frontend (sin XSS).
- Configuración sensible solo en variables de entorno.

## Estructura del proyecto

```
server/      API: app.js (servidor y enrutado), routes.js (endpoints), auth.js, db.js, validators.js
database/    schema.sql (la base .db se genera al ejecutar)
public/      Frontend (index.html, js/app.js, css/styles.css)
scripts/     seed-demo.js (datos de ejemplo)
test/        Pruebas automáticas de la API
```

## Despliegue

El sistema funciona en cualquier servicio que ejecute Node 22+ (Render, Railway, etc.): comando de inicio `npm start` y las variables del `.env` cargadas en el panel del servicio. Como SQLite guarda un archivo, hay que usar almacenamiento persistente (disco) para que los datos no se pierdan al reiniciar.
