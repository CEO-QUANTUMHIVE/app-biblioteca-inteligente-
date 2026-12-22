import { defineConfig } from "@neon/config/v1";

const proveedor = process.env.IA_PROVEEDOR_REMOTO || process.env.IA_PROVEEDOR || "neon";
// Mismo patrón que ALIBABA_API_KEY: requerida sólo con el proveedor azure, omitida si falta en otro caso.
const variableAzure = (nombre: string, requerida = false) => proveedor === "azure" && requerida
  ? { value: process.env[nombre], required: true as const }
  : { value: process.env[nombre], required: false as const, onUndefined: "skip" as const };

export default defineConfig({
  // Declare your Neon services here
  preview: {
    realtime: true,
  },
  auth: true,
  aiGateway: true,
  functions: {
    hello: { name: "Hello World", source: "./hello.ts" },
    biblioteca: {
      name: "API Biblioteca Inteligente",
      source: "./backend/api.ts",
      env: {
        URL_APLICACION: "https://biblioteca.quantumhive.com.ar",
        ORIGENES_PERMITIDOS: "https://biblioteca.quantumhive.com.ar,https://app-biblioteca-inteligente.sergiopalomba05.workers.dev,http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173",
        BIBLIOTECA_BUCKET: "uploads",
        ANDROID_CERTIFICADOS_SHA256: { value: process.env.ANDROID_CERTIFICADOS_SHA256, required: false, onUndefined: "skip" },
        NEON_REALTIME_URL: { value: process.env.NEON_REALTIME_URL, required: true },
        NEON_REALTIME_SECRET: { value: process.env.NEON_REALTIME_SECRET, required: true },
        IA_PROVEEDOR: { value: proveedor, required: true },
        IA_MODELO_CHAT: { value: process.env.IA_MODELO_CHAT_REMOTO || process.env.IA_MODELO_CHAT, required: false, onUndefined: "skip" },
        IA_MODELO_VIDEO: { value: process.env.IA_MODELO_VIDEO, required: false, onUndefined: "skip" },
        // Localhost de esta PC no es alcanzable desde Neon. Nunca copiarlo aquí.
        FREELLMAPI_BASE_URL: { value: process.env.FREELLMAPI_URL_REMOTA, required: proveedor === "freellmapi" },
        FREELLMAPI_API_KEY: { value: process.env.FREELLMAPI_API_KEY, required: proveedor === "freellmapi" },
        OPENROUTER_API_KEY: { value: process.env.OPENROUTER_API_KEY, required: false, onUndefined: "skip" },
        ALIBABA_API_KEY: proveedor === "alibaba"
          ? { value: process.env.ALIBABA_API_KEY, required: true }
          : { value: process.env.ALIBABA_API_KEY, required: false, onUndefined: "skip" },
        ALIBABA_BASE_URL: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
        ALIBABA_SOLO_CUOTA_GRATUITA_CONFIRMADO: { value: process.env.ALIBABA_SOLO_CUOTA_GRATUITA_CONFIRMADO || "false", required: true },
        ALIBABA_MODELOS_CUOTA_GRATUITA: { value: process.env.ALIBABA_MODELOS_CUOTA_GRATUITA, required: false, onUndefined: "skip" },
        ALIBABA_CUOTA_VENCE_EN: { value: process.env.ALIBABA_CUOTA_VENCE_EN, required: proveedor === "alibaba" },
        // Azure OpenAI: claves sólo del servidor. Requeridas únicamente si el proveedor es azure.
        AZURE_OPENAI_ENDPOINT: variableAzure("AZURE_OPENAI_ENDPOINT", true),
        AZURE_OPENAI_API_KEY: variableAzure("AZURE_OPENAI_API_KEY", true),
        AZURE_OPENAI_API_VERSION: variableAzure("AZURE_OPENAI_API_VERSION", true),
        AZURE_OPENAI_API_VERSION_AUDIO: variableAzure("AZURE_OPENAI_API_VERSION_AUDIO"),
        AZURE_OPENAI_DESPLIEGUE_VIDEO: variableAzure("AZURE_OPENAI_DESPLIEGUE_VIDEO", true),
        AZURE_OPENAI_DESPLIEGUE_CHAT: variableAzure("AZURE_OPENAI_DESPLIEGUE_CHAT"),
        AZURE_OPENAI_DESPLIEGUE_AUDIO: variableAzure("AZURE_OPENAI_DESPLIEGUE_AUDIO"),
        AZURE_OPENAI_PARAMETRO_TOKENS: variableAzure("AZURE_OPENAI_PARAMETRO_TOKENS"),
        AZURE_OPENAI_TOKENS_MAXIMOS: variableAzure("AZURE_OPENAI_TOKENS_MAXIMOS"),
        AZURE_OPENAI_ESFUERZO_RAZONAMIENTO: variableAzure("AZURE_OPENAI_ESFUERZO_RAZONAMIENTO"),
        AZURE_OPENAI_CONSUMO_AUTORIZADO: { value: process.env.AZURE_OPENAI_CONSUMO_AUTORIZADO || "false", required: true },
        AZURE_VIDEO_CUADROS: variableAzure("AZURE_VIDEO_CUADROS"),
        AZURE_VIDEO_DETALLE: variableAzure("AZURE_VIDEO_DETALLE"),
        // Neon Functions no trae FFmpeg (ver docs/VIDEO-GRANDE.md): sin cuadros, sólo audio y únicamente si se autoriza.
        AZURE_VIDEO_PERMITIR_SOLO_AUDIO: { value: process.env.AZURE_VIDEO_PERMITIR_SOLO_AUDIO || "false", required: true },
        PROCESAMIENTO_AUTOMATICO: { value: process.env.PROCESAMIENTO_AUTOMATICO || "false", required: true },
      },
    },
  },
  buckets: {
    // "private" is the default; use "public_read" for anonymous reads
    uploads: { access: "private" },
  },
  triggers: {
    "procesar-ingestas": {
      type: "schedule", function: "biblioteca", functionPath: "/interno/procesar",
      cron: "*/15 * * * *", enabled: true,
    },
  },
  // Branch policy: per-branch tuning
  branch: (branch) => {
    if (branch.isDefault) {
      // Default branch: no overrides, uses project defaults
      return {};
    }
    if (!branch.exists) {
      // New non-default branches: auto-expire
      // Run `neon checkout <name>` to create a new branch with these settings
      return { ttl: "7d" };
    }
    // Existing branch: no changes
    return {};
  },
});
