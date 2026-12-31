// A loopback-only companion to the offline page. This server does not serve
// the project tree, log messages, proxy arbitrary URLs, or accept model options.
import {createServer} from 'node:http'
import {randomBytes} from 'node:crypto'
import {readFileSync,existsSync} from 'node:fs'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {execFile} from 'node:child_process'
import {parseEnv} from 'node:util'
import {requestTutor} from './tutor.mjs'
import {configureNetwork} from './network-route.mjs'

const host='127.0.0.1'
const maximum=16384
export function coachServer({html,key,send}){
  const token=key?.trim()?randomBytes(24).toString('hex'):'off'
  if(!html.includes('connect-src blob:;')||!html.includes('</head>'))throw Error('请先重新构建陪练页面。')
  const page=Buffer.from(html.replace('connect-src blob:;',"connect-src blob: 'self';")
    .replace('</head>','<meta name="coach-session" content="'+token+'"></head>'))
  let running=false
  const times=[]
  return createServer({requestTimeout:12000,headersTimeout:8000},async(req,res)=>{
    const base=host+':'+req.socket.localPort
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Content-Security-Policy',"frame-ancestors 'none'")
    res.setHeader('Cross-Origin-Resource-Policy','same-origin')
    res.setHeader('Referrer-Policy','no-referrer')
    const reply=(status,body)=>{
      if(!res.destroyed)res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify(body))
    }
    if(req.headers.host!==base)return reply(403,{error:'origin'})
    // A second double-click can check readiness without requesting the
    // video, embedded models or per-process session metadata again.
    if(req.method==='HEAD'&&req.url==='/'){
      res.writeHead(200,{'X-GodsEye-Coach':'ready'})
      return res.end()
    }
    if(req.method==='GET'&&req.url==='/'){
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Length':page.length})
      return res.end(page)
    }
    if(req.method!=='POST'||req.url!=='/api/coach')return reply(404,{error:'not_found'})
    if(req.headers.origin!=='http://'+base||req.headers['x-coach-session']!==token)return reply(403,{error:'origin'})
    if(token==='off')return reply(503,{error:'not_configured'})
    if(req.headers['content-type']?.split(';')[0].trim()!=='application/json')return reply(415,{error:'invalid_request'})
    const size=Number(req.headers['content-length'])
    if(!Number.isSafeInteger(size)||size<1||size>maximum)return reply(413,{error:'invalid_request'})
    if(running)return reply(429,{error:'busy'})
    const buffer=[]
    let n=0,data
    try{
      for await(const chunk of req){
        if((n+=chunk.length)>maximum)return reply(413,{error:'invalid_request'})
        buffer.push(chunk)
      }
      data=JSON.parse(Buffer.concat(buffer).toString('utf8'))
    }catch{return reply(400,{error:'invalid_request'})}
    while(times.length&&times[0]<Date.now()-60000)times.shift()
    if(running||times.length>=10)return reply(429,{error:'busy'})
    if(res.destroyed)return
    times.push(Date.now())
    running=true
    const abort=new AbortController()
    res.once('close',()=>abort.abort())
    try{
      const {status,...body}=await requestTutor(data,{key,send,signal:abort.signal})
      reply(status,body)
    }catch{reply(502,{error:'unavailable'})}
    finally{running=false}
  })
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const local=fileURLToPath(new URL('../.env.local',import.meta.url))
  // Read a single setting. Do not export the file into the environment
  // inherited by a browser or by any other helper process.
  const key=process.env.OPENAI_API_KEY?.trim()||
    (existsSync(local)?parseEnv(readFileSync(local,'utf8')).OPENAI_API_KEY:undefined)
  if(key?.trim())configureNetwork()
  const path=new URL('../dist/GodsEye-Coach.html',import.meta.url)
  if(!existsSync(path))throw Error('请先在 development 运行 npm run build:coach。')
  const server=coachServer({html:readFileSync(path,'utf8'),key})
  const port=8733
  server.on('error',e=>{
    console.error(e.code==='EADDRINUSE'?'本机 8733 端口正在使用，请检查是否已打开陪练服务。':'陪练服务未能启动。')
    process.exitCode=1
  })
  server.listen(port,host,()=>{
    const address='http://'+host+':'+port+'/'
    console.log('GodsEye 智能陪练  '+address)
    console.log(key?.trim()?'已读取本机配置，在教练栏手动开启 AI。':'未配置 AI，本地教练可正常使用。')
    console.log('按 Ctrl+C 停止服务。')
    if(process.platform==='win32'&&process.argv.includes('--open')){
      const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^OPENAI_/i.test(k)))
      execFile('rundll32.exe',['url.dll,FileProtocolHandler',address],{windowsHide:true,env},err=>{
        if(err)console.log('请在浏览器中打开上方的本机网址。')
      })
    }
  })
}
