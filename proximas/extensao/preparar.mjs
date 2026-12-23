import {mkdir,copyFile,constants} from 'node:fs/promises'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {assets} from '../../resources.mjs'

const dir=fileURLToPath(new URL('./',import.meta.url))
const app=fileURLToPath(new URL('../../public/',import.meta.url))
const target=join(dir,'pacote-local')
try {
  await mkdir(target)
  await copyFile(new URL('../../LICENSE',import.meta.url),join(target,'LICENSE'),constants.COPYFILE_EXCL)
  for(const f of [...assets,'manifest.json','abrir.js']){
    await mkdir(dirname(join(target,f)),{recursive:true})
    await copyFile(join(assets.includes(f)?app:dir,f),join(target,f),constants.COPYFILE_EXCL)
  }
  console.log('Pacote preparado em proximas/extensao/pacote-local/. Nenhum navegador foi alterado.')
} catch(e) {
  console.error(e.code==='EEXIST'?'Já existe uma prévia. Preserve ou renomeie a pasta pacote-local antes de gerar outra.':'Não foi possível preparar todos os arquivos. Descarte a pasta incompleta.')
  process.exitCode=1
}
