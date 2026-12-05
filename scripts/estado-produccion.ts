import {config} from 'dotenv';
import {Pool} from 'pg';
config({path:['.env.local','.env'],quiet:true});
const origen = 'https://biblioteca.quantumhive.com.ar';
const base = new Pool({connectionString:process.env.DATABASE_URL,max:1,connectionTimeoutMillis:10000});
try {
  const respuestas = await Promise.all(['/version.json','/api/salud'].map(async ruta => {
    const r = await fetch(origen+ruta,{signal:AbortSignal.timeout(45000),headers:{'Cache-Control':'no-cache'}});
    if (!r.ok) throw new Error(`HTTP_${r.status}`);
    return r.json();
  }));
  const {rows:[uso]} = await base.query(`SELECT count(*)::int solicitudes_24h,
    count(*) FILTER(WHERE finalizada_en IS NULL AND vence_en>now())::int activas
    FROM biblioteca.solicitudes_ia WHERE created_at>now()-interval '24 hours'`);
  const {rows:[cola]} = await base.query(`SELECT
    count(*) FILTER(WHERE estado='pendiente')::int pendientes,
    count(*) FILTER(WHERE estado='analizando' AND arrendamiento_vence_en<=now())::int leases_vencidos,
    count(*) FILTER(WHERE estado='fallido' AND updated_at>now()-interval '24 hours')::int fallos_24h
    FROM biblioteca.ingestas`);
  console.log(JSON.stringify({fecha:new Date().toISOString(),version:respuestas[0],salud:respuestas[1],
    cuota:{...uso,limite_global_24h:45,vence_configurada:process.env.ALIBABA_CUOTA_VENCE_EN || null,
      solo_gratuita_configurada:process.env.ALIBABA_SOLO_CUOTA_GRATUITA_CONFIRMADO==='true',saldo_proveedor:'no_consultado'},cola},null,2));
} finally {await base.end();}
