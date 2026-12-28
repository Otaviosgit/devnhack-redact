// Desenvolvimento em Windows, sem privilégios ou pacotes adicionais.
// node iniciador/compilar.mjs           -> Abrir Redact.exe
// node iniciador/compilar.mjs --testar  -> saída temporária, sem janela
import {execFileSync} from 'node:child_process'
import {existsSync, mkdtempDisposableSync, realpathSync} from 'node:fs'
import {dirname, join} from 'node:path'
import {fileURLToPath} from 'node:url'

const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)))
const dir = join(root,'iniciador')
const test = ['--testar','--integracao','--pacote'].includes(process.argv[2])
if (process.platform !== 'win32' || process.argv.length !== (test ? 3 : 2))
  throw Error('Use no Windows com Node.js 24.4+ e .NET Framework 4.8. Opções --testar, --integracao ou --pacote.')
const csc = join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe')
const options = {cwd:dir, windowsHide:true, shell:false, stdio:'inherit'}
const common = ['/nologo','/noconfig','/codepage:65001','/optimize+','/platform:anycpu',
  '/reference:System.dll','/reference:System.Drawing.dll','/reference:System.Windows.Forms.dll',
  '/reference:System.IO.Compression.dll']
const sources = ['Redact.cs','Preparacao.cs','Configurar.cs']

if (test) {
  const scratch = mkdtempDisposableSync(join(dir,'ensaio local-'))
  if (dirname(realpathSync(scratch.path)) !== realpathSync(dir)) throw Error('Pasta de ensaio inesperada.')
  try {
    const exe = join(scratch.path,'Teste.exe')
    execFileSync(csc,[...common,'/reference:System.IO.Compression.FileSystem.dll','/target:exe','/main:DevnHack.Testes','/out:'+exe,...sources,'Testes.cs'],options)
    execFileSync(exe,[root,process.argv[2]],{...options,timeout:120000})
  } finally {
    scratch.remove()
  }
} else {
  if (!existsSync(join(root,'server.mjs'))) throw Error('Servidor do Redact ausente.')
  execFileSync(csc,[...common,'/target:winexe','/out:'+join(root,'Abrir Redact.exe'),...sources],options)
  console.log('Abrir Redact.exe compilado. Nenhum navegador ou servidor foi iniciado.')
}
