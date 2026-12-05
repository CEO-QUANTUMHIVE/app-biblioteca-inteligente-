import { strict as comprobar } from 'node:assert';
import { test } from 'node:test';
import {
  ErrorAdquisicion,
  esDireccionPublica,
  extraerVideoPublicoInstagram,
  extraerPublicacionInstagram,
  normalizarReelInstagram,
  validarArchivoMP4,
  validarDestinoAdquisicion,
} from './adquisicion';

const codigo = 'DgfdzfPB-wK';
const direccionVideo = 'https://instagram.faep39-1.fna.fbcdn.net/video.mp4?firma=prueba';

function paginaDeInsercion(datos: unknown) {
  return `<html><script nonce="prueba">requireLazy([],function(){var s={};s.handle(${JSON.stringify({
    require: [['Componente', [], [{ contextJSON: JSON.stringify({ gql_data: { shortcode_media: datos } }) }]]],
  })});});</script></html>`;
}

test('adquisición normaliza publicaciones de Instagram y elimina seguimiento sin aceptar destinos arbitrarios', () => {
  comprobar.deepEqual(normalizarReelInstagram(`https://www.instagram.com/reel/${codigo}/?igsh=seguimiento#fragmento`), {
    url: `https://www.instagram.com/reel/${codigo}/`, externalId: codigo,
  });
  comprobar.equal(normalizarReelInstagram(`https://instagr.am/p/${codigo}/`).externalId, codigo);
  for (const url of [
    `http://www.instagram.com/reel/${codigo}/`,
    `https://www.instagram.com.ejemplo.com/reel/${codigo}/`,
    `https://instagram.com@127.0.0.1/reel/${codigo}/`,
    `https://usuario:clave@instagram.com/reel/${codigo}/`,
    `https://instagram.com:8443/reel/${codigo}/`,
    `https://127.0.0.1/reel/${codigo}/`,
    'https://instagram.com/accounts/login/',
    `https://instagram.com/reel/${codigo}%2fembed/`,
  ]) comprobar.throws(() => normalizarReelInstagram(url), ErrorAdquisicion);
});

test('adquisición valida dominios CDN y cada destino de redirección sin admitir sufijos engañosos', () => {
  comprobar.equal(validarDestinoAdquisicion(direccionVideo, 'video').hostname, 'instagram.faep39-1.fna.fbcdn.net');
  comprobar.equal(validarDestinoAdquisicion('https://scontent.cdninstagram.com/v.mp4', 'video').protocol, 'https:');
  for (const url of [
    'https://fbcdn.net.ejemplo.com/v.mp4',
    'https://cdninstagram.com.ejemplo.com/v.mp4',
    'https://malfbcdn.net/v.mp4',
    'https://127.0.0.1/video.mp4',
    'https://169.254.169.254/latest/meta-data/',
    'https://[::1]/video.mp4',
    'http://scontent.cdninstagram.com/video.mp4',
    'https://scontent.cdninstagram.com:444/video.mp4',
    'https://usuario:clave@scontent.cdninstagram.com/video.mp4',
  ]) comprobar.throws(() => validarDestinoAdquisicion(url, 'video'), ErrorAdquisicion);
  comprobar.throws(() => validarDestinoAdquisicion('https://www.instagram.com/accounts/login/', 'pagina'),
    (error: ErrorAdquisicion) => error.codigo === 'INSTAGRAM_REQUIERE_ACCESO');
});

test('adquisición rechaza DNS privado, reservado y direcciones IPv6 de transición', () => {
  for (const direccion of [
    '0.0.0.0', '10.0.0.1', '100.64.0.1', '100.127.255.254', '127.0.0.1',
    '169.254.169.254', '172.16.0.1', '172.31.255.254', '192.168.1.1', '192.0.0.1',
    '192.0.2.1', '198.18.0.1', '198.19.255.254', '198.51.100.1', '203.0.113.1',
    '224.0.0.1', '255.255.255.255', '::', '::1', '::ffff:127.0.0.1', 'fc00::1', 'fd12::1',
    'fe80::1', 'ff02::1', '2001::1', '2001:0000::1', '2001:db8::1', '2001:0db8::1',
    '2001:20::1', '2002:7f00:1::', '3fff::1', 'no-es-ip',
  ]) comprobar.equal(esDireccionPublica(direccion), false, direccion);
  for (const direccion of ['1.1.1.1', '8.8.8.8', '157.240.0.1', '2606:4700:4700::1111', '2a03:2880:f003:c07:face:b00c:0:2']) {
    comprobar.equal(esDireccionPublica(direccion), true, direccion);
  }
});

test('adquisición extrae exclusivamente el video del shortcode pedido desde JSON anidado de la inserción', () => {
  const pagina = paginaDeInsercion({ shortcode: codigo, is_video: true, video_url: direccionVideo, edge_media_to_caption: { edges: [] } });
  comprobar.equal(extraerVideoPublicoInstagram(pagina, codigo), direccionVideo);
  comprobar.equal(extraerVideoPublicoInstagram(pagina, 'OtroCodigo'), null);
  comprobar.equal(extraerVideoPublicoInstagram(paginaDeInsercion({ shortcode: codigo, is_video: false, video_url: direccionVideo }), codigo), null);
});

test('adquisición acepta JSON público y scripts adicionales sin ejecutar JavaScript ni extraer imágenes', () => {
  const datos = { shortcode: codigo, is_video: true, video_url: direccionVideo };
  const pagina = `<script>globalThis.efectoNoPermitido=true</script><script type="application/json">${JSON.stringify(datos)}</script>`;
  comprobar.equal(extraerVideoPublicoInstagram(pagina, codigo), direccionVideo);
  comprobar.equal((globalThis as Record<string, unknown>).efectoNoPermitido, undefined);
  comprobar.equal(extraerVideoPublicoInstagram(paginaDeInsercion({ shortcode: codigo, display_url: direccionVideo }), codigo), null);
  comprobar.equal(extraerVideoPublicoInstagram('<html>Iniciá sesión</html>', codigo), null);
});

test('metadatos originales se extraen del shortcode correcto aun sin video y sin inventar título', () => {
  const pagina = paginaDeInsercion({shortcode:codigo, title:'Título real', edge_media_to_caption:{edges:[{node:{text:'Descripción original'}}]}});
  comprobar.deepEqual(extraerPublicacionInstagram(pagina,codigo),{video:null,titulo_original:'Título real',descripcion_original:'Descripción original'});
  comprobar.equal(extraerPublicacionInstagram(pagina,'OtroCodigo'),null);
  comprobar.deepEqual(extraerPublicacionInstagram(paginaDeInsercion({shortcode:codigo,caption:{text:'Sólo descripción'}}),codigo),{video:null,descripcion_original:'Sólo descripción'});
});

test('adquisición limita documentos y profundidad del JSON remoto', () => {
  comprobar.throws(() => extraerVideoPublicoInstagram('x'.repeat(2 * 1024 * 1024 + 1), codigo),
    (error: ErrorAdquisicion) => error.codigo === 'PAGINA_DEMASIADO_GRANDE');
  let datos: unknown = { shortcode: codigo, video_url: direccionVideo };
  for (let indice = 0; indice < 30; indice += 1) datos = { siguiente: datos };
  comprobar.equal(extraerVideoPublicoInstagram(`<script type="application/json">${JSON.stringify(datos)}</script>`, codigo), null);
});

test('adquisición exige MIME y cabecera MP4 y aplica el límite real de 25 MiB', () => {
  // Es una cabecera sintética para la validación unitaria, no evidencia audiovisual.
  const cabecera = new Uint8Array(24);
  cabecera.set(new TextEncoder().encode('ftyp'), 4);
  comprobar.doesNotThrow(() => validarArchivoMP4(cabecera, 'video/mp4'));
  comprobar.doesNotThrow(() => validarArchivoMP4(cabecera, 'application/octet-stream'));
  comprobar.throws(() => validarArchivoMP4(cabecera, 'text/html'), ErrorAdquisicion);
  comprobar.throws(() => validarArchivoMP4(new TextEncoder().encode('<html>no es un video completo</html>'), 'video/mp4'), ErrorAdquisicion);
  comprobar.throws(() => validarArchivoMP4(new Uint8Array(25 * 1024 * 1024 + 1), 'video/mp4'),
    (error: ErrorAdquisicion) => error.codigo === 'ARCHIVO_DEMASIADO_GRANDE');
});

test('adquisición diferencia rechazos permanentes, fallos transitorios y límite temporal', () => {
  const invalida = new ErrorAdquisicion('URL_NO_PERMITIDA', 'Enlace no permitido.');
  comprobar.equal(invalida.estado, 422);
  comprobar.equal(invalida.reintentable, false);
  const red = new ErrorAdquisicion('ADQUISICION_RED', 'Red no disponible.', true);
  comprobar.equal(red.estado, 503);
  comprobar.equal(red.reintentable, true);
  const limite = new ErrorAdquisicion('INSTAGRAM_LIMITADO', 'Límite temporal.', true, 429, 60);
  comprobar.equal(limite.estado, 429);
  comprobar.equal(limite.reintentarEnSegundos, 60);
});
