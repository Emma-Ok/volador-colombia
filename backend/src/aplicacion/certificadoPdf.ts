import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFImage, type PDFPage, type RGB } from 'pdf-lib';
import qrcode from 'qrcode-generator';
import { CERTIFICADO_INDUCCION } from '@volador/shared';
import type { DatosCertificado } from '../puertos/certificados.ts';
import { describirError, log } from '../lib/log.ts';

/**
 * PDF del certificado con pdf-lib (JS puro: funciona en Workers, sin Puppeteer ni APIs de Node).
 * A4 horizontal, fuentes estándar (Helvetica, codificación WinAnsi: tildes y ñ incluidas) y QR dibujado como
 * rectángulos. Paleta del sitio (frontend/src/core/styles/global.css): zinc + verde Volador `brand` #234a3a.
 */

const hex = (value: string): RGB => {
  const n = Number.parseInt(value.slice(1), 16);
  return rgb(((n >> 16) & 0xff) / 255, ((n >> 8) & 0xff) / 255, (n & 0xff) / 255);
};

/** Tokens de color del frontend (zinc de Tailwind en hex + `--color-brand`). */
const COLOR = {
  brand: hex('#234a3a'),
  zinc900: hex('#18181b'),
  zinc700: hex('#3f3f46'),
  zinc600: hex('#52525b'),
  zinc500: hex('#71717a'),
  zinc300: hex('#d4d4d8'),
  zinc200: hex('#e4e4e7'),
  white: rgb(1, 1, 1),
} as const;

/** A4 horizontal en puntos. */
const ANCHO = 841.89;
const ALTO = 595.28;
const CENTRO = ANCHO / 2;

export interface ImagenesCertificado {
  /** Bytes PNG o JPEG (otros formatos se ignoran). */
  readonly logo: Uint8Array | null;
  readonly firmaSst: Uint8Array | null;
  readonly firmaRepresentante: Uint8Array | null;
}

export interface EntradaPdf {
  readonly codigo: string;
  readonly datos: DatosCertificado;
  /** URL completa que codifica el QR: `${PUBLIC_SITE_URL}/verificar/<codigo>`. */
  readonly urlVerificacion: string;
  readonly imagenes: ImagenesCertificado;
  /** Vista previa del panel: marca de agua y sin validez. */
  readonly muestra?: boolean;
}

export const TEXTO_CERTIFICA =
  'completó satisfactoriamente la inducción y aprobó la evaluación de seguridad y salud en el trabajo, conforme a los procedimientos internos y la reglamentación normativa vigente en materia de seguridad y salud en el trabajo.';
export const TEXTO_CERTIFICA_CON_PELIGROS =
  'completó satisfactoriamente la inducción, aprobó la evaluación de seguridad y salud en el trabajo y participó en la identificación de peligros para la gestión del riesgo, conforme a los procedimientos internos y la reglamentación normativa vigente en materia de seguridad y salud en el trabajo.';

export const TEXTO_CERTIFICA_INDUCCION =
  'completó satisfactoriamente la inducción de trabajadores y contratistas y participó en la identificación de peligros para la gestión del riesgo, conforme a los procedimientos internos y la reglamentación normativa vigente en materia de seguridad y salud en el trabajo.';

export const TEXTO_CERTIFICA_INGRESO =
  'cumplió los requisitos de ingreso de seguridad y salud en el trabajo para contratistas: inducción de seguridad con evaluación aprobada, formatos diligenciados y documentos soporte revisados por el responsable SST.';

/** `aaaa-mm-dd` → `dd/mm/aaaa`. */
export function fechaDDMMAAAA(isoDate: string): string {
  const [anio, mes, dia] = isoDate.split('-');
  return `${dia}/${mes}/${anio}`;
}

/** `aaaa-mm-dd` → `dd-mm-aaaa` (certificado de inducción). */
export function fechaConGuiones(isoDate: string): string {
  return fechaDDMMAAAA(isoDate).replaceAll('/', '-');
}

/** Cédula con separador de miles (123456789 → 123.456.789). */
export function formatearCedula(cedula: string): string {
  // eslint-disable-next-line sonarjs/super-linear-regex -- solo corre sobre una cédula ya validada (5 a 15 dígitos).
  return /^\d+$/.test(cedula) ? cedula.replaceAll(/\B(?=(\d{3})+(?!\d))/g, '.') : cedula;
}

/**
 * Deja solo caracteres que la fuente estándar puede codificar (WinAnsi): las tildes, la ñ y la ü se conservan;
 * lo demás se reemplaza por su letra base (p. ej. "ő" → "o") o se omite.
 */
function texto(font: PDFFont, value: string): string {
  const soportados = new Set(font.getCharacterSet());
  let salida = '';
  for (const char of value.replaceAll(/\s+/g, ' ')) {
    const code = char.codePointAt(0) ?? 0;
    if (soportados.has(code)) {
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
  /** Espaciado entre letras (pt). */
  readonly tracking?: number;
}

function anchoDe(value: string, { font, size, tracking = 0 }: Estilo): number {
  return font.widthOfTextAtSize(value, size) + tracking * Math.max(0, [...value].length - 1);
}

/** Dibuja texto centrado en `cx` (con espaciado entre letras opcional). Devuelve el ancho dibujado. */
function centrado(page: PDFPage, raw: string, cx: number, y: number, estilo: Estilo): number {
  const value = texto(estilo.font, raw);
  const ancho = anchoDe(value, estilo);
  let x = cx - ancho / 2;
  if (!estilo.tracking) {
    page.drawText(value, { x, y, font: estilo.font, size: estilo.size, color: estilo.color });
    return ancho;
  }
  for (const char of value) {
    page.drawText(char, { x, y, font: estilo.font, size: estilo.size, color: estilo.color });
    x += estilo.font.widthOfTextAtSize(char, estilo.size) + estilo.tracking;
  }
  return ancho;
}

function alineadoDerecha(page: PDFPage, raw: string, xDerecha: number, y: number, estilo: Estilo): void {
  const value = texto(estilo.font, raw);
  page.drawText(value, { x: xDerecha - anchoDe(value, estilo), y, font: estilo.font, size: estilo.size, color: estilo.color });
}

/** Parte un párrafo en líneas de como máximo `anchoMax`. */
function lineas(raw: string, anchoMax: number, estilo: Estilo): string[] {
  const resultado: string[] = [];
  let actual = '';
  for (const palabra of texto(estilo.font, raw).split(' ')) {
    const tentativa = actual ? `${actual} ${palabra}` : palabra;
    if (actual && anchoDe(tentativa, estilo) > anchoMax) {
      resultado.push(actual);
      actual = palabra;
    } else {
      actual = tentativa;
    }
  }
  if (actual) resultado.push(actual);
  return resultado;
}

/** Tamaño de letra máximo (≤ `size`) con el que `value` cabe en `anchoMax`. */
function ajustar(value: string, anchoMax: number, estilo: Estilo, minimo: number): Estilo {
  let size = estilo.size;
  while (size > minimo && anchoDe(texto(estilo.font, value), { ...estilo, size }) > anchoMax) size -= 0.5;
  return { ...estilo, size };
}

/** PNG o JPEG listo para dibujar; `null` si no hay imagen o no se puede usar. */
export async function incrustar(pdf: PDFDocument, bytes: Uint8Array | null): Promise<PDFImage | null> {
  if (!bytes || bytes.length < 4) return null;
  try {
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return await pdf.embedPng(bytes);
    if (bytes[0] === 0xff && bytes[1] === 0xd8) return await pdf.embedJpg(bytes);
  } catch (error) {
    log.warn('certificado_imagen_invalida', describirError(error));
  }
  return null;
}

/** Dibuja la imagen dentro de la caja (`maxAncho` × `maxAlto`) centrada en `cx`, apoyada en `yBase`. */
function imagenEnCaja(page: PDFPage, imagen: PDFImage, cx: number, yBase: number, maxAncho: number, maxAlto: number): void {
  const escala = Math.min(maxAncho / imagen.width, maxAlto / imagen.height, 1);
  const ancho = imagen.width * escala;
  const alto = imagen.height * escala;
  page.drawImage(imagen, { x: cx - ancho / 2, y: yBase, width: ancho, height: alto });
}

/** QR como rectángulos (una tira por cada racha horizontal de módulos oscuros). */
function dibujarQr(page: PDFPage, contenido: string, x: number, y: number, lado: number): void {
  const qr = qrcode(0, 'M');
  qr.addData(contenido);
  qr.make();
  const n = qr.getModuleCount();
  const modulo = lado / n;
  page.drawRectangle({ x: x - modulo * 2, y: y - modulo * 2, width: lado + modulo * 4, height: lado + modulo * 4, color: COLOR.white });
  for (let fila = 0; fila < n; fila++) {
    let col = 0;
    while (col < n) {
      if (!qr.isDark(fila, col)) {
        col++;
        continue;
      }
      const inicio = col;
      while (col < n && qr.isDark(fila, col)) col++;
      page.drawRectangle({
        x: x + inicio * modulo,
        // La fila 0 del QR es la de arriba; en PDF el eje y crece hacia arriba.
        y: y + lado - (fila + 1) * modulo,
        width: (col - inicio) * modulo,
        height: modulo,
        color: COLOR.zinc900,
      });
    }
  }
}

/** "Cargo: …  ·  Tipo: …" (o la empresa contratista con su NIT en el certificado de ingreso). */
function lineaCargoTipo(datos: EntradaPdf['datos']): string {
  const cargo = datos.cargo ? `Cargo: ${datos.cargo}` : null;
  if (datos.clase === CERTIFICADO_INDUCCION.clase) {
    return [cargo, datos.tipo ? `Tipo de vinculación: ${datos.tipo}` : null].filter(Boolean).join('  ·  ');
  }
  if (datos.clase !== 'ingreso_contratista') return [cargo, datos.tipo ? `Tipo: ${datos.tipo}` : null].filter(Boolean).join('  ·  ');
  const nit = datos.nit_contratista ? ` (NIT ${datos.nit_contratista})` : '';
  const contratista = datos.empresa_contratista ? `Empresa contratista: ${datos.empresa_contratista}${nit}` : null;
  return [cargo, contratista].filter(Boolean).join('  ·  ');
}

const HORAS_EN_LETRAS = ['', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez'] as const;

/** 2 → "dos (2) horas"; 1 → "una (1) hora"; fuera de 1–10 o con decimales, solo la cifra. */
export function intensidadEnTexto(horas: number): string {
  const unidad = horas === 1 ? 'hora' : 'horas';
  const letras = Number.isInteger(horas) ? HORAS_EN_LETRAS[horas] : undefined;
  return letras ? `${letras} (${horas}) ${unidad}` : `${String(horas).replace('.', ',')} ${unidad}`;
}

function textoCertificaDe(datos: EntradaPdf['datos']): string {
  if (datos.clase === 'ingreso_contratista') return TEXTO_CERTIFICA_INGRESO;
  // La intensidad horaria va en el pie, no en el párrafo.
  if (datos.clase === CERTIFICADO_INDUCCION.clase) return TEXTO_CERTIFICA_INDUCCION;
  const textoBase = datos.requiere_peligros ? TEXTO_CERTIFICA_CON_PELIGROS : TEXTO_CERTIFICA;
  if (!datos.intensidad_horas) return textoBase;
  // Solo los certificados emitidos con la intensidad en el snapshot la mencionan.
  const [antes = '', ...despues] = textoBase.split('la inducción');
  return `${antes}la inducción con una intensidad horaria de ${intensidadEnTexto(datos.intensidad_horas)}${despues.join('la inducción')}`;
}

export async function generarPdfCertificado({
  codigo,
  datos,
  urlVerificacion,
  imagenes,
  muestra = false,
}: EntradaPdf): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  // Metadatos en UTF-16 (sin límite de la codificación WinAnsi de la fuente).
  pdf.setTitle(`Certificado ${codigo} · ${datos.nombre}`);
  pdf.setAuthor(datos.empresa);
  pdf.setSubject(datos.curso);
  pdf.setCreator('Volador Colombia');
  pdf.setProducer('Volador Colombia');

  const page = pdf.addPage([ANCHO, ALTO]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  const [logo, firmaSst, firmaRepresentante] = await Promise.all([
    incrustar(pdf, imagenes.logo),
    incrustar(pdf, imagenes.firmaSst),
    incrustar(pdf, imagenes.firmaRepresentante),
  ]);

  // ── Doble marco ──────────────────────────────────────────────────────────────────────────────────────────
  page.drawRectangle({ x: 18, y: 18, width: ANCHO - 36, height: ALTO - 36, borderColor: COLOR.brand, borderWidth: 2.5 });
  page.drawRectangle({ x: 27, y: 27, width: ANCHO - 54, height: ALTO - 54, borderColor: COLOR.zinc300, borderWidth: 0.75 });

  // ── Encabezado: logo o nombre de la empresa ──────────────────────────────────────────────────────────────
  if (logo) {
    imagenEnCaja(page, logo, CENTRO, 494, 180, 54);
  } else {
    const estilo = ajustar(datos.empresa.toUpperCase(), 560, { font: negrita, size: 14, color: COLOR.brand, tracking: 1.5 }, 9);
    centrado(page, datos.empresa.toUpperCase(), CENTRO, 516, estilo);
  }

  centrado(page, 'CERTIFICA', CENTRO, 452, { font: negrita, size: 30, color: COLOR.zinc900, tracking: 6 });
  centrado(page, datos.empresa, CENTRO, 424, ajustar(datos.empresa, 640, { font: negrita, size: 13, color: COLOR.zinc900 }, 9));
  if (datos.nit) centrado(page, `NIT ${datos.nit}`, CENTRO, 409, { font: regular, size: 9.5, color: COLOR.zinc500 });
  centrado(page, 'que el siguiente participante', CENTRO, 384, { font: regular, size: 11.5, color: COLOR.zinc600 });

  // ── Participante ─────────────────────────────────────────────────────────────────────────────────────────
  const nombre = datos.nombre.toUpperCase();
  const anchoNombre = centrado(
    page,
    nombre,
    CENTRO,
    343,
    ajustar(nombre, 640, { font: negrita, size: 26, color: COLOR.zinc900, tracking: 0.5 }, 14),
  );
  const largoLinea = Math.min(Math.max(anchoNombre + 48, 360), 680);
  page.drawLine({
    start: { x: CENTRO - largoLinea / 2, y: 332 },
    end: { x: CENTRO + largoLinea / 2, y: 332 },
    thickness: 1,
    color: COLOR.brand,
  });
  centrado(page, `Identificación: ${formatearCedula(datos.cedula)}`, CENTRO, 311, { font: regular, size: 11, color: COLOR.zinc700 });
  const cargoTipo = lineaCargoTipo(datos);
  if (cargoTipo) centrado(page, cargoTipo, CENTRO, 295, ajustar(cargoTipo, 680, { font: regular, size: 11, color: COLOR.zinc700 }, 8));

  // ── Texto de la certificación ────────────────────────────────────────────────────────────────────────────
  const parrafo: Estilo = { font: regular, size: 11, color: COLOR.zinc600 };
  lineas(textoCertificaDe(datos), 600, parrafo).forEach((linea, i) => centrado(page, linea, CENTRO, 266 - i * 15.5, parrafo));

  dibujarFirmas(page, { regular, negrita }, [
    { cx: CENTRO - 175, imagen: firmaSst, nombre: datos.responsable_sst, cargo: datos.responsable_sst_cargo, rol: 'RESPONSABLE SST' },
    {
      cx: CENTRO + 175,
      imagen: firmaRepresentante,
      nombre: datos.representante_legal,
      cargo: datos.representante_legal_cargo,
      rol: 'REPRESENTANTE LEGAL',
    },
  ]);
  dibujarPie(page, { regular, negrita }, { codigo, datos, urlVerificacion });
  if (muestra) dibujarMarcaDeAgua(page, negrita);

  return pdf.save();
}

interface Fuentes {
  readonly regular: PDFFont;
  readonly negrita: PDFFont;
}

interface Firma {
  readonly cx: number;
  readonly imagen: PDFImage | null;
  readonly nombre: string | null | undefined;
  readonly cargo: string | null | undefined;
  readonly rol: string;
}

/** "VISTA PREVIA" en diagonal sobre toda la página. */
function dibujarMarcaDeAgua(page: PDFPage, font: PDFFont): void {
  page.drawText('VISTA PREVIA', { x: 190, y: 120, font, size: 84, color: COLOR.zinc500, opacity: 0.16, rotate: degrees(32) });
}

/** Firmas: imagen (si hay), línea, nombre, cargo (si hay, con la letra que haga falta para que quepa) y rol, centradas en `cx`. */
function dibujarFirmas(page: PDFPage, { regular, negrita }: Fuentes, firmas: readonly Firma[]): void {
  for (const firma of firmas) {
    if (firma.imagen) imagenEnCaja(page, firma.imagen, firma.cx, 154, 150, 44);
    page.drawLine({ start: { x: firma.cx - 100, y: 150 }, end: { x: firma.cx + 100, y: 150 }, thickness: 0.75, color: COLOR.zinc500 });
    if (firma.nombre) {
      const y = firma.cargo ? 139 : 137;
      centrado(page, firma.nombre, firma.cx, y, ajustar(firma.nombre, 220, { font: negrita, size: 10, color: COLOR.zinc900 }, 7));
    }
    if (firma.cargo) {
      centrado(page, firma.cargo, firma.cx, 128.5, ajustar(firma.cargo, 220, { font: regular, size: 8.5, color: COLOR.zinc700 }, 4));
    }
    centrado(page, firma.rol, firma.cx, firma.cargo ? 117.5 : 124, { font: regular, size: 7.5, color: COLOR.zinc500, tracking: 1.2 });
  }
}

/** Pie: capacitación, puntaje, fechas, código y el QR de verificación con su URL. */
function dibujarPie(
  page: PDFPage,
  { regular, negrita }: Fuentes,
  { codigo, datos, urlVerificacion }: Omit<EntradaPdf, 'imagenes' | 'muestra'>,
): void {
  page.drawLine({ start: { x: 48, y: 106 }, end: { x: ANCHO - 48, y: 106 }, thickness: 0.5, color: COLOR.zinc200 });
  const pie: Estilo = { font: regular, size: 8.5, color: COLOR.zinc600 };
  const esInduccion = datos.clase === CERTIFICADO_INDUCCION.clase;
  const curso = lineas(esInduccion ? CERTIFICADO_INDUCCION.titulo : `Capacitación: ${datos.curso}`, 380, pie)[0] ?? '';
  page.drawText(texto(regular, curso), { x: 48, y: 87, font: regular, size: 8.5, color: COLOR.zinc600 });
  const intensidad = datos.intensidad_horas ? `  ·  Intensidad horaria: ${intensidadEnTexto(datos.intensidad_horas)}` : '';
  const puntaje = esInduccion
    ? `Puntaje de la evaluación: ${Math.round((datos.puntaje / Math.max(datos.total, 1)) * 100)} %`
    : `Puntaje evaluación: ${datos.puntaje}/${datos.total}`;
  page.drawText(texto(regular, `${puntaje}${intensidad}`), {
    x: 48,
    y: 73,
    font: regular,
    size: 8.5,
    color: COLOR.zinc600,
  });
  const formato = esInduccion ? fechaConGuiones : fechaDDMMAAAA;
  const fechas = datos.vence_el
    ? `Fecha: ${formato(datos.fecha)}  ·  Vigente hasta: ${formato(datos.vence_el)}`
    : `Fecha: ${formato(datos.fecha)}`;
  page.drawText(fechas, { x: 48, y: 59, font: regular, size: 8.5, color: COLOR.zinc600 });
  page.drawText(texto(negrita, `Código: ${codigo}`), { x: 48, y: 42, font: negrita, size: 9.5, color: COLOR.zinc900 });
  if (datos.hash_sha256) {
    page.drawText(`Huella SHA-256: ${datos.hash_sha256.slice(0, 32)}…`, { x: 48, y: 30, font: regular, size: 7, color: COLOR.zinc500 });
  }

  const ladoQr = 62;
  const xQr = ANCHO - 48 - ladoQr;
  dibujarQr(page, urlVerificacion, xQr, 38, ladoQr);
  alineadoDerecha(page, 'Verifica este certificado', xQr - 12, 80, { font: negrita, size: 8.5, color: COLOR.zinc900 });
  alineadoDerecha(page, 'Escanea el código QR o visita', xQr - 12, 67, { font: regular, size: 7.5, color: COLOR.zinc500 });
  alineadoDerecha(
    page,
    urlVerificacion,
    xQr - 12,
    56,
    ajustar(urlVerificacion, 300, { font: regular, size: 7.5, color: COLOR.zinc600 }, 5),
  );
}
