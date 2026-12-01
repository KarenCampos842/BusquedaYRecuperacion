export type OperadorTermino = 'obligatorio' | 'opcional' | 'excluido';

export interface TerminoConsulta {
  termino: string;
  operador: OperadorTermino;
}

export const OPERADORES_BOOLEANOS = new Set(['AND', 'OR', 'NOT']);

export function analizarConsulta(consulta: string): TerminoConsulta[] {
  const piezas = consulta.match(/-?"[^"]+"|\S+/g) ?? [];
  const terminos: TerminoConsulta[] = [];
  let operadorPendiente: string | null = null;

  for (const pieza of piezas) {
    if (OPERADORES_BOOLEANOS.has(pieza)) {
      operadorPendiente = pieza;
      continue;
    }

    const termino = pieza.replace(/^-/, '').replace(/["()]/g, '').trim();
    if (!termino) {
      continue;
    }

    const excluido = pieza.startsWith('-') || operadorPendiente === 'NOT';
    const anterior = terminos.at(-1);

    if (excluido) {
      terminos.push({ termino, operador: 'excluido' });
    } else if (operadorPendiente === 'OR') {
      if (anterior && anterior.operador !== 'excluido') {
        anterior.operador = 'opcional';
      }
      terminos.push({ termino, operador: 'opcional' });
    } else {
      terminos.push({ termino, operador: 'obligatorio' });
    }

    operadorPendiente = null;
  }

  return terminos;
}
