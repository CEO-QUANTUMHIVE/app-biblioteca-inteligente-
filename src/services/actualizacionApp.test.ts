import test from 'node:test';
import assert from 'node:assert/strict';
import { crearActualizadorApp } from './actualizacionApp';

const VERSION = 'a'.repeat(40);
const NUEVA = 'b'.repeat(40);

class Sujeto extends EventTarget {
  oyentes = new Map<string, Set<EventListenerOrEventListenerObject>>();
  override addEventListener(nombre: string, oyente: EventListenerOrEventListenerObject | null, opciones?: AddEventListenerOptions | boolean) {
    if (oyente) { const grupo = this.oyentes.get(nombre) || new Set(); grupo.add(oyente); this.oyentes.set(nombre, grupo); }
    super.addEventListener(nombre, oyente, opciones);
  }
  override removeEventListener(nombre: string, oyente: EventListenerOrEventListenerObject | null, opciones?: EventListenerOptions | boolean) {
    if (oyente) this.oyentes.get(nombre)?.delete(oyente);
    super.removeEventListener(nombre, oyente, opciones);
  }
  get cantidadOyentes() { return [...this.oyentes.values()].reduce((cantidad, grupo) => cantidad + grupo.size, 0); }
}

class Trabajador extends Sujeto {
  state: ServiceWorkerState = 'activated';
  mensajes: unknown[] = [];
  postMessage(mensaje: unknown) { this.mensajes.push(mensaje); }
  cambiar(estado: ServiceWorkerState) { this.state = estado; this.dispatchEvent(new Event('statechange')); }
}
class Registro extends Sujeto {
  active: Trabajador | null = new Trabajador();
  installing: Trabajador | null = null;
  waiting: Trabajador | null = null;
  actualizaciones = 0;
  alActualizar: () => void | Promise<void> = () => {};
  async update() { this.actualizaciones++; await this.alActualizar(); return this; }
}
class Contenedor extends Sujeto { constructor(public controller: Trabajador | null) { super(); } }

function preparar(opciones: { publicada?: boolean; enLinea?: boolean; tiempoMaximoMs?: number } = {}) {
  const registro = new Registro();
  const contenedor = new Contenedor(registro.active);
  const peticiones: Array<{ url: string; opciones?: RequestInit }> = [];
  let recargas = 0;
  let enLinea = opciones.enLinea ?? true;
  let solicitar: typeof fetch = async () => Response.json({ commit: VERSION });
  const motor = crearActualizadorApp({
    publicada: opciones.publicada ?? true,
    enLinea: () => enLinea,
    contenedor: contenedor as unknown as ServiceWorkerContainer,
    obtenerRegistro: async () => registro as unknown as ServiceWorkerRegistration,
    solicitar: (url, argumentos) => { peticiones.push({ url: String(url), opciones: argumentos }); return solicitar(url, argumentos); },
    versionLocal: VERSION,
    recargar: () => { recargas++; },
    tiempoMaximoMs: opciones.tiempoMaximoMs ?? 500,
  });
  return { registro, contenedor, motor, peticiones,
    get recargas() { return recargas; },
    conexion: (valor: boolean) => { enLinea = valor; },
    respuesta: (valor: typeof fetch) => { solicitar = valor; },
  };
}
const siguienteTurno = () => new Promise((resolver) => setTimeout(resolver, 0));

test('sin nueva versión comprueba metadata sin caché, no recarga y retira los listeners', async () => {
  const prueba = preparar();
  const informe = await prueba.motor.actualizar();
  assert.equal(informe.estado, 'al_dia');
  assert.equal(prueba.registro.actualizaciones, 1);
  assert.equal(prueba.peticiones[0].url, '/version.json');
  assert.equal(prueba.peticiones[0].opciones?.cache, 'no-store');
  assert.equal(prueba.recargas, 0);
  assert.equal(prueba.registro.cantidadOyentes + prueba.contenedor.cantidadOyentes, 0);
});

test('instalar no equivale a activar; doble clic comparte tarea y la activación recarga una sola vez', async () => {
  const prueba = preparar();
  const nuevo = new Trabajador(); nuevo.state = 'installing';
  prueba.respuesta(async () => Response.json({ commit: NUEVA }));
  prueba.registro.alActualizar = () => {
    prueba.registro.installing = nuevo;
    prueba.registro.dispatchEvent(new Event('updatefound'));
  };
  const tarea = prueba.motor.actualizar();
  assert.equal(prueba.motor.actualizar(), tarea);
  await siguienteTurno();
  assert.equal(prueba.motor.obtenerEstado().estado, 'actualizando');
  assert.equal(prueba.recargas, 0);
  nuevo.cambiar('installed');
  assert.deepEqual(nuevo.mensajes, [{ type: 'SKIP_WAITING' }]);
  prueba.registro.active = nuevo;
  nuevo.cambiar('activating');
  assert.equal(prueba.recargas, 0);
  nuevo.cambiar('activated');
  await siguienteTurno();
  assert.equal(prueba.recargas, 0);
  prueba.contenedor.controller = nuevo;
  prueba.contenedor.dispatchEvent(new Event('controllerchange'));
  const informe = await tarea;
  assert.equal(informe.versionPublicada, NUEVA);
  assert.equal(prueba.recargas, 1);
  assert.equal(prueba.registro.actualizaciones, 1);
  assert.equal(nuevo.cantidadOyentes + prueba.registro.cantidadOyentes + prueba.contenedor.cantidadOyentes, 0);
});

test('un commit remoto distinto con el mismo worker no afirma actualización ni recarga', async () => {
  const prueba = preparar();
  prueba.respuesta(async () => Response.json({ commit: NUEVA }));
  const informe = await prueba.motor.actualizar();
  assert.equal(informe.estado, 'error');
  assert.equal(informe.codigo, 'VERSION_NO_ACTIVADA');
  assert.equal(prueba.recargas, 0);
});

test('un worker que queda instalando vence, limpia listeners y permite reintentar', async () => {
  const prueba = preparar({ tiempoMaximoMs: 25 });
  const nuevo = new Trabajador(); nuevo.state = 'installing';
  prueba.registro.installing = nuevo;
  const informe = await prueba.motor.actualizar();
  assert.equal(informe.codigo, 'TIEMPO_AGOTADO');
  assert.equal(prueba.recargas, 0);
  assert.equal(nuevo.cantidadOyentes + prueba.registro.cantidadOyentes + prueba.contenedor.cantidadOyentes, 0);
  prueba.registro.installing = null;
  assert.equal((await prueba.motor.actualizar()).estado, 'al_dia');
});

test('un fallo de instalación queda visible y no recarga', async () => {
  const prueba = preparar();
  const nuevo = new Trabajador(); nuevo.state = 'installing';
  prueba.registro.alActualizar = () => {
    prueba.registro.installing = nuevo;
    prueba.registro.dispatchEvent(new Event('updatefound'));
    nuevo.cambiar('redundant');
  };
  const informe = await prueba.motor.actualizar();
  assert.equal(informe.codigo, 'INSTALACION_FALLIDA');
  assert.equal(prueba.recargas, 0);
  assert.equal(nuevo.cantidadOyentes, 0);
});

test('sin conexión y en desarrollo no se contacta el servidor ni se recarga', async () => {
  for (const [opciones, estado] of [[{ enLinea: false }, 'sin_conexion'], [{ publicada: false }, 'desarrollo']] as const) {
    const prueba = preparar(opciones);
    assert.equal((await prueba.motor.actualizar()).estado, estado);
    assert.equal(prueba.peticiones.length + prueba.registro.actualizaciones + prueba.recargas, 0);
  }
});

test('un HTML o un error HTTP en metadata es un fallo verificable y no una versión vigente', async () => {
  for (const respuesta of [new Response('<html>app anterior</html>', { headers: { 'Content-Type': 'text/html' } }), new Response('fallo', { status: 503 })]) {
    const prueba = preparar();
    prueba.respuesta(async () => respuesta);
    const informe = await prueba.motor.actualizar();
    assert.equal(informe.estado, 'error');
    assert.match(informe.codigo || '', /^VERSION_/);
    assert.equal(prueba.recargas, 0);
  }
});

test('perder conexión tras instalar impide recargar aunque se haya activado', async () => {
  const prueba = preparar();
  prueba.registro.alActualizar = () => {
    const nuevo = new Trabajador();
    prueba.registro.active = nuevo;
    prueba.contenedor.controller = nuevo;
    prueba.contenedor.dispatchEvent(new Event('controllerchange'));
    prueba.conexion(false);
  };
  const informe = await prueba.motor.actualizar();
  assert.equal(informe.estado, 'sin_conexion');
  assert.equal(prueba.recargas, 0);
});

test('detecta activación anterior al clic en la misma página y mantiene la guarda de recarga', async () => {
  const prueba = preparar();
  const nuevo = new Trabajador();
  prueba.registro.active = nuevo;
  prueba.contenedor.controller = nuevo;
  prueba.respuesta(async () => Response.json({ commit: NUEVA }));
  await prueba.motor.actualizar();
  await prueba.motor.actualizar();
  assert.equal(prueba.recargas, 1);
});

test('una activación no oculta un fallo posterior de instalación ni un error de metadata', async () => {
  for (const fallaMetadata of [false, true]) {
    const prueba = preparar();
    const yaActivo = new Trabajador();
    prueba.registro.active = yaActivo;
    prueba.contenedor.controller = yaActivo;
    if (fallaMetadata) prueba.respuesta(async () => new Response('fallo', { status: 503 }));
    else prueba.registro.alActualizar = () => {
      const fallido = new Trabajador(); fallido.state = 'installing';
      prueba.registro.installing = fallido;
      prueba.registro.dispatchEvent(new Event('updatefound'));
      fallido.cambiar('redundant');
    };
    const informe = await prueba.motor.actualizar();
    assert.equal(informe.estado, 'error');
    assert.equal(informe.codigo, fallaMetadata ? 'VERSION_HTTP_503' : 'INSTALACION_FALLIDA');
    assert.equal(prueba.recargas, 0);
  }
});

test('detecta active nuevo sin updatefound y espera que controle la página antes de recargar', async () => {
  const prueba = preparar();
  const nuevo = new Trabajador();
  prueba.registro.alActualizar = () => { prueba.registro.active = nuevo; };
  prueba.respuesta(async () => Response.json({ commit: NUEVA }));
  const tarea = prueba.motor.actualizar();
  await siguienteTurno();
  assert.equal(prueba.motor.obtenerEstado().estado, 'actualizando');
  assert.equal(prueba.recargas, 0);
  prueba.contenedor.controller = nuevo;
  prueba.contenedor.dispatchEvent(new Event('controllerchange'));
  await tarea;
  assert.equal(prueba.recargas, 1);
  assert.equal(nuevo.cantidadOyentes, 0);
});
