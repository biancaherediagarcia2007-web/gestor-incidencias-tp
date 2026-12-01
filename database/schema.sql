-- Esquema relacional del sistema de incidencias (SQLite)

CREATE TABLE IF NOT EXISTS usuarios (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre        TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  rol           TEXT NOT NULL DEFAULT 'empleado' CHECK (rol IN ('empleado', 'administrador')),
  creado_en     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS incidencias (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  titulo         TEXT NOT NULL,
  descripcion    TEXT NOT NULL,
  categoria      TEXT NOT NULL CHECK (categoria IN ('Hardware', 'Software', 'Red', 'Cuentas y accesos', 'Otro')),
  prioridad      TEXT NOT NULL CHECK (prioridad IN ('baja', 'media', 'alta')),
  estado         TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'en_proceso', 'resuelta')),
  fecha          TEXT NOT NULL,           -- fecha de creación (ISO 8601)
  actualizada_en TEXT NOT NULL,
  creador_id     INTEGER NOT NULL REFERENCES usuarios(id),
  asignado_a     INTEGER REFERENCES usuarios(id)   -- administrador/técnico responsable (opcional)
);

CREATE TABLE IF NOT EXISTS historial_estados (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  incidencia_id   INTEGER NOT NULL REFERENCES incidencias(id) ON DELETE CASCADE,
  usuario_id      INTEGER NOT NULL REFERENCES usuarios(id),
  estado_anterior TEXT,                   -- NULL cuando la incidencia se crea
  estado_nuevo    TEXT NOT NULL,
  fecha           TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_incidencias_creador   ON incidencias(creador_id);
CREATE INDEX IF NOT EXISTS idx_incidencias_estado    ON incidencias(estado);
CREATE INDEX IF NOT EXISTS idx_incidencias_prioridad ON incidencias(prioridad);
CREATE INDEX IF NOT EXISTS idx_historial_incidencia  ON historial_estados(incidencia_id);
