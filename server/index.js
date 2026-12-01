import { config } from './config.js';
import { crearAdminInicial } from './db.js';
import { crearServidor } from './app.js';

crearAdminInicial();
crearServidor().listen(config.port, () => {
  console.log(`Servidor listo en http://localhost:${config.port}`);
});
