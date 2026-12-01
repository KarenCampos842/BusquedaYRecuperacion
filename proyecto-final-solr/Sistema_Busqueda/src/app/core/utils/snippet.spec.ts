import { parsearSnippet } from './snippet';

describe('parsearSnippet', () => {
  it('devuelve una lista vacía para un snippet vacío', () => {
    expect(parsearSnippet('')).toEqual([]);
  });

  it('separa el texto normal de los términos resaltados', () => {
    expect(parsearSnippet('una <em>promesa</em> es un objeto')).toEqual([
      { texto: 'una ', resaltado: false },
      { texto: 'promesa', resaltado: true },
      { texto: ' es un objeto', resaltado: false },
    ]);
  });

  it('conserva otras etiquetas como texto plano', () => {
    expect(parsearSnippet('el elemento <div> y <script>alert(1)</script>')).toEqual([
      { texto: 'el elemento <div> y <script>alert(1)</script>', resaltado: false },
    ]);
  });

  it('decodifica las entidades HTML básicas', () => {
    expect(parsearSnippet('&lt;<em>form</em>&gt; &amp; datos')).toEqual([
      { texto: '<', resaltado: false },
      { texto: 'form', resaltado: true },
      { texto: '> & datos', resaltado: false },
    ]);
  });
});
