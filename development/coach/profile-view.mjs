import {fmt,tracks,courseNames} from './cube.mjs'
import {$,icon,prettyTime,dialog,close,safe,tiny} from './ui.mjs'
import {describeProfile,identity,levels,day,today,unpack,exportData,practicedD0} from './learner.mjs'
import {crossReport} from './cross-report.mjs'

const initial=name=>Array.from(name||'我')[0].toUpperCase()
const friendly=person=>person.name||'魔方学员'
export function refreshName(person){
  $('initial').textContent=initial(person.name)
  $('profileEntry').title=friendly(person)+' · 个人主页'
}
const time=ms=>prettyTime(Math.floor(ms/1000))
function crossReview(session,latest=false){
  if(!session)return ''
  const items=tracks[session.method].map(({label},i)=>{
    const raw=i===0?session.cross:session.reports?.[i]
    const report=raw&&crossReport(raw,session.method,i)
    return report?{title:label,report}:null
  }).filter(Boolean)
  if(!items.length)return ''
  const when=latest?'<small>'+day(new Date(session.at))+'</small>':''
  if(latest)items.splice(0,items.length-1)
  return items.map(({title,report})=>'<div class="crossReview"><div class="barline"><h3>'+
    (latest?'最近一次'+title:title+'总结')+'</h3>'+when+'</div>'+report+'</div>').join('')
}
function historyItem(x){
  const when=new Date(x.at)
  const at=day(when).slice(5).replace('-','月')+'日 '+when.toTimeString().slice(0,5)
  const detail=tracks[x.method].map((p,j)=>(x.byStep[j]||x.spent[j]||x.byHelp[j])?
    '<span>'+p.label+'</span><b>'+time(x.spent[j]||0)+'</b><b>'+(x.byStep[j]||0)+' 步</b><b>示范 '+(x.byHelp[j]||0)+' 次</b>':'').join('')
  return '<details class="session"><summary><div><b>'+safe(x.label)+'</b><small>'+at+' · '+(x.done?'已复原':x.closed?'已结束':'未完成')+'</small></div><span>'+time(x.time)+' · '+x.seq.length+' 步</span>'+icon('down')+'</summary>'+
    '<section>'+crossReview(x)+'<small>'+courseNames[x.method]+'</small><div class="spent">'+detail+'</div><small>跟练代转 '+x.assists+' 步</small><p class="mono">'+(unpack(x.seq).map(fmt).join(' ')||'还没有转动')+'</p>'+
    (x.inferred?.length?'<small>第 '+safe(x.inferred.map(([a,b])=>a===b?a:a+'–'+b).join('、'))+' 步为重新对齐时推算的等效转动，实际顺序可能不同。</small>':'')+'</section></details>'
}
function breakdown(stages){
  const rows=stages.map((route,c)=>route.map(a=>({...a,method:c?'CFOP':'层先'}))).flat().filter(a=>a.time||a.turns||a.hints)
  if(!rows.length)return ''
  return '<div class="barline subhead"><h3>分阶段练习</h3><small>最近 40 次以内</small></div>'+
    '<table class="stageStats"><thead><tr><th>阶段</th><th>用时</th><th>转动</th><th>示范</th></tr></thead><tbody>'+
    rows.map(a=>'<tr><td><small>'+a.method+'</small> '+a.label+'</td><td>'+time(a.time)+'</td><td>'+a.turns+' 步</td><td>'+a.hints+' 次</td></tr>').join('')+'</tbody></table>'
}
const shortTime=n=>n>=3600?(n/3600).toFixed(1)+'时':n>=60?Math.floor(n/60)+'分':n>0?n+'秒':'—'
function basics(d){
  if(!practicedD0(d))return ''
  const rows=Object.entries(d.byMove)
  const total=key=>rows.reduce((a,[,r])=>a+r[key],0)
  const avg=(ms,n)=>(ms/n/1000).toFixed(1)+' 秒'
  const table=rows.map(([move,r])=>{
    const mistake=Object.entries(r.confusions).sort((a,b)=>b[1]-a[1])[0]
    return '<tr><td>'+fmt(move)+'</td><td>'+r.correct+' / '+r.attempts+'</td><td>'+r.hints+'</td><td>'+avg(r.ms,r.attempts)+'</td><td>'+(mistake?fmt(mistake[0])+' × '+mistake[1]:'—')+'</td></tr>'
  }).join('')
  const count=total('attempts')
  return '<section class="basicStats"><div class="barline"><h3>D0 · 转动基础</h3><small>累计 '+time(d.time)+'</small></div>'+
    '<p>完整闯关 '+d.completed+' 次 · 热身 '+d.warmups+' 次 · 自由探索 '+d.explored+' 步</p>'+
    (count?'<details><summary>首答正确 '+total('correct')+' / '+count+' 题 · 有提示 '+total('hints')+' 题 · 平均 '+avg(total('ms'),count)+' '+icon('down')+'</summary>'+
      '<table class="stageStats"><thead><tr><th>动作</th><th>首答正确</th><th>提示</th><th>平均用时</th><th>常拧成</th></tr></thead><tbody>'+table+'</tbody></table>'+
      '<small>每题只统计第一次作答，含提示后答对的题。纠正动作不重复计分。</small></details>':'')+'</section>'
}
function overview(info,d0,latest){
  const {stat,person,total,streak,week,daysActive}=info
  const max=Math.max(...week.map(x=>x.n),1)
  const bars=week.map(x=>'<div title="'+x.date+' · '+prettyTime(x.n)+'"><small>'+shortTime(x.n)+'</small><span><b style="height:'+(x.n?Math.max(4,100*x.n/max):0)+'%"></b></span><small>'+(x.date===today()?'今天':'周'+x.label)+'</small></div>').join('')
  const statList=[['复原练习转动',stat.turns+' 步'],['查看示范',stat.hints+' 次'],['今日复原',stat.done+' 次'],['连续练习',streak+' 天']]
  const met=stat.time>=person.goal*60000
  return '<div class="todayProgress"><div class="barline"><h3>今日目标</h3><span>'+(met?'已达标 · ':'')+time(stat.time)+' / '+person.goal+' 分钟</span></div>'+
    '<progress max="'+person.goal*60000+'" value="'+Math.min(stat.time,person.goal*60000)+'" aria-label="今日练习进度"></progress>'+
    '<div class="metrics">'+statList.map(([k,x])=>'<div><small>'+k+'</small><strong>'+x+'</strong></div>').join('')+'</div></div>'+
    crossReview(latest,true)+basics(d0)+
    '<div class="barline subhead"><h3>近七天</h3><small>共 '+prettyTime(week.reduce((a,b)=>a+b.n,0))+'</small></div><div class="week">'+bars+'</div>'+
    '<div class="lifetime">累计练习 '+daysActive+' 天 · '+time(total.time)+' · 复原练习 '+total.turns+' 步 · 复原 '+total.done+' 次</div>'+
    breakdown(info.stages)
}
function editor(person){
  return '<form id="personForm" hidden><label>昵称<input type="text" id="personName" placeholder="魔方学员" autocomplete="off" maxlength="20"></label>'+
    '<div><label>自评水平<select id="personLevel">'+levels.map((text,i)=>'<option value="'+i+'" '+(person.level===i?'selected':'')+'>'+text+'</option>').join('')+'</select></label>'+
    '<label>每日目标（分钟）<input required type="number" id="personGoal" min="1" max="180" step="1" value="'+person.goal+'"></label></div>'+
    '<div class="actions"><small>只保存在本机浏览器</small><button type="button" class="light" id="cancelEdit">取消</button><button type="submit" class="primary">保存</button></div></form>'
}
export function showProfile(data,handlers){
  const info=describeProfile(data),{person,pending,next}=info
  const saved=data.sessions
  const message=pending?'<button class="resumeCard" id="resume">'+tiny(next.state)+'<div><small>'+courseNames[pending.method]+' · 已转 '+pending.seq.length+' 步</small><strong>'+next.label+'</strong></div><span>继续练习 '+icon('right')+'</span></button>':''
  const empty='<div class="empty">'+icon('books')+'<b>还没有复原记录</b><p>完成 D0 后进入复原练习，或接手实拍示例。D0 统计可在练习概览中查看。</p></div>'
  const content='<div id="profileBanner"><b class="monogram">'+safe(initial(person.name))+'</b><div><h2>'+safe(friendly(person))+'</h2><small>'+levels[person.level]+' · 每天 '+person.goal+' 分钟</small></div><button class="text-link" id="editPerson">'+icon('compose')+'编辑资料</button></div>'+
    editor(person)+message+
    '<div class="mode profileTabs"><button class="active" id="overviewTab" aria-pressed="true">练习概览</button><button id="historyTab" aria-pressed="false">复原记录 · '+saved.length+'</button></div>'+
    '<section id="overviewBody">'+overview(info,data.d0,saved.find(s=>s.cross||s.reports))+'</section>'+
    '<section id="historyBody" hidden>'+(saved.map(historyItem).join('')||empty)+'</section>'+
    '<div class="archive-foot"><small>本机保存每日统计、D0 汇总和最近 40 次复原练习。D0 用时计入每日目标。换浏览器或文件前可导出档案。相机画面和对话不会写入档案。</small><div>'+
    (handlers.restore?'<input type="file" accept=".json,application/json" hidden id="readProfile"><button class="light" id="importProfile">导入档案</button>':'')+
    '<button class="light" id="export">'+icon('download')+'导出档案</button></div></div><p class="warn" role="alert" hidden id="profileError"></p>'
  const modal=dialog('个人主页',content,'archive')
  modal.scrollTop=0
  function warn(message){
    const error=$('profileError')
    error.hidden=false;error.textContent=message;error.scrollIntoView({block:'nearest'})
  }
  function edit(on){
    $('personForm').hidden=!on;$('profileBanner').hidden=on
    if(on){$('personName').value=person.name;$('personName').focus()}
    else{$('personForm').reset();$('editPerson').focus()}
  }
  $('editPerson').onclick=()=>edit(true)
  $('cancelEdit').onclick=()=>edit(false)
  $('personForm').onsubmit=e=>{
    e.preventDefault()
    const updated=identity({name:$('personName').value,level:Number($('personLevel').value),goal:Number($('personGoal').value)})
    if(!handlers.update(updated))return warn('未能写入本地存储，资料没有更改。')
    showProfile({...data,person:updated},handlers)
  }
  if(pending)$('resume').onclick=()=>{close();handlers.resume(pending)}
  for(const id of ['overview','history']){
    $(id+'Tab').onclick=()=>{
      for(const item of ['overview','history']){
        $(item+'Tab').classList.toggle('active',item===id)
        $(item+'Tab').setAttribute('aria-pressed',String(item===id))
        $(item+'Body').hidden=item!==id
      }
    }
  }
  $('export').onclick=()=>{
    const file=new Blob([JSON.stringify(exportData(data))],{type:'application/json'})
    const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download='GodsEye-陪练-'+today()+'.json';a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),5000)
  }
  if(handlers.restore){
    const input=$('readProfile')
    $('importProfile').onclick=()=>input.click()
    input.onchange=async()=>{
      const file=input.files?.[0]
      if(!file)return
      input.value=''
      if(file.size>3000000)return warn('档案超过 3 MB，请先核对文件。')
      try{
        const raw=JSON.parse(await file.text())
        if(input.isConnected)handlers.restore(raw)
      }catch{if(input.isConnected)warn('档案无法导入，请检查文件格式和浏览器存储。原记录已保留。')}
    }
  }
}
