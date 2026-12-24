import { formatDate, formatTime } from './utils'

export type ExportFormat = 'pdf' | 'xlsx' | 'docx' | 'png'
export type ExportCell = string | number | Date | null

export interface ExportTable {
  title: string
  subtitle: string
  fileName: string
  columns: string[]
  rows: ExportCell[][]
}

/** Browsers refuse canvases much taller than 16,000 pixels. */
export const MAX_IMAGE_ROWS = 300

export function cellText(cell: ExportCell): string {
  if (cell === null) return '—'
  if (cell instanceof Date) return `${formatDate(cell.toISOString())}, ${formatTime(cell.toISOString())}`
  return String(cell)
}

/** The libraries are large, so each is only downloaded when that format is chosen. */
export async function exportTable(format: ExportFormat, table: ExportTable): Promise<void> {
  const blob = await BUILDERS[format](table)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${table.fileName}.${format}`
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

const BUILDERS: Record<ExportFormat, (table: ExportTable) => Promise<Blob>> = {
  pdf: toPdf,
  xlsx: toExcel,
  docx: toWord,
  png: toImage,
}

async function toPdf({ title, subtitle, columns, rows }: ExportTable): Promise<Blob> {
  const [{ default: pdfMake }, { default: fonts }] = await Promise.all([
    import('pdfmake/build/pdfmake'),
    import('pdfmake/build/vfs_fonts'),
  ])
  pdfMake.addVirtualFileSystem(fonts)
  return pdfMake
    .createPdf({
      pageSize: 'A4',
      pageOrientation: 'landscape',
      pageMargins: [28, 28, 28, 36],
      defaultStyle: { fontSize: 8.5 },
      info: { title },
      footer: (page: number, pages: number) => ({
        text: `Page ${page} of ${pages}`,
        alignment: 'center',
        color: '#64748b',
        fontSize: 8,
      }),
      content: [
        { text: title, fontSize: 16, bold: true },
        { text: subtitle, color: '#64748b', margin: [0, 2, 0, 10] },
        {
          layout: 'lightHorizontalLines',
          table: {
            headerRows: 1,
            dontBreakRows: true,
            widths: columns.map(() => 'auto'),
            body: [columns.map((text) => ({ text, bold: true })), ...rows.map((row) => row.map(cellText))],
          },
        },
      ],
    })
    .getBlob()
}

async function toExcel({ title, columns, rows }: ExportTable): Promise<Blob> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  const header = columns.map((value) => ({ value, fontWeight: 'bold' as const }))
  const body = rows.map((row) =>
    row.map((cell) => {
      if (cell === null) return null
      if (typeof cell === 'number') return { value: cell, type: Number }
      if (cell instanceof Date) {
        // Excel dates have no time zone: store what the clock on the wall says.
        const local = new Date(cell.getTime() - cell.getTimezoneOffset() * 60_000)
        return { value: local, type: Date, format: 'yyyy-mm-dd hh:mm' }
      }
      // Typed as text, so a name starting with "=" is never run as a formula.
      return { value: cell, type: String }
    }),
  )
  return writeXlsxFile([header, ...body], {
    sheet: title.slice(0, 31),
    stickyRowsCount: 1,
    columns: columns.map((_, i) => ({ width: columnWidth(columns, rows, i) })),
  }).toBlob()
}

const columnWidth = (columns: string[], rows: ExportCell[][], index: number) =>
  Math.min(40, rows.reduce((max, row) => Math.max(max, cellText(row[index]).length), columns[index].length) + 2)

async function toWord({ title, subtitle, columns, rows }: ExportTable): Promise<Blob> {
  const { Document, HeadingLevel, Packer, PageOrientation, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } =
    await import('docx')
  const row = (cells: string[], header = false) =>
    new TableRow({
      tableHeader: header,
      cantSplit: true,
      children: cells.map(
        (text) =>
          new TableCell({
            margins: { top: 50, bottom: 50, left: 80, right: 80 },
            shading: header ? { fill: 'E2E8F0' } : undefined,
            children: [new Paragraph({ children: [new TextRun({ text, bold: header, size: 17 })] })],
          }),
      ),
    })
  return Packer.toBlob(
    new Document({
      title,
      sections: [
        {
          properties: {
            page: {
              size: { orientation: PageOrientation.LANDSCAPE, width: 11906, height: 16838 },
              margin: { top: 720, bottom: 720, left: 720, right: 720 },
            },
          },
          children: [
            new Paragraph({ text: title, heading: HeadingLevel.HEADING_1 }),
            new Paragraph({ text: subtitle, spacing: { after: 200 } }),
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows: [row(columns, true), ...rows.map((cells) => row(cells.map(cellText)))],
            }),
          ],
        },
      ],
    }),
  )
}

async function toImage({ title, subtitle, columns, rows }: ExportTable): Promise<Blob> {
  if (rows.length > MAX_IMAGE_ROWS) {
    throw new Error(`An image fits up to ${MAX_IMAGE_ROWS} rows. Search for fewer, or choose PDF, Excel or Word.`)
  }
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw new Error('This browser could not create the image.')

  const font = '13px Inter, system-ui, sans-serif'
  const bold = `600 ${font}`
  const [pad, rowHeight, top, scale] = [24, 26, 76, 2]
  const text = rows.map((row) => row.map(cellText))
  context.font = bold
  const widths = columns.map((column, i) =>
    Math.ceil(Math.max(...[column, ...text.map((row) => row[i])].map((value) => context.measureText(value).width))) + 22,
  )
  const width = Math.max(420, widths.reduce((sum, value) => sum + value, 0) + pad * 2)
  const height = top + rowHeight * (rows.length + 1) + pad
  canvas.width = width * scale
  canvas.height = height * scale
  context.scale(scale, scale)
  context.textBaseline = 'middle'

  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, width, height)
  context.fillStyle = '#0f172a'
  context.font = '600 19px Inter, system-ui, sans-serif'
  context.fillText(title, pad, 28)
  context.fillStyle = '#64748b'
  context.font = font
  context.fillText(subtitle, pad, 52)

  const line = (cells: string[], index: number) => {
    const y = top + index * rowHeight
    if (index % 2 === 0) {
      context.fillStyle = index === 0 ? '#e2e8f0' : '#f8fafc'
      context.fillRect(pad, y, width - pad * 2, rowHeight)
    }
    context.fillStyle = '#0f172a'
    context.font = index === 0 ? bold : font
    let x = pad + 10
    cells.forEach((value, i) => {
      context.fillText(value, x, y + rowHeight / 2)
      x += widths[i]
    })
  }
  line(columns, 0)
  text.forEach((cells, i) => line(cells, i + 1))

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not create the image.'))), 'image/png'),
  )
}
