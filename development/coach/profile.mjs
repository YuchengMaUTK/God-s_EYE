import {stageOf} from './cube.mjs'
import {$,notify} from './ui.mjs'
import {blank,key,today,emptyDay,pack,identity,importData,readD0,addD0,practicedD0} from './learner.mjs'
import {showProfile,refreshName} from './profile-view.mjs'
export {unpack} from './learner.mjs'
let profile,stored
try{stored=localStorage.getItem(key);profile=JSON.parse(stored)}catch{}
if(!profile?.options||!Array.isArray(profile?.sessions)||!profile?.days)profile=blank()
profile.person=identity(profile.person)
try{profile.d0=readD0(profile.d0)}catch{profile.d0=readD0()}
refreshName(profile.person)
let error=false
export const settings=profile.options
// Opening the desktop shortcut twice creates two tabs on the same origin.
// A previous tab's timer and pagehide handler must not restore stale progress.
const changed=$('newerProgress')
changed.onclick=()=>{location.hash='scan';location.reload()}
window.addEventListener('storage',e=>{
  if((e.key===key||e.key===null)&&e.storageArea===localStorage)
    changed.hidden=localStorage.getItem(key)===stored
})
export function save(){
  try{
    const current=localStorage.getItem(key)
    if(current!==stored){
      changed.hidden=false
      return false
    }
    const next=JSON.stringify(profile)
    if(next!==stored){localStorage.setItem(key,next);stored=next}
    return true
  }
  catch{if(!error)notify('浏览器无法写入本地存储，记录仅在本页有效。');error=true}
}
let current=null,stamp=0,draft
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
  return profile.days[key]??=emptyDay()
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
export function newSession(state,method,label,resume=null,defer=false){
  if(defer){
    current=null;stamp=0;draft=[state,method,label]
    return
  }
  draft=null
  const last=pending()
  if(last&&last!==resume){last.closed=true;delete last.crossDraft}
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
export function detach(){current=null;draft=null;save()}
export function logMove(m,stage,finish=false,help=false){
  if(draft)newSession(...draft)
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
  if(draft)newSession(...draft)
  if(!current||current.done)return
  current.byHelp[stage]=(current.byHelp[stage]||0)+1
  current.hints++;daily().hints++;save()
}
export function duration(){return Math.floor((current?.time||0)/1000)}
export const d0Stats=()=>profile.d0
export function logD0(event){
  return addD0(profile,event)&&save()
}
export function archive(resume){
  const empty=()=>!profile.sessions.length&&!practicedD0(profile.d0)&&!Object.values(profile.days).some(v=>v.turns||v.time||v.done||v.hints)
  const update=changes=>{
    const old=profile
    profile={...profile,...changes}
    if(!save()){profile=old;return false}
    refreshName(profile.person)
    return true
  }
  showProfile(profile,{
    resume,
    update:person=>update({person:identity(person)}),
    restore:empty()?data=>{
      if(!empty())throw Error('本机已有练习记录，已取消导入。')
      const clean=importData(data)
      if(data.version===1)clean.person=profile.person
      if(!update(clean))throw Error('未能保存档案，请检查浏览器存储空间。')
      archive(resume)
    }:null
  })
}
