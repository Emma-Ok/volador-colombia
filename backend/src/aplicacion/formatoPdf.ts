import { camposConValor, textoValor, type CampoFormato, type DatosFormato, type EsquemaFormato } from '@volador/shared';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage, type RGB } from 'pdf-lib';
import { FUENTE_FIRMA_WOFF_BASE64 } from '../assets/fuenteFirma.ts';
import { LOGO_FORMATOS_PNG_BASE64 } from '../assets/logoFormatos.ts';
import type { FirmaResuelta } from '../dominio/formatos.ts';
import { fechaDDMMAAAA, formatearCedula, incrustar } from './certificadoPdf.ts';
import { describirError, log } from '../lib/log.ts';

/**
 * PDF de un formato diligenciado (pdf-lib, JS puro para Workers). A4 vertical con el encabezado oficial en cada
 * página (logo, proceso, título, código, versión y fecha), las respuestas por sección, la firma y un pie con la
 * fecha y hora de envío, la IP enmascarada y la huella SHA-256 de lo firmado. Sin pie (`envio: null`) es la vista
 * previa: lleva la marca "VISTA PREVIA" y no tiene validez.
 */

const hex = (value: string): RGB => {
  const n = Number.parseInt(value.slice(1), 16);
  return rgb(((n >> 16) & 0xff) / 255, ((n >> 8) & 0xff) / 255, (n & 0xff) / 255);
};

const COLOR = {
  zinc900: hex('#18181b'),
  zinc700: hex('#3f3f46'),
  zinc500: hex('#71717a'),
  zinc300: hex('#d4d4d8'),
  zinc100: hex('#f4f4f5'),
  amber600: hex('#d97706'),
} as const;

const ANCHO = 595.28;
const ALTO = 841.89;
const MARGEN = 40;
const CONTENIDO = ANCHO - MARGEN * 2;
const ALTO_ENCABEZADO = 62;
const Y_CUERPO = ALTO - MARGEN - ALTO_ENCABEZADO - 14;
const Y_PIE = MARGEN + 30;

export const TEXTOS_PDF = {
  si: 'Sí',
  no: 'No',
  noResponde: 'Prefiere no responder',
  vacio: '—',
  diligenciadoPor: 'Diligenciado por',
} as const;

export interface FormatoParaPdf {
  readonly codigo: string;
  readonly titulo: string;
  readonly proceso: string;
  readonly version: string;
  readonly fechaVersion: string;
  readonly esquema: EsquemaFormato;
}

export interface EnvioPdf {
  /** ISO del envío. */
  readonly enviadoAt: string;
  readonly ipEnmascarada: string;
  /** SHA-256 de los datos y la firma (un PDF no puede contener el hash de sí mismo). */
  readonly huella: string;
}

export interface EntradaPdfFormato {
  readonly formato: FormatoParaPdf;
  readonly datos: DatosFormato;
  readonly firmante: { readonly nombre: string; readonly cedula: string };
  readonly empresa: string;
  /** Logo de la empresa (PNG o JPEG); sin él, o si no se puede usar, el del formato original. */
  readonly logo?: Uint8Array | null;
  /** Firma validada: el trazo (PNG) o el nombre escrito (`null` en una vista previa sin firmar). */
  readonly firma: FirmaResuelta | null;
  /** Fecha y hora (ISO) que lleva la leyenda de la firma escrita. */
  readonly fechaFirma: string;
  readonly envio: EnvioPdf | null;
}

/** IP para el pie: IPv4 `181.52.*.*`, IPv6 `2800:e2::*`; sin IP, "no registrada". */
export function enmascararIp(ip: string): string {
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) {
    const [a, b] = ip.split('.');
    return `${a}.${b}.*.*`;
  }
  if (ip.includes(':')) {
    const grupos = ip.split(':').filter((g) => g !== '');
    return `${grupos.slice(0, 2).join(':')}::*`;
  }
  return 'no registrada';
}

/** ISO → `dd/mm/aaaa hh:mm` en Colombia (UTC−5, sin horario de verano). */
export function fechaHoraBogota(iso: string): string {
  const local = new Date(new Date(iso).getTime() - 5 * 60 * 60 * 1000).toISOString();
  return `${fechaDDMMAAAA(local.slice(0, 10))} ${local.slice(11, 16)}`;
}

/** Solo caracteres de WinAnsi (Helvetica estándar): conserva tildes y ñ; lo demás pasa a su letra base o se omite. */
function limpio(font: PDFFont, value: string): string {
  const soportados = new Set(font.getCharacterSet());
  let salida = '';
  for (const char of value.replaceAll(/[\t\r\n]+/g, ' ')) {
    if (soportados.has(char.codePointAt(0) ?? 0)) {
      salida += char;
      continue;
    }
    const base = char.normalize('NFD').replaceAll(/\p{M}/gu, '');
    salida += [...base].every((c) => soportados.has(c.codePointAt(0) ?? 0)) ? base : '';
  }
  return salida;
}

interface Estilo {
  readonly font: PDFFont;
  readonly size: number;
  readonly color: RGB;
}

/** Corta por caracteres una "palabra" más ancha que la caja (p. ej. una URL): las líneas llenas y lo que sobra. */
function cortarPalabra(palabra: string, anchoMax: number, { font, size }: Estilo): { readonly lineas: string[]; readonly resto: string } {
  const lineas: string[] = [];
  let resto = palabra;
  while (font.widthOfTextAtSize(resto, size) > anchoMax && resto.length > 1) {
    let corte = resto.length - 1;
    while (corte > 1 && font.widthOfTextAtSize(resto.slice(0, corte), size) > anchoMax) corte--;
    lineas.push(resto.slice(0, corte));
    resto = resto.slice(corte);
  }
  return { lineas, resto };
}

function partir(raw: string, anchoMax: number, estilo: Estilo): string[] {
  const { font, size } = estilo;
  const resultado: string[] = [];
  let actual = '';
  for (const palabra of limpio(font, raw).split(' ')) {
    if (palabra === '') continue;
    const tentativa = actual ? `${actual} ${palabra}` : palabra;
    if (actual && font.widthOfTextAtSize(tentativa, size) > anchoMax) {
      resultado.push(actual);
      actual = palabra;
    } else {
      actual = tentativa;
    }
    const { lineas, resto } = cortarPalabra(actual, anchoMax, estilo);
    resultado.push(...lineas);
    actual = resto;
  }
  if (actual) resultado.push(actual);
  return resultado.length > 0 ? resultado : [''];
}

export function base64ABytes(base64: string): Uint8Array {
  const binario = atob(base64);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.codePointAt(i) ?? 0;
  return bytes;
}

/** Leyenda bajo la firma escrita. */
export function leyendaFirmaEscrita(nombre: string, cedula: string, fechaIso: string): string {
  return `Firmado electrónicamente por ${nombre} · CC ${formatearCedula(cedula)} · ${fechaHoraBogota(fechaIso)}`;
}

/** Cómo se dibuja la firma: la imagen del trazo o el nombre escrito con su leyenda. */
interface DibujoFirma {
  readonly imagen: PDFImage | null;
  readonly manuscrita?: { readonly fuente: PDFFont; readonly nombre: string; readonly leyenda: string };
}

/** Fuente manuscrita empaquetada (Caveat, OFL). Si no se puede cargar, queda la cursiva estándar. */
async function fuenteManuscrita(pdf: PDFDocument): Promise<PDFFont> {
  try {
    pdf.registerFontkit(fontkit);
    return await pdf.embedFont(base64ABytes(FUENTE_FIRMA_WOFF_BASE64), { subset: true });
  } catch {
    return pdf.embedFont(StandardFonts.HelveticaOblique);
  }
}

class Lienzo {
  private pagina!: PDFPage;
  private y = 0;
  readonly paginas: PDFPage[] = [];

  constructor(
    private readonly pdf: PDFDocument,
    private readonly regular: PDFFont,
    private readonly negrita: PDFFont,
    private readonly logo: PDFImage | null,
    private readonly formato: FormatoParaPdf,
  ) {
    this.nuevaPagina();
  }

  private nuevaPagina(): void {
    this.pagina = this.pdf.addPage([ANCHO, ALTO]);
    this.paginas.push(this.pagina);
    this.encabezado();
    this.y = Y_CUERPO;
  }

  /** Garantiza `alto` puntos libres antes del pie (si no, salta de página). */
  espacio(alto: number): void {
    if (this.y - alto < Y_PIE + 8) this.nuevaPagina();
  }

  private texto(value: string, x: number, y: number, estilo: Estilo): void {
    this.pagina.drawText(limpio(estilo.font, value), { x, y, font: estilo.font, size: estilo.size, color: estilo.color });
  }

  /** Tabla del encabezado oficial: logo | proceso y título | código, versión, fecha. */
  private encabezado(): void {
    const p = this.pagina;
    const top = ALTO - MARGEN;
    const abajo = top - ALTO_ENCABEZADO;
    const colLogo = 120;
    const colDatos = 130;
    const xCentro = MARGEN + colLogo;
    const xDatos = MARGEN + CONTENIDO - colDatos;
    const borde = { borderColor: COLOR.zinc300, borderWidth: 0.8 } as const;
    p.drawRectangle({ x: MARGEN, y: abajo, width: CONTENIDO, height: ALTO_ENCABEZADO, ...borde });
    p.drawLine({ start: { x: xCentro, y: abajo }, end: { x: xCentro, y: top }, thickness: 0.8, color: COLOR.zinc300 });
    p.drawLine({ start: { x: xDatos, y: abajo }, end: { x: xDatos, y: top }, thickness: 0.8, color: COLOR.zinc300 });

    if (this.logo) {
      const escala = Math.min((colLogo - 16) / this.logo.width, (ALTO_ENCABEZADO - 16) / this.logo.height);
      const w = this.logo.width * escala;
      const h = this.logo.height * escala;
      p.drawImage(this.logo, { x: MARGEN + (colLogo - w) / 2, y: abajo + (ALTO_ENCABEZADO - h) / 2, width: w, height: h });
    }

    const anchoCentro = xDatos - xCentro - 16;
    const proceso = { font: this.negrita, size: 7.5, color: COLOR.zinc500 };
    const titulo = { font: this.negrita, size: 9.5, color: COLOR.zinc900 };
    const lineasTitulo = partir(this.formato.titulo.toUpperCase(), anchoCentro, titulo).slice(0, 3);
    const lineasProceso = partir(this.formato.proceso, anchoCentro, proceso).slice(0, 2);
    const altoBloque = lineasProceso.length * 9 + 4 + lineasTitulo.length * 11.5;
    let y = abajo + (ALTO_ENCABEZADO + altoBloque) / 2 - 8;
    for (const l of lineasProceso) {
      this.texto(l, xCentro + (anchoCentro + 16 - proceso.font.widthOfTextAtSize(l, proceso.size)) / 2, y, proceso);
      y -= 9;
    }
    y -= 4;
    for (const l of lineasTitulo) {
      this.texto(l, xCentro + (anchoCentro + 16 - titulo.font.widthOfTextAtSize(l, titulo.size)) / 2, y, titulo);
      y -= 11.5;
    }

    const filas: [string, string][] = [
      ['Código', this.formato.codigo],
      ['Versión', this.formato.version],
      ['Fecha', this.formato.fechaVersion],
    ];
    const altoFila = ALTO_ENCABEZADO / filas.length;
    filas.forEach(([etiqueta, valor], i) => {
      const yFila = top - altoFila * (i + 1);
      if (i > 0) {
        p.drawLine({
          start: { x: xDatos, y: yFila + altoFila },
          end: { x: MARGEN + CONTENIDO, y: yFila + altoFila },
          thickness: 0.8,
          color: COLOR.zinc300,
        });
      }
      this.texto(`${etiqueta}:`, xDatos + 8, yFila + altoFila / 2 - 3, { font: this.negrita, size: 8, color: COLOR.zinc700 });
      this.texto(valor, xDatos + 52, yFila + altoFila / 2 - 3, { font: this.regular, size: 8, color: COLOR.zinc900 });
    });
  }

  /** Párrafo con salto de página por línea. */
  parrafo(value: string, estilo: Estilo, opciones: { sangria?: number; interlineado?: number; despues?: number } = {}): void {
    const sangria = opciones.sangria ?? 0;
    const interlineado = opciones.interlineado ?? estilo.size * 1.3;
    for (const linea of partir(value, CONTENIDO - sangria, estilo)) {
      this.espacio(interlineado);
      this.y -= interlineado;
      this.texto(linea, MARGEN + sangria, this.y + 2, estilo);
    }
    this.y -= opciones.despues ?? 0;
  }

  titulo(value: string): void {
    this.espacio(30);
    this.y -= 6;
    this.pagina.drawRectangle({ x: MARGEN, y: this.y - 16, width: CONTENIDO, height: 16, color: COLOR.zinc100 });
    this.texto(value.toUpperCase(), MARGEN + 6, this.y - 11.5, { font: this.negrita, size: 8.5, color: COLOR.zinc900 });
    this.y -= 22;
  }

  separador(): void {
    this.pagina.drawLine({
      start: { x: MARGEN, y: this.y - 3 },
      end: { x: MARGEN + CONTENIDO, y: this.y - 3 },
      thickness: 0.4,
      color: COLOR.zinc300,
    });
    this.y -= 7;
  }

  /** Caja de firma con la imagen (o el nombre en letra manuscrita), el nombre y la cédula. */
  firma(etiqueta: string, dibujo: DibujoFirma, nombre: string, cedula: string): void {
    const imagen = dibujo.imagen;
    const alto = 110;
    this.espacio(alto + 10);
    this.y -= 10;
    const ancho = 250;
    const abajo = this.y - alto;
    this.pagina.drawRectangle({ x: MARGEN, y: abajo, width: ancho, height: alto, borderColor: COLOR.zinc300, borderWidth: 0.8 });
    this.texto(etiqueta, MARGEN + 8, this.y - 13, { font: this.negrita, size: 8, color: COLOR.zinc700 });
    if (imagen) {
      const escala = Math.min((ancho - 20) / imagen.width, 56 / imagen.height, 1);
      const w = imagen.width * escala;
      const h = imagen.height * escala;
      this.pagina.drawImage(imagen, { x: MARGEN + (ancho - w) / 2, y: abajo + 36, width: w, height: h });
    } else if (dibujo.manuscrita) {
      const { fuente, nombre: escrito } = dibujo.manuscrita;
      const texto = limpio(fuente, escrito);
      let tamano = 24;
      while (tamano > 10 && fuente.widthOfTextAtSize(texto, tamano) > ancho - 24) tamano -= 1;
      const x = MARGEN + (ancho - fuente.widthOfTextAtSize(texto, tamano)) / 2;
      this.pagina.drawText(texto, { x, y: abajo + 44, font: fuente, size: tamano, color: COLOR.zinc900 });
    } else {
      this.texto('Sin firmar', MARGEN + 8, abajo + 56, { font: this.regular, size: 8, color: COLOR.zinc500 });
    }
    this.pagina.drawLine({
      start: { x: MARGEN + 10, y: abajo + 32 },
      end: { x: MARGEN + ancho - 10, y: abajo + 32 },
      thickness: 0.6,
      color: COLOR.zinc700,
    });
    this.texto(nombre, MARGEN + 10, abajo + 20, { font: this.negrita, size: 8, color: COLOR.zinc900 });
    this.texto(`C.C. ${cedula}`, MARGEN + 10, abajo + 9, { font: this.regular, size: 8, color: COLOR.zinc700 });
    this.y = abajo;
    if (dibujo.manuscrita) {
      this.y -= 4;
      this.parrafo(dibujo.manuscrita.leyenda, { font: this.regular, size: 7, color: COLOR.zinc700 }, { despues: 2 });
    }
  }

  /** Pie de cada página: trazabilidad del envío (o la marca de vista previa) y "Página n de m". */
  pies(envio: EnvioPdf | null, empresa: string): void {
    const pequeno = { font: this.regular, size: 6.8, color: COLOR.zinc500 };
    this.paginas.forEach((pagina, i) => {
      pagina.drawLine({ start: { x: MARGEN, y: Y_PIE }, end: { x: MARGEN + CONTENIDO, y: Y_PIE }, thickness: 0.4, color: COLOR.zinc300 });
      const lineas = envio
        ? [
            `Enviado: ${fechaHoraBogota(envio.enviadoAt)} (hora de Colombia) · IP: ${envio.ipEnmascarada} · ${empresa}`,
            `Huella SHA-256 de los datos y la firma: ${envio.huella}`,
          ]
        : ['VISTA PREVIA — documento sin enviar y sin validez.'];
      lineas.forEach((l, j) => {
        const estilo = envio ? pequeno : { font: this.negrita, size: 7.5, color: COLOR.amber600 };
        pagina.drawText(limpio(estilo.font, l), {
          x: MARGEN,
          y: Y_PIE - 11 - j * 9,
          font: estilo.font,
          size: estilo.size,
          color: estilo.color,
        });
      });
      const numero = `Página ${i + 1} de ${this.paginas.length}`;
      pagina.drawText(limpio(this.regular, numero), {
        x: MARGEN + CONTENIDO - this.regular.widthOfTextAtSize(numero, 6.8),
        y: Y_PIE - 11,
        font: this.regular,
        size: 6.8,
        color: COLOR.zinc500,
      });
    });
  }
}

async function incrustarPng(pdf: PDFDocument, bytes: Uint8Array | null): Promise<PDFImage | null> {
  if (!bytes) return null;
  try {
    return await pdf.embedPng(bytes);
  } catch (error) {
    log.warn('formato_png_invalido', describirError(error));
    return null;
  }
}

/** Una línea del texto legal: subtítulo (`## `), viñeta (`- `) o párrafo; las vacías no se dibujan. */
function lineaLegal(lienzo: Lienzo, linea: string, legal: Estilo, negrita: PDFFont): void {
  if (linea.startsWith('## ')) lienzo.parrafo(linea.slice(3), { ...legal, font: negrita, color: COLOR.zinc900 }, { despues: 1 });
  else if (linea.startsWith('- ')) lienzo.parrafo(`•  ${linea.slice(2)}`, legal, { sangria: 8 });
  else if (linea.trim() !== '') lienzo.parrafo(linea, legal, { despues: 2 });
}

/** Respuesta de un campo como texto del PDF. */
function respuesta(campo: CampoFormato, datos: DatosFormato): string {
  return textoValor(campo, datos[campo.id], TEXTOS_PDF);
}

interface EstilosCuerpo {
  readonly cuerpo: Estilo;
  readonly etiqueta: Estilo;
  readonly legal: Estilo;
}

/** Texto legal, o etiqueta y respuesta de un campo con valor (los demás no se dibujan). */
function dibujarCampo(
  lienzo: Lienzo,
  campo: CampoFormato,
  datos: DatosFormato,
  conValor: ReadonlySet<string>,
  estilos: EstilosCuerpo,
): void {
  const { cuerpo, etiqueta, legal } = estilos;
  if (campo.tipo === 'texto_legal') {
    for (const linea of (campo.texto ?? '').split('\n')) lineaLegal(lienzo, linea, legal, etiqueta.font);
    return;
  }
  if (!conValor.has(campo.id)) return;
  lienzo.parrafo(campo.etiqueta, etiqueta);
  lienzo.parrafo(respuesta(campo, datos), cuerpo, { sangria: 8, despues: 2 });
  lienzo.separador();
}

export async function generarPdfFormato(entrada: EntradaPdfFormato): Promise<Uint8Array> {
  const { formato, datos, firmante, empresa, firma, envio } = entrada;
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${formato.codigo} · ${formato.titulo} · ${firmante.nombre}`);
  pdf.setAuthor(firmante.nombre);
  pdf.setSubject(formato.titulo);
  pdf.setCreator(empresa);
  pdf.setProducer('Volador Colombia');

  const [regular, negrita] = await Promise.all([pdf.embedFont(StandardFonts.Helvetica), pdf.embedFont(StandardFonts.HelveticaBold)]);
  const [logoEmpresa, imagenFirma] = await Promise.all([
    incrustar(pdf, entrada.logo ?? null),
    incrustarPng(pdf, firma?.tipo === 'trazo' ? firma.png : null),
  ]);
  const dibujo: DibujoFirma =
    firma?.tipo === 'escrita'
      ? {
          imagen: null,
          manuscrita: {
            fuente: await fuenteManuscrita(pdf),
            nombre: firma.nombre,
            leyenda: leyendaFirmaEscrita(firma.nombre, firmante.cedula, entrada.fechaFirma),
          },
        }
      : { imagen: imagenFirma };
  const logo = logoEmpresa ?? (await incrustarPng(pdf, base64ABytes(LOGO_FORMATOS_PNG_BASE64)));
  const lienzo = new Lienzo(pdf, regular, negrita, logo, formato);

  const cuerpo = { font: regular, size: 8.5, color: COLOR.zinc900 };
  const etiqueta = { font: negrita, size: 8, color: COLOR.zinc700 };
  const legal = { font: regular, size: 7.5, color: COLOR.zinc700 };
  const conValor = new Set(camposConValor(formato.esquema).map((c) => c.id));

  for (const seccion of formato.esquema.secciones) {
    lienzo.titulo(seccion.titulo);
    if (seccion.descripcion) lienzo.parrafo(seccion.descripcion, { ...cuerpo, color: COLOR.zinc500 }, { despues: 4 });
    for (const campo of seccion.campos) dibujarCampo(lienzo, campo, datos, conValor, { cuerpo, etiqueta, legal });
  }

  if (formato.esquema.firma) {
    lienzo.firma(formato.esquema.firma.etiqueta, dibujo, firmante.nombre, formatearCedula(firmante.cedula));
  } else {
    // El formato original no pide firma (la encuesta): queda quién lo diligenció.
    lienzo.titulo(TEXTOS_PDF.diligenciadoPor);
    lienzo.parrafo(`${firmante.nombre} · C.C. ${formatearCedula(firmante.cedula)}`, cuerpo, { despues: 4 });
  }
  lienzo.pies(envio, empresa);
  return pdf.save();
}
