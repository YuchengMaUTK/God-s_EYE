// Windows double-click entry. The browser always uses the same loopback origin
// so opening it again keeps the learner's local profile.
import {get,request} from 'node:http'
import {execFile,spawn} from 'node:child_process'
import {promisify} from 'node:util'
import {existsSync} from 'node:fs'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'

const run=promisify(execFile)
const cwd=fileURLToPath(new URL('../',import.meta.url))
const origin='http://127.0.0.1:8733'
const cleanEnv=()=>Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^OPENAI_/i.test(k)))
export function probe(address=origin){
  return new Promise(done=>{
    const req=request(address+'/',{method:'HEAD',agent:false},res=>{
      res.resume()
      if(res.statusCode===200&&res.headers['x-godseye-coach']==='ready')done('ready')
      else if([200,404,405,501].includes(res.statusCode))done(probeTitle(address))
      else done('occupied')
    })
    req.setTimeout(1600,()=>{done('occupied');req.destroy()})
    req.on('error',e=>done(e.code==='ECONNREFUSED'?'offline':'occupied'))
    req.end()
  })
}
function probeTitle(address){
  return new Promise(done=>{
    // Older builds have no health endpoint. Stop at the title before the
    // inline model, video and session metadata. Never follow a redirect.
    let text=''
    const req=get(address+'/',{agent:false},res=>{
      if(res.statusCode!==200){done('occupied');res.destroy();return}
      res.setEncoding('utf-8')
      res.on('data',chunk=>{
        text+=chunk.slice(0,4096)
        if(text.includes('</title>')||text.length>=4096){
          done(text.includes('<title>智能陪练 · God’s Eye</title>')?'ready':'occupied')
          res.destroy()
        }
      })
      res.on('end',()=>done('occupied'))
      res.on('error',()=>done('occupied'))
    })
    req.setTimeout(1600,()=>{done('occupied');req.destroy()})
    req.on('error',e=>done(e.code==='ECONNREFUSED'?'offline':'occupied'))
  })
}
async function start(){
  if(!existsSync(resolve(cwd,'dist/GodsEye-Coach.html'))){
    await run(process.execPath,['coach/build.mjs'],{cwd,windowsHide:true,env:cleanEnv()})
  }
  const child=spawn(process.execPath,['coach/server.mjs'],{cwd,windowsHide:true,stdio:'ignore',detached:true})
  await new Promise((ok,fail)=>{child.once('spawn',ok);child.once('error',fail)})
  child.unref()
}
const openPage=url=>run('rundll32.exe',['url.dll,FileProtocolHandler',url],{env:cleanEnv(),windowsHide:true})
export async function launch({status=probe,boot=start,open=openPage}={}){
  let state=await status()
  const cold=state==='offline'
  if(cold){
    await boot()
    for(let i=0;i<60&&state==='offline';i++){
      await wait(125)
      state=await status()
    }
  }
  if(state!=='ready')throw Error(state==='occupied'?'occupied':'offline')
  await open(origin+'/#scan')
  return cold?'started':'reused'
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  try{
    console.log(await launch())
  }catch(e){
    const message=e.message==='occupied'?'本机端口 8733 被占用，未打开其他程序。请关闭占用该端口的程序后重试。':
      '无法打开智能陪练。请在项目 development 目录运行 npm run build:coach 和 npm run coach:serve 检查。'
    console.error(message)
    if(process.platform==='win32')await run('powershell.exe',['-NoProfile','-NonInteractive','-Command',
      "Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show('"+message+"','GodsEye')"],
      {env:cleanEnv(),windowsHide:true}).catch(()=>{})
    process.exitCode=1
  }
}
