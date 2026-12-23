import assert from 'node:assert/strict'
import {crc32} from 'node:zlib'
import test from 'node:test'
import {batchBytes, batchLimit, zipOutputs} from '../public/core/batch.js'
import {detectText, sanitizeText} from '../public/core/text.js'

// Leitura independente do diretório, dos cabeçalhos e dos bytes dos membros.
async function readZip(zip) {
  assert.equal(zip.type, 'application/zip')
  const bytes = Buffer.from(await zip.arrayBuffer())
  const end = bytes.length - 22
  assert.equal(bytes.readUInt32LE(end), 0x06054b50)
  assert.equal(bytes.readUInt32LE(end + 4), 0)
  assert.equal(bytes.readUInt16LE(end + 20), 0)
  const count = bytes.readUInt16LE(end + 10)
  assert.equal(bytes.readUInt16LE(end + 8), count)
  const index = bytes.readUInt32LE(end + 16)
  assert.equal(index + bytes.readUInt32LE(end + 12), end)
  const results = []
  let central = index
  let offset = 0
  for (let i = 0; i < count; i++) {
    assert.equal(bytes.readUInt32LE(central), 0x02014b50)
    assert.equal(bytes.readUInt32LE(central + 42), offset)
    assert.equal(bytes.readUInt32LE(offset), 0x04034b50)
    assert.deepEqual(bytes.subarray(central + 6, central + 32), bytes.subarray(offset + 4, offset + 30))
    assert.equal(bytes.readUInt16LE(offset + 6), 0x0800)
    assert.equal(bytes.readUInt16LE(offset + 8), 0)
    assert.equal(bytes.readUInt16LE(offset + 10), 0)
    assert.equal(bytes.readUInt16LE(offset + 12), 0x21)
    assert.equal(bytes.readUInt16LE(offset + 28), 0)
    assert.equal(bytes.readUInt16LE(central + 32), 0)
    const size = bytes.readUInt32LE(offset + 22)
    assert.equal(bytes.readUInt32LE(offset + 18), size)
    const length = bytes.readUInt16LE(offset + 26)
    const name = bytes.toString('utf8', offset + 30, offset + 30 + length)
    assert.equal(bytes.toString('utf8', central + 46, central + 46 + length), name)
    const start = offset + 30 + length
    const data = bytes.subarray(start, start + size)
    assert.equal(bytes.readUInt32LE(offset + 14), crc32(data))
    results.push({name, data})
    offset = start + size
    central += 46 + length
  }
  assert.equal(offset, index)
  assert.equal(central, end)
  return results
}

test('ZIP determinístico, sem nomes originais, preserva bytes e não mistura mapeamentos', async () => {
  const txt = raw => new Blob([sanitizeText(raw, detectText(raw))])
  const binary = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 255])
  const entries = [
    {blob: new Blob([binary]), extension: 'png', name: 'ignorar.png'},
    {blob: txt('Olá, a@exemplo.test e b@exemplo.test'), extension: 'txt'},
    {blob: txt('b@exemplo.test'), extension: 'txt'},
    {blob: new Blob(), extension: 'txt'}
  ]
  const zip = await zipOutputs(entries)
  const members = await readZip(zip)
  assert.deepEqual(members, [
    {name: 'protegida-01.png', data: binary},
    {name: 'protegida-02.txt', data: Buffer.from('Olá, [EMAIL_01] e [EMAIL_02]')},
    {name: 'protegida-03.txt', data: Buffer.from('[EMAIL_01]')},
    {name: 'protegida-04.txt', data: Buffer.alloc(0)}
  ])
  const repeat = await zipOutputs(entries)
  assert.deepEqual(await repeat.arrayBuffer(), await zip.arrayBuffer())
})

test('ZIP rejeita nomes, tipos e lotes inválidos antes de empacotar', async () => {
  const valid = {blob: new Blob(['ok']), extension: 'txt'}
  for (const entries of [[], null, Array(batchLimit + 1).fill(valid)]) {
    await assert.rejects(zipOutputs(entries), RangeError)
  }
  for (const entries of [[null], [{}], [{...valid, extension: 'txt/../x'}], [{...valid, blob: 'raw'}]]) {
    await assert.rejects(zipOutputs(entries), TypeError)
  }
  const large = new Blob([new Uint8Array(Math.ceil(batchBytes / batchLimit))])
  await assert.rejects(zipOutputs(Array(batchLimit).fill({blob: large, extension: 'png'})), RangeError)
  const members = await readZip(await zipOutputs(Array(batchLimit).fill(valid)))
  assert.equal(members.length, batchLimit)
  assert.equal(members.at(-1).name, 'protegida-50.txt')
})
