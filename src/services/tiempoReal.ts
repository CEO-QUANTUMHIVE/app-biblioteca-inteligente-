import {
  createRealtimeClient,
  type MaterializedLiveQuerySubscription,
  type RealtimeClient,
  type SealedLiveQuery,
} from '@neon/realtime/client';

export interface ProgresoIngesta {
  id: string;
  estado: string;
  progreso: number;
  recurso_id: string | null;
  error_publico: string | null;
  updated_at: Date;
}

export interface ConsultaIngestas {
  url: string;
  consulta: SealedLiveQuery<ProgresoIngesta>;
}

const clientes = new Map<string, { cliente: RealtimeClient; referencias: number }>();
const cierres = new Set<() => void>();

/** Cerrar al terminar/cambiar la sesión, además de limpiar las vistas desmontadas. */
export function cerrarTiempoReal(): void {
  for (const cerrar of Array.from(cierres)) cerrar();
}

/** El callback obtiene un JWT vigente en cada sellado; nunca persiste la capacidad. */
export function suscribirIngestas(
  obtenerConsulta: () => Promise<ConsultaIngestas>,
  alCambiar: (ingestas: readonly ProgresoIngesta[]) => void,
  alFallar?: () => void,
): () => void {
  let cerrado = false;
  let direccion: string | undefined;
  let suscripcion: MaterializedLiveQuerySubscription<ProgresoIngesta> | undefined;
  let renovacion: ReturnType<typeof setTimeout> | undefined;
  let limiteConexion: ReturnType<typeof setTimeout> | undefined;

  function cerrar() {
    if (cerrado) return;
    cerrado = true;
    clearTimeout(renovacion);
    clearTimeout(limiteConexion);
    suscripcion?.unsubscribe();
    if (direccion) {
      const compartido = clientes.get(direccion);
      if (compartido && --compartido.referencias === 0) {
        compartido.cliente.close();
        clientes.delete(direccion);
      }
    }
    cierres.delete(cerrar);
  }

  function fallar() {
    if (cerrado) return;
    cerrar();
    alFallar?.();
  }

  function programar(consulta: SealedLiveQuery<ProgresoIngesta>) {
    clearTimeout(renovacion);
    renovacion = setTimeout(async () => {
      try {
        const siguiente = await obtenerConsulta();
        if (cerrado) return;
        // Una identidad o consulta distinta requiere una suscripción nueva.
        if (siguiente.url !== direccion || siguiente.consulta.queryFingerprint !== consulta.queryFingerprint) {
          fallar();
          return;
        }
        await suscripcion!.renew(siguiente.consulta);
        if (!cerrado) programar(siguiente.consulta);
      } catch { fallar(); }
    }, Math.max(1_000, consulta.expiresAt - Date.now() - 10_000));
  }

  cierres.add(cerrar);
  void (async () => {
    try {
      const inicial = await obtenerConsulta();
      if (cerrado) return;
      direccion = inicial.url;
      let compartido = clientes.get(direccion);
      if (!compartido) {
        compartido = { cliente: createRealtimeClient({ url: direccion }), referencias: 0 };
        clientes.set(direccion, compartido);
      }
      compartido.referencias += 1;
      suscripcion = compartido.cliente.subscribe(inicial.consulta);
      limiteConexion = setTimeout(fallar, 15_000);
      suscripcion.onChange((instantanea) => {
        if (cerrado) return;
        if (instantanea.status === 'error') { fallar(); return; }
        if (instantanea.status === 'live' && instantanea.data) {
          clearTimeout(limiteConexion);
          alCambiar(instantanea.data);
        }
      });
      programar(inicial.consulta);
    } catch { fallar(); }
  })();

  return cerrar;
}
