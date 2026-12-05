/** Adaptador de texto y video de Model Studio. No conserva secretos ni prompts. */
export const MODELO_OMNI_ALIBABA = 'qwen3.8-omni-flash';
export const LIMITE_VIDEO_INLINE_ALIBABA = 10_000_000;
const PREFIJO_VIDEO_INLINE = 'data:;base64,';
const REGIONES = ['ap-southeast-1', 'cn-beijing', 'us-east-1', 'eu-central-1', 'ap-northeast-1', 'cn-hongkong'] as const;
type RegionAlibaba = typeof REGIONES[number];

const DOMINIOS_ANTERIORES: Record<string, RegionAlibaba> = {
  'dashscope-intl.aliyuncs.com': 'ap-southeast-1',
  'dashscope.aliyuncs.com': 'cn-beijing',
  'dashscope-us.aliyuncs.com': 'us-east-1',
};

export class ErrorAlibaba extends Error {
  constructor(
    public codigo: string,
    mensaje: string,
    public estado = 503,
    public reintentarEnSegundos?: number,
  ) {
    super(mensaje);
    this.name = 'ErrorAlibaba';
  }
}

function variable(entorno: NodeJS.ProcessEnv, nombre: string): string {
  const valor = entorno[nombre]?.trim();
  if (!valor || /[\r\n]/.test(valor)) {
    throw new ErrorAlibaba('ALIBABA_SIN_CONFIGURAR', `Falta configurar Model Studio (${nombre}).`);
  }
  return valor;
}

export function obtenerConfiguracionAlibaba(entorno: NodeJS.ProcessEnv = process.env) {
  const direccion = entorno.ALIBABA_BASE_URL?.trim() || 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1';
  let url: URL;
  try { url = new URL(direccion); } catch {
    throw new ErrorAlibaba('ALIBABA_ENDPOINT_INVALIDO', 'El endpoint de Model Studio no es válido.');
  }
  const coincidencia = url.hostname.match(/^([a-z0-9][a-z0-9-]*)\.(ap-southeast-1|cn-beijing|us-east-1|eu-central-1|ap-northeast-1|cn-hongkong)\.maas\.aliyuncs\.com$/);
  const region = DOMINIOS_ANTERIORES[url.hostname] || coincidencia?.[2] as RegionAlibaba | undefined;
  if (!region || url.protocol !== 'https:' || url.port || url.username || url.password || url.search || url.hash ||
      url.pathname.replace(/\/$/, '') !== '/compatible-mode/v1') {
    throw new ErrorAlibaba('ALIBABA_ENDPOINT_INVALIDO', 'Usá un endpoint oficial HTTPS de Model Studio y su región correcta.');
  }
  return {
    proveedor: 'alibaba' as const,
    base: `${url.origin}/compatible-mode/v1`,
    token: variable(entorno, 'ALIBABA_API_KEY'),
    region,
  };
}

/**
 * Esta declaración local NO enciende ni verifica el ajuste remoto de Alibaba.
 * Sólo debe configurarse después de comprobar Free Quota Only para cada modelo.
 */
export function exigirCuotaGratuitaAlibaba(modelo: string, entorno: NodeJS.ProcessEnv = process.env): void {
  const configuracion = obtenerConfiguracionAlibaba(entorno);
  if (entorno.ALIBABA_CUOTA_VENCE_EN !== undefined) {
    const fecha = entorno.ALIBABA_CUOTA_VENCE_EN.trim();
    const instante = Date.parse(fecha);
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(fecha) || !Number.isFinite(instante) ||
        new Date(instante).toISOString() !== (fecha.includes('.') ? fecha : fecha.replace('Z', '.000Z'))) {
      throw new ErrorAlibaba('ALIBABA_CUOTA_VIGENCIA_INVALIDA', 'La vigencia de la cuota gratuita necesita revisión. No se envió ninguna inferencia.');
    }
    if (instante <= Date.now()) throw new ErrorAlibaba('ALIBABA_CUOTA_VENCIDA', 'La cuota gratuita venció. No se envió ninguna inferencia.');
  }
  const modelos = (entorno.ALIBABA_MODELOS_CUOTA_GRATUITA || '').split(',').map((nombre) => nombre.trim()).filter(Boolean);
  if (configuracion.region !== 'ap-southeast-1' ||
      entorno.ALIBABA_SOLO_CUOTA_GRATUITA_CONFIRMADO !== 'true' ||
      !modelos.includes(modelo)) {
    throw new ErrorAlibaba(
      'ALIBABA_CUOTA_NO_VERIFICADA',
      'Falta confirmar Free Quota Only para este modelo en Singapur. No se envió ninguna inferencia.',
    );
  }
}

export interface MensajeAlibaba {
  role: 'system' | 'user' | 'assistant';
  content: string | Array<{ type: 'text'; text: string } | { type: 'video_url'; video_url: { url: string } }>;
}

export interface SolicitudChatAlibaba {
  model: string;
  messages: MensajeAlibaba[];
  max_tokens?: number;
  stream?: false;
  enable_thinking?: boolean;
  reasoning_effort?: 'none';
  response_format?: { type: 'json_object' };
}

type OpcionesAlibaba = { entorno?: NodeJS.ProcessEnv; solicitar?: typeof fetch };

/** El servidor construye este contenido con los bytes del objeto privado ya comprobado. */
export function crearVideoInlineAlibaba(bytes: Uint8Array): string {
  if (PREFIJO_VIDEO_INLINE.length + 4 * Math.ceil(bytes.byteLength / 3) >= LIMITE_VIDEO_INLINE_ALIBABA) {
    throw new ErrorAlibaba('VIDEO_TAMANO_OMNI', 'Para analizar con Omni, usá un MP4 de menos de 7,5 MB. Subí una versión más liviana.', 422);
  }
  const contenido = `${PREFIJO_VIDEO_INLINE}${Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64')}`;
  validarVideoInlineAlibaba(contenido);
  return contenido;
}

/** No acepta URLs ni Base64 permisivo: un único MP4 inline, con límite previo a la decodificación. */
export function validarVideoInlineAlibaba(valor: string): void {
  if (typeof valor !== 'string' || valor.length >= LIMITE_VIDEO_INLINE_ALIBABA) {
    throw new ErrorAlibaba('VIDEO_TAMANO_OMNI', 'Para analizar con Omni, usá un MP4 de menos de 7,5 MB. Subí una versión más liviana.', 422);
  }
  try {
    if (!valor.startsWith(PREFIJO_VIDEO_INLINE)) throw new Error();
    const codificado = valor.slice(PREFIJO_VIDEO_INLINE.length);
    if (!codificado || codificado.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(codificado)) throw new Error();
    const bytes = Buffer.from(codificado, 'base64');
    if (bytes.length < 16 || bytes.toString('base64') !== codificado || bytes.toString('ascii', 4, 8) !== 'ftyp') throw new Error();
  } catch {
    throw new ErrorAlibaba('ALIBABA_VIDEO_INVALIDO', 'El análisis necesita un MP4 válido obtenido de tu almacenamiento privado.', 422);
  }
}

function validarSolicitud(cuerpo: unknown, entorno: NodeJS.ProcessEnv): asserts cuerpo is SolicitudChatAlibaba {
  if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) {
    throw new ErrorAlibaba('ALIBABA_SOLICITUD_INVALIDA', 'La solicitud del asistente no es válida.', 422);
  }
  const solicitud = cuerpo as SolicitudChatAlibaba;
  if (typeof solicitud.model !== 'string' || !/^[a-zA-Z0-9._:-]{1,160}$/.test(solicitud.model) ||
      !Array.isArray(solicitud.messages) || !solicitud.messages.length || solicitud.messages.length > 24 ||
      (solicitud.max_tokens !== undefined && (!Number.isSafeInteger(solicitud.max_tokens) || solicitud.max_tokens < 1 || solicitud.max_tokens > 4000)) ||
      (solicitud.stream !== undefined && solicitud.stream !== false) || solicitud.enable_thinking === true ||
      (solicitud.reasoning_effort !== undefined && solicitud.reasoning_effort !== 'none')) {
    throw new ErrorAlibaba('ALIBABA_SOLICITUD_INVALIDA', 'La solicitud debe estar acotada y usar salida de texto sin streaming.', 422);
  }
  let longitud = 0;
  let videos = 0;
  for (const mensaje of solicitud.messages) {
    if (!mensaje || !['system', 'user', 'assistant'].includes(mensaje.role)) throw new ErrorAlibaba('ALIBABA_SOLICITUD_INVALIDA', 'El mensaje no es válido.', 422);
    if (typeof mensaje.content === 'string') { longitud += mensaje.content.length; continue; }
    if (mensaje.role !== 'user' || !Array.isArray(mensaje.content) || !mensaje.content.length || mensaje.content.length > 4) {
      throw new ErrorAlibaba('ALIBABA_SOLICITUD_INVALIDA', 'El contenido multimedia no es válido.', 422);
    }
    for (const parte of mensaje.content) {
      if (parte?.type === 'text' && typeof parte.text === 'string') longitud += parte.text.length;
      else if (parte?.type === 'video_url' && typeof parte.video_url?.url === 'string' && solicitud.model === MODELO_OMNI_ALIBABA) {
        videos++;
        validarVideoInlineAlibaba(parte.video_url.url);
      } else throw new ErrorAlibaba('ALIBABA_SOLICITUD_INVALIDA', 'El modelo o el contenido multimedia no está permitido.', 422);
    }
  }
  if (longitud > 100_000 || videos > 1) {
    throw new ErrorAlibaba('ALIBABA_SOLICITUD_INVALIDA', 'Se admite un video por análisis y un contexto de texto acotado.', 422);
  }
}

/** GET del catálogo no exige habilitar inferencias; POST siempre exige el resguardo de presupuesto. */
export async function solicitarAlibaba(ruta: '/models' | '/chat/completions', opciones: OpcionesAlibaba = {}, cuerpo?: unknown): Promise<any> {
  const entorno = opciones.entorno ?? process.env;
  const configuracion = obtenerConfiguracionAlibaba(entorno);
  let cuerpoAcotado = cuerpo;
  if (ruta === '/chat/completions') {
    validarSolicitud(cuerpo, entorno);
    exigirCuotaGratuitaAlibaba(cuerpo.model, entorno);
    // Lista explícita: no reenviar tools, búsquedas web ni opciones de pago arbitrarias.
    cuerpoAcotado = {
      model: cuerpo.model, messages: cuerpo.messages, max_tokens: cuerpo.max_tokens ?? 1800,
      stream: false, response_format: { type: 'json_object' },
      ...(cuerpo.model === MODELO_OMNI_ALIBABA ? { reasoning_effort: 'none', modalities: ['text'] } : { enable_thinking: false }),
    };
  } else if (ruta !== '/models' || cuerpo !== undefined) {
    throw new ErrorAlibaba('ALIBABA_RUTA_INVALIDA', 'La operación de Model Studio no está permitida.', 422);
  }
  let respuesta: Response;
  const inicioSolicitud = Date.now();
  const cuerpoSerializado = cuerpoAcotado === undefined ? undefined : JSON.stringify(cuerpoAcotado);
  if (ruta === '/chat/completions') {
    const chat = cuerpoAcotado as SolicitudChatAlibaba;
    const inline = chat.messages.some(m => Array.isArray(m.content) && m.content.some(p => p.type === 'video_url' && p.video_url.url.startsWith('data:;base64,')));
    console.info('Biblioteca IA', JSON.stringify({evento:'inicio',modelo:chat.model,bytes:Buffer.byteLength(cuerpoSerializado || ''),video:inline?'inline':'sin_inline'}));
  }
  try {
    respuesta = await (opciones.solicitar ?? fetch)(`${configuracion.base}${ruta}`, {
      method: cuerpo === undefined ? 'GET' : 'POST',
      headers: { Authorization: `Bearer ${configuracion.token}`, 'Content-Type': 'application/json' },
      body: cuerpoSerializado,
      redirect: 'error',
      signal: AbortSignal.timeout(cuerpo === undefined ? 15_000 : 120_000),
    });
  } catch (error) {
    const nombre = error instanceof Error && /^[A-Za-z]{1,40}$/.test(error.name) ? error.name : 'Error';
    console.info('Biblioteca IA', JSON.stringify({evento:'fallo_red',tipo:nombre,milisegundos:Date.now()-inicioSolicitud}));
    throw new ErrorAlibaba('ALIBABA_NO_RESPONDE', 'Model Studio no respondió. Probá nuevamente más tarde.');
  }
  if (ruta === '/chat/completions') console.info('Biblioteca IA', JSON.stringify({evento:'respuesta',estado:respuesta.status,milisegundos:Date.now()-inicioSolicitud}));
  let datos: any;
  try { datos = await respuesta.json(); } catch {
    throw new ErrorAlibaba('ALIBABA_RESPUESTA_INVALIDA', 'Model Studio devolvió una respuesta inválida.');
  }
  if (!respuesta.ok) {
    // Leer sólo el código necesario; nunca propagar cuerpos arbitrarios, claves ni prompts.
    const codigo = datos?.error?.code || datos?.code;
    if (codigo === 'AllocationQuota.FreeTierOnly') {
      throw new ErrorAlibaba('ALIBABA_CUOTA_AGOTADA', 'La cuota gratuita del modelo terminó. El asistente se detuvo sin habilitar consumo pago.');
    }
    if (respuesta.status === 429) {
      const espera = Number(respuesta.headers.get('retry-after'));
      throw new ErrorAlibaba('ALIBABA_LIMITE', 'Model Studio alcanzó su límite de solicitudes.', 429,
        Number.isFinite(espera) && espera > 0 ? Math.min(86_400, Math.ceil(espera)) : 60);
    }
    if (respuesta.status === 401 || respuesta.status === 403) {
      throw new ErrorAlibaba('ALIBABA_SIN_ACCESO', 'La clave, región o permiso del modelo de Model Studio necesita revisión.');
    }
    throw new ErrorAlibaba('ALIBABA_ERROR_PROVEEDOR', 'Model Studio no pudo completar la solicitud.');
  }
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) {
    throw new ErrorAlibaba('ALIBABA_RESPUESTA_INVALIDA', 'Model Studio devolvió una respuesta inválida.');
  }
  return datos;
}

export async function completarJSONAlibaba(mensajes: MensajeAlibaba[], opciones: OpcionesAlibaba = {}): Promise<Record<string, unknown>> {
  const entorno = opciones.entorno ?? process.env;
  const datos = await solicitarAlibaba('/chat/completions', opciones, {
    model: variable(entorno, 'IA_MODELO_CHAT'), messages: mensajes,
    max_tokens: 1800, stream: false, response_format: { type: 'json_object' },
  });
  const texto = datos.choices?.[0]?.message?.content;
  if (datos.choices?.[0]?.finish_reason === 'length' || typeof texto !== 'string' || !texto.trim() || texto.length > 60_000) {
    throw new ErrorAlibaba('ALIBABA_RESPUESTA_INVALIDA', 'La respuesta del asistente no terminó en un JSON válido.');
  }
  try {
    const resultado = JSON.parse(texto);
    if (resultado && typeof resultado === 'object' && !Array.isArray(resultado)) return resultado;
  } catch { /* Se valida un solo objeto, no fragmentos o texto inventado. */ }
  throw new ErrorAlibaba('ALIBABA_RESPUESTA_INVALIDA', 'La respuesta del asistente no terminó en un JSON válido.');
}
