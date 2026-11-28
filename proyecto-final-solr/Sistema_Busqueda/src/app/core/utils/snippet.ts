export interface SegmentoSnippet {
  texto: string;
  resaltado: boolean;
}

const PATRON_RESALTADO = /<em>([\s\S]*?)<\/em>/gi;

const ENTIDADES: Record<string, string> = {
  '&lt;': '<',
  '&gt;': '>',
  '&amp;': '&',
  '&quot;': '"',
  '&#39;': "'",
  '&#x27;': "'",
  '&nbsp;': ' ',
};

function decodificarEntidades(texto: string): string {
  return texto.replace(/&(lt|gt|amp|quot|nbsp|#39|#x27);/g, (entidad) => ENTIDADES[entidad] ?? entidad);
}

/**
 * Separa el snippet en segmentos de texto plano y resaltado a partir de las marcas <em>.
 * Cualquier otra etiqueta se conserva como texto y nunca se interpreta como HTML.
 */
export function parsearSnippet(snippet: string): SegmentoSnippet[] {
  const segmentos: SegmentoSnippet[] = [];
  let posicion = 0;

  for (const coincidencia of snippet.matchAll(PATRON_RESALTADO)) {
    if (coincidencia.index > posicion) {
      segmentos.push({ texto: snippet.slice(posicion, coincidencia.index), resaltado: false });
    }
    segmentos.push({ texto: coincidencia[1], resaltado: true });
    posicion = coincidencia.index + coincidencia[0].length;
  }
  if (posicion < snippet.length) {
    segmentos.push({ texto: snippet.slice(posicion), resaltado: false });
  }

  return segmentos
    .map((segmento) => ({ ...segmento, texto: decodificarEntidades(segmento.texto) }))
    .filter((segmento) => segmento.texto.length > 0);
}
