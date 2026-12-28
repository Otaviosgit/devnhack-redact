// Complemento opcional. A CLI e o auxiliar local usam a mesma validação de saída.
import { spawn, spawnSync } from 'node:child_process'
import { open, statfs } from 'node:fs/promises'
import { createHash, randomUUID } from 'node:crypto'
import { closeSync, constants, fstatSync, lstatSync, mkdtempDisposableSync, openSync, readSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'

const windows = process.platform === 'win32'
// A CLI experimental mantém o limite de memória anterior. O auxiliar do
// navegador usa somente a via em fluxo, com armazenamento temporário local.
const maxBytes = 64 * 1024 * 1024
export const nativeLimit = 1024 * 1024 * 1024
const standard = windows ? 'C:\\Program Files\\ClamAV\\clamscan.exe' : '/usr/bin/clamscan'
const message = {
  missing: 'Inconclusivo. Instale uma versão compatível do ClamAV com a base oficial local ou confira REDACT_CLAMSCAN.',
  input: 'Inconclusivo. Forneça um arquivo local regular, não vazio, sem alterações durante a leitura e com até 64 MiB.',
  skipped: 'Inconclusivo. O motor indicou uma limitação, criptografia ou problema de formato. Não abra o arquivo.',
  incomplete: 'Inconclusivo. Confira a versão do motor, a atualização da base oficial e os limites de leitura. Não abra o arquivo.',
  timeout: 'Inconclusivo. A análise excedeu o tempo máximo. Não abra o arquivo.',
  detection: 'Alerta do ClamAV. Não abra o arquivo. Confirme a origem e procure orientação de segurança. Pode haver falso positivo.',
  none: 'O ClamAV não indicou ameaça nos bytes conferidos com as assinaturas locais. Isso não garante que o arquivo seja seguro.'
}

function local(path) {
  return typeof path === 'string' && path && !/^[\\/]{2}/.test(path) &&
    (!windows || /^[a-z]:[\\/][^:]+$/i.test(path))
}

// Nunca encontra o programa pelo PATH, pelo diretório atual ou pelo nome da entrada.
function scanner() {
  const program = process.env.REDACT_CLAMSCAN ?? standard
  if (!isAbsolute(program) || !local(program) || basename(program).toLowerCase() !== basename(standard).toLowerCase()) return
  const file = realpathSync(program)
  if (local(file) && lstatSync(file).isFile()) return file
}

export function readLocalFile(name, executable) {
  if (/^[\\/]{2}/.test(name) || !name) return
  const path = resolve(name)
  if (!local(path) || !lstatSync(path).isFile() || !local(realpathSync(path))) return
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | (constants.O_NONBLOCK || 0))
  try {
    const before = fstatSync(fd)
    const program = lstatSync(executable)
    if (program.dev === before.dev && program.ino === before.ino) return
    if (!before.isFile() || !before.size || before.size > maxBytes) return
    const bytes = Buffer.alloc(before.size)
    let offset = 0
    while (offset < bytes.length) {
      const n = readSync(fd, bytes, offset, bytes.length - offset, null)
      if (!n) return
      offset += n
    }
    const after = fstatSync(fd)
    if (before.size === after.size && before.mtimeMs === after.mtimeMs && before.ctimeMs === after.ctimeMs) return bytes
  } finally {
    closeSync(fd)
  }
}

function consistentLength(line, size) {
  const match = /^Data read: (\d+(?:\.\d{2})?) (B|KiB|MiB|GiB) \(ratio \d+\.\d{2}:1\)$/.exec(line)
  if (!match) return false
  const divisor = {B: 1, KiB: 1024, MiB: 1048576, GiB: 1073741824}[match[2]]
  return Math.abs(size / divisor - Number(match[1])) <= (divisor === 1 ? 0 : 0.005001)
}

// Perfil de saída do clamscan 1.5. Compare o SHA-256 retornado pelo motor com
// o da leitura original. Nomes e hashes não saem do processo de análise.
function assess(child, size, digest, copy) {
  const output = child.stdout?.toString('utf8') ?? ''
  const stderr = child.stderr?.toString('utf8') ?? ''
  const alerts = (output + '\n' + stderr).split(/\r?\n/).filter(line => / FOUND$/.test(line))
  const limited = alerts.length && alerts.every(line => /: Heuristics\.(Limits|Encrypted|Broken)\b/i.test(line))
  if (limited) return 'skipped'
  if (child.status === 1 || alerts.length || /^Infected files: [1-9]/m.test(output)) return 'detection'
  if (child.error?.code === 'ETIMEDOUT') return 'timeout'
  if (child.status !== 0 || child.error || child.signal || stderr.trim()) return 'incomplete'

  const lines = output.split(/\r?\n/).filter(Boolean)
  const hash = /^(.+) FileHash: ([a-f0-9]{64}) \(sha2-256\)$/i.exec(lines[1])
  if (!hash || (copy && hash[1] !== copy) || hash[2].toLowerCase() !== digest) return 'incomplete'
  // O modo stdin do 1.5.5 pode contar uma entrada duas vezes. A leitura de
  // arquivo pelo caminho deve mencionar a mesma cópia no OK e no FileHash.
  const count = copy ? /^Scanned files: 1$/ : /^Scanned files: [12]$/
  const scanned = /^Data scanned: (\d+(?:\.\d{2})?) (B|KiB|MiB|GiB)$/.exec(lines[8])
  const date = /^\d{4}:\d\d:\d\d \d\d:\d\d:\d\d$/
  if (lines.length !== 13 || lines[0] !== (copy || 'stdin') + ': OK' ||
      lines[2] !== '----------- SCAN SUMMARY -----------' ||
      !/^Known viruses: [1-9]\d*$/.test(lines[3]) ||
      !/^Engine version: 1\.5\.\d+[\w.-]*$/.test(lines[4]) ||
      lines[5] !== 'Scanned directories: 0' || !count.test(lines[6]) ||
      lines[7] !== 'Infected files: 0' ||
      !scanned || Number(scanned[1]) <= 0 || !consistentLength(lines[9], size) ||
      !/^Time: \d+\.\d+ sec \(\d+ m \d+ s\)$/.test(lines[10]) ||
      !lines[11].startsWith('Start Date: ') || !date.test(lines[11].slice(12)) ||
      !lines[12].startsWith('End Date: ') || !date.test(lines[12].slice(10).trimStart())) return 'incomplete'
  return 'none'
}

function options(executable, temporary, copy, size) {
  // Não eleve os limites de expansão ao verificar entradas pequenas.
  const large = size > maxBytes
  const args = [
    '--stdout', '--official-db-only=yes', '--fail-if-cvd-older-than=3',
    '--alert-exceeds-max=yes', '--alert-encrypted=yes', '--alert-broken=yes',
    large ? '--max-filesize=1025M' : '--max-filesize=80M',
    large ? '--max-scansize=1536M' : '--max-scansize=256M', '--max-files=5000',
    '--max-recursion=12', large ? '--max-scantime=180000' : '--max-scantime=60000', '--log-hash',
    '--hash-alg=sha2-256', '--tempdir=' + temporary,
    '--follow-file-symlinks=0', '--follow-dir-symlinks=0', copy || '-'
  ]
  const env = { LC_ALL: 'C', TEMP: temporary, TMP: temporary, TMPDIR: temporary }
  if (windows) env.SystemRoot = process.env.SystemRoot
  return {args, timeout: large ? 240000 : 120000, params: {
    stdio: ['ignore', 'pipe', 'pipe'], shell: false, windowsHide: true, cwd: dirname(executable), env
  }}
}

function invoke(bytes, executable, temporary, run, useFile) {
  // No Windows o caminho de arquivo ativa O_BINARY no ClamAV. Substitui a
  // cópia interna de stdin e evita possíveis traduções de CRLF ou Ctrl+Z.
  const copy = useFile ? join(temporary, 'input-' + randomUUID() + '.bin') : null
  if (copy) writeFileSync(copy, bytes, {flag: 'wx', mode: 0o600})
  const {args, timeout, params} = options(executable, temporary, copy, bytes.length)
  const child = run(executable, args, {
    ...params, ...(copy ? {} : {input: bytes, stdio: 'pipe'}),
    timeout, killSignal: 'SIGKILL', maxBuffer: 65536
  })
  return assess(child, bytes.length, createHash('sha256').update(bytes).digest('hex'), copy)
}

// O executor e o tipo de entrada são injetáveis nos testes. A linha de
// comando não recebe parâmetros para o processo filho ou para a pasta.
export function scanBytes(bytes, executable, root, run = spawnSync, useFile = windows) {
  let result = 'incomplete', cleanupFailed = false, temp
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > maxBytes) return {result: 'input', cleanupFailed}
  try {
    if (!local(root) || !isAbsolute(root) || !local(realpathSync(root))) return {result, cleanupFailed}
    temp = mkdtempDisposableSync(join(root, 'redact-av-'))
    result = invoke(bytes, executable, temp.path, run, useFile)
  } catch {
    result = 'incomplete'
  } finally {
    try { temp?.remove() } catch {
      cleanupFailed = true
      if (result === 'none') result = 'incomplete'
    }
  }
  return {result, cleanupFailed}
}

// Aguarde o fechamento dos canais do processo antes de tentar apagar o
// temporário. O limite de saída também protege contra relatórios anormais.
function runLocal(executable, plan, signal, launch) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const child = launch(executable, plan.args, plan.params)
    const stdout = [], stderr = []
    let total = 0, error
    function stop(code) {
      if (error) return
      error = {code}
      try { child.kill('SIGKILL') } catch {}
    }
    const cancel = () => stop('ABORT_ERR')
    const timer = setTimeout(() => stop('ETIMEDOUT'), plan.timeout)
    signal.addEventListener('abort', cancel, {once: true})
    child.once('error', () => stop('PROCESS'))
    child.once('close', (status, reason) => {
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
      if (signal.aborted) return reject(signal.reason)
      resolve({status, signal: reason, error,
        stdout: error ? null : Buffer.concat(stdout),
        stderr: error ? null : Buffer.concat(stderr)})
    })
    for (const [stream, parts] of [[child.stdout, stdout], [child.stderr, stderr]]) {
      stream.on('error', () => stop('PIPE'))
      stream.on('data', chunk => {
        if (error) return
        total += chunk.length
        if (total > 65536) return stop('ENOBUFS')
        parts.push(chunk)
      })
    }
    if (signal.aborted) cancel()
  })
}

// O corpo HTTP é binário e o caminho nunca vem do cliente. Nada chega ao
// clamscan antes do término da leitura e da confirmação da quantidade de bytes.
export async function scanStream(chunks, {length, signal}, executable, root, launch = spawn) {
  let result = 'incomplete', cleanupFailed = false, temp, hash
  if (!Number.isSafeInteger(length) || length < 1 || length > nativeLimit) return {result: 'input', cleanupFailed}
  try {
    signal.throwIfAborted()
    if (!local(root) || !isAbsolute(root) || !lstatSync(root).isDirectory() ||
        realpathSync.native(root).toLowerCase() !== root.toLowerCase()) return {result, cleanupFailed}
    const space = await statfs(root)
    if (space.bavail * space.bsize < length + 128 * 1024 * 1024) return {result: 'space', cleanupFailed}
    temp = mkdtempDisposableSync(join(root, 'redact-av-'))
    const copy = join(temp.path, 'input-' + randomUUID() + '.bin')
    const digest = createHash('sha256')
    const handle = await open(copy, 'wx', 0o600)
    try {
      let total = 0
      for await (const block of chunks) {
        signal.throwIfAborted()
        if (!Buffer.isBuffer(block) || total + block.length > length) throw Error()
        digest.update(block)
        let offset = 0
        while (offset < block.length) {
          signal.throwIfAborted()
          const {bytesWritten} = await handle.write(block, offset, block.length - offset)
          if (!bytesWritten) throw Error()
          offset += bytesWritten
        }
        total += block.length
      }
      if (total !== length || (await handle.stat()).size !== length) throw Error()
      hash = digest.digest('hex')
    } finally {
      await handle.close()
    }
    const plan = options(executable, temp.path, copy, length)
    const child = await runLocal(executable, plan, signal, launch)
    result = assess(child, length, hash, copy)
  } catch (error) {
    result = error?.code === 'ENOSPC' ? 'space' : 'incomplete'
  } finally {
    try { temp?.remove() } catch {
      cleanupFailed = true
      if (result === 'none') result = 'incomplete'
    }
  }
  return {result, cleanupFailed, hash}
}

function report(result, cleanupFailed = false) {
  const code = result === 'detection' ? 1 : result === 'none' && !cleanupFailed ? 0 : 2
  process.exitCode = code
  process.stderr.write(message[result] + '\n')
  if (cleanupFailed) process.stderr.write('Atenção. Pode haver arquivos temporários locais remanescentes.\n')
}

function main(args) {
  if (args.length !== 2 || args[0] !== '--arquivo' || !args[1]) {
    process.stderr.write('Uso: node proximas/cli/antivirus.mjs --arquivo "arquivo-local". Complemento experimental. Requer clamscan 1.5 e base oficial atualizada. A análise cria uma cópia temporária. Use uma pasta temporária local, privada e sem sincronização.\n')
    process.exitCode = args.length === 1 && args[0] === '--ajuda' ? 0 : 2
    return
  }
  let executable, bytes
  try { executable = scanner() } catch {}
  if (!executable) return report('missing')
  try { bytes = readLocalFile(args[1], executable) } catch {}
  if (!bytes) return report('input')

  try {
    const {result, cleanupFailed} = scanBytes(bytes, executable, tmpdir())
    report(result, cleanupFailed)
  } finally {
    bytes.fill(0)
  }
}

if (import.meta.main) {
  process.stderr.on('error', () => { process.exitCode = 2 })
  try { main(process.argv.slice(2)) } catch { report('incomplete') }
}
