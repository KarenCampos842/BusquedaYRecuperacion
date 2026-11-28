import { DocumentoResumen } from '../models/api.models';

export interface DocumentoDemo extends Omit<DocumentoResumen, 'score'> {
  contenido: string;
}

const MDN = 'https://developer.mozilla.org/es/docs';

function web(
  ruta: string,
  titulo: string,
  categoria: DocumentoDemo['categoria'],
  contenido: string,
): DocumentoDemo {
  const url = `${MDN}/${ruta}`;
  return { id: url, titulo, url, categoria, tipo_fuente: 'web', fuente: 'MDN Web Docs', contenido };
}

function pdf(
  hash: string,
  titulo: string,
  categoria: DocumentoDemo['categoria'],
  contenido: string,
): DocumentoDemo {
  return { id: `pdf:${hash}`, titulo, url: null, categoria, tipo_fuente: 'pdf', fuente: 'PDF local', contenido };
}

export const CORPUS_DEMO: DocumentoDemo[] = [
  web(
    'Web/JavaScript/Guide/Using_promises',
    'Usar promesas - JavaScript | MDN',
    'JavaScript',
    'Una promesa es un objeto que representa la terminación o el fracaso de una operación asíncrona. Las promesas permiten encadenar operaciones con then() y manejar errores con catch() en lugar de anidar funciones callback. Con async y await el código asíncrono se lee como código secuencial.',
  ),
  web(
    'Web/JavaScript/Reference/Global_Objects/Promise',
    'Promise - JavaScript | MDN',
    'JavaScript',
    'El objeto Promise representa la eventual finalización o falla de una operación asíncrona y su valor resultante. Una promesa se encuentra en uno de tres estados: pendiente, cumplida o rechazada. Los métodos Promise.all() y Promise.race() combinan varias promesas.',
  ),
  web(
    'Web/JavaScript/Reference/Statements/async_function',
    'async function - JavaScript | MDN',
    'JavaScript',
    'La declaración async function define una función asíncrona que devuelve una promesa. Dentro de ella, la palabra clave await pausa la ejecución hasta que la promesa se resuelve. Los errores se capturan con try...catch como en el código síncrono.',
  ),
  web(
    'Web/JavaScript/Reference/Global_Objects/Array',
    'Array - JavaScript | MDN',
    'JavaScript',
    'El objeto Array de JavaScript permite almacenar una colección de elementos en una sola variable. Tiene métodos para recorrer y transformar sus elementos, como map(), filter(), reduce() y forEach(). La propiedad length indica cuántos elementos contiene.',
  ),
  web(
    'Web/JavaScript/Guide/Functions',
    'Funciones - JavaScript | MDN',
    'JavaScript',
    'Las funciones son uno de los bloques fundamentales de JavaScript. Una función es un conjunto de instrucciones que realiza una tarea o calcula un valor; recibe parámetros y puede devolver un resultado con return. Las funciones flecha ofrecen una sintaxis más corta.',
  ),
  web(
    'Learn/JavaScript/Building_blocks/Events',
    'Introducción a los eventos - Aprende desarrollo web | MDN',
    'JavaScript',
    'Los eventos son acciones que ocurren en el navegador, como hacer clic en un botón o enviar un formulario. Con addEventListener() se registra una función que responde cuando el evento ocurre sobre un elemento. El objeto event describe qué sucedió y sobre qué elemento.',
  ),
  web(
    'Web/API/Document_Object_Model/Introduction',
    'Introducción al DOM - Referencia de la API Web | MDN',
    'JavaScript',
    'El Modelo de Objetos del Documento (DOM) representa la página como un árbol de nodos que JavaScript puede leer y modificar. Con document.querySelector() se obtiene un elemento y con createElement() se crean nuevos nodos. Cada elemento <div> o <p> del documento es un nodo del árbol.',
  ),
  web(
    'Web/API/Fetch_API/Using_Fetch',
    'Usando Fetch - Referencia de la API Web | MDN',
    'JavaScript',
    'La API Fetch proporciona una interfaz para obtener recursos a través de la red. La función fetch() devuelve una promesa que se resuelve con un objeto Response; después se lee el cuerpo con response.json(). Es la alternativa moderna a XMLHttpRequest.',
  ),
  web(
    'Web/JavaScript/Reference/Statements/let',
    'let - JavaScript | MDN',
    'JavaScript',
    'La declaración let declara una variable de alcance de bloque, opcionalmente inicializada con un valor. A diferencia de var, una variable declarada con let solo existe dentro del bloque donde se define. Para valores que no cambian se recomienda const.',
  ),
  web(
    'Web/HTML/Element/div',
    '<div>: El elemento de división de contenido - HTML | MDN',
    'HTML',
    'El elemento HTML <div> es el contenedor genérico para contenido de flujo. No tiene efecto en el contenido ni en el diseño hasta que se le aplica estilo con CSS. Se recomienda usar elementos semánticos como <article> o <nav> cuando exista uno apropiado.',
  ),
  web(
    'Web/HTML/Element/form',
    '<form> - HTML | MDN',
    'HTML',
    'El elemento HTML <form> representa una sección de un documento que contiene controles interactivos para enviar información. Los atributos action y method indican a dónde y cómo se envían los datos del formulario. Cada control debe tener un elemento <label> asociado.',
  ),
  web(
    'Web/HTML/Element/input',
    '<input>: El elemento de entrada - HTML | MDN',
    'HTML',
    'El elemento <input> crea controles interactivos para formularios web que aceptan datos del usuario. El atributo type define su comportamiento: text, email, number, date, checkbox o file, entre otros. Los atributos required y pattern permiten validar el valor sin JavaScript.',
  ),
  web(
    'Web/HTML/Element/table',
    '<table> - HTML | MDN',
    'HTML',
    'El elemento HTML <table> representa datos tabulares, es decir, información organizada en filas y columnas. Las filas se crean con el elemento <tr> y las celdas con <td>, o con <th> para los encabezados. Las tablas no deben usarse para maquetar la página.',
  ),
  web(
    'Web/HTML/Element/img',
    '<img>: El elemento de imagen incrustada - HTML | MDN',
    'HTML',
    'El elemento HTML <img> inserta una imagen en el documento. El atributo src indica la ruta de la imagen y el atributo alt ofrece un texto alternativo indispensable para la accesibilidad. Con srcset el navegador elige la imagen adecuada según la pantalla.',
  ),
  web(
    'Web/HTML/Element/a',
    '<a>: El elemento de ancla - HTML | MDN',
    'HTML',
    'El elemento HTML <a> crea un hipervínculo a páginas web, archivos, direcciones de correo o secciones del mismo documento mediante el atributo href. Con target="_blank" el enlace se abre en una pestaña nueva; en ese caso conviene agregar rel="noopener".',
  ),
  web(
    'Glossary/Semantics',
    'Semántica - Glosario de MDN',
    'HTML',
    'La semántica en HTML consiste en usar cada elemento según su significado y no por su apariencia. Elementos como <header>, <main>, <article> y <footer> describen la estructura del documento, lo que mejora la accesibilidad y el posicionamiento en buscadores.',
  ),
  web(
    'Web/HTML/Element/video',
    '<video>: El elemento de video incrustado - HTML | MDN',
    'HTML',
    'El elemento HTML <video> inserta un reproductor multimedia en el documento. El atributo controls muestra los controles del navegador y el elemento <source> permite ofrecer varios formatos. También se pueden agregar subtítulos con el elemento <track>.',
  ),
  web(
    'Web/CSS/CSS_flexible_box_layout/Basic_concepts_of_flexbox',
    'Conceptos básicos de flexbox - CSS | MDN',
    'CSS',
    'Flexbox es un modelo de diseño unidimensional que distribuye el espacio entre los elementos de un contenedor. Con display: flex el contenedor organiza sus hijos en una fila o columna; justify-content y align-items controlan la alineación de cada elemento.',
  ),
  web(
    'Web/CSS/CSS_grid_layout/Basic_concepts_of_grid_layout',
    'Conceptos básicos de grid - CSS | MDN',
    'CSS',
    'CSS Grid es un sistema de diseño bidimensional que organiza el contenido en filas y columnas. La propiedad grid-template-columns define las columnas de la cuadrícula y cada elemento hijo puede ocupar varias celdas con grid-column y grid-row.',
  ),
  web(
    'Web/CSS/CSS_selectors',
    'Selectores CSS - CSS | MDN',
    'CSS',
    'Los selectores CSS definen a qué elementos se aplica un conjunto de reglas. Existen selectores de tipo, de clase, de identificador, de atributo y pseudoclases como :hover. Los combinadores permiten seleccionar un elemento según su relación con otros.',
  ),
  web(
    'Web/CSS/Specificity',
    'Especificidad - CSS | MDN',
    'CSS',
    'La especificidad es el algoritmo que usa el navegador para decidir qué declaración se aplica a un elemento cuando varias reglas compiten. Un selector de identificador pesa más que uno de clase, y este más que un selector de tipo. La declaración !important altera ese orden y debe evitarse.',
  ),
  web(
    'Learn/CSS/Building_blocks/The_box_model',
    'El modelo de caja - Aprende desarrollo web | MDN',
    'CSS',
    'Cada elemento en CSS se representa como una caja formada por contenido, relleno (padding), borde (border) y margen (margin). La propiedad box-sizing: border-box hace que el ancho incluya el relleno y el borde, lo que simplifica el diseño.',
  ),
  web(
    'Web/CSS/CSS_media_queries/Using_media_queries',
    'Usar media queries - CSS | MDN',
    'CSS',
    'Las media queries aplican estilos según las características del dispositivo, como el ancho de la ventana o la orientación. Son la base del diseño adaptable: por ejemplo, @media (max-width: 600px) cambia la distribución de un elemento en pantallas pequeñas.',
  ),
  web(
    'Web/CSS/CSS_animations/Using_CSS_animations',
    'Usar animaciones CSS - CSS | MDN',
    'CSS',
    'Las animaciones CSS permiten cambiar las propiedades de un elemento a lo largo del tiempo sin JavaScript. La regla @keyframes define los pasos de la animación y la propiedad animation controla su duración, repetición y curva de aceleración.',
  ),
  web(
    'Web/CSS/Using_CSS_custom_properties',
    'Usar propiedades personalizadas (variables) en CSS - CSS | MDN',
    'CSS',
    'Las propiedades personalizadas, también llamadas variables CSS, almacenan valores que se reutilizan en toda la hoja de estilos. Se declaran con dos guiones, como --color-principal, y se leen con la función var(). Su valor se hereda de un elemento padre a sus hijos.',
  ),
  pdf(
    'a3f9c1e2b4d0',
    'Guia_Asincronia_JS',
    'JavaScript',
    'Apuntes sobre programación asíncrona en JavaScript: callbacks, encadenamiento de promesas y manejo de errores con async/await. Incluye ejercicios con fetch() para consumir una API y mostrar el resultado en un elemento de la página.',
  ),
  pdf(
    '7c21d9e04b11',
    'Apuntes_Maquetacion_CSS',
    'CSS',
    'Resumen de técnicas de maquetación con CSS: modelo de caja, flexbox y grid. Compara cuándo conviene cada sistema y cómo combinarlos con media queries para lograr un diseño adaptable para cada elemento de la interfaz.',
  ),
  pdf(
    'e58b03aa9f42',
    'Glosario_Desarrollo_Web',
    'General',
    'Glosario de términos generales del desarrollo web: navegador, servidor, protocolo HTTP, URL, accesibilidad y estándares del W3C. Sirve como referencia rápida para estudiantes que comienzan con HTML, CSS y JavaScript.',
  ),
];

export const SINONIMOS_DEMO: string[][] = [
  ['arreglo', 'array'],
  ['promesa', 'promise'],
  ['funcion', 'function'],
  ['cuadricula', 'grid'],
  ['adaptable', 'responsive'],
];

export const SUGERENCIAS_DEMO: string[] = [
  'promesas',
  'promesas encadenadas',
  'promise.all',
  'async await',
  'arreglos en javascript',
  'array map',
  'funciones flecha',
  'eventos del dom',
  'fetch api',
  'formulario html',
  'elemento div',
  'elemento input',
  'tablas html',
  'html semántico',
  'flexbox',
  'grid layout',
  'selectores css',
  'especificidad css',
  'modelo de caja',
  'media queries',
  'animaciones css',
  'variables css',
];
