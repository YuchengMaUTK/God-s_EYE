import {home,turn,stageOf,tracks,courseNames,FACES,fmt} from './cube.mjs'
import {$,icon,notify,prettyTime,dialog,close,safe} from './ui.mjs'
const key='GodsEye.coach.preview.1'
const letters='abcdefghijklmnopqr',dict=[...FACES].flatMap(f=>[f,f+"'",f+'2'])
export const unpack=seq=>[...seq].map(x=>dict[letters.indexOf(x)])
const pack=a=>a.map(x=>letters[dict.indexOf(x)]).join('')
const day=v=>[v.getFullYear(),String(v.getMonth()+1).padStart(2,'0'),String(v.getDate()).padStart(2,'0')].join('-')
const today=()=>day(new Date())
const blank=()=>({days:{},sessions:[],options:{light:true,rate:.5,hintRate:1,method:0}})
let profile
try{profile=JSON.parse(localStorage.getItem(key))}catch{}
if(!profile?.options||!Array.isArray(profile?.sessions)||!profile?.days)profile=blank()
let error=false
export const settings=profile.options
export function save(){
  try{localStorage.setItem(key,JSON.stringify(profile))}
  catch{if(!error)notify('浏览器无法写入本地存储，记录仅在本页有效。');error=true}
}
let current=null,stamp=0
export function record(){return current}
export const pending=()=>profile.sessions.find(r=>!r.done&&!r.closed)
function focusTime(r,ms,stage){
  const i=stage<0?r.p:stage
  r.time+=ms
  r.spent[i]=(r.spent[i]||0)+ms
  daily().time+=ms
}
function daily(){
  const key=today()
  return profile.days[key]??={time:0,turns:0,hints:0,done:0,runs:0}
}
export function tick(stage){
  if(!current||current.done)return
  const now=Date.now()
  if(stamp&&!document.hidden&&!$('dialog').open&&now>stamp){
    focusTime(current,Math.min(4000,now-stamp),stage)
  }
  if(stage>=0)current.p=stage
  stamp=now
}
export function newSession(state,method,label,resume=null){
  const last=pending()
  if(last&&last!==resume)last.closed=true
  if(resume)current=resume
  else{
    const p=Math.max(0,stageOf(state,method))
    current={at:Date.now(),method,label,start:state,seq:'',time:0,hints:0,assists:0,p,spent:{},byStep:{},byHelp:{},done:false}
    profile.sessions.unshift(current)
    profile.sessions.length=Math.min(40,profile.sessions.length)
    daily().runs++
  }
  stamp=Date.now()
  save()
}
export function detach(){current=null;save()}
export function logMove(m,stage,finish=false,help=false){
  if(!current)return
  tick(stage)
  const r=current
  r.seq+=pack([m]);daily().turns++
  r.byStep[stage]=(r.byStep[stage]||0)+1
  if(help)r.assists++
  if(finish&&!r.done){daily().done++;r.done=true}
  save()
}
export function logHint(stage){
  if(!current||current.done)return
  current.byHelp[stage]=(current.byHelp[stage]||0)+1
  current.hints++;daily().hints++;save()
}
export function duration(){return Math.floor((current?.time||0)/1000)}
export function archive(resume){
  const stat=daily(),r=pending()
  const week=Array.from({length:7},(_,i)=>{
    const d=new Date();d.setDate(d.getDate()+i-6)
    return {date:day(d),label:'日一二三四五六'[d.getDay()],n:Math.round((profile.days[day(d)]?.time||0)/1000)}
  })
  const max=Math.max(...week.map(x=>x.n),1)
  const items=profile.sessions
  const bar=week.map(x=>'<div><small>'+(x.n?prettyTime(x.n):'—')+'</small><span><b style="height:'+(x.n?Math.max(4,100*x.n/max):0)+'%"></b></span><small>'+(x.date===today()?'今天':'周'+x.label)+'</small></div>').join('')
  const rows=items.map((x,i)=>{
    const time=new Date(x.at)
    const line=day(time).slice(5).replace('-','月')+'日 '+time.toTimeString().slice(0,5)
    const detail=tracks[x.method].map((p,j)=>(x.byStep[j]||x.spent[j]||x.byHelp[j])?
      '<span>'+p.label+'</span><b>'+prettyTime((x.spent[j]||0)/1000)+'</b><b>'+(x.byStep[j]||0)+' 步</b><b>示范 '+(x.byHelp[j]||0)+' 次</b>':'').join('')
    return '<details class="session"><summary><div><b>'+safe(x.label)+'</b><small>'+line+' · '+(x.done?'已复原':x.closed?'已结束':'未完成')+'</small></div><span>'+prettyTime(x.time/1000)+' · '+x.seq.length+' 步</span>'+icon('down')+'</summary><section><div class="spent">'+detail+'</div><small>已记录的转动 · 跟练代转 '+(x.assists||0)+' 步</small><p class="mono">'+(unpack(x.seq).map(fmt).join(' ')||'还没有转动')+'</p></section></details>'
  }).join('')
  const stats=[['练习时长',prettyTime(stat.time/1000)],['转动',stat.turns+' 步'],['查看示范',stat.hints+' 次'],['完成复原',stat.done+' 次']]
  dialog('学习档案','<div class="barline"><h3>今天</h3><small>'+today()+'</small></div><div class="metrics">'+stats.map(([k,x])=>'<div><small>'+k+'</small><strong>'+x+'</strong></div>').join('')+'</div>'+
    '<h3>近七天</h3><div class="week">'+bar+'</div><div class="barline"><h3>练习记录</h3>'+(r?'<button id="resume" class="text-link">继续上次练习 '+icon('right')+'</button>':'')+'</div>'+
    (rows||'<div class="empty">'+icon('book')+'<b>还没有自己的练习记录</b><p>点击「接手练习」试转一步。观看示例不会计入档案。</p></div>')+
    '<div class="archive-foot"><small>只在本浏览器保存每日统计和最近 40 次练习的步骤、时长及示范次数，不保存录像和聊天。</small><button class="light" id="export">'+icon('download')+'导出记录</button></div>','archive')
  if(r)$('resume').onclick=()=>{close();resume(r)}
  $('export').onclick=()=>{
    const file=new Blob([JSON.stringify({version:1,days:profile.days,sessions:profile.sessions.map(({seq,...x})=>({...x,moves:unpack(seq)}))})],{type:'application/json'})
    const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download='GodsEye-陪练-'+today()+'.json';a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),5000)
  }
}
