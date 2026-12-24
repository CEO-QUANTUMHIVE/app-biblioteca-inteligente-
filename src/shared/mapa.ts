/**
 * Mapas visuales: cómo se conectan los reels de una biblioteca.
 *
 * Dos capas. La primera se calcula acá, sin IA y sin costo, con lo que cada análisis ya guardó
 * (herramientas, etiquetas, tema y subtema). La segunda la aporta un modelo, una vez cada tanto
 * (ver backend/mapa.ts), y dice para qué sirven juntos.
 *
 * El conocimiento de la persona sale sólo de los reels que manda (Sergio, 24/12/2026).
 * No escribir acá temas, herramientas ni intereses, tampoco de ejemplo: nacen de cada biblioteca.
 */
export interface FichaMapa {
  id: string;
  titulo: string;
  idea: string;
  tema: string;
  subtema: string;
  herramientas: string[];
  etiquetas: string[];
  fecha: string;
}
export interface EnlaceMapa { a: string; b: string; fuerza: number; motivo: string }
export interface PasoCombinacion { recurso_id: string; papel: string }
export interface CombinacionMapa { nombre: string; para_que: string; pasos: PasoCombinacion[] }
export interface ProyectoMapa { nombre: string; recurso_ids: string[] }
/** Lo que guarda la capa con IA. */
export interface RelacionesIA { combinaciones: CombinacionMapa[]; proyectos: ProyectoMapa[] }
export interface PerfilMapa {
  temas: Array<{ nombre: string; cantidad: number; recientes: number }>;
  herramientas: Array<{ nombre: string; recurso_ids: string[] }>;
  proyectos: ProyectoMapa[];
}
export interface MapaBiblioteca {
  fichas: FichaMapa[];
  enlaces: EnlaceMapa[];
  combinaciones: CombinacionMapa[];
  perfil: PerfilMapa;
  /** Última vez que la IA relacionó la biblioteca; null si todavía no pasó. */
  relacionado_en: string | null;
}

export const ENLACES_POR_FICHA = 4;
export const PASOS_MAXIMOS = 7;
const DIAS_RECIENTES = 30;
const PESO_HERRAMIENTA = 3;
const PESO_ETIQUETA = 1.2;
const PESO_SUBTEMA = 0.6;
const FUERZA_MINIMA = 0.9;
/** Lo que está en más de una de cada ocho fichas ya no distingue: suma, pero no conecta por sí solo. */
const PARTE_COMUN = 1 / 8;
const MINIMO_COMUN = 6;

/** Misma palabra aunque cambien tildes, mayúsculas, espacios o signos. */
export function claveTermino(texto: string): string {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

type Termino = { tipo: 'herramienta' | 'etiqueta' | 'subtema'; nombre: string; fichas: number[] };

function indexar(fichas: FichaMapa[]): Termino[] {
  const indice = new Map<string, Termino>();
  const sumar = (tipo: Termino['tipo'], nombre: string, ficha: number, clave = claveTermino(nombre)) => {
    if (!clave) return;
    const llave = `${tipo}:${clave}`;
    const termino = indice.get(llave) ?? { tipo, nombre: nombre.trim(), fichas: [] };
    if (termino.fichas.at(-1) !== ficha) termino.fichas.push(ficha);
    indice.set(llave, termino);
  };
  fichas.forEach((ficha, posicion) => {
    const herramientas = new Set(ficha.herramientas.map(claveTermino));
    ficha.herramientas.forEach((nombre) => sumar('herramienta', nombre, posicion));
    // Una herramienta repetida como etiqueta no cuenta dos veces.
    ficha.etiquetas.filter((nombre) => !herramientas.has(claveTermino(nombre))).forEach((nombre) => sumar('etiqueta', nombre, posicion));
    if (ficha.subtema) sumar('subtema', ficha.subtema, posicion, claveTermino(`${ficha.tema}|${ficha.subtema}`));
  });
  return [...indice.values()];
}

const enumerar = (nombres: string[]) => nombres.length < 2 ? nombres.join('')
  : `${nombres.slice(0, -1).join(', ')} ${/^h?[ií](?![ae])/i.test(nombres.at(-1)!) ? 'e' : 'y'} ${nombres.at(-1)}`;

/** Conexiones sin IA. Lo que aparece en casi toda la biblioteca pesa poco: no distingue a nadie. */
export function conectar(fichas: FichaMapa[]): EnlaceMapa[] {
  const total = fichas.length;
  const pares = new Map<string, { a: number; b: number; fuerza: number; herramientas: string[]; etiquetas: string[]; distingue: boolean }>();
  for (const { tipo, nombre, fichas: presentes } of indexar(fichas)) {
    if (presentes.length < 2) continue;
    const distingue = tipo !== 'subtema' && !(presentes.length >= MINIMO_COMUN && presentes.length > total * PARTE_COMUN);
    const rareza = Math.log((total + 1) / presentes.length) / Math.log(total + 1);
    const peso = (tipo === 'herramienta' ? PESO_HERRAMIENTA : tipo === 'etiqueta' ? PESO_ETIQUETA : PESO_SUBTEMA) * rareza;
    for (let i = 0; i < presentes.length; i++) for (let j = i + 1; j < presentes.length; j++) {
      const llave = `${presentes[i]}-${presentes[j]}`;
      const par = pares.get(llave) ?? { a: presentes[i], b: presentes[j], fuerza: 0, herramientas: [], etiquetas: [], distingue: false };
      par.fuerza += peso;
      par.distingue ||= distingue;
      if (distingue) par[tipo === 'herramienta' ? 'herramientas' : 'etiquetas'].push(nombre);
      pares.set(llave, par);
    }
  }
  // Compartir sólo la subcategoría no es una conexión: eso ya lo muestra el árbol.
  const candidatos = [...pares.values()]
    .filter((par) => par.fuerza >= FUERZA_MINIMA && par.distingue)
    .sort((x, y) => y.fuerza - x.fuerza || x.a - y.a || x.b - y.b);
  const usados = new Array<number>(total).fill(0);
  return candidatos.filter(({ a, b }) => {
    if (usados[a] >= ENLACES_POR_FICHA || usados[b] >= ENLACES_POR_FICHA) return false;
    usados[a]++; usados[b]++;
    return true;
  }).map(({ a, b, fuerza, herramientas, etiquetas }) => ({
    a: fichas[a].id, b: fichas[b].id, fuerza: Math.round(fuerza * 100) / 100,
    motivo: herramientas.length ? `Los dos hablan de ${enumerar(herramientas.slice(0, 3))}` : `Comparten ${enumerar(etiquetas.slice(0, 3))}`,
  }));
}

/** Descarta lo que apunte a reels borrados o archivados después de relacionar. */
function vigentes(ia: RelacionesIA, fichas: FichaMapa[]): RelacionesIA {
  const ids = new Set(fichas.map(({ id }) => id));
  return {
    combinaciones: ia.combinaciones.map((c) => ({ ...c, pasos: c.pasos.filter((paso) => ids.has(paso.recurso_id)) })).filter((c) => c.pasos.length > 1),
    proyectos: ia.proyectos.map((p) => ({ ...p, recurso_ids: p.recurso_ids.filter((id) => ids.has(id)) })).filter((p) => p.recurso_ids.length > 1),
  };
}

export function construirPerfil(fichas: FichaMapa[], proyectos: ProyectoMapa[] = [], ahora = Date.now()): PerfilMapa {
  const temas = new Map<string, { nombre: string; cantidad: number; recientes: number }>();
  for (const { tema, fecha } of fichas) {
    if (!tema) continue;
    const cuenta = temas.get(tema) ?? { nombre: tema, cantidad: 0, recientes: 0 };
    cuenta.cantidad++;
    if (ahora - new Date(fecha).getTime() <= DIAS_RECIENTES * 86_400_000) cuenta.recientes++;
    temas.set(tema, cuenta);
  }
  return {
    temas: [...temas.values()].sort((a, b) => b.cantidad - a.cantidad || a.nombre.localeCompare(b.nombre)),
    herramientas: indexar(fichas).filter(({ tipo, fichas: presentes }) => tipo === 'herramienta' && presentes.length > 1)
      .sort((a, b) => b.fichas.length - a.fichas.length || a.nombre.localeCompare(b.nombre)).slice(0, 12)
      .map(({ nombre, fichas: presentes }) => ({ nombre, recurso_ids: presentes.map((posicion) => fichas[posicion].id) })),
    proyectos,
  };
}

/** Dos pasos seguidos de una combinación también están conectados, y con el mejor motivo. */
function unirCombinaciones(enlaces: EnlaceMapa[], combinaciones: CombinacionMapa[]): EnlaceMapa[] {
  const llave = (a: string, b: string) => [a, b].sort().join('|');
  const juntos = new Map<string, EnlaceMapa>();
  for (const { nombre, pasos } of combinaciones) for (let n = 1; n < pasos.length; n++) {
    const [a, b] = [pasos[n - 1].recurso_id, pasos[n].recurso_id];
    if (!juntos.has(llave(a, b))) juntos.set(llave(a, b), { a, b, fuerza: 10, motivo: `Van juntos en: ${nombre}` });
  }
  return [...juntos.values(), ...enlaces.filter(({ a, b }) => !juntos.has(llave(a, b)))];
}

export function construirMapa(fichas: FichaMapa[], ia: (RelacionesIA & { relacionado_en: string }) | null, ahora = Date.now()): MapaBiblioteca {
  const { combinaciones, proyectos } = ia ? vigentes(ia, fichas) : { combinaciones: [], proyectos: [] };
  return { fichas, enlaces: unirCombinaciones(conectar(fichas), combinaciones), combinaciones, perfil: construirPerfil(fichas, proyectos, ahora), relacionado_en: ia?.relacionado_en ?? null };
}

/** Vecinos de un reel, del más fuerte al más débil. */
export function vecinos(enlaces: EnlaceMapa[], id: string): Array<{ id: string; motivo: string; fuerza: number }> {
  return enlaces.filter(({ a, b }) => a === id || b === id)
    .map(({ a, b, motivo, fuerza }) => ({ id: a === id ? b : a, motivo, fuerza }))
    .sort((x, y) => y.fuerza - x.fuerza);
}

/** Una línea para el asistente. Son conteos de sus reels, no conclusiones sobre la persona. */
export function describirPerfil({ temas, herramientas, proyectos }: PerfilMapa): string {
  return [
    temas.length && `Guarda reels de: ${temas.slice(0, 8).map((tema) => `${tema.nombre} (${tema.cantidad})`).join(', ')}.`,
    herramientas.length && `Herramientas que se repiten: ${herramientas.slice(0, 8).map(({ nombre }) => nombre).join(', ')}.`,
    proyectos.length && `Posibles proyectos o intereses según sus reels: ${proyectos.map(({ nombre }) => nombre).join('; ')}.`,
  ].filter(Boolean).join(' ').slice(0, 1200);
}

// ---------- ÁRBOL DEL MAPA (posiciones; sin dependencias de dibujo) ----------

export type TipoNodo = 'raiz' | 'tema' | 'subtema' | 'reel';
export interface NodoArbol { clave: string; tipo: TipoNodo; texto: string; cantidad: number; color: number; padre: string | null; x: number; y: number; ancho: number; alto: number }

const ANCHOS: Record<TipoNodo, number> = { raiz: 132, tema: 172, subtema: 172, reel: 236 };
const ALTOS: Record<TipoNodo, number> = { raiz: 56, tema: 48, subtema: 48, reel: 56 };
const SEPARACION_X = 44;
const SEPARACION_Y = 10;
const MARGEN = 12;

/** Mapa que se abre por ramas: `abiertos` tiene las claves de los temas y subtemas desplegados. */
export function ubicarArbol(fichas: FichaMapa[], abiertos: ReadonlySet<string>, raiz = 'Tus reels'): { nodos: NodoArbol[]; ancho: number; alto: number } {
  const grupos = new Map<string, Map<string, FichaMapa[]>>();
  for (const ficha of fichas) {
    const tema = ficha.tema || 'Sin categoría';
    const subtemas = grupos.get(tema) ?? new Map<string, FichaMapa[]>();
    subtemas.set(ficha.subtema, [...(subtemas.get(ficha.subtema) ?? []), ficha]);
    grupos.set(tema, subtemas);
  }
  const nodos: NodoArbol[] = [];
  const columnas: Record<TipoNodo, number> = { raiz: MARGEN, tema: 0, subtema: 0, reel: 0 };
  columnas.tema = columnas.raiz + ANCHOS.raiz + SEPARACION_X;
  columnas.subtema = columnas.tema + ANCHOS.tema + SEPARACION_X;
  columnas.reel = columnas.subtema + ANCHOS.subtema + SEPARACION_X;
  let cursor = MARGEN;
  // Los hijos ocupan lugar primero y cada padre queda centrado en los suyos.
  const agregar = (datos: Omit<NodoArbol, 'x' | 'y' | 'ancho' | 'alto'>, hijos: () => NodoArbol[], columna = columnas[datos.tipo]): NodoArbol => {
    const inicio = nodos.length;
    const ubicados = hijos();
    const alto = ALTOS[datos.tipo];
    let y: number;
    if (ubicados.length) y = (ubicados[0].y + ubicados[0].alto / 2 + ubicados.at(-1)!.y + ubicados.at(-1)!.alto / 2) / 2 - alto / 2;
    else { y = cursor; cursor += alto + SEPARACION_Y; }
    const nodo = { ...datos, x: columna, y, ancho: ANCHOS[datos.tipo], alto };
    nodos.splice(inicio, 0, nodo);
    return nodo;
  };
  const contar = (subtemas: Map<string, FichaMapa[]>) => [...subtemas.values()].reduce((suma, lista) => suma + lista.length, 0);
  const temas = [...grupos].sort(([a, x], [b, y]) => contar(y) - contar(x) || a.localeCompare(b));
  agregar({ clave: 'raiz', tipo: 'raiz', texto: raiz, cantidad: fichas.length, color: -1, padre: null }, () => temas.map(([tema, subtemas], color) => {
    const claveTema = `t:${tema}`;
    const reel = (ficha: FichaMapa, padre: string, columna?: number) => agregar({ clave: `r:${ficha.id}`, tipo: 'reel', texto: ficha.titulo, cantidad: 0, color, padre }, () => [], columna);
    return agregar({ clave: claveTema, tipo: 'tema', texto: tema, cantidad: contar(subtemas), color, padre: 'raiz' }, () => !abiertos.has(claveTema) ? [] :
      [...subtemas].sort(([a, x], [b, y]) => Number(!a) - Number(!b) || y.length - x.length || a.localeCompare(b)).flatMap(([subtema, lista]) => {
        if (!subtema) return lista.map((ficha) => reel(ficha, claveTema, columnas.subtema));
        const claveSubtema = `s:${tema}|${subtema}`;
        return [agregar({ clave: claveSubtema, tipo: 'subtema', texto: subtema, cantidad: lista.length, color, padre: claveTema }, () =>
          abiertos.has(claveSubtema) ? lista.map((ficha) => reel(ficha, claveSubtema)) : [])];
      }));
  }));
  return {
    nodos,
    ancho: Math.max(0, ...nodos.map((nodo) => nodo.x + nodo.ancho)) + MARGEN,
    alto: Math.max(0, ...nodos.map((nodo) => nodo.y + nodo.alto)) + MARGEN,
  };
}
