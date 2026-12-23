import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { rangeLimit, textLimit } from '../public/core/text.js'

const cli = fileURLToPath(new URL('../proximas/cli/redact.mjs', import.meta.url))
const sample = '🔒 teste@exemplo.test\r\nIP=192.0.2.19\r\ncontato=teste@exemplo.test\r\nsenha="valor fictício"'

function run(input, ...args) {
  const child = spawnSync(process.execPath, [cli, ...args], {
    input, windowsHide: true, timeout: 10000, maxBuffer: 2_000_000
  })
  assert.ifError(child.error)
  assert.equal(child.signal, null)
  const report = child.stderr.toString('utf8')
  assert.doesNotMatch(report, /fictício|amostra|exemplo\.test|192\.0\.2|🔒|[\\/]|\.mjs|\bat\b/u)
  return { code: child.status, output: child.stdout, report }
}

test('CLI sem opções escreve apenas contagens por tipo em stderr', () => {
  const {code, output, report} = run(sample)
  assert.equal(code, 0)
  assert.equal(output.length, 0)
  assert.match(report, /^(?:[A-Z]+ \d+\n)+$/)
  assert.match(report, /^EMAIL 2$/m)
  assert.match(report, /^IP 1$/m)
  assert.match(report, /^SEGREDO 1$/m)
  assert.match(report, /^CPF 0$/m)
  assert.doesNotMatch(report, /MANUAL/)
})

test('CLI sanitiza só por opção explícita, conserva UTF-8, BOM e CRLF e não acrescenta linhas', () => {
  const {code, output, report} = run('\uFEFF' + sample, '--sanitizar')
  assert.equal(code, 0)
  assert.deepEqual(output, Buffer.from('\uFEFF🔒 [EMAIL_01]\r\nIP=[IP_01]\r\ncontato=[EMAIL_01]\r\nsenha="[SEGREDO_01]"'))
  assert.match(report, /Revise manualmente/)
})

test('CLI bloqueia texto sem alterações ou com achado revelado pela primeira substituição', () => {
  for (const raw of ['', 'amostra livre', 'teste@exemplo.test192.0.2.19']) {
    const {code, output, report} = run(raw, '--sanitizar')
    assert.equal(code, 3)
    assert.equal(output.length, 0)
    assert.match(report, /manualmente/)
    assert.match(report, raw.includes('@') ? /Ainda há achados/ : /Nenhum trecho/)
  }
})

test('CLI recusa UTF-8 truncado, NUL, excesso de tamanho e excesso de achados sem saída parcial', () => {
  for (const raw of [
    Buffer.concat([Buffer.from(sample), Buffer.from([0xe2, 0x82])]),
    sample + '\0',
    sample + 'A'.repeat(textLimit),
    'teste@exemplo.test '.repeat(rangeLimit + 1)
  ]) {
    const {code, output, report} = run(raw, '--sanitizar')
    assert.equal(code, 2)
    assert.equal(output.length, 0)
    assert.match(report, /UTF-8/)
  }
})

test('CLI não aceita nomes de arquivos, argumentos extras ou opções repetidas', () => {
  for (const args of [['amostra.log'], ['--sanitizar','pasta/amostra.log'], ['--sanitizar','--sanitizar']]) {
    const {code, output, report} = run(sample, ...args)
    assert.equal(code, 2)
    assert.equal(output.length, 0)
    assert.match(report, /Opção inválida/)
  }
  const help = run('', '--ajuda')
  assert.equal(help.code, 0)
  assert.equal(help.output.length, 0)
  assert.match(help.report, /--sanitizar/)
})
