import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { existsSync } from 'node:fs'
const require=createRequire(import.meta.url)
const { chromium }=require(require.resolve('playwright',{paths:[process.cwd(),resolve(dirname(process.execPath),'..')]}))
export async function launch() {
  const executablePath=[process.env.REDACT_BROWSER,chromium.executablePath(),'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p=>p&&existsSync(p))
  return chromium.launch({ headless:true,executablePath,args:['--disable-background-networking','--no-default-browser-check','--disable-sync','--disable-component-update','--disable-extensions','--no-first-run'] })
}
export const url='http://127.0.0.1:'+(process.env.REDACT_PORT||4187)+'/'
