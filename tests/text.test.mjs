import assert from 'node:assert/strict'
import test from 'node:test'
import {
  detectText, labels, rangeLimit, sanitizeText, textLimit, verifyText
} from '../public/core/text.js'

const sanitize = text => sanitizeText(text, detectText(text))
function check(raw, expected) {
  const output = sanitize(raw)
  assert.equal(output, expected)
  assert.deepEqual(verifyText(output), [])
}

test('achados ordenados, com índices UTF-16, sem valores ou campos de relatório', () => {
  const raw = '🔒 teste@exemplo.test token="amostra"'
  const results = detectText(raw)
  assert.deepEqual(results, [
    {start: 3, end: 21, type: 'EMAIL', label: labels.EMAIL},
    {start: 29, end: 36, type: 'SEGREDO', label: labels.SEGREDO}
  ])
  assert.equal(JSON.stringify(results).includes('amostra'), false)
  assert.equal(JSON.stringify(results).includes('exemplo.test'), false)
})

test('repetições, numeração por tipo e preservação de tabulação, CRLF e espaços', () => {
  const raw = '  🔎 Ágata+ops@exemplo.test, 192.0.2.2\r\n\tsegundo@exemplo.test\r\n  Ágata+ops@exemplo.test 192.0.2.2 '
  check(raw, '  🔎 [EMAIL_01], [IP_01]\r\n\t[EMAIL_02]\r\n  [EMAIL_01] [IP_01] ')
  const reversed = detectText(raw).reverse()
  assert.equal(sanitizeText(raw, reversed), sanitize(raw))
  assert.equal(reversed[0].type, 'IP')
  check("ana.d'oliveira@exemplo.test, 'outro@exemplo.test'", "[EMAIL_01], '[EMAIL_02]'")
})

test('logs de rede, IPv4, IPv6, IPv4 mapeado e endereço físico', () => {
  check('2026-06-13T12:22:00Z src=203.0.113.42:80 dst=[2001:db8::1]:443\n' +
    '::1 2001:db8:abcd:0:0:0:0:1 ::ffff:192.0.2.6 aa:bb:00:11:22:33',
    '2026-06-13T12:22:00Z src=[IP_01]:80 dst=[[IP_02]]:443\n[IP_03] [IP_04] [IP_05] [MAC_01]')
  assert.deepEqual(detectText('256.2.3.4 1.2.3.4.5 12:31:00 2001:db8::0::1 00:00:xz:11:22:33'), [])
  check('fe80::1%eth0 ts=1741234567', '[IP_01] ts=1741234567')
})

test('documentos, telefone e cartão adjacentes, com e sem pontuação', () => {
  check('123.456.789-00 (11) 91234-5678 4111 1111 1111 1111', '[CPF_01] [TELEFONE_01] [CARTAO_01]')
  check('12345678909 11.222.333/0001-81 11222333000181', '[CPF_01] [CNPJ_01] [CNPJ_02]')
  check('CPF: 12345678900\nCNPJ=00000000000000', 'CPF: [CPF_01]\nCNPJ=[CNPJ_01]')
  check('+55 (11) 91234-5678; 4111111111111111; 3782-822463-10005', '[TELEFONE_01]; [CARTAO_01]; [CARTAO_02]')
  check('Telefone: 1134567890 (11) 1234-5678', 'Telefone: [TELEFONE_01] [TELEFONE_02]')
  assert.deepEqual(detectText('00000000000 00000000000000 4111111111111110'), [])
})

test('segredos em código, .env, JSON e flags de linha de comando', () => {
  check('const token = `primeira linha\nsegunda linha`;', 'const token = `[SEGREDO_01]`;')
  check('const apiKey = "amostra de teste";\nDB_PASSWORD=abc&def;ghi\n' +
    '{"senha":"um \\"exemplo\\"", "accessToken":"amostra de teste"}\napp --token amostra --secret "abc&def;ghi"',
    'const apiKey = "[SEGREDO_01]";\nDB_PASSWORD=[SEGREDO_02]\n' +
    '{"senha":"[SEGREDO_03]", "accessToken":"[SEGREDO_01]"}\napp --token [SEGREDO_04] --secret "[SEGREDO_02]"')
})

test('cabeçalhos e outras sequências de segredos, sem sobreposições', () => {
  check('Authorization: Bearer demo.amostra\r\nCookie: sess=demo; chave=x\r\nSet-Cookie: t=1; Path=/\r\n' +
    'Authorization: Basic ZXhlbXBsbw==\r\nBearer demo.amostra',
    'Authorization: Bearer [SEGREDO_01]\r\nCookie: [SEGREDO_02]\r\nSet-Cookie: [SEGREDO_03]\r\n' +
    'Authorization: Basic [SEGREDO_04]\r\nBearer [SEGREDO_01]')
  check('eyJteste.payload.amostra ghp_exemploexemplo sk-test-000000000',
    '[SEGREDO_01] [SEGREDO_02] [SEGREDO_03]')
  check('password=contato@exemplo.test', 'password=[SEGREDO_01]')
  check('-----BEGIN PRIVATE KEY-----\namostra\n-----END PRIVATE KEY-----\nresto', '[SEGREDO_01]\nresto')
  check('-----BEGIN RSA PRIVATE KEY-----\nsem fim', '[SEGREDO_01]')
})

test('URLs preservam protocolo, host, caminho e outros parâmetros', () => {
  check('postgres://user:demo@db.example.test/app?token=valor&x=1&key=demo',
    'postgres://[SEGREDO_01]@db.example.test/app?token=[SEGREDO_02]&x=1&key=[SEGREDO_03]')
})

test('revisão manual substitui somente os intervalos escolhidos e detecta pendências', () => {
  const raw = 'Exemplo 192.0.2.6 demo@exemplo.test'
  const output = sanitizeText(raw, [{start: 0, end: 7}, detectText(raw)[1]])
  assert.equal(output, '[MANUAL_01] 192.0.2.6 [EMAIL_01]')
  assert.deepEqual(verifyText(output), [{start: 12, end: 21, type: 'IP', label: labels.IP}])
  assert.equal(sanitizeText(raw, []), raw)
  assert.equal(sanitizeText('aaba', [{start: 0, end: 1}, {start: 1, end: 2}, {start: 3, end: 4}]),
    '[MANUAL_01][MANUAL_01]b[MANUAL_01]')
})

test('não mistura arquivos, não colide com identificadores presentes e não interpreta marcação', () => {
  check('[EMAIL_01] a@exemplo.test b@exemplo.test', '[EMAIL_01] [EMAIL_02] [EMAIL_03]')
  check('b@exemplo.test a@exemplo.test', '[EMAIL_01] [EMAIL_02]')
  check('<img src=x onerror="exemplo()">d@exemplo.test</img>', '<img src=x onerror="exemplo()">[EMAIL_01]</img>')
  check('token=[SEGREDO_01] token=[SEGREDO_01]resto', 'token=[SEGREDO_01] token=[SEGREDO_02]')
  check('', '')
})

test('erros não incluem originais e limites nunca truncam silenciosamente', () => {
  for (const input of [null, 1, 'abc\0demo', 'demo\ud800', 'demo\udfff']) {
    assert.throws(() => detectText(input), TypeError)
    assert.throws(() => verifyText(input), TypeError)
  }
  assert.throws(() => detectText('a'.repeat(textLimit + 1)), RangeError)
  assert.throws(() => detectText('a@x.test '.repeat(rangeLimit + 1)), RangeError)
  assert.throws(() => sanitizeText('a', Array(rangeLimit + 1).fill({start: 0, end: 1})), RangeError)
  for (const ranges of [
    [{start: -1, end: 1}], [{start: 1, end: 1}], [{start: 0, end: 10}],
    [{start: 0, end: 2.5}], [{start: 0, end: 3}, {start: 1, end: 2}],
    [{start: 0, end: 1, type: '__proto__'}], [{start: 0, end: 5}], [{start: 5, end: 6}]
  ]) assert.throws(() => sanitizeText('demo🔒', ranges), e => e instanceof RangeError && !e.message.includes('demo'))
  assert.equal(sanitizeText('demo🔒', [{start: 4, end: 6}]), 'demo[MANUAL_01]')
  if ('input' in RegExp) assert.equal(RegExp.input, '')
})

test('textos longos e repetitivos não quebram a varredura', () => {
  for (const unit of ['a', '.', 'a1', '0', '   ', 'Á', 'a-a-a.', "a'", "a''"]) {
    assert.deepEqual(detectText(unit.repeat(Math.floor(textLimit / unit.length))), [])
  }
  check('senha="' + 'a'.repeat(textLimit - 7), 'senha="[SEGREDO_01]')
  const repeated = 'a@x.test '.repeat(rangeLimit)
  check(repeated, '[EMAIL_01] '.repeat(rangeLimit))
})
