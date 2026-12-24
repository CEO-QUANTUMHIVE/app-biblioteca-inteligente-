import React, { useMemo, useRef, useState } from 'react';
import { ubicarArbol, vecinos, type FichaMapa, type MapaBiblioteca, type NodoArbol } from '../shared/mapa';

type Vista = 'combinaciones' | 'arbol' | 'perfil';
const VISTAS: Array<{ id: Vista; nombre: string }> = [
  { id: 'combinaciones', nombre: 'Van juntos' },
  { id: 'arbol', nombre: 'Mapa' },
  { id: 'perfil', nombre: 'Tus temas' },
];
/** Un color por tema, en orden de tamaño. Tonos medios: se leen en claro y en oscuro. */
const COLORES = ['#2563EB', '#D97706', '#0D9488', '#DB2777', '#7C3AED', '#DC2626', '#4D7C0F', '#0891B2'];
const colorDe = (posicion: number) => posicion < 0 ? '#1D4ED8' : COLORES[posicion % COLORES.length];

const TARJETA = 'rounded-2xl border border-[#1A1B1E]/10 bg-white dark:border-white/10 dark:bg-[#1A1C21]';
const TINTA = 'text-[#1A1B1E] dark:text-[#F4F2ED]';
const SUAVE = 'text-[#52565E] dark:text-[#A1A7B3]';
const COBALTO = 'text-[#1D4ED8] dark:text-[#60A5FA]';
const FOCO = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8]';

interface Props { mapa: MapaBiblioteca; onAbrir: (recursoId: string) => void }

export const VistaMapas: React.FC<Props> = ({ mapa, onAbrir }) => {
  const [vista, setVista] = useState<Vista>(mapa.combinaciones.length ? 'combinaciones' : 'arbol');
  const [elegido, setElegido] = useState<string | null>(null);
  const [abiertos, setAbiertos] = useState<ReadonlySet<string>>(() => new Set(mapa.perfil.temas.slice(0, 1).map(({ nombre }) => `t:${nombre}`)));
  const fichas = useMemo(() => new Map(mapa.fichas.map((ficha) => [ficha.id, ficha] as const)), [mapa]);
  const colores = useMemo(() => new Map(mapa.perfil.temas.map(({ nombre }, posicion) => [nombre, colorDe(posicion)] as const)), [mapa]);

  /** Lleva al mapa con el reel a la vista, desde cualquiera de las otras vistas. */
  const mostrar = (id: string) => {
    const ficha = fichas.get(id);
    if (!ficha) return;
    setAbiertos((previos) => new Set([...previos, `t:${ficha.tema}`, `s:${ficha.tema}|${ficha.subtema}`]));
    setElegido(id);
    setVista('arbol');
  };

  return (
    <div>
      <div role="group" aria-label="Tipo de mapa" className="inline-flex w-full gap-1 rounded-xl bg-[#F2EFE9] p-1 dark:bg-[#24272E] sm:w-auto">
        {VISTAS.map(({ id, nombre }) => (
          <button key={id} type="button" aria-pressed={vista === id} onClick={() => setVista(id)}
            className={`min-h-[44px] flex-1 whitespace-nowrap rounded-lg px-4 text-sm font-semibold transition-colors sm:flex-none ${FOCO} ${vista === id ? `bg-white shadow-sm dark:bg-[#121316] ${COBALTO}` : SUAVE}`}>
            {nombre}
          </button>
        ))}
      </div>
      <div className="mt-6">
        {vista === 'combinaciones' && <Combinaciones mapa={mapa} fichas={fichas} colores={colores} onMostrar={mostrar} />}
        {vista === 'arbol' && <Arbol mapa={mapa} fichas={fichas} abiertos={abiertos} setAbiertos={setAbiertos} elegido={elegido} setElegido={setElegido} onAbrir={onAbrir} />}
        {vista === 'perfil' && <Perfil mapa={mapa} fichas={fichas} colores={colores} onMostrar={mostrar} />}
      </div>
    </div>
  );
};

type Fichas = Map<string, FichaMapa>;

const Combinaciones: React.FC<{ mapa: MapaBiblioteca; fichas: Fichas; colores: Map<string, string>; onMostrar: (id: string) => void }> = ({ mapa, fichas, colores, onMostrar }) => {
  if (!mapa.combinaciones.length) return (
    <p className={`max-w-xl text-sm leading-relaxed ${SUAVE}`}>
      {mapa.relacionado_en ? 'Todavía no encontramos reels que se complementen. Con más reels guardados van a aparecer.' : 'Estamos relacionando tus reels. Mientras tanto podés recorrer el mapa.'}
    </p>
  );
  return (
    <div className="grid gap-10">
      {mapa.combinaciones.map(({ nombre, para_que, pasos }) => (
        <section key={nombre}>
          <h2 className={`text-2xl font-bold leading-tight ${TINTA}`}>{nombre}</h2>
          <p className={`mt-1 max-w-2xl text-base leading-relaxed ${SUAVE}`}>{para_que}</p>
          <ol className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {pasos.map(({ recurso_id, papel }, posicion) => {
              const ficha = fichas.get(recurso_id)!;
              return (
                <li key={recurso_id} className="relative flex">
                  <button type="button" onClick={() => onMostrar(recurso_id)}
                    className={`relative flex w-full gap-3 p-4 text-left transition-shadow hover:shadow-md ${TARJETA} ${FOCO}`}>
                    <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white" style={{ background: colores.get(ficha.tema) }}>{posicion + 1}</span>
                    <span className="min-w-0">
                      <span className={`block text-base font-semibold leading-snug ${TINTA}`}>{papel}</span>
                      <span className={`mt-1 block text-sm leading-snug ${SUAVE}`}>{ficha.titulo}</span>
                    </span>
                  </button>
                  {posicion < pasos.length - 1 && (
                    <span aria-hidden="true" className="absolute -bottom-3 left-[29px] h-3 w-0.5 bg-[#1D4ED8] dark:bg-[#60A5FA] md:hidden" />
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
};

const curva = (desde: NodoArbol, hasta: NodoArbol) => {
  const x1 = desde.x + desde.ancho, y1 = desde.y + desde.alto / 2, x2 = hasta.x, y2 = hasta.y + hasta.alto / 2;
  const medio = (x1 + x2) / 2;
  return `M${x1} ${y1}C${medio} ${y1} ${medio} ${y2} ${x2} ${y2}`;
};
/** La conexión entre dos reels sale por la derecha, para no pisar las ramas. */
const arco = (a: NodoArbol, b: NodoArbol) => {
  const x1 = a.x + a.ancho, y1 = a.y + a.alto / 2, x2 = b.x + b.ancho, y2 = b.y + b.alto / 2;
  const salida = Math.max(x1, x2) + 26 + Math.min(44, Math.abs(y2 - y1) / 6);
  return `M${x1} ${y1}C${salida} ${y1} ${salida} ${y2} ${x2} ${y2}`;
};

const Arbol: React.FC<{
  mapa: MapaBiblioteca; fichas: Fichas; abiertos: ReadonlySet<string>; setAbiertos: (abiertos: ReadonlySet<string>) => void;
  elegido: string | null; setElegido: (id: string | null) => void; onAbrir: (id: string) => void;
}> = ({ mapa, fichas, abiertos, setAbiertos, elegido, setElegido, onAbrir }) => {
  const marco = useRef<HTMLDivElement>(null);
  const { nodos, ancho, alto } = useMemo(() => ubicarArbol(mapa.fichas, abiertos), [mapa, abiertos]);
  const porClave = new Map(nodos.map((nodo) => [nodo.clave, nodo] as const));
  const conectados = elegido ? vecinos(mapa.enlaces, elegido) : [];
  const vinculados = new Set(conectados.map(({ id }) => id));
  const ficha = elegido ? fichas.get(elegido) : undefined;
  const grupos = elegido ? mapa.combinaciones.filter(({ pasos }) => pasos.some((paso) => paso.recurso_id === elegido)) : [];

  const alternar = (nodo: NodoArbol) => {
    const siguientes = new Set(abiertos);
    if (!siguientes.delete(nodo.clave)) {
      siguientes.add(nodo.clave);
      // En el celular la rama nueva queda fuera de la pantalla: acompañarla.
      const quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      requestAnimationFrame(() => marco.current?.scrollTo({ left: Math.max(0, nodo.x - 16), behavior: quieto ? 'auto' : 'smooth' }));
    }
    setAbiertos(siguientes);
  };
  const elegir = (id: string) => {
    const destino = fichas.get(id);
    if (destino) setAbiertos(new Set([...abiertos, `t:${destino.tema}`, `s:${destino.tema}|${destino.subtema}`]));
    setElegido(id);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
      <div ref={marco} tabIndex={0} role="region" aria-label="Mapa de tus reels" className={`max-h-[62vh] overflow-auto lg:max-h-[72vh] ${TARJETA} ${FOCO}`}>
        <div className="relative" style={{ width: ancho + 72, height: alto }}>
          <svg aria-hidden="true" className="absolute inset-0" width={ancho + 72} height={alto} fill="none">
            {nodos.map((nodo) => nodo.padre && (
              <path key={nodo.clave} d={curva(porClave.get(nodo.padre)!, nodo)} stroke={colorDe(nodo.color)} strokeOpacity={0.45} strokeWidth={2} />
            ))}
            {elegido && porClave.has(`r:${elegido}`) && conectados.map(({ id }) => porClave.has(`r:${id}`) && (
              <path key={id} d={arco(porClave.get(`r:${elegido}`)!, porClave.get(`r:${id}`)!)} stroke={colorDe(-1)} strokeWidth={2.5} strokeDasharray="5 5" />
            ))}
          </svg>
          {nodos.map((nodo) => {
            const lugar = { left: nodo.x, top: nodo.y, width: nodo.ancho, height: nodo.alto };
            if (nodo.tipo === 'raiz') return (
              <div key={nodo.clave} style={lugar} className="absolute flex flex-col justify-center rounded-xl bg-[#1D4ED8] px-3 text-white">
                <span className="text-sm font-bold leading-tight">{nodo.texto}</span>
                <span className="text-xs">{nodo.cantidad} guardados</span>
              </div>
            );
            if (nodo.tipo === 'reel') {
              const id = nodo.clave.slice(2);
              const marcado = id === elegido;
              return (
                <button key={nodo.clave} type="button" title={nodo.texto} aria-pressed={marcado} onClick={() => elegir(id)} style={{ ...lugar, borderColor: marcado || vinculados.has(id) ? colorDe(-1) : undefined }}
                  className={`absolute flex items-center rounded-xl border px-3 text-left text-[13px] font-medium leading-snug ${FOCO} ${marcado ? 'bg-[#1D4ED8] text-white' : `border-[#1A1B1E]/15 bg-[#FAF8F4] dark:border-white/15 dark:bg-[#121316] ${TINTA}`}`}>
                  <span className="line-clamp-2">{nodo.texto}</span>
                </button>
              );
            }
            const abierto = abiertos.has(nodo.clave);
            return (
              <button key={nodo.clave} type="button" aria-expanded={abierto} onClick={() => alternar(nodo)}
                style={{ ...lugar, borderColor: colorDe(nodo.color), ...(nodo.tipo === 'tema' ? { background: colorDe(nodo.color) } : {}) }}
                className={`absolute flex items-center justify-between gap-2 rounded-xl border-2 px-3 text-left text-[13px] font-semibold leading-tight ${FOCO} ${nodo.tipo === 'tema' ? 'text-white' : `bg-white dark:bg-[#1A1C21] ${TINTA}`}`}>
                <span className="line-clamp-2">{nodo.texto}</span>
                <span className="shrink-0 tabular-nums">{abierto ? '−' : `+${nodo.cantidad}`}</span>
              </button>
            );
          })}
        </div>
      </div>

      <aside aria-live="polite" className={`p-5 lg:sticky lg:top-24 ${TARJETA}`}>
        {!ficha ? (
          <p className={`text-sm leading-relaxed ${SUAVE}`}>Tocá una rama para abrirla. Tocá un reel para ver con cuáles se conecta y por qué.</p>
        ) : (
          <>
            <p className={`text-xs font-semibold ${COBALTO}`}>{[ficha.tema, ficha.subtema].filter(Boolean).join(' / ')}</p>
            <h2 className={`mt-1 text-lg font-bold leading-snug ${TINTA}`}>{ficha.titulo}</h2>
            <p className={`mt-2 text-sm leading-relaxed ${SUAVE}`}>{ficha.idea}</p>
            <button type="button" onClick={() => onAbrir(ficha.id)} className={`mt-3 min-h-[44px] rounded-xl bg-[#1D4ED8] px-4 text-sm font-semibold text-white hover:bg-[#1E40AF] ${FOCO}`}>Abrir reel</button>
            {grupos.length > 0 && (
              <div className="mt-5">
                <h3 className={`text-sm font-semibold ${TINTA}`}>Te sirve para</h3>
                <ul className={`mt-1 grid gap-1 text-sm ${SUAVE}`}>{grupos.map(({ nombre }) => <li key={nombre}>{nombre}</li>)}</ul>
              </div>
            )}
            <div className="mt-5">
              <h3 className={`text-sm font-semibold ${TINTA}`}>{conectados.length ? 'Se conecta con' : 'Todavía no se conecta con otros reels'}</h3>
              <ul className="mt-2 grid gap-2">
                {conectados.map(({ id, motivo }) => (
                  <li key={id}>
                    <button type="button" onClick={() => elegir(id)} className={`min-h-[44px] w-full rounded-xl border border-[#1A1B1E]/10 px-3 py-2 text-left dark:border-white/10 ${FOCO}`}>
                      <span className={`block text-sm font-medium leading-snug ${TINTA}`}>{fichas.get(id)?.titulo}</span>
                      <span className={`mt-0.5 block text-xs ${SUAVE}`}>{motivo}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}
      </aside>
    </div>
  );
};

const Perfil: React.FC<{ mapa: MapaBiblioteca; fichas: Fichas; colores: Map<string, string>; onMostrar: (id: string) => void }> = ({ mapa, fichas, colores, onMostrar }) => {
  const { temas, herramientas, proyectos } = mapa.perfil;
  const mayor = temas[0]?.cantidad || 1;
  return (
    <div className="grid gap-10 lg:grid-cols-2">
      <section>
        <h2 className={`text-2xl font-bold ${TINTA}`}>De qué guardás</h2>
        <ul className="mt-4 grid gap-3">
          {temas.map(({ nombre, cantidad }) => (
            <li key={nombre} className={`text-sm font-medium ${TINTA}`}>
              <span className="flex justify-between gap-3"><span>{nombre}</span><span className="tabular-nums">{cantidad}</span></span>
              <span aria-hidden="true" className="mt-1 block h-3 rounded-full" style={{ width: `${Math.max(3, cantidad / mayor * 100)}%`, background: colores.get(nombre) }} />
            </li>
          ))}
        </ul>
        {herramientas.length > 0 && (
          <>
            <h2 className={`mt-10 text-2xl font-bold ${TINTA}`}>Herramientas que se repiten</h2>
            <ul className="mt-4 flex flex-wrap gap-2">
              {herramientas.map(({ nombre, recurso_ids }) => (
                <li key={nombre} className={`px-3 py-2 text-sm font-medium ${TARJETA} ${TINTA}`}>{nombre} <span className={`tabular-nums ${SUAVE}`}>{recurso_ids.length}</span></li>
              ))}
            </ul>
          </>
        )}
      </section>
      <section>
        <h2 className={`text-2xl font-bold ${TINTA}`}>En qué parecés estar</h2>
        <p className={`mt-1 text-sm leading-relaxed ${SUAVE}`}>Sale solo de los reels que mandás y cambia con ellos.</p>
        {proyectos.length === 0 && <p className={`mt-4 text-sm ${SUAVE}`}>Todavía faltan reels para notarlo.</p>}
        <div className="mt-4 grid gap-4">
          {proyectos.map(({ nombre, recurso_ids }) => (
            <div key={nombre} className={`p-4 ${TARJETA}`}>
              <h3 className={`text-lg font-bold leading-snug ${TINTA}`}>{nombre}</h3>
              <p className={`mt-1 text-sm ${SUAVE}`}>Lo muestran {recurso_ids.length} reels:</p>
              <ul className="mt-1">
                {recurso_ids.slice(0, 4).map((id) => (
                  <li key={id}><button type="button" onClick={() => onMostrar(id)} className={`min-h-[44px] w-full py-1.5 text-left text-sm font-medium leading-snug hover:underline ${COBALTO} ${FOCO}`}>{fichas.get(id)?.titulo}</button></li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
