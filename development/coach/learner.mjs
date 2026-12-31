import {FACES,tracks,play,home,checkState,stageOf} from './cube.mjs'
export const key='GodsEye.coach.preview.1'
const letters='abcdefghijklmnopqr'
const dict=Array.from(FACES,f=>[f,f+"'",f+'2']).flat()
export const unpack=seq=>[...seq].map(x=>dict[letters.indexOf(x)])
export const pack=a=>a.map(x=>letters[dict.indexOf(x)]).join('')
export const day=v=>[v.getFullYear(),String(v.getMonth()+1).padStart(2,'0'),String(v.getDate()).padStart(2,'0')].join('-')
export const today=()=>day(new Date())
export const levels=['刚接触魔方','在学层先法','能独立复原','在练 CFOP']
export const emptyDay=()=>({time:0,turns:0,hints:0,done:0,runs:0})
const emptyD0=()=>({completed:0,warmups:0,explored:0,time:0,byMove:{}})
export const blank=()=>({days:{},sessions:[],d0:emptyD0(),options:{light:true,rate:.5,hintRate:1,method:0}})
export const practicedD0=d=>!!(d&&(d.completed||d.warmups||d.explored||d.time||Object.keys(d.byMove).length))
// D0 can be entered before a solve exists. Keep only aggregates for the
// 18 moves, never a second replay log or an entry in the session list.
export function addD0(profile,event,date=today()){
  const d=profile.d0??=emptyD0()
  const ms=Math.round(event.ms)
  switch(event.type){
    case 'time':{
      if(!Number.isSafeInteger(ms)||ms<=0)return false
      const dayStat=profile.days[date]??=emptyDay()
      d.time+=ms
      dayStat.time+=ms
      break
    }
    case 'complete':
      if(event.warmup)d.warmups++
      else d.completed++
      break
    case 'explore':
      if(!dict.includes(event.move))return false
      d.explored++
      break
    case 'answer':{
      const {target,actual}=event
      if(!dict.includes(target)||!dict.includes(actual)||!Number.isSafeInteger(ms)||ms<0)return false
      const r=d.byMove[target]??={attempts:0,correct:0,hints:0,ms:0,confusions:{}}
      r.attempts++
      r.ms+=ms
      if(event.hinted)r.hints++
      if(actual===target)r.correct++
      else r.confusions[actual]=(r.confusions[actual]||0)+1
      break
    }
    default:return false
  }
  return true
}
export function identity(value){
  const name=typeof value?.name==='string'?value.name.replace(/[\u0000-\u001f\u007f]/g,'').trim():''
  return {name:Array.from(name).slice(0,20).join(''),
    goal:Number.isInteger(value?.goal)&&value.goal>=1&&value.goal<=180?value.goal:10,
    level:Number.isInteger(value?.level)&&levels[value.level]?value.level:0}
}
const practiced=d=>d&&(d.turns>0||d.hints>0||d.done>0||d.time>=1000)
export function describeProfile(profile,date=new Date()){
  const {sessions,days}=profile
  const person=identity(profile.person),total=emptyDay(),now=day(date),stat=days[now]||emptyDay()
  let daysActive=0,streak=0
  for(const [ymd,row] of Object.entries(days)){
    if(ymd>now||!practiced(row))continue
    daysActive++
    for(const k of Object.keys(total))total[k]+=row[k]||0
  }
  const offset=n=>new Date(date.getFullYear(),date.getMonth(),date.getDate()+n,12)
  const ago=practiced(stat)?0:1
  while(practiced(days[day(offset(-ago-streak))]))streak++
  const week=Array.from({length:7},(_,i)=>{
    const d=offset(i-6),key=day(d)
    return {date:key,label:'日一二三四五六'[d.getDay()],n:Math.floor((days[key]?.time||0)/1000)}
  })
  const stages=tracks.map(route=>route.map(({label})=>({label,time:0,turns:0,hints:0})))
  for(const s of sessions){
    for(const [i,a] of stages[s.method].entries()){
      a.turns+=s.byStep[i]||0
      a.time+=s.spent[i]||0
      a.hints+=s.byHelp[i]||0
    }
  }
  const pending=sessions.find(s=>!s.done&&!s.closed)
  let next=null
  if(pending){
    const state=play(pending.start,unpack(pending.seq))
    const phase={guide:'跟练',rewind:'回退',explore:'独立探索'}[pending.crossDraft?.phase]
    const stage=phase?(pending.crossDraft.stage??0):stageOf(state,pending.method)
    const name=tracks[pending.method][stage]?.label||'六面已复原'
    next={state,stage,label:pending.preparing?'打乱准备中':phase?name+' · '+phase:name}
  }
  return {stat,person,total,daysActive,streak,week,stages,pending,next}
}
export const exportData=({person,days,sessions,d0})=>({version:2,person:identity(person),days,d0,
  sessions:sessions.map(({seq,crossDraft,...s})=>({...s,moves:unpack(seq)}))})
function need(ok){if(!ok)throw Error('档案不完整，请使用从智能陪练导出的 JSON 文件。')}
function num(n){need(Number.isSafeInteger(n)&&n>=0);return n}
const fields=(v,keys)=>Object.fromEntries(keys.map(k=>[k,num(v?.[k]??0)]))
const object=x=>x&&typeof x==='object'&&!Array.isArray(x)
export function readD0(source){
  if(source===undefined)return emptyD0()
  need(object(source)&&object(source.byMove))
  const byMove={}
  for(const [move,raw] of Object.entries(source.byMove)){
    need(dict.includes(move)&&object(raw)&&object(raw.confusions))
    const r=fields(raw,['attempts','correct','hints','ms'])
    const confusions={}
    let mistakes=0
    for(const [actual,n] of Object.entries(raw.confusions)){
      need(dict.includes(actual)&&actual!==move&&num(n)>0)
      mistakes+=n
      confusions[actual]=n
    }
    need(r.attempts>0&&r.hints<=r.attempts&&r.correct+mistakes===r.attempts)
    byMove[move]={...r,confusions}
  }
  return {...fields(source,['completed','warmups','explored','time']),byMove}
}
// Reports store counters only. The session already encodes the moves.
// Use the original cross field for stage 0 to keep older profiles readable.
export function readCross(source){
  need(object(source)&&object(source.mistakes))
  const keys=['time','initial','tasks','independent','hints','faces','exploreTime','exploreMoves','broken','loops','attempts']
  const row=Object.fromEntries(keys.map(k=>[k,num(source[k])]))
  need(row.initial+row.tasks<=4&&row.independent<=row.tasks&&row.exploreTime<=row.time)
  const mistakes={}
  let total=0
  for(const [target,actuals] of Object.entries(source.mistakes)){
    need(dict.includes(target)&&object(actuals))
    for(const [move,count] of Object.entries(actuals)){
      need(dict.includes(move)&&move!==target&&num(count)>0)
      total+=count
      need(total<=row.attempts)
      mistakes[target]??={}
      mistakes[target][move]=count
    }
  }
  return {...row,mistakes}
}
function readReports(data,method){
  need(object(data))
  const out={}
  for(const [k,v] of Object.entries(data)){
    need(/^[1-6]$/.test(k)&&tracks[method][k])
    const row=readCross(v)
    if(+k>=(method?2:3))need(row.tasks===1&&row.initial===0)
    out[k]=row
  }
  return out
}
// An import is only offered on an empty browser profile. Parse a copy and
// validate every session before committing anything to localStorage.
export function importData(data){
  need([1,2].includes(data?.version)&&Array.isArray(data.sessions)&&data.sessions.length<=40)
  need(data.days&&typeof data.days==='object'&&!Array.isArray(data.days))
  const days={}
  for(const [k,v] of Object.entries(data.days)){
    need(/^\d{4}-\d{2}-\d{2}$/.test(k)&&day(new Date(k+'T12:00:00'))===k&&v)
    days[k]=fields(v,Object.keys(emptyDay()))
  }
  const sessions=data.sessions.map(s=>{
    need(s&&[0,1].includes(s.method)&&typeof s.label==='string'&&s.label.length<=100)
    need(typeof s.start==='string'&&!checkState(s.start))
    need(Array.isArray(s.moves)&&s.moves.length<=100000&&s.moves.every(m=>dict.includes(m)))
    need(!s.done||play(s.start,s.moves)===home)
    const keys=tracks[s.method].map((_,i)=>i)
    need(num(s.at)<8640000000000000&&keys.includes(s.p))
    const inferred=s.inferred??[]
    need(Array.isArray(inferred)&&inferred.length<=s.moves.length)
    for(const a of inferred)need(Array.isArray(a)&&a.length===2&&num(a[0])>=1&&num(a[1])>=a[0]&&a[1]<=s.moves.length)
    return {...fields(s,['at','time','assists','hints','p']),label:s.label,start:s.start,method:s.method,
      ...(s.cross!==undefined?{cross:readCross(s.cross)}:{}),
      ...(s.guided===true?{guided:true}:{}),
      ...(s.preparing===true&&s.guided===true&&s.start===home&&!s.done?{preparing:true}:{}),
      ...(s.reports!==undefined?{reports:readReports(s.reports,s.method)}:{}),
      ...(inferred.length?{inferred:inferred.map(a=>a.slice())}:{}),
      done:!!s.done,closed:!!s.closed,seq:pack(s.moves),
      spent:fields(s.spent,keys),byStep:fields(s.byStep,keys),byHelp:fields(s.byHelp,keys)}
  })
  return {days,sessions,person:identity(data.person),d0:readD0(data.d0)}
}
