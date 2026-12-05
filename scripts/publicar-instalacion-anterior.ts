import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import path from 'node:path';

// Reutiliza exactamente el artefacto verificado y conserva el origen WebAPK.
const ruta='.cloudflare/output/v0/workers/default/worker.config.json';
const original=readFileSync(ruta,'utf8');
const configuracion=JSON.parse(original);
if(configuracion.name!=='biblioteca-inteligente')throw Error('La salida no corresponde a la app canónica.');
const cli=JSON.parse(readFileSync('node_modules/cf/package.json','utf8'));
const ejecutable=path.resolve('node_modules/cf',typeof cli.bin==='string'?cli.bin:cli.bin.cf);
writeFileSync(`.data/respaldo-worker-config-${Date.now()}.json`,original,{flag:'wx'});
try{
  writeFileSync(ruta,JSON.stringify({...configuracion,name:'app-biblioteca-inteligente',triggers:[]}));
  execFileSync(process.execPath,[ejecutable,'deploy','--prebuilt','--mode','production'],{stdio:'inherit'});
}finally{
  writeFileSync(ruta,original);
}
