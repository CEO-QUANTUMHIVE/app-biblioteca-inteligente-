import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const raiz = new URL('../', import.meta.url);
const hijos = [
  spawn(process.execPath, ['--import', 'tsx', '--watch', 'backend/servidor.ts'], { cwd: fileURLToPath(raiz), stdio: 'inherit' }),
  spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '3000', '--strictPort'], { cwd: fileURLToPath(raiz), stdio: 'inherit' }),
];
let cerrando = false;
function cerrar(codigo = 0) {
  if (cerrando) return;
  cerrando = true;
  for (const hijo of hijos) hijo.kill();
  process.exitCode = codigo;
}
for (const hijo of hijos) {
  hijo.on('error', () => cerrar(1));
  hijo.on('exit', (codigo) => cerrar(codigo || 0));
}
process.on('SIGINT', () => cerrar());
process.on('SIGTERM', () => cerrar());
