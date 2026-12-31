import {$,close,dialog,icon} from './ui.mjs'

const session=document.querySelector('meta[name="coach-session"]')?.content
const available=!!session&&session!=='off'&&location.hostname==='127.0.0.1'
let enabled=false,pending=null,history=[]
const totals={answers:0,tokens:0,usd:0,priced:true}
const cost=usd=>usd==null?'':' · 约 $'+usd.toFixed(4)
function tally(u){
  totals.answers++
  totals.tokens+=u.input+u.output
  if(u.usd==null)totals.priced=false
  else totals.usd+=u.usd
}
function usageLine(el,u,ms){
  const info=document.createElement('details')
  info.className='usageLine'
  const label=document.createElement('summary')
  label.textContent=(ms/1000).toFixed(1)+' 秒 · '+(u.input+u.output)+' tokens'+cost(u.usd)
  const detail=document.createElement('div')
  detail.textContent='输入 '+u.input+'，其中缓存读取 '+u.read+'、写入 '+u.write+'。输出 '+u.output+
    (u.reasoning==null?'。':'，其中推理 '+u.reasoning+'。')+
    (u.usd==null?'此请求仅显示用量。':'费用按标准价估算。')+'点击教练模式按钮查看本页累计。'
  info.append(label,detail)
  info.ontoggle=()=>{if(info.open)info.scrollIntoView({block:'nearest'})}
  el.append(info)
  const area=$('messages')
  area.scrollTop=area.scrollHeight
}
export const usingAI=()=>enabled
export const waiting=()=>!!pending
const errors={
  busy:'教练正在处理其他提问，请稍后再试。',
  limit:'AI 服务暂时受限，请检查额度或稍后再试。',
  access:'AI 服务未获授权，请检查本机的 API 配置。',
  model:'当前项目无法调用 Astra 6.3。',
  incomplete:'AI 没有给出完整回答。',
  origin:'本机服务已重启，请刷新页面。',
  invalid_request:'提问或魔方数据需要核对。',
  not_configured:'本机尚未配置 AI。',
  timeout:'AI 回答超时，请稍后再试。',
  network:'无法连接 OpenAI，请检查本机网络或代理后重启陪练服务。'
}
function refresh(){
  const el=$('coachMode')
  el.textContent=enabled?'AI 已开启':available?'开启 AI':'本地教练'
  el.setAttribute('aria-pressed',String(enabled))
  el.title=enabled?'Astra 6.3 · 中等思考强度 · 切换到本地教练':'选择教练模式'
}
export function watchTutor(){
  if(!pending)return
  const {state,read}=pending
  const current=read()
  if(current.s!==state.s||current.method!==state.method||current.selected!==state.selected||
    current.steps.length!==state.steps.length||current.source!==state.source||
    current.lesson?.phase!==state.lesson?.phase||current.lesson?.stage!==state.lesson?.stage||
    current.focus.join()!==state.focus.join()){
    cancel('魔方状态已变化。上个问题已取消，可以按当前状态再问。')
  }
}
function cancel(note){
  if(!pending)return
  const {abort,box,onDone}=pending
  pending=null;abort.abort()
  if(note){box.textContent=note;box.className='bubble quiet'}
  else box.remove()
  onDone()
}
export function forgetTutor(){
  history=[]
  cancel()
}
export function setupTutor(){
  refresh()
  $('coachMode').onclick=()=>{
    if(!available){
      dialog('本地教练','<p>可以离线提问、定位小块和观看示范。相机在本机完成识别。</p><p>'+
        (session==='off'?'本机服务还没有配置 OpenAI API。配置后重启服务即可。':
        '需要 AI 对话时，从项目的 development 目录启动 npm run coach:serve，打开服务显示的本机网址。双击版仅使用本地教练。')+
        '</p><div class="actions"><button class="primary" id="stayLocal">知道了</button></div>')
      $('stayLocal').onclick=close
      return
    }
    const notice=enabled?'切回本地教练后，新问题只在本机回答。未完成的 AI 回答将取消。':
      '开启后，只有主动发送问题时才调用 OpenAI API，可能消耗额度。刷新页面将回到本地教练。'
    dialog('魔方教练','<div class="note"><b>GPT-6.3 Astra · 中等思考强度</b><p>'+notice+
      '</p></div><p>随问题发送当前六面状态、练习阶段、点选和高亮块、最近 6 步，以及本轮至多 2 组 AI 问答。请勿在问题中包含个人隐私或密钥。</p>'+
      '<p>不会发送相机画面、原始录音或个人档案。AI 负责讲解，转动和示范由本机程序计算。</p>'+
      (totals.answers?'<div class="note" id="usageTotal"><b>本页用量 · '+totals.answers+' 次 · '+totals.tokens+' tokens'+cost(totals.priced?totals.usd:null)+'</b><p>仅计入接口已返回的用量。按标准短上下文价格估算，刷新清零。中断请求可能另计，以平台账单为准。</p></div>':'')+
      '<div class="actions"><button class="light" id="keepMode">取消</button><button class="primary" id="changeMode">'+(enabled?'切回本地':'开启 AI')+'</button></div>')
    $('keepMode').onclick=close
    $('changeMode').onclick=()=>{forgetTutor();enabled=!enabled;refresh();close()}
  }
  window.addEventListener('pagehide',()=>{forgetTutor();enabled=false;refresh()})
}
export async function askTutor(question,{read,bubble,local,onDone}){
  const state=read()
  const req={state,read,onDone,abort:new AbortController(),box:bubble('教练正在看这一步…')}
  pending=req
  req.box.classList.add('thinking')
  const b=document.createElement('button')
  b.className='action'
  b.innerHTML='停止回答'+icon('close')
  b.onclick=()=>{if(pending===req)cancel('已停止回答。')}
  req.box.append(b)
  onDone()
  const body=JSON.stringify({question,state:state.s,method:state.method,recent:state.steps.slice(-6),
    focus:state.focus,selected:state.selected,history,lesson:state.lesson})
  const timer=setTimeout(()=>req.abort.abort(),50000)
  const start=performance.now()
  try{
    const response=await fetch('/api/coach',{method:'POST',redirect:'error',credentials:'omit',cache:'no-store',
      headers:{'Content-Type':'application/json','X-Coach-Session':session},signal:req.abort.signal,body})
    const result=await response.json()
    if(result.usage)tally(result.usage)
    if(pending!==req)return
    watchTutor()
    if(pending!==req)return
    if(!response.ok||typeof result.answer!=='string')throw Error(Object.hasOwn(errors,result.error)?result.error:'unavailable')
    history=history.concat({q:question,a:result.answer.slice(0,800)}).slice(-2)
    req.box.remove()
    const action=state.selected?['placement','对照归位位置']:state.p<0?['context','查看六面']:
      /怎么转|不会|下一步|示范|转法|怎么做/.test(question)?['hint',state.lesson?(state.following?'查看对应中心面':'提示一步'):'看动作示范']:['orient','看向重点块']
    const el=bubble(result.answer,action)
    el.classList.add('aiAnswer')
    // Interpret emphasis only. Model output remains text, never executable HTML.
    const text=el.firstChild
    if(text?.nodeType===Node.TEXT_NODE&&result.answer.includes('**')){
      text.replaceWith(...result.answer.split(/(\*\*[^*\n]+\*\*)/g).map((part,i)=>{
        if(i%2===0)return document.createTextNode(part)
        const b=document.createElement('strong')
        b.textContent=part.slice(2,-2)
        return b
      }))
    }
    if(result.usage)usageLine(el,result.usage,performance.now()-start)
  }catch(err){
    if(pending!==req)return
    req.box.remove()
    const error=req.abort.signal.aborted?'timeout':err.message
    bubble((Object.hasOwn(errors,error)?errors[error]:'未能联系到 AI。')+' 下面由本地教练回答。').classList.add('quiet')
    local(question)
  }finally{
    clearTimeout(timer)
    if(pending===req){pending=null;onDone()}
  }
}
