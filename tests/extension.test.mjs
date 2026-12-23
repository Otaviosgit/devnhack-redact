import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile,access} from 'node:fs/promises'
import {runInNewContext} from 'node:vm'
import {assets} from '../resources.mjs'

test('Protótipo de extensão usa o editor empacotado, sem permissões ou acesso às abas abertas',async()=>{
  const base=new URL('../proximas/extensao/',import.meta.url)
  const manifest=JSON.parse(await readFile(new URL('manifest.json',base)))
  assert.equal(manifest.manifest_version,3)
  for(const key of ['permissions','host_permissions','content_scripts','externally_connectable'])assert.equal(manifest[key],undefined)
  assert.match(manifest.content_security_policy.extension_pages,/connect-src 'none'/)
  assert.ok(assets.includes('index.html'))
  assert.ok(!assets.includes('sw.js'))
  for(const file of assets)await access(new URL('../public/'+file,import.meta.url))
  let open,destination
  const chrome={action:{onClicked:{addListener(fn){open=fn}}},runtime:{getURL:p=>'chrome-extension://local/'+p},tabs:{create(opts){destination=opts.url}}}
  runInNewContext(await readFile(new URL(manifest.background.service_worker,base),'utf8'),{chrome})
  assert.equal(destination,undefined)
  open()
  assert.equal(destination,'chrome-extension://local/index.html')
})
