// Only the local Node server talks to the provider. The camera worker is offline.
import http from 'node:http'
import {execFileSync} from 'node:child_process'
import {join} from 'node:path'

// A launch from Explorer may have no proxy environment even when the browser
// uses a local system proxy. Ask Windows about this endpoint only. Do not
// inherit credentials in the subprocess or install/change system settings.
export function windowsLocalProxy(){
  if(process.platform!=='win32'||!process.env.SystemRoot)return ''
  const {SystemRoot,USERPROFILE,TEMP,TMP}=process.env
  const executable=join(SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
  const query=[
    "$ErrorActionPreference='Stop'",
    "$url=[uri]'https://api.openai.com/v1/responses'",
    '$settings=[Net.WebRequest]::GetSystemWebProxy()',
    'if($settings.IsBypassed($url)){exit 0}',
    '$p=$settings.GetProxy($url)',
    'if($p.IsLoopback -and !$p.UserInfo){$p.GetLeftPart([System.UriPartial]::Authority)}'
  ].join(';')
  try{
    const value=execFileSync(executable,['-NoLogo','-NonInteractive','-NoProfile','-Command',query],{
      encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','ignore'],timeout:4000,
      env:{SystemRoot,windir:SystemRoot,USERPROFILE,TEMP,TMP}
    }).trim()
    return loopbackProxy(value)
  }catch{return ''}
}

export function loopbackProxy(value){
  try{
    const u=new URL(value)
    if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.search||u.hash||u.pathname!=='/')return ''
    return ['127.0.0.1','localhost','[::1]'].includes(u.hostname)?u.origin:''
  }catch{return ''}
}

export function proxyOptions(env,detect=windowsLocalProxy){
  if(env.NODE_USE_ENV_PROXY==='0')return null
  const proxy=env.https_proxy||env.HTTPS_PROXY||detect()
  if(!proxy)return null
  return {HTTPS_PROXY:proxy,NO_PROXY:[env.no_proxy||env.NO_PROXY,'localhost','127.0.0.1','[::1]'].filter(Boolean).join(',')}
}

export function configureNetwork(){
  const options=proxyOptions(process.env)
  if(!options)return
  if(typeof http.setGlobalProxyFromEnv!=='function'){
    console.warn('检测到代理。如 AI 连接超时，请使用支持代理的新版 Node.js。')
    return
  }
  try{http.setGlobalProxyFromEnv(options)}
  catch{console.warn('无法读取本机代理配置，AI 可能无法连接。')}
}
