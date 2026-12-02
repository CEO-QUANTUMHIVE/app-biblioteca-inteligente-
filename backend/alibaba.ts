/** Adaptador de texto para Alibaba Cloud Model Studio. No conserva secretos ni prompts. */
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
  content: string;
}

export interface SolicitudChatAlibaba {
  model: string;
  messages: MensajeAlibaba[];
  max_tokens?: number;
  stream?: false;
  enable_thinking?: boolean;
  response_format?: { type: 'json_object' };
}

type OpcionesAlibaba = { entorno?: NodeJS.ProcessEnv; solicitar?: typeof fetch };

function validarSolicitud(cuerpo: unknown): asserts cuerpo is SolicitudChatAlibaba {
  if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) {
    throw new ErrorAlibaba('ALIBABA_SOLICITUD_INVALIDA', 'La solicitud del asistente no es válida.', 422);
  }
  const solicitud = cuerpo as SolicitudChatAlibaba;
  if (typeof solicitud.model !== 'string' || !/^[a-zA-Z0-9._:-]{1,160}$/.test(solicitud.model) ||
      !Array.isArray(solicitud.messages) || !solicitud.messages.length || solicitud.messages.length > 24 ||
      solicitud.messages.some((mensaje) => !mensaje || !['system', 'user', 'assistant'].includes(mensaje.role) || typeof mensaje.content !== 'string') ||
      solicitud.messages.reduce((total, mensaje) => total + mensaje.content.length, 0) > 100_000 ||
      (solicitud.max_tokens !== undefined && (!Number.isSafeInteger(solicitud.max_tokens) || solicitud.max_tokens < 1 || solicitud.max_tokens > 4000)) ||
      (solicitud.stream !== undefined && solicitud.stream !== false)) {
    throw new ErrorAlibaba('ALIBABA_SOLICITUD_INVALIDA', 'El asistente admite mensajes de texto acotados y respuesta sin streaming.', 422);
  }
}

/** GET del catálogo no exige habilitar inferencias; POST siempre exige el resguardo de presupuesto. */
export async function solicitarAlibaba(ruta: '/models' | '/chat/completions', opciones: OpcionesAlibaba = {}, cuerpo?: unknown): Promise<any> {
  const entorno = opciones.entorno ?? process.env;
  const configuracion = obtenerConfiguracionAlibaba(entorno);
  let cuerpoAcotado = cuerpo;
  if (ruta === '/chat/completions') {
    validarSolicitud(cuerpo);
    exigirCuotaGratuitaAlibaba(cuerpo.model, entorno);
    cuerpoAcotado = { ...cuerpo, max_tokens: cuerpo.max_tokens ?? 1800, stream: false };
  } else if (ruta !== '/models' || cuerpo !== undefined) {
    throw new ErrorAlibaba('ALIBABA_RUTA_INVALIDA', 'La operación de Model Studio no está permitida.', 422);
  }
  let respuesta: Response;
  try {
    respuesta = await (opciones.solicitar ?? fetch)(`${configuracion.base}${ruta}`, {
      method: cuerpo === undefined ? 'GET' : 'POST',
      headers: { Authorization: `Bearer ${configuracion.token}`, 'Content-Type': 'application/json' },
      body: cuerpoAcotado === undefined ? undefined : JSON.stringify(cuerpoAcotado),
      redirect: 'error',
      signal: AbortSignal.timeout(cuerpo === undefined ? 15_000 : 120_000),
    });
  } catch {
    throw new ErrorAlibaba('ALIBABA_NO_RESPONDE', 'Model Studio no respondió. Probá nuevamente más tarde.');
  }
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
    max_tokens: 1800, stream: false, response_format: { type: 'json_object' }, enable_thinking: false,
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
