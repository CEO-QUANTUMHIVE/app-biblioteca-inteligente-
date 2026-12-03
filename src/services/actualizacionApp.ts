export type EstadoActualizacionApp = 'reposo' | 'buscando' | 'actualizando' | 'al_dia' | 'error' | 'sin_conexion' | 'desarrollo';
export type InformeActualizacionApp = {
  estado: EstadoActualizacionApp;
  mensaje: string;
  codigo?: string;
  versionLocal?: string;
  versionPublicada?: string;
};

type EntornoActualizacion = {
  publicada: boolean;
  enLinea: () => boolean;
  contenedor?: Pick<ServiceWorkerContainer, 'controller' | 'addEventListener' | 'removeEventListener'>;
  obtenerRegistro: () => Promise<ServiceWorkerRegistration | undefined>;
  solicitar: typeof fetch;
  versionLocal: string;
  recargar: () => void;
  tiempoMaximoMs?: number;
};

class FalloActualizacion extends Error {
  constructor(readonly codigo: string, mensaje: string) { super(mensaje); }
}

/** El registro ya lo crea main.tsx. Este servicio sólo comprueba su actualización. */
export function crearActualizadorApp(entorno: EntornoActualizacion) {
  let informe: InformeActualizacionApp = { estado: 'reposo', mensaje: 'Conserva tus enlaces y preferencias.' };
  const oyentes = new Set<() => void>();
  let enCurso: Promise<InformeActualizacionApp> | undefined;
  let recargaSolicitada = false;
  const controladorAlCargar = entorno.contenedor?.controller;
  const publicar = (siguiente: InformeActualizacionApp) => {
    informe = siguiente;
    for (const oyente of oyentes) oyente();
  };

  async function comprobar(): Promise<InformeActualizacionApp> {
    if (!entorno.publicada) {
      publicar({ estado: 'desarrollo', mensaje: 'La actualización se comprueba desde la app publicada.' });
      return informe;
    }
    if (!entorno.enLinea()) {
      publicar({ estado: 'sin_conexion', codigo: 'SIN_CONEXION', mensaje: 'Conectate a internet y volvé a intentar.' });
      return informe;
    }
    publicar({ estado: 'buscando', mensaje: 'Buscando una nueva versión…' });
    const abortar = new AbortController();
    const limpiar: Array<() => void> = [];
    let vencimiento: ReturnType<typeof setTimeout> | undefined;
    let rechazarEspera: (error: Error) => void = () => {};
    let resolverActivacion: () => void = () => {};
    const esperaActivacion = new Promise<void>((resolver, rechazar) => {
      rechazarEspera = rechazar;
      limpiar.push(() => { rechazarEspera = () => {}; });
      resolverActivacion = resolver;
    });
    // Puede fallar mientras todavía esperamos la respuesta de version.json.
    void esperaActivacion.catch(() => {});
    let nuevaActiva = false;
    let hayNueva = false;
    let falloInstalacion: FalloActualizacion | undefined;
    const observados = new Set<ServiceWorker>();
    let versionPublicada: string | undefined;
    const limite = new Promise<never>((_, rechazar) => {
      vencimiento = setTimeout(() => {
        abortar.abort();
        rechazar(new FalloActualizacion('TIEMPO_AGOTADO', 'La actualización está tardando demasiado. Probá nuevamente.'));
      }, entorno.tiempoMaximoMs ?? 30_000);
    });
    const esperar = <T>(tarea: Promise<T>) => Promise.race([tarea, limite]);
    try {
      if (!entorno.contenedor) throw new FalloActualizacion('NO_COMPATIBLE', 'Este navegador no permite actualizar la instalación desde aquí.');
      if (!entorno.versionLocal) throw new FalloActualizacion('VERSION_LOCAL_AUSENTE', 'Esta versión no permite comprobar la actualización. Abrí la app publicada.');
      const registro = await esperar(entorno.obtenerRegistro());
      if (!registro) throw new FalloActualizacion('REGISTRO_AUSENTE', 'Todavía no se pudo localizar la instalación. Volvé a intentar.');
      const activoInicial = registro.active;
      const marcarActiva = (trabajador: ServiceWorker) => {
        if (trabajador.state !== 'activated' || registro.active !== trabajador || entorno.contenedor?.controller !== trabajador) return;
        nuevaActiva = true;
        resolverActivacion();
      };
      const observar = (trabajador: ServiceWorker | null) => {
        if (!trabajador) return;
        if (observados.has(trabajador)) { marcarActiva(trabajador); return; }
        if (trabajador === activoInicial && (!controladorAlCargar || trabajador === controladorAlCargar)) return;
        observados.add(trabajador);
        hayNueva = true;
        publicar({ estado: 'actualizando', mensaje: 'Preparando la nueva versión…' });
        const comprobarEstado = () => {
          if (trabajador.state === 'redundant') {
            falloInstalacion = new FalloActualizacion('INSTALACION_FALLIDA', 'No se pudo preparar la nueva versión. Podés volver a intentar.');
            rechazarEspera(falloInstalacion);
          } else if (trabajador.state === 'installed') {
            try { trabajador.postMessage({ type: 'SKIP_WAITING' }); }
            catch {
              falloInstalacion = new FalloActualizacion('ACTIVACION_FALLIDA', 'No se pudo activar la nueva versión. Probá nuevamente.');
              rechazarEspera(falloInstalacion);
            }
          } else marcarActiva(trabajador);
        };
        trabajador.addEventListener('statechange', comprobarEstado);
        limpiar.push(() => trabajador.removeEventListener('statechange', comprobarEstado));
        comprobarEstado();
      };
      const actualizacionEncontrada = () => { observar(registro.installing); observar(registro.waiting); };
      const cambioControlador = () => {
        const controlador = entorno.contenedor?.controller;
        if (controlador && controlador !== controladorAlCargar) observar(controlador);
      };
      registro.addEventListener('updatefound', actualizacionEncontrada);
      entorno.contenedor.addEventListener('controllerchange', cambioControlador);
      limpiar.push(() => registro.removeEventListener('updatefound', actualizacionEncontrada));
      limpiar.push(() => entorno.contenedor?.removeEventListener('controllerchange', cambioControlador));
      actualizacionEncontrada();
      cambioControlador();
      if (controladorAlCargar && registro.active !== controladorAlCargar) observar(registro.active);

      const version = entorno.solicitar('/version.json', {
        cache: 'no-store', credentials: 'same-origin', signal: abortar.signal,
        headers: { Accept: 'application/json' },
      }).then(async (respuesta) => {
        if (!respuesta.ok) throw new FalloActualizacion(`VERSION_HTTP_${respuesta.status}`, 'No pudimos comprobar la versión publicada. Probá nuevamente.');
        if (!respuesta.headers.get('content-type')?.includes('application/json')) throw new FalloActualizacion('VERSION_NO_COMPATIBLE', 'Esta dirección no ofrece una actualización compatible. Abrí la app desde biblioteca.quantumhive.com.ar.');
        const datos: unknown = await respuesta.json();
        const commit = datos && typeof datos === 'object' && 'commit' in datos ? datos.commit : undefined;
        if (typeof commit !== 'string' || !/^[a-f0-9]{7,40}$/i.test(commit)) throw new FalloActualizacion('VERSION_NO_COMPATIBLE', 'No se pudo identificar la versión publicada. Probá nuevamente.');
        return commit;
      });
      const [remota] = await esperar(Promise.all([version, Promise.resolve().then(() => registro.update())]));
      versionPublicada = remota;
      actualizacionEncontrada();
      cambioControlador();
      if (registro.active !== activoInicial) observar(registro.active);
      if (falloInstalacion) throw falloInstalacion;
      if (hayNueva && !nuevaActiva) await esperar(esperaActivacion);
      if (falloInstalacion) throw falloInstalacion;
      if (!entorno.enLinea()) throw new FalloActualizacion('SIN_CONEXION', 'Se interrumpió la conexión. Volvé a intentar cuando tengas internet.');
      if (nuevaActiva) {
        publicar({ estado: 'actualizando', mensaje: 'Nueva versión activa. Abriendo la app…', versionLocal: entorno.versionLocal, versionPublicada });
        if (!recargaSolicitada) { recargaSolicitada = true; entorno.recargar(); }
      } else if (remota !== entorno.versionLocal) {
        throw new FalloActualizacion('VERSION_NO_ACTIVADA', 'Hay una versión publicada que todavía no se pudo activar. Probá nuevamente en unos instantes.');
      } else {
        publicar({ estado: 'al_dia', mensaje: 'Ya tenés la última versión.', versionLocal: entorno.versionLocal, versionPublicada });
      }
    } catch (error) {
      const sinConexion = !entorno.enLinea() || (error instanceof FalloActualizacion && error.codigo === 'SIN_CONEXION');
      publicar({
        estado: sinConexion ? 'sin_conexion' : 'error',
        codigo: sinConexion ? 'SIN_CONEXION' : error instanceof FalloActualizacion ? error.codigo : 'COMPROBACION_FALLIDA',
        mensaje: sinConexion ? 'Conectate a internet y volvé a intentar.' : error instanceof FalloActualizacion ? error.message : 'No pudimos actualizar la app. Probá nuevamente.',
        versionLocal: entorno.versionLocal, versionPublicada,
      });
    } finally {
      if (vencimiento) clearTimeout(vencimiento);
      abortar.abort();
      for (const retirar of limpiar.reverse()) retirar();
    }
    return informe;
  }

  return {
    obtenerEstado: () => informe,
    suscribir: (oyente: () => void) => { oyentes.add(oyente); return () => { oyentes.delete(oyente); }; },
    actualizar: () => {
      if (!enCurso) enCurso = comprobar().finally(() => { enCurso = undefined; });
      return enCurso;
    },
  };
}

let recargaIniciada = false;
/** También la usa el callback onNeedReload del registro PWA para no duplicar recargas. */
export function recargarAppUnaVez(): void {
  if (recargaIniciada || typeof window === 'undefined' || !navigator.onLine) return;
  recargaIniciada = true;
  window.location.reload();
}

const navegador = typeof window !== 'undefined' && typeof navigator !== 'undefined';
const actualizador = crearActualizadorApp({
  publicada: Boolean(import.meta.env?.PROD),
  enLinea: () => navegador && navigator.onLine,
  contenedor: navegador && 'serviceWorker' in navigator ? navigator.serviceWorker : undefined,
  obtenerRegistro: async () => navegador && 'serviceWorker' in navigator
    ? (await navigator.serviceWorker.getRegistration()) || await navigator.serviceWorker.ready : undefined,
  solicitar: (...parametros) => fetch(...parametros),
  versionLocal: import.meta.env?.VITE_APP_COMMIT || '',
  recargar: recargarAppUnaVez,
});

export const obtenerEstadoActualizacion = actualizador.obtenerEstado;
export const suscribirActualizacion = actualizador.suscribir;
export const actualizarApp = actualizador.actualizar;
