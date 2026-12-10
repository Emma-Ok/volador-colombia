/**
 * Muestra un PDF en la ventana ya abierta en el clic (antes de esperar la red, para que el navegador no la bloquee) o,
 * si la bloqueó, lo descarga con `nombre`.
 */
export function abrirPdf(ventana: Window | null, pdf: Blob, nombre: string): void {
  const url = URL.createObjectURL(pdf);
  if (ventana) ventana.location.href = url;
  else {
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = nombre;
    enlace.click();
  }
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
