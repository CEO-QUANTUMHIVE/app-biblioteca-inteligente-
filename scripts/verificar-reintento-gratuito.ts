import assert from 'node:assert/strict';
import { config } from 'dotenv';
import { obtenerBase } from '../backend/base';
import { procesarEnCola } from '../backend/ejecutor';

config({path:['.env.local','.env'],quiet:true});
const id = process.argv[2];
assert.match(id || '', /^[0-9a-f-]{36}$/i);
const base = obtenerBase();
try {
  const {rows:[trabajo]} = await base.query('SELECT id,usuario_id,estado,clave_video FROM biblioteca.ingestas WHERE id=$1', [id]);
  assert.ok(trabajo?.clave_video, 'Se requiere un MP4 ya persistido.');
  if (process.argv.includes('--reintentar') && ['pendiente','fallido','recibido'].includes(trabajo.estado)) {
    await base.query(`UPDATE biblioteca.ingestas SET estado='pendiente',intentos_procesamiento=0,
      proximo_intento_en=now(),ultimo_codigo_error=null,error_publico=null
      WHERE id=$1 AND usuario_id=$2 AND estado IN ('pendiente','fallido','recibido')`, [id,trabajo.usuario_id]);
    console.log(JSON.stringify(await procesarEnCola({usuarioId:trabajo.usuario_id,ingestaId:id})));
  }
  const {rows:[evidencia]} = await base.query(`SELECT i.estado,i.ultimo_codigo_error AS codigo,
    r.datos->>'estado_analisis' AS estado_recurso,
    length(r.datos->>'transcripcion') AS transcripcion_caracteres,
    length(r.datos->>'resumen_completo') AS resumen_caracteres,
    (SELECT count(*)::int FROM biblioteca.recurso_categorias c WHERE c.usuario_id=i.usuario_id AND c.recurso_id=i.recurso_id) AS categorias
    FROM biblioteca.ingestas i JOIN biblioteca.recursos r ON r.id=i.recurso_id AND r.usuario_id=i.usuario_id WHERE i.id=$1`, [id]);
  console.log(JSON.stringify(evidencia));
  assert.equal(evidencia.estado, 'guardado');
  assert.equal(evidencia.estado_recurso, 'guardado');
  assert.ok(evidencia.resumen_caracteres > 20 && evidencia.categorias > 0);
} finally { await base.end(); }
