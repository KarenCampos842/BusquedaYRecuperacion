export interface PartesConsulta {
  todas: string;
  alguna: string;
  ninguna: string;
  frase: string;
}

const OPERADORES = new Set(['AND', 'OR', 'NOT']);

function separarPalabras(texto: string): string[] {
  return texto
    .split(/\s+/)
    .map((palabra) => palabra.replace(/["()]/g, '').replace(/^-+/, ''))
    .filter((palabra) => palabra && !OPERADORES.has(palabra));
}

/**
 * Convierte los campos de la búsqueda avanzada en una consulta booleana
 * con operadores en mayúsculas. Devuelve una cadena vacía si no hay términos a incluir.
 */
export function construirConsulta({ todas, alguna, ninguna, frase }: PartesConsulta): string {
  const incluidas = separarPalabras(todas);

  const fraseLimpia = frase.replace(/"/g, '').trim();
  if (fraseLimpia) {
    incluidas.push(`"${fraseLimpia}"`);
  }

  const alternativas = separarPalabras(alguna);
  if (alternativas.length === 1) {
    incluidas.push(alternativas[0]);
  } else if (alternativas.length > 1) {
    incluidas.push(`(${alternativas.join(' OR ')})`);
  }

  if (!incluidas.length) {
    return '';
  }

  const excluidas = separarPalabras(ninguna).map((palabra) => `NOT ${palabra}`);
  return [incluidas.join(' AND '), ...excluidas].join(' ');
}
