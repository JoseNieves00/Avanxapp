/** CSV que Excel en español abre directamente (separador `;` y BOM UTF-8). */
export function generarCsv(filas: (string | number)[][]): string {
  return filas
    .map((fila) =>
      fila
        .map((celda) => {
          let texto = String(celda)
          // Evita que Excel ejecute como fórmula un texto escrito por el usuario.
          if (typeof celda === 'string' && /^[=+\-@\t\r]/.test(texto)) texto = `'${texto}`
          return `"${texto.replace(/"/g, '""')}"`
        })
        .join(';'),
    )
    .join('\r\n')
}

export function descargarCsv(nombre: string, filas: (string | number)[][]): void {
  const url = URL.createObjectURL(new Blob(['\uFEFF', generarCsv(filas)], { type: 'text/csv;charset=utf-8' }))
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = nombre
  enlace.click()
  URL.revokeObjectURL(url)
}
