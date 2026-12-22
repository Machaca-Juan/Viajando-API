const URL_RUTAS = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const MUELLE_PUNO = 'Puerto de Puno, Puno, Perú';
const MAXIMO_TRAMOS = 10;
let consumo = { dia: '', consultas: 0 };

function reservarConsultas(cantidad) {
  const configurado = Number(process.env.GOOGLE_ROUTES_MAX_DIA);
  const maximo = Number.isSafeInteger(configurado) && configurado > 0 ? configurado : 100;
  const dia = new Date().toISOString().slice(0, 10);
  if (consumo.dia !== dia) consumo = { dia, consultas: 0 };
  if (consumo.consultas + cantidad > maximo) {
    throw Object.assign(new Error('Se alcanzó el cupo diario de trazados.'), { status: 429 });
  }
  consumo.consultas += cantidad;
}

function waypoint(punto) {
  if (punto.muellePuno) return { address: MUELLE_PUNO };
  return { location: { latLng: { latitude: punto.latitud, longitude: punto.longitud } } };
}

// Descarta ajustes grandes a la red vial, por ejemplo al mover una parada insular a otra orilla.
function coincideConParada([longitud, latitud], parada) {
  if (parada.muellePuno) return true;
  const escala = Math.cos(parada.latitud * Math.PI / 180);
  const diferenciaLongitud = (longitud - parada.longitud + 540) % 360 - 180;
  return Math.hypot(latitud - parada.latitud, diferenciaLongitud * escala) < 0.008;
}

async function calcularTramo(tramo, clave, consultar) {
  const { origen, destino } = tramo;
  try {
    const respuesta = await consultar(URL_RUTAS, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(6500),
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': clave,
        'X-Goog-FieldMask': 'routes.polyline.geoJsonLinestring',
      },
      body: JSON.stringify({
        origin: waypoint(origen),
        destination: waypoint(destino),
        travelMode: 'DRIVE',
        polylineQuality: 'HIGH_QUALITY',
        polylineEncoding: 'GEO_JSON_LINESTRING',
      }),
    });
    if (respuesta.status === 404) return { puntos: [] };
    if (!respuesta.ok) return { puntos: [], noDisponible: true };
    const datos = await respuesta.json();
    const linea = datos.routes?.[0]?.polyline?.geoJsonLinestring;
    const puntos = linea?.coordinates;
    if (linea?.type !== 'LineString' || !Array.isArray(puntos) || puntos.length < 2 ||
        !puntos.every(punto => Array.isArray(punto) && punto.length >= 2 &&
          Number.isFinite(punto[0]) && Math.abs(punto[0]) <= 180 &&
          Number.isFinite(punto[1]) && Math.abs(punto[1]) <= 85)) return { puntos: [] };
    if (!coincideConParada(puntos[0], origen) || !coincideConParada(puntos.at(-1), destino)) return { puntos: [] };
    return { puntos: puntos.map(([longitud, latitud]) => [latitud, longitud]) };
  } catch {
    return { puntos: [], noDisponible: true };
  }
}

async function calcularRecorrido(tramos, clave = process.env.GOOGLE_ROUTES_API_KEY, consultar = fetch) {
  if (!clave?.trim()) {
    throw Object.assign(new Error('El trazado en la app aún no está disponible.'), { status: 503 });
  }
  const distintos = new Map(tramos.map(tramo => [JSON.stringify(tramo), tramo]));
  reservarConsultas(distintos.size);
  const resultados = new Map(await Promise.all(
    [...distintos].map(async ([id, tramo]) => [id, await calcularTramo(tramo, clave, consultar)])
  ));
  return tramos.map(tramo => resultados.get(JSON.stringify(tramo)));
}

module.exports = { calcularRecorrido, MAXIMO_TRAMOS };
