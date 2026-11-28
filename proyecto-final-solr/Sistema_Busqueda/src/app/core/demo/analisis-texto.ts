const PALABRAS_VACIAS = new Set([
  'a', 'al', 'ante', 'como', 'con', 'contra', 'cual', 'cuando', 'de', 'del', 'desde', 'donde',
  'durante', 'e', 'el', 'en', 'entre', 'es', 'esa', 'ese', 'esta', 'estas', 'este', 'esto',
  'estos', 'fue', 'ha', 'han', 'hasta', 'hay', 'la', 'las', 'le', 'les', 'lo', 'los', 'mas',
  'muy', 'ni', 'no', 'o', 'para', 'pero', 'por', 'que', 'se', 'segun', 'ser', 'si', 'sin',
  'sobre', 'son', 'su', 'sus', 'tambien', 'u', 'un', 'una', 'unas', 'uno', 'unos', 'y', 'ya',
]);

const SUFIJOS = [
  'amientos', 'imientos', 'aciones', 'uciones', 'amiento', 'imiento', 'idades', 'mente',
  'acion', 'ucion', 'ables', 'ibles', 'idad', 'able', 'ible', 'ando', 'iendo', 'ados',
  'idos', 'adas', 'idas', 'ado', 'ido', 'ada', 'ida', 'es', 'as', 'os', 'ar', 'er', 'ir',
  'a', 'o', 'e', 's',
];

const LONGITUD_MINIMA_RAIZ = 4;

export function normalizar(texto: string): string {
  return texto.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export function tokenizar(texto: string): string[] {
  return normalizar(texto).match(/[a-z0-9]+/g) ?? [];
}

export function esPalabraVacia(token: string): boolean {
  return PALABRAS_VACIAS.has(token);
}

export function obtenerRaiz(palabra: string): string {
  const termino = normalizar(palabra);
  const sufijo = SUFIJOS.find(
    (opcion) => termino.endsWith(opcion) && termino.length - opcion.length >= LONGITUD_MINIMA_RAIZ,
  );
  return sufijo ? termino.slice(0, -sufijo.length) : termino;
}

export function obtenerRaices(texto: string): string[] {
  return tokenizar(texto)
    .filter((token) => !esPalabraVacia(token))
    .map(obtenerRaiz);
}

export function distanciaEdicion(origen: string, destino: string): number {
  let anterior = Array.from({ length: destino.length + 1 }, (_, indice) => indice);
  for (let i = 1; i <= origen.length; i++) {
    const actual = [i];
    for (let j = 1; j <= destino.length; j++) {
      const costo = origen[i - 1] === destino[j - 1] ? 0 : 1;
      actual[j] = Math.min(actual[j - 1] + 1, anterior[j] + 1, anterior[j - 1] + costo);
    }
    anterior = actual;
  }
  return anterior[destino.length];
}
