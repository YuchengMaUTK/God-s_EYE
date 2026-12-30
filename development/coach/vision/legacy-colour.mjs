// The face-on scan accepts a planar 3×3 face. Its four outside corners give
// the same perspective mapping for each inner polygon. Keep the camera pixels
// in their original orientation, including padding around rotated stickers.
function projector(grid,width,height){
  const [[x,y],[a,b],[c,d],[e,f]]=[0,3,15,12].map(i=>[grid[i][0]*width,grid[i][1]*height])
  const dx=x-a+c-e,dy=y-b+d-f,det=(a-c)*(f-d)-(e-c)*(b-d)
  if(!Number.isFinite(det)||Math.abs(det)<1e-6)throw Error('正面网格过小')
  const g=(dx*(f-d)-dy*(e-c))/det,h=(dy*(a-c)-dx*(b-d))/det
  return (u,v)=>{
    const s=u/3,t=v/3,z=1+g*s+h*t
    return [Math.trunc((x+((1+g)*a-x)*s+((1+h)*e-x)*t)/z),
            Math.trunc((y+((1+g)*b-y)*s+((1+h)*f-y)*t)/z)]
  }
}

// Match fillPoly on convex quadrilaterals, with inclusive 8-connected edges.
function polygonMask(points,w,h){
  const lo=new Int32Array(h).fill(w),hi=new Int32Array(h).fill(-1)
  for(let k=0;k<4;k++){
    let [x,y]=points[k],[x1,y1]=points[(k+1)%4]
    if(x>x1){[x,x1]=[x1,x];[y,y1]=[y1,y]}
    const dx=x1-x,dy=Math.abs(y1-y),step=y1>=y?1:-1
    const steep=dy>dx,major=Math.max(dx,dy),minor=Math.min(dx,dy)
    let err=major-2*minor
    for(let i=0;i<=major;i++){
      lo[y]=Math.min(x,lo[y]);hi[y]=Math.max(x,hi[y])
      if(err<0){if(steep)x++;else y+=step;err+=2*major}
      if(steep)y+=step;else x++
      err-=2*minor
    }
  }
  return {lo,hi}
}
function passesErosion(m,w,h){
  let n=0
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    if(!m[y*w+x])continue
    let ok=true
    for(let j=Math.max(y-1,0);j<=Math.min(y+1,h-1)&&ok;j++)
      for(let i=Math.max(x-1,0);i<=Math.min(x+1,w-1);i++)if(!m[j*w+i]){ok=false;break}
    if(ok&&++n>=5)return true
  }
  return false
}
const even=x=>x%1===.5?2*Math.round((x-.5)/2):Math.round(x)
function sizeAt(w,h,n){
  const s=n/Math.max(w,h)
  return [Math.max(1,even(w*s)),Math.max(1,even(h*s))]
}

// Area-average RGB after clearing the mask exterior, nearest neighbour for
// visibility. Work in byte space until both resizes are complete.
// On enlargement OpenCV's byte INTER_AREA uses the fixed-point linear path
// with area-mode weights. Rounding only at the end changes close decisions.
function axis(n,d){
  const inv=d/n
  return Array.from({length:d},(_,i)=>{
    const lo=Math.min(n-1,Math.floor(i*(1/inv)))
    const area=Math.fround((i+1)-(lo+1)*inv)
    const f=area<=0?0:area-Math.floor(area)
    return [lo,Math.min(n-1,lo+1),even(2048*f)]
  })
}
function resize({rgb,valid,w,h},nw,nh){
  if(w===nw&&h===nh)return {rgb,valid,w,h}
  const out=new Uint8ClampedArray(nw*nh*3),m=new Uint8Array(nw*nh)
  const sx=1/(nw/w),sy=1/(nh/h)
  if(nw>w||nh>h){
    const X=axis(w,nw),Y=axis(h,nh)
    for(let y=0;y<nh;y++)for(let x=0;x<nw;x++){
      const [l,r,fx]=X[x],[t,b,fy]=Y[y],off=y*nw+x
      m[off]=valid[t*w+l]
      for(let c=0;c<3;c++){
        const a=(rgb[3*(t*w+l)+c]*(2048-fx)+rgb[3*(t*w+r)+c]*fx)>>4
        const z=(rgb[3*(b*w+l)+c]*(2048-fx)+rgb[3*(b*w+r)+c]*fx)>>4
        out[3*off+c]=(((a*(2048-fy))>>16)+((z*fy)>>16)+2)>>2
      }
    }
    return {rgb:out,valid:m,w:nw,h:nh}
  }
  for(let y=0;y<nh;y++)for(let x=0;x<nw;x++){
    const l=x*sx,r=(x+1)*sx,t=y*sy,b=(y+1)*sy
    const off=y*nw+x
    m[off]=valid[Math.floor(t)*w+Math.floor(l)]
    let red=0,green=0,blue=0
    for(let j=Math.floor(t);j<b&&j<h;j++){
      const wy=Math.min(j+1,b)-Math.max(j,t)
      for(let i=Math.floor(l);i<r&&i<w;i++){
        const weight=wy*(Math.min(i+1,r)-Math.max(i,l)),k=(j*w+i)*3
        red+=weight*rgb[k];green+=weight*rgb[k+1];blue+=weight*rgb[k+2]
      }
    }
    out[3*off]=red/(sx*sy);out[3*off+1]=green/(sx*sy);out[3*off+2]=blue/(sx*sy)
  }
  return {rgb:out,valid:m,w:nw,h:nh}
}

export function makePatches({width,height,data},grid,mask,square=false){
  if(!mask||mask.length!==width*height||data.length!==width*height*4||grid?.length!==16)
    throw Error('取色图像和掩码尺寸不一致')
  const project=projector(grid,width,height)
  const patches=new Float32Array(9*4*4096),areas=Array(9).fill(0)
  for(let cell=0;cell<9;cell++){
    const u=cell%3,v=Math.floor(cell/3)
    const quad=[[.05,.05],[.95,.05],[.95,.95],[.05,.95]].map(([dx,dy])=>project(u+dx,v+dy))
    if(quad.some(([x,y])=>!(x>=0&&y>=0&&x<width&&y<height)))continue
    const xs=quad.map(p=>p[0]),ys=quad.map(p=>p[1]),l=Math.min(...xs),t=Math.min(...ys)
    const w=Math.max(...xs)-l+1,h=Math.max(...ys)-t+1
    if(w<8||h<8)continue
    const {lo,hi}=polygonMask(quad.map(([x,y])=>[x-l,y-t]),w,h)
    const rgb=new Uint8Array(w*h*3),valid=new Uint8Array(w*h)
    let area=0,total=0
    for(let y=0;y<h;y++)for(let x=lo[y];x<=hi[y];x++){
      const src=(y+t)*width+x+l,i=y*w+x
      total++
      if(!mask[src])continue
      area++
      valid[i]=255
      for(let k=0;k<3;k++)rgb[3*i+k]=data[4*src+k]
    }
    if(area<100||area<.15*total||!passesErosion(valid,w,h))continue
    areas[cell]=area
    let crop={rgb,valid,w,h}
    if(!square&&Math.max(w,h)>128)crop=resize(crop,...sizeAt(w,h,128))
    crop=resize(crop,...(square?[64,64]:sizeAt(crop.w,crop.h,64)))
    const ox=(64-crop.w)>>1,oy=(64-crop.h)>>1
    for(let y=0;y<crop.h;y++)for(let x=0;x<crop.w;x++){
      const off=cell*16384+(y+oy)*64+x+ox,k=y*crop.w+x
      for(let c=0;c<3;c++)patches[off+4096*c]=crop.rgb[3*k+c]/255
      patches[off+12288]=crop.valid[k]/255
    }
  }
  return {patches,areas}
}

export function decodeColour(prob,areas){
  if(prob.length!==63||areas.length!==9||!prob.every(Number.isFinite))throw Error('旧 A 的判色输出异常')
  return areas.map((area,i)=>{
    const p=prob.subarray(7*i,7*i+7)
    const score=Math.max(...p),top=p.indexOf(score)
    return {area,score:area?score:0,colour:area&&score>=Math.fround(.7)&&top<6?'UDFBRL'[top]:'-'}
  })
}
