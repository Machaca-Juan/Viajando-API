const sharp = require('sharp');
const {T,fail} = require('./http');
const {rows} = require('./db');

const camposFoto = {
  fotoAdjunta: {...T.text(600000),format:'byte',description:'Foto en Base64 sin prefijo. Máximo 450 000 bytes.'},
  quitarFotoAdjunta: T.bool()
};

async function procesarFoto(body) {
  const adjunta = body.fotoAdjunta;
  if (!adjunta) return null;
  if (body.fotoUrl || body.quitarFotoAdjunta) fail(400,'Elige una sola opción para la foto.');
  const original = Buffer.from(adjunta,'base64');
  if (original.toString('base64') !== adjunta) fail(400,'La foto debe estar codificada en Base64.');
  try {
    const imagen = sharp(original,{limitInputPixels:4000000});
    const {format} = await imagen.metadata();
    if (!['jpeg','png','webp'].includes(format)) throw new Error();
    return await imagen.rotate().resize(1280,1280,{fit:'inside',withoutEnlargement:true})
      .flatten({background:'#ffffff'}).jpeg({quality:82}).toBuffer();
  } catch {
    fail(400,'Selecciona una foto válida en JPEG, PNG o WebP.');
  }
}

async function guardarFoto(db,id,foto,body) {
  if (foto) {
    await rows('INSERT INTO fotos_lugares(lugarId,contenido) VALUES(?,?) ON DUPLICATE KEY UPDATE contenido=?',
      [id,foto,foto],db);
  } else if (body.quitarFotoAdjunta || body.fotoUrl) {
    await rows('DELETE FROM fotos_lugares WHERE lugarId=?',[id],db);
  }
}

module.exports = {camposFoto,procesarFoto,guardarFoto};
