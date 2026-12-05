import test from 'node:test';
import assert from 'node:assert/strict';
import { comprimirVideoParaOmni, LIMITE_VIDEO_COMPRIMIDO } from './preparacion-video';

function mp4(tamano = 8_000_000) { const bytes = Buffer.alloc(tamano); bytes.write('ftyp',4); return bytes; }
const inspeccion = (audio = true, duracion = 120) => Buffer.from(JSON.stringify({format:{duration:String(duracion)},streams:[{codec_type:'video'},...(audio ? [{codec_type:'audio'}] : [])]}));

test('compresión conserva original y audio, sin shell, archivos ni corte de duración', async () => {
  const original = mp4(); let llamadas = 0; const copia = Buffer.from(original);
  const resultado = await comprimirVideoParaOmni(original, {ffmpeg:'ffmpeg',ffprobe:'ffprobe',ejecutar:async (binario,args,entrada,maximo) => {
    llamadas++;
    if (binario === 'ffprobe') return inspeccion();
    assert.equal(entrada, original); assert.equal(maximo,LIMITE_VIDEO_COMPRIMIDO);
    assert.ok(args.includes('libx264') && args.includes('aac'));
    assert.ok(args.includes('pipe:0') && args.includes('pipe:1'));
    assert.ok(!args.includes('-t') && !args.includes('-fs'));
    return mp4(1000);
  }});
  assert.equal(llamadas,3); assert.equal(resultado.byteLength,1000); assert.deepEqual(original,copia);
});

test('se rechaza compresión que pierda audio o corte el video', async () => {
  let inspecciones = 0;
  await assert.rejects(comprimirVideoParaOmni(mp4(),{ffmpeg:'ffmpeg',ffprobe:'ffprobe',ejecutar:async (binario) => {
    if (binario === 'ffmpeg') return mp4(1000);
    return ++inspecciones === 1 ? inspeccion() : inspeccion(false,100);
  }}),{codigo:'VIDEO_COMPRESION_INCOMPLETA'});
});

test('sin binarios o con duración excesiva no se intenta transcodificar', async () => {
  await assert.rejects(comprimirVideoParaOmni(mp4(),{ffmpeg:'',ffprobe:''}),{codigo:'VIDEO_COMPRESION_NO_CONFIGURADA'});
  let compresiones = 0;
  await assert.rejects(comprimirVideoParaOmni(mp4(),{ffmpeg:'ffmpeg',ffprobe:'ffprobe',ejecutar:async (binario) => {
    if (binario === 'ffmpeg') compresiones++;
    return inspeccion(true,181);
  }}),{codigo:'VIDEO_DURACION_INVALIDA'});
  assert.equal(compresiones,0);
});
