// Validaciones del backend (nunca se confía solo en las del frontend).
import { HttpError } from './errors.js';

export const CATEGORIAS = ['Hardware', 'Software', 'Red', 'Cuentas y accesos', 'Otro'];
export const PRIORIDADES = ['baja', 'media', 'alta'];
export const ESTADOS = ['pendiente', 'en_proceso', 'resuelta'];

const largo = (v, min, max) => typeof v === 'string' && v.trim().length >= min && v.trim().length <= max;

const reglas = {
  titulo: (v) => (largo(v, 5, 100) ? null : 'El título debe tener entre 5 y 100 caracteres'),
  descripcion: (v) => (largo(v, 10, 1000) ? null : 'La descripción debe tener entre 10 y 1000 caracteres'),
  categoria: (v) => (CATEGORIAS.includes(v) ? null : `La categoría debe ser una de: ${CATEGORIAS.join(', ')}`),
  prioridad: (v) => (PRIORIDADES.includes(v) ? null : `La prioridad debe ser una de: ${PRIORIDADES.join(', ')}`),
  estado: (v) => (ESTADOS.includes(v) ? null : `El estado debe ser uno de: ${ESTADOS.join(', ')}`),
  nombre: (v) => (largo(v, 2, 60) ? null : 'El nombre debe tener entre 2 y 60 caracteres'),
  email: (v) =>
    typeof v === 'string' && v.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim())
      ? null
      : 'Ingresá un email válido',
  password: (v) =>
    typeof v === 'string' && v.length >= 8 && v.length <= 100 && /[A-Za-z]/.test(v) && /\d/.test(v)
      ? null
      : 'La contraseña debe tener al menos 8 caracteres, con letras y números',
};

// Valida los campos indicados. Si "obligatorios" es true, todos deben venir en el body.
// Devuelve un objeto limpio (con trim) o lanza un 400 con el detalle por campo.
export function validar(body, campos, { obligatorios = true } = {}) {
  const errores = {};
  const limpio = {};
  for (const campo of campos) {
    const valor = body[campo];
    if (valor === undefined) {
      if (obligatorios) errores[campo] = 'Este campo es obligatorio';
      continue;
    }
    const error = reglas[campo](valor);
    if (error) errores[campo] = error;
    else limpio[campo] = typeof valor === 'string' && campo !== 'password' ? valor.trim() : valor;
  }
  if (Object.keys(errores).length) throw new HttpError(400, 'Hay datos inválidos', errores);
  return limpio;
}
