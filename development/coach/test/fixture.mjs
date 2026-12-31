// Independent pinhole renderer used only by browser tests. The recognition worker
// receives a bitmap, never any sticker IDs, rotations, test names or solution.
export function installCamera(){
  const raw=document.createElement('canvas')
  raw.width=640;raw.height=480
  const ctx=raw.getContext('2d',{alpha:false})
  const work=document.createElement('canvas');work.width=1280;work.height=960
  const g=work.getContext('2d',{alpha:false})
  g.scale(2,2)
  const axes=[[0,1,0],[1,0,0],[0,0,1],[0,-1,0],[-1,0,0],[0,0,-1]]
  const colors=[[242,240,236],[210,29,32],[24,176,76],[255,224,20],[250,129,15],[25,87,205]]
  const dot=(x,y)=>x.reduce((s,v,k)=>s+v*y[k],0)
  const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
  const add=(x,y,k=1)=>x.map((a,i)=>a+y[i]*k)
  function rot(v,n,t){
    const a=Math.cos(t),b=Math.sin(t)
    return add(add(v.map(x=>x*a),cross(n,v),b),n,(1-a)*dot(v,n))
  }
  const rounded=(radius,side)=>{
    const points=[]
    for(let i=0;i<4;i++){
      const [x,y]=[[1,1],[-1,1],[-1,-1],[1,-1]][i]
      for(let j=0;j<5;j++){
        const a=(i+j/4)*Math.PI/2
        points.push([(side-radius)*x+radius*Math.cos(a),(side-radius)*y+radius*Math.sin(a)])
      }
    }
    return points
  }
  function facelets(state){
    const out=[]
    for(let f=0;f<6;f++){
      const n=axes[f],v=axes[[5,0,0,2,0,0][f]],u=cross(v,n)
      for(let i=0;i<9;i++){
        const center=add(add(n,u,i%3-1),v,1-Math.floor(i/3))
        const id='URFDLB'.indexOf(state[9*f+i])
        for(const sticker of [false,true]){
          const pos=add(center,n,sticker?.498:.494)
          out.push({center,n,index:sticker?9*f+i:-1,id,color:sticker?colors[id]:[22,23,26],
            pts:rounded(sticker?.102:.06,sticker?.47:.497).map(([x,y])=>add(add(pos,u,x),v,y)),
            z:sticker?.02:0})
        }
      }
    }
    return out
  }
  let old='',geometry
  function draw({state,t=0,yaw=.54,pitch=.43,roll=0,x=320,y=231,s=735,move='',amount=0,light=1,occlude=false,inks}){
    if(state!==old){geometry=facelets(state);old=state}
    const axis=axes['URFDLB'.indexOf(move[0])]
    const theta=-Math.PI*.5*amount*(move[1]==='2'?2:move[1]==="'"?-1:1)
    const orient=v=>rot(rot(rot(v,axes[0],-yaw),axes[1],pitch),axes[2],roll)
    const queue=[],dots=[]
    for(const item of geometry){
      const active=axis&&dot(item.center,axis)>.5
      const project=v=>orient(active?rot(v,axis,theta):v)
      const n=project(item.n),center=project(item.center)
      if(n[2]*10.6<1.5)continue
      const points=item.pts.map(p=>{
        const [u,v,w]=project(p)
        return [x+u*s/(10.6-w),y-v*s/(10.6-w)]
      })
      const shade=light*(.812+.2*Math.max(0,dot(n,[-.24,.58,.76]))+.018*Math.sin(t*.7))
      const ink=item.index>=0&&inks?.[item.id]||item.color
      const rgb=ink.map(a=>Math.min(255,Math.round(shade*a+2)))
      if(inks&&item.index>=0){
        const [u,v,w]=project(add(item.center,item.n,.498))
        dots.push({j:item.index,x:x+u*s/(10.6-w),y:y-v*s/(10.6-w)})
      }
      queue.push({points,rgb,z:center[2]*21.2-dot(center,center)+item.z})
    }
    const bg=g.createLinearGradient(0,0,540,480)
    bg.addColorStop(0,'#aca79c');bg.addColorStop(1,'#898984')
    g.fillStyle=bg;g.fillRect(0,0,640,480)
    for(const {points,rgb} of queue.sort((a,b)=>a.z-b.z)){
      g.fillStyle='rgb('+rgb.join(',')+')'
      g.beginPath();for(const [u,v] of points)g.lineTo(u,v)
      g.closePath();g.fill()
    }
    if(occlude){g.fillStyle='#d89a82';g.beginPath();g.ellipse(x-87,y+96,34,94,.23,0,6.29);g.fill()}
    ctx.drawImage(work,0,0,640,480)
    window.feed.dots=dots
    return raw
  }
  window.feed={raw,draw}
}
export function scanViews(state,n=96){
  const out=[]
  for(let i=0;i<n;i++){
    const t=i/14,progress=Math.min(1,i/(n*.9))
    const yaw=.55+2*Math.PI*progress,pitch=.56*Math.cos(2*Math.PI*progress)
    out.push({t,yaw,pitch,state,roll:Math.sin(i*.18)*.09,x:320+10*Math.cos(t*1.3),y:231+9*Math.sin(t*1.5)})
  }
  return out
}
