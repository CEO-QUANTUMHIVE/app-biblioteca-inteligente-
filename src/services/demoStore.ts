import type {
  AccionPropuesta,
  Categoria,
  Coleccion,
  ConversacionAsistente,
  Ingesta,
  MensajeAsistente,
  PreferenciaAsistente,
  Recurso,
  ReferenciaBiblioteca,
  SearchResult,
  UserProfile,
} from '../shared/types';
import { scoreConceptualSearch, stripAccents } from '../shared/taxonomy';
import { parseSharePayload } from '../shared/shareParser';
import { construirMapa, type MapaBiblioteca } from '../shared/mapa';

const DEMO_USER: UserProfile = {
  id: 'demo-user-1',
  email: 'demo@bibliotecainteligente.app',
  nombre: 'Modo Demostración',
  workspace_id: 'demo-workspace-1',
  workspace_nombre: 'Biblioteca de Demostración',
  onboarding_completado: true,
  es_demo: true,
  created_at: '2026-11-20T10:00:00.000Z',
};

const INITIAL_CATEGORIAS: Categoria[] = [
  { id: 'cat-cocina', nombre: 'Cocina', categoria_padre_id: null },
  { id: 'cat-pizzas', nombre: 'Pizzas', categoria_padre_id: 'cat-cocina' },
  { id: 'cat-humor', nombre: 'Humor', categoria_padre_id: null },
  { id: 'cat-animales', nombre: 'Animales', categoria_padre_id: 'cat-humor' },
  { id: 'cat-hogar', nombre: 'Hogar y Diseño', categoria_padre_id: null },
  { id: 'cat-reforma', nombre: 'Iluminación e interiores', categoria_padre_id: 'cat-hogar' },
  { id: 'cat-negocios', nombre: 'Negocios', categoria_padre_id: null },
  { id: 'cat-ventas', nombre: 'Ventas', categoria_padre_id: 'cat-negocios' },
  { id: 'cat-prod', nombre: 'Productividad', categoria_padre_id: null },
  { id: 'cat-org', nombre: 'Organización', categoria_padre_id: 'cat-prod' },
];

const INITIAL_COLECCIONES: Coleccion[] = [
  { id: 'col-pizzeria', nombre: 'Mi pizzería', descripcion: 'Recetas, masas y pruebas de horno.' },
  { id: 'col-reforma', nombre: 'Reforma de casa', descripcion: 'Ideas de iluminación, muebles y materiales.' },
  { id: 'col-emprendimiento', nombre: 'Mi emprendimiento', descripcion: 'Procesos comerciales y atención.' },
  { id: 'col-reir', nombre: 'Para reír', descripcion: 'Reels guardados para levantar el ánimo.' },
];

function buildInitialRecursos(): Recurso[] {
  return [
    {
      id: 'demo-pizza-1',
      user_id: DEMO_USER.id,
      workspace_id: DEMO_USER.workspace_id,
      url_original: 'https://www.instagram.com/reel/DemoPizza24h/?igsh=demo1',
      url_normalizada: 'https://www.instagram.com/reel/DemoPizza24h',
      plataforma: 'instagram',
      external_id: 'DemoPizza24h',
      content_hash: 'hash-pizza-1',
      creador: '@horno.abierto',
      thumbnail_url: '/src/assets/images/reel_sales_automation_1796187624548.jpg',
      video_url: null,
      titulo: 'Masa de pizza napolitana con fermentación en frío de 24 horas',
      resumen_breve: 'Proporción exacta de hidratación al 65%, pliegues suaves sin amasadora y horneado en piedra bien caliente.',
      resumen_completo:
        'Paso a paso para lograr bordes aireados en horno doméstico o pizzero: mezcla inicial sin amasado intenso, tres pliegues cada 20 minutos y reposo en heladera 24 horas.',
      idea_principal: 'El reposo lento en frío desarrolla sabor y alveolos sin necesitar amasadora profesional.',
      puntos_importantes: [
        'Usar harina 000 o fuerza media con 650 ml de agua por kilo.',
        'Hacer 3 series de pliegues cada 20 minutos antes de llevar a heladera.',
        'Sacar los bollos 2 horas antes de estirar para que relajen el gluten.',
      ],
      categorias: [
        { id: 'cat-cocina', nombre: 'Cocina', categoria_padre_id: null },
        { id: 'cat-pizzas', nombre: 'Pizzas', categoria_padre_id: 'cat-cocina' },
      ],
      colecciones: [{ id: 'col-pizzeria', nombre: 'Mi pizzería', descripcion: 'Recetas, masas y pruebas de horno.' }],
      tema: 'Cocina',
      subtema: 'Pizzas',
      etiquetas: ['masa', 'fermentación', 'horno'],
      herramientas_mencionadas: ['Piedra refractaria', 'Balanza digital'],
      personas_mencionadas: [],
      aplicaciones_practicas: ['Preparar la masa el viernes para hornear el sábado a la noche.'],
      idioma: 'es',
      transcripcion: '00:04 Para esta masa no necesitás amasadora. 00:18 Mezclá 65% de agua fría y dejá descansar 24 horas.',
      nivel_relevancia: 9,
      fecha_contenido: '2026-11-18',
      es_favorito: true,
      archivado: false,
      estado_analisis: 'guardado',
      error_publico: null,
      es_demo: true,
      ultimo_acceso_at: '2026-12-01T18:00:00.000Z',
      created_at: '2026-11-28T14:00:00.000Z',
      updated_at: '2026-11-28T14:00:00.000Z',
    },
    {
      id: 'demo-humor-2',
      user_id: DEMO_USER.id,
      workspace_id: DEMO_USER.workspace_id,
      url_original: 'https://www.tiktok.com/@michis.diarios/video/741999111222?_r=1',
      url_normalizada: 'https://www.tiktok.com/@michis.diarios/video/741999111222',
      plataforma: 'tiktok',
      external_id: '741999111222',
      content_hash: 'hash-humor-2',
      creador: '@michis.diarios',
      thumbnail_url: '/src/assets/images/reel_video_tools_1796187624552.jpg',
      video_url: null,
      titulo: 'Gato que abre la heladera cada madrugada buscando queso',
      resumen_breve: 'Video corto de humor con un gato naranja colgándose del burlete hasta abrir la puerta.',
      resumen_completo:
        'Clip humorístico donde la dueña instala una cámara nocturna y descubre por qué la heladera amanecía entreabierta.',
      idea_principal: 'Puro humor cotidiano para compartir en familia.',
      puntos_importantes: ['El gato usa las dos patas delanteras para hacer palanca en la goma de la puerta.'],
      categorias: [
        { id: 'cat-humor', nombre: 'Humor', categoria_padre_id: null },
        { id: 'cat-animales', nombre: 'Animales', categoria_padre_id: 'cat-humor' },
      ],
      colecciones: [{ id: 'col-reir', nombre: 'Para reír', descripcion: 'Reels guardados para levantar el ánimo.' }],
      tema: 'Humor',
      subtema: 'Animales',
      etiquetas: ['gatos', 'comedia', 'mascotas'],
      herramientas_mencionadas: [],
      personas_mencionadas: [],
      aplicaciones_practicas: ['Guardar trabas magnéticas si tenés mascotas curiosas.'],
      idioma: 'es',
      transcripcion: '',
      nivel_relevancia: 6,
      fecha_contenido: '2026-11-20',
      es_favorito: false,
      archivado: false,
      estado_analisis: 'guardado',
      error_publico: null,
      es_demo: true,
      ultimo_acceso_at: '2026-11-30T10:00:00.000Z',
      created_at: '2026-11-25T10:00:00.000Z',
      updated_at: '2026-11-25T10:00:00.000Z',
    },
    {
      id: 'demo-reforma-3',
      user_id: DEMO_USER.id,
      workspace_id: DEMO_USER.workspace_id,
      url_original: 'https://www.instagram.com/reel/DemoIluminacion03/?utm_source=ig_web',
      url_normalizada: 'https://www.instagram.com/reel/DemoIluminacion03',
      plataforma: 'instagram',
      external_id: 'DemoIluminacion03',
      content_hash: 'hash-reforma-3',
      creador: '@casa.luminosa',
      thumbnail_url: '/src/assets/images/reel_app_ideas_1796187625330.jpg',
      video_url: null,
      titulo: 'Cómo iluminar un living chico con tres puntos de luz cálida',
      resumen_breve: 'Regla de tres alturas (pie, mesa y muro) en 2700K para ampliar visualmente ambientes pequeños.',
      resumen_completo:
        'Explica por qué una sola luz central aplana el living y cómo combinar lámpara de pie, velador sobre biblioteca y tira indirecta detrás del sillón.',
      idea_principal: 'Reemplazar la luz cenital fría por tres capas cálidas cambia por completo la sensación del espacio.',
      puntos_importantes: [
        'Usar temperatura 2700K uniforme en todas las lámparas del living.',
        'Apuntar la lámpara de pie hacia la pared clara para generar rebote suave.',
        'Evitar focos expuestos a la altura de los ojos.',
      ],
      categorias: [
        { id: 'cat-hogar', nombre: 'Hogar y Diseño', categoria_padre_id: null },
        { id: 'cat-reforma', nombre: 'Iluminación e interiores', categoria_padre_id: 'cat-hogar' },
      ],
      colecciones: [{ id: 'col-reforma', nombre: 'Reforma de casa', descripcion: 'Ideas de iluminación, muebles y materiales.' }],
      tema: 'Hogar y Diseño',
      subtema: 'Iluminación e interiores',
      etiquetas: ['iluminación', 'living', 'reforma'],
      herramientas_mencionadas: ['Lámparas 2700K', 'Dimmer'],
      personas_mencionadas: [],
      aplicaciones_practicas: ['Cambiar las lamparitas del living antes de pintar o comprar muebles nuevos.'],
      idioma: 'es',
      transcripcion: '00:07 Si tu living parece chico, apagá la luz del techo y probá tres puntos cálidos a distintas alturas.',
      nivel_relevancia: 9,
      fecha_contenido: '2026-11-24',
      es_favorito: true,
      archivado: false,
      estado_analisis: 'guardado',
      error_publico: null,
      es_demo: true,
      ultimo_acceso_at: '2026-11-29T16:00:00.000Z',
      created_at: '2026-11-24T16:00:00.000Z',
      updated_at: '2026-11-24T16:00:00.000Z',
    },
    {
      id: 'demo-ventas-4',
      user_id: DEMO_USER.id,
      workspace_id: DEMO_USER.workspace_id,
      url_original: 'https://www.youtube.com/shorts/DemoVentas04?si=share',
      url_normalizada: 'https://www.youtube.com/shorts/DemoVentas04',
      plataforma: 'youtube',
      external_id: 'DemoVentas04',
      content_hash: 'hash-ventas-4',
      creador: '@sofia.comercial',
      thumbnail_url: '/src/assets/images/reel_ai_agents_1796187623547.jpg',
      video_url: null,
      titulo: 'Seguimiento amable de presupuestos en tres mensajes cortos',
      resumen_breve: 'Cadencia simple a los 2, 5 y 10 días para responder dudas reales sin sonar insistente.',
      resumen_completo:
        'Propone enviar un ejemplo útil en el segundo contacto y cerrar el ciclo con cortesía cuando el cliente decide esperar.',
      idea_principal: 'Un seguimiento útil aporta claridad sobre el presupuesto en vez de preguntar solo "¿pudiste verlo?".',
      puntos_importantes: [
        'Anotar la fecha de cada presupuesto enviado.',
        'Sumar una foto o caso similar al día 5.',
        'Dejar la puerta abierta al día 10 sin presión.',
      ],
      categorias: [
        { id: 'cat-negocios', nombre: 'Negocios', categoria_padre_id: null },
        { id: 'cat-ventas', nombre: 'Ventas', categoria_padre_id: 'cat-negocios' },
      ],
      colecciones: [{ id: 'col-emprendimiento', nombre: 'Mi emprendimiento', descripcion: 'Procesos comerciales y atención.' }],
      tema: 'Negocios',
      subtema: 'Ventas',
      etiquetas: ['ventas', 'presupuestos', 'clientes'],
      herramientas_mencionadas: ['Planilla de seguimiento'],
      personas_mencionadas: ['Sofía Ríos'],
      aplicaciones_practicas: ['Aplicar la plantilla de 3 mensajes a los pedidos pendientes de esta semana.'],
      idioma: 'es',
      transcripcion: '00:12 Cuando mandás un presupuesto y no contestan, no preguntes "¿lo viste?", mandá un ejemplo concreto.',
      nivel_relevancia: 8,
      fecha_contenido: '2026-11-26',
      es_favorito: false,
      archivado: false,
      estado_analisis: 'guardado',
      error_publico: null,
      es_demo: true,
      ultimo_acceso_at: '2026-11-27T09:00:00.000Z',
      created_at: '2026-11-23T09:00:00.000Z',
      updated_at: '2026-11-23T09:00:00.000Z',
    },
    {
      id: 'demo-org-5',
      user_id: DEMO_USER.id,
      workspace_id: DEMO_USER.workspace_id,
      url_original: 'https://www.instagram.com/reel/DemoTarjetas05/?igsh=demo5',
      url_normalizada: 'https://www.instagram.com/reel/DemoTarjetas05',
      plataforma: 'instagram',
      external_id: 'DemoTarjetas05',
      content_hash: 'hash-org-5',
      creador: '@diego.orden',
      thumbnail_url: '/src/assets/images/reel_productivity_system_1796187625269.jpg',
      video_url: null,
      titulo: 'Regla de tres tarjetas para no acumular pendientes',
      resumen_breve: 'Elegir solo tres tareas clave al empezar el día y revisar los enlaces guardados el viernes.',
      resumen_completo:
        'Sistema sencillo en papel o notas para transformar ideas guardadas durante la semana en decisiones concretas los viernes en 20 minutos.',
      idea_principal: 'Guardar conocimiento sirve cuando reservás un bloque fijo para revisarlo.',
      puntos_importantes: [
        'Definir máximo tres prioridades diarias.',
        'Agrupar enlaces por proyecto activo y no por tema suelto.',
      ],
      categorias: [
        { id: 'cat-prod', nombre: 'Productividad', categoria_padre_id: null },
        { id: 'cat-org', nombre: 'Organización', categoria_padre_id: 'cat-prod' },
      ],
      colecciones: [
        { id: 'col-emprendimiento', nombre: 'Mi emprendimiento', descripcion: 'Procesos comerciales y atención.' },
        { id: 'col-reforma', nombre: 'Reforma de casa', descripcion: 'Ideas de iluminación, muebles y materiales.' },
      ],
      tema: 'Productividad',
      subtema: 'Organización',
      etiquetas: ['productividad', 'hábitos', 'revisión'],
      herramientas_mencionadas: ['Tarjetas de índice'],
      personas_mencionadas: ['Diego Navarro'],
      aplicaciones_practicas: ['Hacer una revisión semanal de 20 minutos cada viernes.'],
      idioma: 'es',
      transcripcion: '',
      nivel_relevancia: 8,
      fecha_contenido: '2026-11-27',
      es_favorito: false,
      archivado: false,
      estado_analisis: 'guardado',
      error_publico: null,
      es_demo: true,
      ultimo_acceso_at: '2026-11-26T11:00:00.000Z',
      created_at: '2026-11-22T11:00:00.000Z',
      updated_at: '2026-11-22T11:00:00.000Z',
    },
    {
      id: 'demo-pendiente-6',
      user_id: DEMO_USER.id,
      workspace_id: DEMO_USER.workspace_id,
      url_original: 'https://www.instagram.com/reel/DemoSalsaPendiente06/',
      url_normalizada: 'https://www.instagram.com/reel/DemoSalsaPendiente06',
      plataforma: 'instagram',
      external_id: 'DemoSalsaPendiente06',
      content_hash: null,
      creador: null,
      thumbnail_url: null,
      video_url: null,
      titulo: 'Salsa pomodoro en 10 minutos (enlace recibido, análisis pendiente)',
      resumen_breve: 'Enlace recibido desde Compartir. El análisis audiovisual todavía está pendiente en el servidor.',
      resumen_completo: '',
      idea_principal: '',
      puntos_importantes: [],
      categorias: [{ id: 'cat-cocina', nombre: 'Cocina', categoria_padre_id: null }],
      colecciones: [],
      tema: 'Cocina',
      subtema: 'Análisis pendiente',
      etiquetas: ['instagram'],
      herramientas_mencionadas: [],
      personas_mencionadas: [],
      aplicaciones_practicas: [],
      idioma: 'es',
      transcripcion: '',
      nivel_relevancia: 5,
      fecha_contenido: null,
      es_favorito: false,
      archivado: false,
      estado_analisis: 'recibido',
      error_publico: null,
      es_demo: true,
      ultimo_acceso_at: '2026-12-01T21:00:00.000Z',
      created_at: '2026-12-01T21:00:00.000Z',
      updated_at: '2026-12-01T21:00:00.000Z',
    },
  ];
}

interface DemoState {
  categorias: Categoria[];
  colecciones: Coleccion[];
  recursos: Recurso[];
  ingestas: Map<string, Ingesta>;
  conversaciones: ConversacionAsistente[];
  mensajes: Map<string, MensajeAsistente[]>;
  preferencias: PreferenciaAsistente[];
  actionSnapshots: Map<string, { prevRecursos: Recurso[]; prevColecciones: Coleccion[] }>;
}

const state: DemoState = {
  categorias: [...INITIAL_CATEGORIAS],
  colecciones: [...INITIAL_COLECCIONES],
  recursos: buildInitialRecursos(),
  ingestas: new Map(),
  conversaciones: [
    {
      id: 'demo-conv-1',
      titulo: 'Ideas para Mi pizzería',
      recurso_contexto_id: 'demo-pizza-1',
      created_at: '2026-11-30T15:00:00.000Z',
      updated_at: '2026-11-30T15:05:00.000Z',
    },
  ],
  mensajes: new Map([
    [
      'demo-conv-1',
      [
        {
          id: 'demo-msg-1',
          conversacion_id: 'demo-conv-1',
          rol: 'user',
          texto: '¿Cómo funciona la fermentación de esta masa de pizza?',
          recurso_contexto_id: 'demo-pizza-1',
          referencias: [],
          acciones_propuestas: [],
          created_at: '2026-11-30T15:00:00.000Z',
        },
        {
          id: 'demo-msg-2',
          conversacion_id: 'demo-conv-1',
          rol: 'assistant',
          texto:
            'Según tu reel guardado de @horno.abierto, la clave está en hidratar al 65% y hacer tres pliegues suaves antes de dejarla 24 horas en heladera.',
          secciones: {
            contenido_reel:
              'El reel indica mezclar 650 ml de agua por kilo de harina, hacer 3 series de pliegues cada 20 minutos y reposar 24 horas en frío.',
            relacion:
              'Podés combinar esta técnica con la organización semanal de tu ficha «Regla de tres tarjetas» para planificar los bollos con anticipación.',
            sugerencia_practica:
              'Sacá los bollos de la heladera 2 horas antes de hornear para estirar sin que la masa se encoja.',
          },
          recurso_contexto_id: 'demo-pizza-1',
          referencias: [
            {
              recurso_id: 'demo-pizza-1',
              titulo: 'Masa de pizza napolitana con fermentación en frío de 24 horas',
              fragmento: 'Mezclá 65% de agua fría y dejá descansar 24 horas.',
              marca_tiempo_segundos: 18,
              url_original: 'https://www.instagram.com/reel/DemoPizza24h/?igsh=demo1',
              estado_analisis: 'guardado',
            },
          ],
          acciones_propuestas: [],
          created_at: '2026-11-30T15:01:00.000Z',
        },
      ],
    ],
  ]),
  preferencias: [
    {
      id: 'pref-1',
      clave: 'Objetivo principal',
      valor: 'Organizar recetas para mi proyecto de pizzería y la reforma de mi casa',
      updated_at: '2026-11-29T12:00:00.000Z',
    },
  ],
  actionSnapshots: new Map(),
};

export const demoStore = {
  getDemoUser(): UserProfile {
    return { ...DEMO_USER };
  },

  reset(): void {
    state.categorias = [...INITIAL_CATEGORIAS];
    state.colecciones = [...INITIAL_COLECCIONES];
    state.recursos = buildInitialRecursos();
    state.ingestas.clear();
    state.actionSnapshots.clear();
  },

  listCategorias(): Categoria[] {
    return [...state.categorias];
  },

  listColecciones(): Coleccion[] {
    return [...state.colecciones];
  },

  createColeccion(nombre: string, descripcion?: string): Coleccion {
    const col: Coleccion = {
      id: `col-${Date.now()}`,
      nombre: nombre.trim(),
      descripcion: descripcion?.trim() || null,
    };
    state.colecciones.push(col);
    return col;
  },

  updateColeccion(id: string, patch: { nombre?: string; descripcion?: string }): Coleccion {
    const target = state.colecciones.find((c) => c.id === id);
    if (!target) throw new Error('Colección no encontrada.');
    if (patch.nombre?.trim()) target.nombre = patch.nombre.trim();
    if (patch.descripcion !== undefined) target.descripcion = patch.descripcion;
    return { ...target };
  },

  listRecursos(params?: {
    filtro?: 'todos' | 'recientes' | 'temas' | 'favoritos' | 'colecciones';
    tema?: string;
    categoriaId?: string;
    coleccionId?: string;
    archivados?: boolean;
  }): {
    recursos: Recurso[];
    temas: Array<{ nombre: string; cantidad: number }>;
    categorias: Categoria[];
    colecciones: Coleccion[];
    total: number;
  } {
    const active = params?.archivados
      ? state.recursos
      : state.recursos.filter((r) => !r.archivado);

    const temaMap = new Map<string, number>();
    for (const r of active) {
      if (r.estado_analisis === 'guardado') {
        temaMap.set(r.tema, (temaMap.get(r.tema) || 0) + 1);
      }
    }

    let filtered = active;
    if (params?.filtro === 'favoritos') {
      filtered = active.filter((r) => r.es_favorito);
    } else if (params?.filtro === 'recientes') {
      const sevenDays = Date.now() - 7 * 86400 * 1000;
      filtered = active.filter((r) => new Date(r.created_at).getTime() >= sevenDays);
    } else if (params?.coleccionId) {
      filtered = active.filter((r) => r.colecciones?.some((c) => c.id === params.coleccionId));
    } else if (params?.categoriaId) {
      filtered = active.filter((r) =>
        r.categorias?.some(
          (c) => c.id === params.categoriaId || c.categoria_padre_id === params.categoriaId
        )
      );
    } else if (params?.tema) {
      filtered = active.filter((r) => r.tema === params.tema);
    }

    const temas = Array.from(temaMap.entries())
      .map(([nombre, cantidad]) => ({ nombre, cantidad }))
      .sort((a, b) => b.cantidad - a.cantidad);

    return {
      recursos: filtered.map((r) => ({ ...r })),
      temas,
      categorias: [...state.categorias],
      colecciones: [...state.colecciones],
      total: active.length,
    };
  },

  getMapa(): MapaBiblioteca {
    return construirMapa(state.recursos.filter((r) => !r.archivado && r.estado_analisis === 'guardado').map((r) => ({
      id: r.id, titulo: r.titulo, idea: r.idea_principal || r.resumen_breve, tema: r.tema, subtema: r.subtema,
      herramientas: r.herramientas_mencionadas, etiquetas: r.etiquetas, fecha: r.created_at,
    })), null);
  },

  getRecurso(id: string): { recurso: Recurso; relacionados: Recurso[]; ingesta_id: string | null } {
    const recurso = state.recursos.find((r) => r.id === id);
    if (!recurso) throw new Error('Recurso no encontrado.');
    const relacionados = state.recursos
      .filter((r) => r.id !== id && !r.archivado && r.estado_analisis === 'guardado')
      .filter(
        (r) =>
          r.tema === recurso.tema ||
          r.colecciones?.some((c) => recurso.colecciones?.some((rc) => rc.id === c.id))
      )
      .slice(0, 3);
    return { recurso: { ...recurso }, relacionados, ingesta_id: null };
  },

  updateRecurso(
    id: string,
    patch: {
      titulo?: string;
      tema?: string;
      subtema?: string;
      etiquetas?: string[];
      categorias?: Categoria[];
      colecciones?: Coleccion[];
      es_favorito?: boolean;
      archivado?: boolean;
    }
  ): Recurso {
    const idx = state.recursos.findIndex((r) => r.id === id);
    if (idx === -1) throw new Error('Recurso no encontrado.');
    const curr = state.recursos[idx];
    const next: Recurso = {
      ...curr,
      ...(patch.titulo !== undefined ? { titulo: patch.titulo } : {}),
      ...(patch.tema !== undefined ? { tema: patch.tema } : {}),
      ...(patch.subtema !== undefined ? { subtema: patch.subtema } : {}),
      ...(patch.etiquetas !== undefined ? { etiquetas: patch.etiquetas } : {}),
      ...(patch.categorias !== undefined ? { categorias: patch.categorias } : {}),
      ...(patch.colecciones !== undefined ? { colecciones: patch.colecciones } : {}),
      ...(patch.es_favorito !== undefined ? { es_favorito: patch.es_favorito } : {}),
      ...(patch.archivado !== undefined ? { archivado: patch.archivado } : {}),
      updated_at: new Date().toISOString(),
    };
    state.recursos[idx] = next;
    return { ...next };
  },

  searchRecursos(query: string): { query: string; results: SearchResult[] } {
    const results = scoreConceptualSearch(state.recursos, query);
    return { query, results };
  },

  createIngesta(payload: {
    url: string;
    title?: string;
    text?: string;
    origen?: string;
    idempotency_key?: string;
  }): Ingesta {
    const parsed = parseSharePayload({
      url: payload.url,
      title: payload.title,
      text: payload.text,
    });
    if (!parsed.ok) {
      throw new Error(parsed.message);
    }

    const existing = state.recursos.find(
      (r) =>
        r.url_normalizada === parsed.urlNormalizada ||
        (parsed.externalId && r.plataforma === parsed.plataforma && r.external_id === parsed.externalId)
    );

    const now = new Date().toISOString();
    const id = `demo-ing-${Date.now()}`;
    if (existing) {
      const ing: Ingesta = {
        id,
        user_id: DEMO_USER.id,
        workspace_id: DEMO_USER.workspace_id,
        idempotency_key: payload.idempotency_key || `demo:${parsed.urlNormalizada}`,
        url_original: parsed.urlOriginal,
        url_normalizada: parsed.urlNormalizada,
        plataforma: parsed.plataforma,
        external_id: parsed.externalId,
        origen: payload.origen || 'share_target',
        estado: 'duplicado',
        progreso: 100,
        recurso_id: existing.id,
        error_publico: null,
        created_at: now,
        updated_at: now,
        recurso: existing,
      };
      state.ingestas.set(id, ing);
      return ing;
    }

    const isErrorTest = parsed.urlNormalizada.toLowerCase().includes('error-simulado');
    const cleanText = (payload.text || payload.title || '').replace(/https?:\/\/[^\s]+/gi, '').trim();

    const newRecId = `demo-rec-${Date.now()}`;
    const newRecurso: Recurso = {
      id: newRecId,
      user_id: DEMO_USER.id,
      workspace_id: DEMO_USER.workspace_id,
      url_original: parsed.urlOriginal,
      url_normalizada: parsed.urlNormalizada,
      plataforma: parsed.plataforma,
      external_id: parsed.externalId,
      content_hash: null,
      creador: parsed.creadorInferido,
      thumbnail_url: null,
      video_url: null,
      titulo: isErrorTest
        ? `Enlace guardado de ${parsed.plataforma}`
        : cleanText || `Reel compartido de ${parsed.plataforma}`,
      resumen_breve: isErrorTest
        ? 'No pudimos obtener el video automáticamente.'
        : 'Enlace recibido en modo demostración. En producción el backend descarga y analiza el audio y video.',
      resumen_completo: cleanText || 'Enlace conservado en demostración.',
      idea_principal: cleanText || 'Pendiente de análisis audiovisual en backend real.',
      puntos_importantes: [],
      categorias: [{ id: 'cat-general', nombre: 'Guardados recientes', categoria_padre_id: null }],
      colecciones: [],
      tema: 'Guardados recientes',
      subtema: isErrorTest ? 'Fallo recuperable' : 'Demostración',
      etiquetas: [parsed.plataforma],
      herramientas_mencionadas: [],
      personas_mencionadas: [],
      aplicaciones_practicas: [],
      idioma: 'es',
      transcripcion: '',
      nivel_relevancia: 6,
      fecha_contenido: null,
      es_favorito: false,
      archivado: false,
      estado_analisis: isErrorTest ? 'fallido' : 'guardado',
      error_publico: isErrorTest
        ? 'Simulación de fallo recuperable: conservamos tu enlace original para reintentar.'
        : null,
      es_demo: true,
      ultimo_acceso_at: now,
      created_at: now,
      updated_at: now,
    };

    state.recursos.unshift(newRecurso);

    const ing: Ingesta = {
      id,
      user_id: DEMO_USER.id,
      workspace_id: DEMO_USER.workspace_id,
      idempotency_key: payload.idempotency_key || `demo:${parsed.urlNormalizada}`,
      url_original: parsed.urlOriginal,
      url_normalizada: parsed.urlNormalizada,
      plataforma: parsed.plataforma,
      external_id: parsed.externalId,
      origen: payload.origen || 'share_target',
      estado: isErrorTest ? 'fallido' : 'guardado',
      progreso: 100,
      recurso_id: newRecId,
      error_publico: newRecurso.error_publico,
      created_at: now,
      updated_at: now,
      recurso: newRecurso,
    };
    state.ingestas.set(id, ing);
    return ing;
  },

  getIngesta(id: string): Ingesta {
    const ing = state.ingestas.get(id);
    if (!ing) throw new Error('Ingesta no encontrada.');
    return ing;
  },

  // ---------- DEMO ASISTENTE ----------

  listConversaciones(): ConversacionAsistente[] {
    return [...state.conversaciones].sort(
      (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
    );
  },

  createConversacion(recursoContextoId?: string | null): ConversacionAsistente {
    const recurso = recursoContextoId
      ? state.recursos.find((r) => r.id === recursoContextoId)
      : null;
    const now = new Date().toISOString();
    const conv: ConversacionAsistente = {
      id: `demo-conv-${Date.now()}`,
      titulo: recurso ? recurso.titulo.slice(0, 48) : 'Nueva conversación',
      recurso_contexto_id: recursoContextoId ?? null,
      created_at: now,
      updated_at: now,
    };
    state.conversaciones.unshift(conv);
    state.mensajes.set(conv.id, []);
    return conv;
  },

  listMensajes(conversacionId: string): MensajeAsistente[] {
    return [...(state.mensajes.get(conversacionId) || [])];
  },

  sendMensaje(
    conversacionId: string,
    texto: string,
    recursoContextoId: string | null
  ): { userMessage: MensajeAsistente; assistantMessage: MensajeAsistente } {
    const now = new Date().toISOString();
    const conv = state.conversaciones.find((c) => c.id === conversacionId);
    const list = state.mensajes.get(conversacionId) || [];

    const userMessage: MensajeAsistente = {
      id: `demo-msg-${Date.now()}-u`,
      conversacion_id: conversacionId,
      rol: 'user',
      texto,
      recurso_contexto_id: recursoContextoId,
      referencias: [],
      acciones_propuestas: [],
      created_at: now,
    };
    list.push(userMessage);

    if (conv && list.length === 1 && !conv.recurso_contexto_id) {
      conv.titulo = texto.slice(0, 46);
    }
    if (conv) {
      conv.recurso_contexto_id = recursoContextoId;
      conv.updated_at = now;
    }

    const q = stripAccents(texto);
    const contextRecurso = recursoContextoId
      ? state.recursos.find((r) => r.id === recursoContextoId)
      : null;

    let replyText = '';
    const secciones: MensajeAsistente['secciones'] = {};
    const referencias: ReferenciaBiblioteca[] = [];
    const acciones_propuestas: AccionPropuesta[] = [];

    // Check unanalyzed reel disclaimer
    if (contextRecurso && contextRecurso.estado_analisis !== 'guardado') {
      secciones.advertencia_no_analizado =
        'Este reel todavía figura como «enlace recibido / análisis pendiente». No podemos citar su video ni su audio completo hasta que el backend termine de procesarlo.';
      replyText =
        'Todavía no dispongo del análisis completo de este reel porque su descarga y transcripción están pendientes en el backend.';
      referencias.push({
        recurso_id: contextRecurso.id,
        titulo: contextRecurso.titulo,
        fragmento: contextRecurso.resumen_breve,
        marca_tiempo_segundos: null,
        url_original: contextRecurso.url_original,
        estado_analisis: contextRecurso.estado_analisis,
      });
    } else if (contextRecurso) {
      // Context-anchored reel conversation
      referencias.push({
        recurso_id: contextRecurso.id,
        titulo: contextRecurso.titulo,
        fragmento: contextRecurso.idea_principal || contextRecurso.resumen_breve,
        marca_tiempo_segundos: contextRecurso.transcripcion ? 18 : null,
        url_original: contextRecurso.url_original,
        estado_analisis: contextRecurso.estado_analisis,
      });

      if (q.includes('relacion') || q.includes('compar')) {
        const related = state.recursos.find(
          (r) => r.id !== contextRecurso.id && !r.archivado && r.estado_analisis === 'guardado'
        );
        if (related) {
          referencias.push({
            recurso_id: related.id,
            titulo: related.titulo,
            fragmento: related.idea_principal || related.resumen_breve,
            marca_tiempo_segundos: null,
            url_original: related.url_original,
            estado_analisis: related.estado_analisis,
          });
          secciones.contenido_reel = `«${contextRecurso.titulo}» plantea: ${contextRecurso.idea_principal}`;
          secciones.relacion = `Se conecta con «${related.titulo}», donde podés aplicar el mismo criterio de orden semanal para ejecutar esta idea.`;
          secciones.sugerencia_practica =
            contextRecurso.aplicaciones_practicas[0] ||
            'Agrupá ambos recursos dentro de una misma colección de proyecto.';
          replyText = `Encontré una conexión directa entre este reel y «${related.titulo}».`;
        }
      } else {
        secciones.contenido_reel =
          contextRecurso.puntos_importantes.join(' · ') || contextRecurso.resumen_completo;
        secciones.sugerencia_practica =
          contextRecurso.aplicaciones_practicas[0] ||
          'Elegí un paso concreto para probar esta semana.';
        replyText = `Esto es lo principal que dice «${contextRecurso.titulo}» y cómo podés llevarlo a la práctica:`;
      }
    } else if (q.includes('ese') || q.includes('anterior') || q.includes('ambigu')) {
      const candidates = state.recursos.filter((r) => !r.archivado).slice(0, 2);
      replyText =
        'Para no elegir el reel equivocado, confirmame a cuál de estos dos te referís:';
      for (const c of candidates) {
        referencias.push({
          recurso_id: c.id,
          titulo: c.titulo,
          fragmento: c.resumen_breve,
          marca_tiempo_segundos: null,
          url_original: c.url_original,
          estado_analisis: c.estado_analisis,
        });
      }
    } else if (q.includes('coleccion') || q.includes('organiz') || q.includes('agrupa')) {
      const pizza = state.recursos.find((r) => r.id === 'demo-pizza-1');
      if (pizza) {
        referencias.push({
          recurso_id: pizza.id,
          titulo: pizza.titulo,
          fragmento: pizza.resumen_breve,
          marca_tiempo_segundos: 18,
          url_original: pizza.url_original,
          estado_analisis: pizza.estado_analisis,
        });
        acciones_propuestas.push({
          id: `act-${Date.now()}`,
          tipo: 'crear_coleccion',
          resumen: 'Crear la colección «Fin de semana en cocina» y sumar tu reel de masa napolitana.',
          recursos_afectados: [{ id: pizza.id, titulo: pizza.titulo }],
          payload: { nombre: 'Fin de semana en cocina', recurso_id: pizza.id },
          estado: 'propuesta',
          reversible: true,
        });
      }
      replyText =
        'Revisé tus categorías actuales y preparé una propuesta para ordenar mejor estos recursos. Podés aplicarla o descartarla.';
    } else {
      const matches = scoreConceptualSearch(state.recursos, texto);
      if (matches.length > 0) {
        for (const m of matches.slice(0, 2)) {
          referencias.push({
            recurso_id: m.recurso.id,
            titulo: m.recurso.titulo,
            fragmento: m.recurso.resumen_breve,
            marca_tiempo_segundos: m.recurso.transcripcion ? 12 : null,
            url_original: m.recurso.url_original,
            estado_analisis: m.recurso.estado_analisis,
          });
        }
        secciones.contenido_reel = matches[0].recurso.resumen_completo;
        secciones.relacion = matches[0].motivo_coincidencia;
        secciones.sugerencia_practica =
          matches[0].recurso.aplicaciones_practicas[0] ||
          'Abrí la ficha para revisar los puntos paso a paso.';
        replyText = `Encontré ${matches.length} ${
          matches.length === 1 ? 'reel relacionado' : 'reels relacionados'
        } en tu biblioteca de demostración:`;
      } else {
        const rec = state.recursos[0];
        referencias.push({
          recurso_id: rec.id,
          titulo: rec.titulo,
          fragmento: rec.resumen_breve,
          marca_tiempo_segundos: null,
          url_original: rec.url_original,
          estado_analisis: rec.estado_analisis,
        });
        secciones.sugerencia_practica =
          'Probá describir un tema (cocina, reforma, ventas, humor) o elegí un reel para conversar sobre él.';
        replyText =
          'No encontré una coincidencia exacta para esa frase en esta biblioteca de ejemplo, pero te muestro un recurso destacado para empezar:';
      }
    }

    const assistantMessage: MensajeAsistente = {
      id: `demo-msg-${Date.now()}-a`,
      conversacion_id: conversacionId,
      rol: 'assistant',
      texto: replyText,
      secciones,
      recurso_contexto_id: recursoContextoId,
      referencias,
      acciones_propuestas,
      created_at: new Date().toISOString(),
    };
    list.push(assistantMessage);
    state.mensajes.set(conversacionId, list);

    return { userMessage, assistantMessage };
  },

  applyAccion(conversacionId: string, accionId: string): AccionPropuesta {
    const list = state.mensajes.get(conversacionId) || [];
    for (const msg of list) {
      const action = msg.acciones_propuestas.find((a) => a.id === accionId);
      if (action) {
        state.actionSnapshots.set(accionId, {
          prevRecursos: state.recursos.map((r) => ({
            ...r,
            colecciones: r.colecciones ? [...r.colecciones] : [],
          })),
          prevColecciones: state.colecciones.map((c) => ({ ...c })),
        });

        if (action.tipo === 'crear_coleccion') {
          const nombre = String(action.payload.nombre || 'Nueva colección');
          const created = demoStore.createColeccion(nombre);
          const recId = action.payload.recurso_id ? String(action.payload.recurso_id) : null;
          if (recId) {
            const target = state.recursos.find((r) => r.id === recId);
            if (target) {
              target.colecciones = [...(target.colecciones || []), created];
            }
          }
        }
        action.estado = 'aplicada';
        return { ...action };
      }
    }
    throw new Error('Acción no encontrada.');
  },

  undoAccion(conversacionId: string, accionId: string): AccionPropuesta {
    const snap = state.actionSnapshots.get(accionId);
    if (snap) {
      state.recursos = snap.prevRecursos;
      state.colecciones = snap.prevColecciones;
      state.actionSnapshots.delete(accionId);
    }
    const list = state.mensajes.get(conversacionId) || [];
    for (const msg of list) {
      const action = msg.acciones_propuestas.find((a) => a.id === accionId);
      if (action) {
        action.estado = 'deshecha';
        return { ...action };
      }
    }
    throw new Error('Acción no encontrada.');
  },

  listPreferencias(): PreferenciaAsistente[] {
    return [...state.preferencias];
  },

  updatePreferencia(id: string, valor: string): PreferenciaAsistente {
    const pref = state.preferencias.find((p) => p.id === id);
    if (!pref) throw new Error('Preferencia no encontrada.');
    pref.valor = valor.trim();
    pref.updated_at = new Date().toISOString();
    return { ...pref };
  },

  deletePreferencia(id: string): void {
    state.preferencias = state.preferencias.filter((p) => p.id !== id);
  },
};
