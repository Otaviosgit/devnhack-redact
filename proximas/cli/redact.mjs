// Prova local de texto. Nenhuma opção recebe caminhos ou conteúdo.
import { detectText, labels, sanitizeText, textLimit, verifyText } from '../../public/core/text.js'

// Uma falha no destino do pipe não deve imprimir uma pilha com caminhos locais.
for (const stream of [process.stdout, process.stderr]) {
  stream.on('error', () => { process.exitCode = 1 })
}

function report(status, message) {
  process.exitCode = status
  process.stderr.write(message + '\n')
}

async function readInput() {
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
  let size = 0
  let text = ''
  for await (const bytes of process.stdin) {
    size += bytes.length
    if (size > 4 * textLimit) throw new RangeError()
    text += decoder.decode(bytes, { stream: true })
    if (text.length > textLimit) throw new RangeError()
  }
  return text + decoder.decode()
}

async function main(args) {
  if (args.length === 1 && args[0] === '--ajuda') {
    return report(0, 'Envie texto UTF-8 pela entrada padrão. Sem opções, apenas conte os achados por tipo. ' +
      'Use --sanitizar para emitir uma cópia verificada na saída padrão. Revise a cópia manualmente.')
  }
  if (args.length > 1 || (args.length === 1 && args[0] !== '--sanitizar')) {
    return report(2, 'Opção inválida. Consulte --ajuda.')
  }
  if (process.stdin.isTTY) return report(2, 'Envie o texto UTF-8 por um pipe. Consulte --ajuda.')

  const original = await readInput()
  const matches = detectText(original)
  if (!args.length) {
    const counts = new Map(Object.keys(labels).filter(type => type !== 'MANUAL').map(type => [type, 0]))
    for (const { type } of matches) counts.set(type, counts.get(type) + 1)
    return report(0, Array.from(counts, ([type, n]) => type + ' ' + n).join('\n'))
  }

  const blocked = reason => report(3, 'Saída bloqueada. ' + reason + ' Revise o texto manualmente.')
  if (!matches.length) return blocked('Nenhum trecho foi substituído.')
  const copy = sanitizeText(original, matches)
  const bytes = Buffer.from(copy, 'utf8')
  const reread = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  if (reread === original || reread !== copy) return blocked('A conferência da cópia falhou.')
  if (verifyText(reread).length) return blocked('Ainda há achados na cópia.')
  if (process.stdout.isTTY && /[\u0000-\u0008\u000b-\u000c\u000e-\u001f\u007f-\u009f]/u.test(reread)) {
    return blocked('A cópia contém caracteres de controle do terminal.')
  }
  report(0, 'Revise manualmente a cópia antes de compartilhar. A detecção pode omitir dados.')
  process.stdout.write(bytes)
}

try {
  await main(process.argv.slice(2))
} catch {
  // Não mostrar a exceção, argumentos, caminhos, valores ou fragmentos da entrada.
  report(2, 'Não foi possível processar o texto. Confira o UTF-8, o tamanho e a quantidade de achados.')
}
