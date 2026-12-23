/**
 * Métricas agregadas que la app puede compartir con QuantumCore.
 *
 * Sólo conteos por estado: ningún ID, enlace, título, usuario ni contenido
 * de reels sale de acá. El resultado lo publica el CEO del departamento
 * `biblioteca-inteligente` como hito; la app no escribe en QuantumCore.
 */

export const CONSULTA_INGESTAS_POR_ESTADO = `
SELECT estado,
       count(*)::int AS total,
       count(*) FILTER (WHERE updated_at >= now() - interval '7 days')::int AS ultimos_7_dias
FROM biblioteca.ingestas
GROUP BY estado
ORDER BY estado`;

export const CONSULTA_RECURSOS = 'SELECT count(*)::int AS total FROM biblioteca.recursos';

export interface FilaIngestas {
  estado: string;
  total: number;
  ultimos_7_dias: number;
}

export interface MetricasFederacion {
  componente: 'app-pwa';
  departamento: 'biblioteca-inteligente';
  commit: string;
  generado_en: string;
  recursos_total: number;
  ingestas: Record<string, { total: number; ultimos_7_dias: number }>;
}

const ESTADO_SEGURO = /^[a-z_]{1,40}$/;
const COMMIT = /^[0-9a-f]{40}$/;

function entero(valor: unknown): number {
  const numero = Number(valor);
  return Number.isInteger(numero) && numero >= 0 ? numero : 0;
}

/** Arma el bloque de métricas. Un estado con forma rara se suma a `otro`. */
export function armarMetricas(
  filas: FilaIngestas[],
  recursosTotal: number,
  commit: string,
  generadoEn: Date,
): MetricasFederacion {
  if (!COMMIT.test(commit)) throw new Error('El commit tiene que ser un SHA completo.');
  const ingestas: MetricasFederacion['ingestas'] = {};
  for (const fila of filas) {
    const estado = ESTADO_SEGURO.test(fila.estado) ? fila.estado : 'otro';
    const actual = ingestas[estado] ?? { total: 0, ultimos_7_dias: 0 };
    actual.total += entero(fila.total);
    actual.ultimos_7_dias += entero(fila.ultimos_7_dias);
    ingestas[estado] = actual;
  }
  return {
    componente: 'app-pwa',
    departamento: 'biblioteca-inteligente',
    commit,
    generado_en: generadoEn.toISOString(),
    recursos_total: entero(recursosTotal),
    ingestas,
  };
}

/** Texto del resumen que el CEO promueve como hito del componente. */
export function redactarHito(metricas: MetricasFederacion): { titulo: string; contenido: string } {
  const lineas = Object.entries(metricas.ingestas)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([estado, valor]) => `- ${estado}: ${valor.total} (últimos 7 días: ${valor.ultimos_7_dias})`);
  return {
    titulo: `Métricas de la app PWA al ${metricas.generado_en.slice(0, 10)}`,
    contenido: [
      `Componente app-pwa, commit ${metricas.commit}.`,
      `Recursos guardados: ${metricas.recursos_total}.`,
      'Ingestas por estado:',
      ...(lineas.length ? lineas : ['- sin ingestas']),
      'Sólo conteos agregados; no incluye datos de usuarios.',
    ].join('\n'),
  };
}
