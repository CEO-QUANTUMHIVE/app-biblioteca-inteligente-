import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clasificarFalloProcesamiento, crearAlmacenProcesamientoPg, ejecutarLoteIngestas,
  type AlmacenProcesamiento, type DependenciasProcesamiento, type FalloProcesamiento, type TrabajoProcesamiento,
} from './procesamiento';
import { prefijoUsuario } from './servicios';
import type { ClasificacionIA } from '../src/shared/types';

const analisis: ClasificacionIA = {
  titulo: 'Contenido observado', resumen_breve: 'Resumen observado', resumen_completo: '',
  idea_principal: '', puntos_importantes: [], tema: 'Herramientas', subtema: '', etiquetas: [],
  herramientas_mencionadas: [], personas_mencionadas: [], aplicaciones_practicas: [],
  idioma: 'es', transcripcion: '', nivel_relevancia: 50,
};

function claveDe(usuario: string) { return `${prefijoUsuario(usuario)}12345678-1234-1234-1234-123456789abc.mp4`; }

type Registro = TrabajoProcesamiento & {
  estado: 'pendiente' | 'analizando' | 'guardado' | 'fallido';
  proximoIntento: number;
  vence: number;
  fallo?: FalloProcesamiento;
};

/** Modelo de contrato persistente entre ticks; NO prueba la concurrencia de PostgreSQL. */
class AlmacenDeContrato implements AlmacenProcesamiento {
  registros: Registro[] = [];
  metadatos = new Map<string, unknown>();
  private secuencia = 0;
  constructor(readonly reloj: { valor: number }) {}
  agregar(id = 'ingesta-a', usuarioId = 'usuario-a') {
    const fila: Registro = { id, usuarioId, url: 'https://www.instagram.com/reel/prueba/',
      claveVideo: null, arrendamientoId: '', intentos: 0, estado: 'pendiente', proximoIntento: 0, vence: 0 };
    this.registros.push(fila);
    return fila;
  }
  async reclamar(): Promise<TrabajoProcesamiento | null> {
    const fila = this.registros.find((actual) =>
      ((actual.estado === 'pendiente' && actual.proximoIntento <= this.reloj.valor) ||
        (actual.estado === 'analizando' && actual.vence <= this.reloj.valor)) &&
      !this.registros.some((otra) => otra !== actual && otra.usuarioId === actual.usuarioId &&
        otra.estado === 'analizando' && otra.vence > this.reloj.valor));
    if (!fila) return null;
    fila.estado = 'analizando';
    fila.arrendamientoId = `arrendamiento-${++this.secuencia}`;
    fila.vence = this.reloj.valor + 900_000;
    fila.intentos++;
    return { ...fila };
  }
  buscar(trabajo: TrabajoProcesamiento) {
    return this.registros.find((fila) => fila.id === trabajo.id && fila.usuarioId === trabajo.usuarioId &&
      fila.estado === 'analizando' && fila.arrendamientoId === trabajo.arrendamientoId && fila.vence > this.reloj.valor);
  }
  async vigente(trabajo: TrabajoProcesamiento) { return !!this.buscar(trabajo); }
  async conservarMetadatos(trabajo: TrabajoProcesamiento, datos: {titulo_original?: string; descripcion_original?: string}) {
    if (!this.buscar(trabajo)) return false;
    this.metadatos.set(trabajo.id, datos);
    return true;
  }
  async conservarVideo(trabajo: TrabajoProcesamiento, clave: string) {
    const fila = this.buscar(trabajo);
    if (!fila) return false;
    fila.claveVideo = clave;
    return true;
  }
  async registrarFallo(trabajo: TrabajoProcesamiento, fallo: FalloProcesamiento) {
    const fila = this.buscar(trabajo);
    if (!fila) return false;
    fila.estado = fallo.proximoIntento ? 'pendiente' : 'fallido';
    fila.proximoIntento = fallo.proximoIntento?.getTime() || 0;
    fila.fallo = fallo;
    return true;
  }
}

function escenario() {
  const reloj = { valor: Date.UTC(2026, 11, 4) };
  const almacen = new AlmacenDeContrato(reloj);
  const llamadas = { adquisicion: 0, almacenamiento: 0, analisis: 0, cupo: 0, guardado: 0 };
  const dependencias: DependenciasProcesamiento = {
    almacen,
    ahora: () => reloj.valor,
    async adquirirVideo() {
      llamadas.adquisicion++;
      return { bytes: new Uint8Array(32), tipo: 'video/mp4', tamano: 32 };
    },
    async almacenarVideo(usuarioId) { llamadas.almacenamiento++; return { clave: claveDe(usuarioId) }; },
    async prepararVideo() {},
    async analizarVideo() { llamadas.analisis++; return analisis; },
    async conCupoIA(_usuarioId, operacion) { llamadas.cupo++; return operacion(); },
    async guardarAnalisis(usuarioId, id, _analisis, claveVideo, arrendamientoId) {
      llamadas.guardado++;
      const fila = almacen.buscar({ usuarioId, id, arrendamientoId } as TrabajoProcesamiento);
      assert.ok(fila, 'el guardado debe conservar la identidad y el lease');
      fila.estado = 'guardado';
      fila.claveVideo = claveVideo;
    },
  };
  return { reloj, almacen, llamadas, dependencias };
}

test('un tick procesa sin navegador: adquisición, cache durable, cupo y guardado con fencing', async () => {
  const { almacen, dependencias, llamadas } = escenario();
  const fila = almacen.agregar();
  dependencias.analizarVideo = async (usuarioId, clave) => {
    llamadas.analisis++;
    assert.equal(fila.claveVideo, clave, 'la clave ya debe estar persistida antes de invocar IA');
    assert.equal(usuarioId, fila.usuarioId);
    return analisis;
  };
  const resultado = await ejecutarLoteIngestas(dependencias);
  assert.deepEqual(resultado, { reclamadas: 1, guardadas: 1, reprogramadas: 0, fallidas: 0, arrendamientosPerdidos: 0 });
  assert.deepEqual(llamadas, { adquisicion: 1, almacenamiento: 1, analisis: 1, cupo: 1, guardado: 1 });
  assert.equal(fila.estado, 'guardado');
});

test('el título, descripción y enlace originales sobreviven a un fallo de descarga sin consumir IA', async () => {
  const {almacen, dependencias, llamadas} = escenario();
  const fila = almacen.agregar();
  const metadatos = {titulo_original:'Título de la fuente', descripcion_original:'Descripción de la fuente'};
  dependencias.adquirirVideo = async (_url, opciones) => {
    await opciones.alObtenerMetadatos?.(metadatos);
    throw {codigo:'ARCHIVO_DEMASIADO_GRANDE', estado:422};
  };
  assert.equal((await ejecutarLoteIngestas(dependencias)).fallidas, 1);
  assert.deepEqual(almacen.metadatos.get(fila.id), metadatos);
  assert.equal(fila.url,'https://www.instagram.com/reel/prueba/');
  assert.equal(llamadas.cupo,0);
  assert.equal(llamadas.analisis,0);
});

test('dos ticks solapados no procesan dos veces una misma reclamación', async () => {
  const { almacen, dependencias, llamadas } = escenario();
  almacen.agregar();
  const resultados = await Promise.all([ejecutarLoteIngestas(dependencias), ejecutarLoteIngestas(dependencias)]);
  assert.equal(resultados.reduce((total, resultado) => total + resultado.guardadas, 0), 1);
  assert.equal(llamadas.analisis, 1);
  assert.equal(llamadas.adquisicion, 1);
});

test('reiniciar el procesador reutiliza video cacheado y respeta el próximo intento de un 429', async () => {
  const { reloj, almacen, dependencias, llamadas } = escenario();
  const fila = almacen.agregar();
  const analizar = dependencias.analizarVideo;
  dependencias.analizarVideo = async () => { llamadas.analisis++; throw { codigo: 'IA_LIMITE', estado: 429, reintentarEnSegundos: 180 }; };
  assert.equal((await ejecutarLoteIngestas(dependencias)).reprogramadas, 1);
  assert.equal(fila.proximoIntento, reloj.valor + 180_000);
  const segundoProcesador = { ...dependencias, analizarVideo: analizar };
  assert.equal((await ejecutarLoteIngestas(segundoProcesador)).reclamadas, 0);
  reloj.valor += 180_000;
  assert.equal((await ejecutarLoteIngestas(segundoProcesador)).guardadas, 1);
  assert.equal(llamadas.adquisicion, 1);
  assert.equal(llamadas.almacenamiento, 1);
  assert.equal(llamadas.analisis, 2);
});

test('un lease vencido recupera trabajo persistido con video ya descargado', async () => {
  const { reloj, almacen, dependencias, llamadas } = escenario();
  const fila = almacen.agregar();
  fila.claveVideo = claveDe(fila.usuarioId);
  await almacen.reclamar(); // Otra instancia murió después de descargar.
  assert.equal((await ejecutarLoteIngestas(dependencias)).reclamadas, 0);
  reloj.valor += 900_001;
  assert.equal((await ejecutarLoteIngestas(dependencias)).guardadas, 1);
  assert.equal(llamadas.adquisicion, 0);
  assert.equal(llamadas.almacenamiento, 0);
});

test('una respuesta IA de un dueño de lease anterior nunca sobrescribe al nuevo', async () => {
  const { almacen, dependencias, llamadas } = escenario();
  const fila = almacen.agregar();
  dependencias.analizarVideo = async () => { fila.arrendamientoId = 'nuevo-dueno'; return analisis; };
  const resultado = await ejecutarLoteIngestas(dependencias);
  assert.equal(resultado.arrendamientosPerdidos, 1);
  assert.equal(llamadas.guardado, 0);
  assert.equal(fila.estado, 'analizando');
  assert.equal(fila.arrendamientoId, 'nuevo-dueno');
});

test('un commit de guardado seguido de error de red no vuelve a analizar el recurso', async () => {
  const { almacen, dependencias, llamadas } = escenario();
  const fila = almacen.agregar();
  const guardar = dependencias.guardarAnalisis;
  dependencias.guardarAnalisis = async (...argumentos) => { await guardar(...argumentos); throw new Error('conexion interrumpida tras commit'); };
  await ejecutarLoteIngestas(dependencias);
  assert.equal(fila.estado, 'guardado');
  assert.equal((await ejecutarLoteIngestas(dependencias)).reclamadas, 0);
  assert.equal(llamadas.analisis, 1);
});

test('el tercer intento fallido termina y no se vuelve a reclamar automáticamente', async () => {
  const { reloj, almacen, dependencias, llamadas } = escenario();
  const fila = almacen.agregar();
  dependencias.analizarVideo = async () => { llamadas.analisis++; throw { codigo: 'IA_NO_RESPONDE', estado: 503 }; };
  for (let intento = 0; intento < 3; intento++) {
    await ejecutarLoteIngestas(dependencias);
    reloj.valor += 240_000;
  }
  assert.equal(fila.estado, 'fallido');
  assert.equal(llamadas.analisis, 3);
  assert.equal((await ejecutarLoteIngestas(dependencias)).reclamadas, 0);
});

test('el lease huérfano del tercer intento se cierra sin una cuarta inferencia', async () => {
  const { reloj, almacen, dependencias, llamadas } = escenario();
  const fila = almacen.agregar();
  fila.estado = 'analizando'; fila.intentos = 3; fila.vence = reloj.valor - 1;
  assert.equal((await ejecutarLoteIngestas(dependencias)).fallidas, 1);
  assert.equal(llamadas.analisis, 0);
  assert.equal(llamadas.adquisicion, 0);
  assert.equal(fila.fallo?.codigo, 'PROCESAMIENTO_INTENTOS_AGOTADOS');
});

test('una clave de otro usuario impide la inferencia y no expone el error original', async () => {
  const { almacen, dependencias, llamadas } = escenario();
  const fila = almacen.agregar();
  dependencias.almacenarVideo = async () => ({ clave: claveDe('otro-usuario') });
  assert.equal((await ejecutarLoteIngestas(dependencias)).fallidas, 1);
  assert.equal(llamadas.analisis, 0);
  assert.equal(fila.claveVideo, null);
});

test('un fallo de descarga nunca toma cupo IA y no filtra URLs ni secretos', async () => {
  const { almacen, dependencias, llamadas } = escenario();
  const fila = almacen.agregar();
  dependencias.adquirirVideo = async () => { throw { codigo: 'VIDEO_PRIVADO', estado: 403, message: 'https://privado.example/?token=secreto' }; };
  assert.equal((await ejecutarLoteIngestas(dependencias)).fallidas, 1);
  assert.equal(llamadas.cupo, 0);
  assert.ok(!JSON.stringify(fila.fallo).includes('secreto'));
  assert.ok(!JSON.stringify(fila.fallo).includes('privado.example'));
});

test('un video incompatible se rechaza antes de reservar cupo o llamar al modelo', async () => {
  const { almacen, dependencias, llamadas } = escenario();
  almacen.agregar();
  dependencias.prepararVideo = async () => { throw { codigo: 'VIDEO_TAMANO_OMNI', estado: 422 }; };
  const resultado = await ejecutarLoteIngestas(dependencias);
  assert.equal(resultado.fallidas, 1);
  assert.equal(llamadas.cupo, 0);
  assert.equal(llamadas.analisis, 0);
});

test('el backoff es exponencial, respeta cuotas y no reintenta configuración inválida', () => {
  const inicio = 1_000_000;
  assert.equal(clasificarFalloProcesamiento({ estado: 503 }, 1, inicio).proximoIntento?.getTime(), inicio + 60_000);
  assert.equal(clasificarFalloProcesamiento({ estado: 503 }, 2, inicio).proximoIntento?.getTime(), inicio + 120_000);
  assert.equal(clasificarFalloProcesamiento({ estado: 429, reintentarEnSegundos: 86400 }, 1, inicio).proximoIntento?.getTime(), inicio + 86_400_000);
  assert.match(clasificarFalloProcesamiento({ codigo: 'IA_CUPO_DIARIO', estado: 429, reintentarEnSegundos: 180 }, 1, inicio).mensaje, /3 minutos/);
  assert.equal(clasificarFalloProcesamiento({ codigo: 'ALIBABA_CUOTA_NO_VERIFICADA', estado: 503 }, 1, inicio).proximoIntento, null);
  assert.equal(clasificarFalloProcesamiento({ codigo: 'ALIBABA_CUOTA_VENCIDA', estado: 503 }, 1, inicio).proximoIntento, null);
  assert.equal(clasificarFalloProcesamiento({ codigo: 'SERVICIO_SIN_CONFIGURAR', estado: 503 }, 1, inicio).proximoIntento, null);
});

test('la ventana del lote limita nuevos reclamos, sin abandonar una operación iniciada', async () => {
  const { reloj, almacen, dependencias, llamadas } = escenario();
  almacen.agregar(); almacen.agregar('ingesta-b', 'usuario-b');
  dependencias.analizarVideo = async () => { llamadas.analisis++; reloj.valor += 5000; return analisis; };
  const resultado = await ejecutarLoteIngestas(dependencias, { limite: 3, duracionMaximaMs: 1000 });
  assert.equal(resultado.reclamadas, 1);
  assert.equal(resultado.guardadas, 1);
});

test('un tick abortado no reclama ni toma cupo; los lotes no pueden crecer sin límite', async () => {
  const { almacen, dependencias, llamadas } = escenario();
  almacen.agregar();
  assert.equal((await ejecutarLoteIngestas(dependencias, { signal: AbortSignal.abort() })).reclamadas, 0);
  assert.equal(llamadas.cupo, 0);
  await assert.rejects(ejecutarLoteIngestas(dependencias, { limite: 100 }));
});

test('un despertar dirigido exige identidad e ingesta juntas antes de consultar la base', () => {
  assert.throws(() => crearAlmacenProcesamientoPg({ usuarioId: 'usuario-a' }));
  assert.throws(() => crearAlmacenProcesamientoPg({ ingestaId: '12345678-1234-1234-1234-123456789abc' }));
  assert.throws(() => crearAlmacenProcesamientoPg({ usuarioId: 'usuario-a', ingestaId: "x'; SELECT 1" }));
  assert.doesNotThrow(() => crearAlmacenProcesamientoPg());
  assert.doesNotThrow(() => crearAlmacenProcesamientoPg({ usuarioId: 'usuario-a', ingestaId: '12345678-1234-1234-1234-123456789abc' }));
});
