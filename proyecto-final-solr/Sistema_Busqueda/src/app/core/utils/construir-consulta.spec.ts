import { construirConsulta } from './construir-consulta';

const vacia = { todas: '', alguna: '', ninguna: '', frase: '' };

describe('construirConsulta', () => {
  it('une con AND las palabras obligatorias', () => {
    expect(construirConsulta({ ...vacia, todas: 'promesas async' })).toBe('promesas AND async');
  });

  it('agrupa las alternativas con OR', () => {
    expect(construirConsulta({ ...vacia, todas: 'css', alguna: 'flexbox grid' })).toBe(
      'css AND (flexbox OR grid)',
    );
  });

  it('agrega frases exactas y exclusiones con NOT', () => {
    expect(
      construirConsulta({ ...vacia, frase: 'modelo de caja', ninguna: 'margin padding' }),
    ).toBe('"modelo de caja" NOT margin NOT padding');
  });

  it('no genera consulta si solo hay exclusiones', () => {
    expect(construirConsulta({ ...vacia, ninguna: 'formulario' })).toBe('');
  });
});
