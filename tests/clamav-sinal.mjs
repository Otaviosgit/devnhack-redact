// Controle positivo do motor real, isolado de todos os bancos de produção.
// Uma única assinatura local descreve um texto intencionalmente benigno.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {mkdtempDisposableSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {status} from '../local/engine.mjs'

assert.equal(status().state,'ready')
const root=fileURLToPath(new URL('../.local/',import.meta.url))
const temp=mkdtempDisposableSync(join(root,'temporarios','controle-'))
try{
  const data=Buffer.from('Material de demonstração local do Redact. Apenas texto inofensivo.\r\n')
  const digest=createHash('sha256').update(data).digest('hex')
  const db=join(temp.path,'ensaio.hsb')
  const source=join(temp.path,'texto.txt')
  writeFileSync(db,digest+':'+data.length+':DevnHack.TextoSintetico\n',{flag:'wx'})
  writeFileSync(source,data,{flag:'wx'})
  const cwd=join(root,'motor','clamav-1.5.5.win.x64')
  const child=spawnSync(join(cwd,'clamscan.exe'),['--database='+db,'--tempdir='+temp.path,'--stdout',source],{
    cwd,windowsHide:true,shell:false,timeout:30000,encoding:'utf8',
    env:{SystemRoot:process.env.SystemRoot,TEMP:temp.path,TMP:temp.path}
  })
  assert.equal(child.status,1)
  assert.match(child.stdout,/DevnHack\.TextoSintetico(?:\.UNOFFICIAL)? FOUND/)
  assert.match(child.stdout,/Infected files: 1/)
  console.log('ClamAV real reconheceu a assinatura criada para o texto benigno na base isolada de ensaio.')
}finally{temp.remove()}
