import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempDisposableSync, readdirSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readLocalFile, scanBytes, scanStream, nativeLimit } from '../proximas/cli/antivirus.mjs'

// Nenhuma amostra real ou assinatura de teste antivírus. O processo sintético
// só lê bytes da cópia ou do pipe, calcula o SHA-256 e devolve texto controlado.
const script = fileURLToPath(new URL('../proximas/cli/antivirus.mjs', import.meta.url))
const fakeTemp = dirname(fileURLToPath(import.meta.url))
const executable = join(fakeTemp, process.platform === 'win32' ? 'clamscan.exe' : 'clamscan')
const sample = Buffer.from([0, 65, 13, 10, 128, 26, 0, 255, 66])
const digest = createHash('sha256').update(sample).digest('hex')
function summary(size, hash, copy) {
  return [
    (copy || 'stdin') + ': OK', (copy || 'pasta fictícia') + ' FileHash: ' + hash + ' (sha2-256)', '',
    '----------- SCAN SUMMARY -----------',
    'Known viruses: 1000',
    'Engine version: 1.5.5',
    'Scanned directories: 0',
    'Scanned files: ' + (copy ? 1 : 2),
    'Infected files: 0',
    'Data scanned: ' + size + ' B',
    'Data read: ' + size + ' B (ratio 1.00:1)',
    'Time: 0.510 sec (0 m 0 s)',
    'Start Date: 2026:01:01 00:00:00',
    'End Date:   2026:01:01 00:00:01', ''
  ].join('\r\n')
}
const valid = summary(sample.length, digest)
const run = (stdout, opts = {}, bytes = sample) =>
  scanBytes(bytes, executable, fakeTemp, () => ({ status: 0, stdout, stderr: '', ...opts }), false).result

function checkTransport(useFile) {
  let invocation
  // Exercita a seleção padrão da plataforma local e força a outra no simulador.
  const override = useFile === (process.platform === 'win32') ? undefined : useFile
  const result = scanBytes(sample, executable, fakeTemp, (program, args, options) => {
    invocation = {program, args, options, files:readdirSync(options.env.TEMP)}
    return spawnSync(process.execPath, ['--input-type=module', '-e', [
      'import {readFileSync} from "node:fs"',
      'import {createHash} from "node:crypto"',
      summary.toString(),
      'const copy=process.argv[1]==="-" ? null : process.argv[1]',
      'const bytes=readFileSync(copy || 0)',
      'process.stdout.write(summary(bytes.length,createHash("sha256").update(bytes).digest("hex"),copy))'
    ].join('\n'), '--', args.at(-1)], options)
  }, override)
  assert.deepEqual(result, {result:'none', cleanupFailed:false})
  const {program, args, options, files} = invocation
  const temporary = options.env.TEMP
  assert.equal(dirname(temporary), fakeTemp)
  assert.match(basename(temporary), /^redact-av-[A-Za-z0-9]{6}$/)
  assert.equal(existsSync(temporary), false)
  assert.equal(program, executable)
  assert.equal(options.shell, false)
  assert.equal(options.windowsHide, true)
  if (useFile) {
    const copy = args.at(-1)
    assert.equal(dirname(copy), temporary)
    assert.match(basename(copy), /^input-[0-9a-f-]{36}\.bin$/)
    assert.deepEqual(files, [basename(copy)])
    assert.equal(options.input, undefined)
    assert.deepEqual(options.stdio, ['ignore','pipe','pipe'])
  } else {
    assert.equal(args.at(-1), '-')
    assert.deepEqual(files, [])
    assert.equal(options.input, sample)
    assert.equal(options.stdio, 'pipe')
  }
  assert.equal(options.maxBuffer, 65536)
  assert.equal(options.timeout, 120000)
  assert.equal(options.killSignal, 'SIGKILL')
  assert.ok(Object.keys(options.env).every(k => ['LC_ALL','TEMP','TMP','TMPDIR','SystemRoot'].includes(k)))
  for (const option of ['--official-db-only=yes','--fail-if-cvd-older-than=3','--alert-exceeds-max=yes',
    '--alert-encrypted=yes','--tempdir=' + temporary,'--log-hash','--hash-alg=sha2-256',
    '--follow-file-symlinks=0','--follow-dir-symlinks=0']) assert.ok(args.includes(option))
  assert.doesNotMatch(args.join(' '), /--(?:remove|copy|move|log=|leave-temps|hash-hint)/)
}

test('Antivírus opcional · bytes intactos por stdin em POSIX', () => checkTransport(false))
test('Antivírus opcional · bytes intactos por cópia binária exclusiva no Windows', () => checkTransport(true))

test('Antivírus opcional · um único arquivo identificado nas duas linhas e limpeza após falha', () => {
  const folders = new Set()
  for (const [change, expected] of [
    [s => s.replace(': OK', '.outro: OK'), 'incomplete'],
    [s => s.replace(' FileHash:', '.outro FileHash:'), 'incomplete'],
    [s => s.replace('Scanned files: 1','Scanned files: 2'), 'incomplete'],
    [s => s.replace(digest, '0'.repeat(64)), 'incomplete'],
    [() => valid, 'incomplete'],
    [() => { throw new Error('falha simulada') }, 'incomplete'],
    [() => 'sintético: Alerta.Ficticio FOUND\n', 'detection']
  ]) {
    let temporary
    const state = scanBytes(sample, executable, fakeTemp, (_, args) => {
      const copy = args.at(-1)
      temporary = dirname(copy)
      writeFileSync(join(temporary,'residuo-ficticio.txt'), 'resíduo fictício')
      return {status:0, stderr:'', stdout:change(summary(sample.length,digest,copy))}
    }, true)
    assert.deepEqual(state, {result:expected, cleanupFailed:false})
    assert.ok(temporary && !folders.has(temporary))
    assert.equal(existsSync(temporary), false)
    folders.add(temporary)
  }
})

test('Antivírus opcional · alerta distinto de limites e criptografia', () => {
  for (const marker of ['Limits.Exceeded.MaxFileSize','Encrypted.Zip','Broken.Executable']) {
    assert.equal(run('stdin: Heuristics.' + marker + ' FOUND\n', {status: 1}), 'skipped')
  }
  assert.equal(run('stdin: Indicador.Ficticio FOUND\n', {status: 1}), 'detection')
  assert.equal(run('stdin: Heuristics.Encrypted.Zip FOUND\nstdin: Indicador.Ficticio FOUND\n'), 'detection')
  assert.equal(run(valid, {status: 1}), 'detection')
  assert.equal(run(valid.replace('Infected files: 0','Infected files: 1')), 'detection')
  assert.equal(run(valid, {status: 2,stderr:'stdin: Indicador.Ficticio FOUND\n'}), 'detection')
})

test('Antivírus opcional · relatório incompleto, alertas operacionais e tamanho divergente impedem sucesso', () => {
  for(const text of ['', 'stdin: OK', 'WARNING: database\n' + valid, valid + 'Total errors: 1\n',
    valid.replace('Known viruses: 1000','Known viruses: 0'),
    valid.replace('Engine version: 1.5.5','Engine version: 1.4.0'),
    valid.replace('Scanned files: 2','Scanned files: 0'),
    valid.replace('Data scanned: 9 B','Data scanned: 0 B'),
    valid.replace('Data read: 9 B','Data read: 7 B'),
    valid.replace('stdin: OK','stdin: ERROR'),
    valid.replace(digest, '0'.repeat(64)),
    valid.replace(digest, ''), valid.replace('Time:','Time out:'), valid + valid
  ]) assert.equal(run(text), 'incomplete')
  for(const opts of [{status: 2}, {signal: 'SIGTERM'}, {status: null}, {stderr:'Warning'},
    {error:{code:'ENOENT'}}, {error:{code:'ENOBUFS'}}]) assert.equal(run(valid,opts),'incomplete')
  assert.equal(run(valid, {error: {code:'ETIMEDOUT'}}), 'timeout')
  assert.equal(run(valid.replace('Scanned files: 2','Scanned files: 1')), 'none')
  const long = Buffer.alloc(2048, 65)
  const largeReport = summary(long.length,createHash('sha256').update(long).digest('hex')).replaceAll('2048 B','2.00 KiB')
  assert.equal(run(largeReport, {}, long),'none')
})

test('Antivírus opcional · limite da entrada e timeout sem chamar o ClamAV real', () => {
  const fixture = mkdtempDisposableSync(join(fakeTemp,'redact-av-teste-'))
  try {
    const file = join(fixture.path,'dados.bin')
    const empty = join(fixture.path,'vazio.bin')
    writeFileSync(file,sample)
    writeFileSync(empty,'')
    assert.deepEqual(readLocalFile(file,empty),sample)
    assert.equal(readLocalFile(file,file),undefined)
    assert.equal(readLocalFile(empty,file),undefined)
    assert.equal(readLocalFile(fixture.path,file),undefined)
    assert.equal(readLocalFile('//invalido/exemplo',file),undefined)
  } finally {
    fixture.remove()
  }
  let launched = false
  for(const bytes of [Buffer.alloc(0),Buffer.alloc(64*1024*1024+1)]) {
    assert.equal(scanBytes(bytes, executable, fakeTemp, () => { launched = true }).result, 'input')
  }
  assert.equal(launched, false)
  let temporary
  const state = scanBytes(sample, executable, fakeTemp, (_command,_args,opts) => {
    temporary = opts.env.TEMP
    return spawnSync(process.execPath, ['-e','setInterval(()=>{},1000)'], {...opts, timeout:200})
  }, true)
  assert.deepEqual(state, {result:'timeout', cleanupFailed:false})
  assert.ok(temporary && !existsSync(temporary))
})

test('Antivírus em fluxo · bloqueia tamanho divergente, falha e cancelamento durante a cópia', async () => {
  const root = mkdtempDisposableSync(join(fakeTemp,'redact-fluxo-'))
  let started = false
  const scan = (chunks,length,controller=new AbortController()) =>
    scanStream(chunks,{length,signal:controller.signal},executable,root.path,()=>{started=true})
  try {
    for(const size of [0,nativeLimit+1,-1,1.5])assert.equal((await scan([sample],size)).result,'input')
    for(const size of [sample.length+1,sample.length-1])assert.equal((await scan([sample],size)).result,'incomplete')
    async function* partial(){yield sample;throw Error('Leitura interrompida')}
    assert.equal((await scan(partial(),sample.length+1)).result,'incomplete')
    const controller = new AbortController()
    async function* cancel(){yield sample;controller.abort();yield sample}
    assert.equal((await scan(cancel(),sample.length*2,controller)).result,'incomplete')
    assert.equal(started,false)
    assert.deepEqual(readdirSync(root.path),[])
  } finally {root.remove()}
})

test('Antivírus em fluxo · encerra o processo antes da limpeza e limita a resposta', {timeout:12000}, async () => {
  const root = mkdtempDisposableSync(join(fakeTemp,'redact-fluxo-'))
  try {
    for(const mode of ['abort','output','error']){
      const controller = new AbortController()
      let closed = false
      const result = await scanStream([sample],{length:sample.length,signal:controller.signal},executable,root.path,
        (_,args,params)=>{
          assert.ok(existsSync(args.at(-1)))
          assert.ok(args.includes('--max-filesize=80M'))
          assert.ok(args.includes('--max-scansize=256M'))
          const code = mode==='output' ? 'process.stdout.write("x".repeat(100000))' : 'setInterval(()=>{},1000)'
          const child = spawn(mode==='error' ? join(root.path,'ausente.exe') : process.execPath,['-e',code],params)
          child.once('close',()=>{closed=true})
          if(mode==='abort')child.once('spawn',()=>controller.abort())
          return child
        })
      assert.deepEqual(result,{result:'incomplete',hash:digest,cleanupFailed:false})
      assert.equal(closed,true)
      assert.deepEqual(readdirSync(root.path),[])
    }
  } finally {root.remove()}
})

test('Antivírus opcional · recusa parâmetros extras e motor não configurado sem ecoar a entrada', () => {
  const name = 'nome-ficticio-privado.bin'
  for (const args of [[], ['--arquivo',name], ['--arquivo',name,'--opcao'], ['--ajuda']]) {
    const cli = spawnSync(process.execPath, [script,...args], {
      windowsHide:true, timeout:5000, env:{ SystemRoot:process.env.SystemRoot, REDACT_CLAMSCAN:'./caminho-ficticio/clamscan' }
    })
    assert.ifError(cli.error)
    assert.equal(cli.status, args[0] === '--ajuda' ? 0 : 2)
    assert.equal(cli.stdout.length, 0)
    const err = cli.stderr.toString('utf8')
    assert.doesNotMatch(err, /nome-ficticio|caminho-ficticio|--opcao|[a-f0-9]{64}/i)
    if (args.length === 2) assert.match(err,/Inconclusivo/)
    else assert.match(err,/Uso/)
  }
})
