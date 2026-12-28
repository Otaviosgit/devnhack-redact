import assert from 'node:assert/strict'
import test from 'node:test'
import {crc32, deflateRawSync} from 'node:zlib'
import {zipOutputs} from '../public/core/batch.js'
import {inspectZip} from '../public/core/zip-review.js'

// Pacotes gerados em memória. Até os itens com extensões de programa contêm
// apenas texto de teste. Nenhuma extração, gravação, execução ou consulta.
function zip(entries, comment = '') {
  const locals = [], records = []
  let offset = 0
  for (const entry of entries) {
    const spec = typeof entry === 'string' ? {name:entry} : entry
    const {name, flags=0x800, method=0, link=false, descriptor=false, signature=true, extra=Buffer.alloc(0)} = spec
    const bytes = Buffer.from(name)
    const text = Buffer.from('Exemplo inerte')
    const file = method === 8 ? deflateRawSync(text) : text
    const packed = file.length
    const size = spec.size ?? text.length
    const crc = crc32(text)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50)
    central.writeUInt16LE(0x0314, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(flags | (descriptor ? 8 : 0), 8)
    central.writeUInt16LE(method, 10)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(packed, 20)
    central.writeUInt32LE(size, 24)
    central.writeUInt16LE(bytes.length, 28)
    central.writeUInt16LE(extra.length, 30)
    if (link) central.writeUInt16LE(0xa1ff, 40)
    central.writeUInt32LE(offset, 42)
    records.unshift(central, bytes, extra) // Ordem central independente da local.

    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50)
    central.copy(local, 4, 6, 32)
    const data = Buffer.alloc(!descriptor ? 0 : signature ? 16 : 12)
    if (descriptor) {
      local.fill(0, 14, 26)
      if (signature) data.writeUInt32LE(0x08074b50)
      central.copy(data, signature ? 4 : 0, 16, 28)
    }
    locals.push(local, bytes, extra, file, data)
    offset += local.length + bytes.length + extra.length + packed + data.length
  }
  const directory = Buffer.concat(records)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  end.writeUInt16LE(Buffer.byteLength(comment), 20)
  return Buffer.concat([...locals, directory, end, Buffer.from(comment)])
}
const summary = r => r.findings.map(f => f.title).join(' ')

test('ZIP do Redact e pacotes com comentário, Deflate e descritores de dados', async () => {
  const normal = (count) => ({kind:'zip', count, complete:true, findings:[]})
  const blob = await zipOutputs([{blob:new Blob(['texto']), extension:'txt'}])
  assert.deepEqual(inspectZip(new Uint8Array(await blob.arrayBuffer())), normal(1))
  assert.deepEqual(inspectZip(zip([], 'comentário')), normal(0))
  const entries = ['arquivo.txt', {name:'ç.txt', method:8, descriptor:true}, {name:'x', descriptor:true, signature:false}]
  const bytes = zip(entries, 'A'.repeat(65535))
  const copy = Buffer.from(bytes)
  const padded = Buffer.concat([Buffer.alloc(21), bytes, Buffer.alloc(9)])
  assert.deepEqual(inspectZip(padded.subarray(21,-9)), normal(3))
  assert.deepEqual(inspectZip(bytes), normal(3))
  assert.deepEqual(bytes, copy)
})

test('Marcadores do Office, projetos de macro e outros componentes sem abrir o documento', () => {
  for (const [dir, main, base] of [['word','document','doc'], ['xl','workbook','xls'], ['ppt','presentation','ppt']]) {
    const parts = ['[Content_Types].xml', dir+'/'+main+'.xml']
    const bare = inspectZip(zip(parts))
    assert.equal(bare.kind, base+'x')
    assert.deepEqual(bare.findings, [])
    const withMacro = inspectZip(zip([...parts, dir+'/vbaProject.bin', dir+'/embeddings/objeto.bin']))
    assert.equal(withMacro.kind, base+'m')
    assert.match(summary(withMacro), /macros/)
    assert.match(summary(withMacro), /incorporado/)
  }
  const sheet = inspectZip(zip(['[Content_Types].xml','xl/workbook.xml','xl/macrosheets/sheet1.xml','xl/externalLinks/link1.xml']))
  assert.equal(sheet.kind, 'xlsm')
  assert.match(summary(sheet), /externas/)
  const mixed = inspectZip(zip(['[Content_Types].xml','word/document.xml','xl/workbook.xml']))
  assert.equal(mixed.kind,'zip')
  assert.equal(mixed.complete,false)
})

test('Indícios de aplicativo Android ou Java dependem de mais de um marcador', () => {
  assert.equal(inspectZip(zip(['AndroidManifest.xml'])).kind,'zip')
  assert.equal(inspectZip(zip(['META-INF/MANIFEST.MF'])).kind,'zip')
  for (const [kind, entries] of [['apk',['AndroidManifest.xml','classes.dex']],['jar',['META-INF/MANIFEST.MF','Pacote.class']]]) {
    const result = inspectZip(zip(entries))
    assert.equal(result.kind, kind)
    assert.match(summary(result), /aplicativo/)
  }
})

test('Nomes enganosos, caminhos, links e arquivos aninhados são sinalizados sem expor valores', () => {
  const entries = ['sub/../nome-ficticio.txt', 'nome-ficticio.JPG.LNK', 'nome-ficticio.PS1',
    'nome-ficticio.7z', {name:'nome-ficticio.txt',link:true}]
  const result = inspectZip(zip(entries, 'nome-ficticio'))
  assert.equal(result.count, entries.length)
  assert.doesNotMatch(JSON.stringify(result), /nome-ficticio|Exemplo inerte/)
  assert.equal(result.findings.filter(f => f.level === 'danger').length,2)
  assert.equal(result.findings.filter(f => /script/.test(f.title)).length,1)
  assert.match(summary(result), /compactado/)
  assert.match(summary(result), /simbólico/)
  for (const name of ['..\\bla.txt','/dados.txt','C:\\dados.txt','x\u202ey.txt']) {
    assert.ok(inspectZip(zip([name])).findings.some(f => f.level === 'danger'))
  }
  assert.deepEqual(inspectZip(zip(['normal.txt'])).findings, [])
})

test('Sinaliza proteção, nomes alternativos e tamanhos declarados sem inflar dados', () => {
  const encrypted = inspectZip(zip([{name:'ficticio.txt', flags:1}]))
  assert.equal(encrypted.complete,false)
  assert.match(summary(encrypted), /criptografia/)
  const large = inspectZip(zip([{name:'ficticio.txt', method:8, size:30*1024*1024}]))
  assert.match(summary(large), /Expansão/)
  const alternate = inspectZip(zip([{name:'ficticio.txt', extra:Buffer.from([0x75,0x70,0,0])}]))
  assert.equal(alternate.complete,false)
  assert.match(summary(alternate), /ambíguos/)
})

test('Dados inválidos, ZIP64 e limites de nomes e entradas sempre dão ressalva', () => {
  function partial(bytes) {
    const r = inspectZip(bytes)
    assert.equal(r.complete,false)
    assert.ok(r.findings.some(f => f.level === 'limit'))
  }
  const z = zip(['A.txt','B.txt'])
  for (let len=0;len<z.length;len++) partial(z.subarray(0,len))
  for (const value of [null,{},new Uint8Array(),Buffer.concat([z,Buffer.from('x')])]) partial(value)
  const central = z.readUInt32LE(z.length - 6)
  for (const at of [0,6,14,22,30,central,central+30,central+42,z.length-18,z.length-10]) {
    const copy = Buffer.from(z)
    copy[at] ^= 1
    partial(copy)
  }
  const zip64 = Buffer.from(z)
  zip64.writeUInt32LE(0xffffffff,zip64.length-6)
  partial(zip64)
  partial(zip([{name:'a',extra:Buffer.from([1,0,0,0])}]))
  partial(zip(['a'.repeat(4097)]))
  partial(zip(Array(4097).fill('ok')))
  partial(zip([{name:'a',extra:Buffer.from([1,0,99,0])}]))
})
