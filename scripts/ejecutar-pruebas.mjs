import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const raiz = fileURLToPath(new URL('../', import.meta.url));

async function encontrarPruebas(carpeta) {
  let entradas;
  try {
    entradas = await readdir(carpeta, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  const grupos = await Promise.all(entradas.map(async (entrada) => {
    const ruta = resolve(carpeta, entrada.name);
    if (entrada.isDirectory()) return encontrarPruebas(ruta);
    return entrada.isFile() && entrada.name.endsWith('.test.ts') ? [ruta] : [];
  }));
  return grupos.flat();
}

const pruebas = (await Promise.all(['src', 'backend', 'publicacion'].map((nombre) =>
  encontrarPruebas(resolve(raiz, nombre)),
))).flat().sort();
if (pruebas.length === 0) {
  console.error('No se encontraron archivos de prueba.');
  process.exitCode = 1;
} else {
  const resultado = spawnSync(process.execPath, ['--import', 'tsx', '--test', ...pruebas], {
    cwd: raiz,
    stdio: 'inherit',
    shell: false,
  });
  if (resultado.error) console.error('No se pudo iniciar el proceso de pruebas.');
  process.exitCode = resultado.status ?? 1;
}
