// Somente cópias já verificadas pelo editor. ZIP STORE, com nomes neutros,
// data mínima fixa (01/01/1980) e sem campos extras, comentários ou caminhos.
export const batchLimit = 50
export const batchBytes = 256 * 1024 * 1024

const table = Uint32Array.from({length: 256}, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0)
  return n
})

async function crc32(blob) {
  // Leia em partes. O Blob final reutiliza os Blobs de saída sem precisar
  // de outro buffer em JavaScript com o tamanho total do lote.
  const reader = blob.stream().getReader()
  let crc = 0xffffffff
  try {
    while (true) {
      const {done, value} = await reader.read()
      if (done) break
      for (let i = 0; i < value.length; i++) crc = table[(crc ^ value[i]) & 255] ^ (crc >>> 8)
    }
    return (crc ^ 0xffffffff) >>> 0
  } finally {
    reader.releaseLock()
  }
}

function fileHeader(name, size, crc, offset) {
  const central = offset !== undefined
  const header = new Uint8Array((central ? 46 : 30) + name.length)
  const view = new DataView(header.buffer)
  view.setUint32(0, central ? 0x02014b50 : 0x04034b50, true)
  if (central) {
    view.setUint16(4, 20, true)
    view.setUint32(42, offset, true)
  }
  const base = central ? 6 : 4
  view.setUint16(base, 20, true)              // Versão necessária
  view.setUint16(base + 2, 0x0800, true)     // UTF-8
  view.setUint16(base + 8, 0x0021, true)     // Data DOS
  view.setUint32(base + 10, crc, true)
  view.setUint32(base + 14, size, true)
  view.setUint32(base + 18, size, true)
  view.setUint16(base + 22, name.length, true)
  header.set(name, central ? 46 : 30)
  return header
}

export async function zipOutputs(entries) {
  if (!Array.isArray(entries) || !entries.length || entries.length > batchLimit) {
    throw new RangeError(`Selecione de 1 a ${batchLimit} cópias para o ZIP.`)
  }
  let total = 0
  const encoder = new TextEncoder()
  const files = Array.from(entries, (entry, i) => {
    const {blob, extension} = entry ?? {}
    if (!(blob instanceof Blob) || typeof extension !== 'string' || !/^(?:png|txt|mp3|wav|wave|flac|avi|mp4|mov|m4[abv]|qt|mkv|webm|mka|weba|zip|docx|xlsx|pptx|pdf|svg|tiff?|gif|eml|vcf|vcard|ics)$/.test(extension)) {
      throw new TypeError('O lote aceita apenas formatos de saída compatíveis.')
    }
    total += blob.size
    if (total > batchBytes) throw new RangeError('As cópias excedem 256 MiB. Divida o lote.')
    const name = encoder.encode(`protegida-${String(i + 1).padStart(2, '0')}.${extension}`)
    return {blob, name}
  })
  const parts = []
  const directory = []
  let offset = 0
  let directorySize = 0
  for (const {blob, name} of files) {
    const crc = await crc32(blob)
    const local = fileHeader(name, blob.size, crc)
    const central = fileHeader(name, blob.size, crc, offset)
    parts.push(local, blob)
    directory.push(central)
    directorySize += central.length
    offset += local.length + blob.size
  }
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, files.length, true)
  end.setUint16(10, files.length, true)
  end.setUint32(12, directorySize, true)
  end.setUint32(16, offset, true)
  return new Blob([...parts, ...directory, end], {type: 'application/zip'})
}
