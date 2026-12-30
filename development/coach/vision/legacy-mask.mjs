// Local CPU segmentation. Camera RGB is already in model order.
// Keep the crop in native camera coordinates until after mask recovery.
const size=1280,stride=32
const round=x=>{
  const n=Math.floor(x)
  return x-n===.5?n+(n&1):Math.round(x)
}

// Source strides also implement the optional 90° counter-clockwise view.
function view(image,rotated){
  const {width:w,height:h}=image
  return rotated?{w:h,h:w,origin:w-1,dx:w,dy:-1}:{w,h,origin:0,dx:1,dy:w}
}

// OpenCV INTER_LINEAR on byte images uses 11-bit interpolation coefficients.
function linearMap(n,d,step){
  const map=new Int32Array(3*d),scale=1/(d/n)
  for(let i=0;i<d;i++){
    const f=Math.fround((i+.5)*scale-.5),k=Math.floor(f)
    map[3*i]=Math.max(0,k)*step
    map[3*i+1]=Math.min(k+1,n-1)*step
    map[3*i+2]=round((f-k)*2048)
  }
  return map
}

function letterbox(pixels,{w,h,origin,dx,dy}){
  const scale=size/Math.max(w,h),rw=round(w*scale),rh=round(h*scale)
  if(!rw||!rh)throw Error('相机画面比例异常')
  const W=Math.ceil(rw/stride)*stride,H=Math.ceil(rh/stride)*stride
  const top=(H-rh)>>1,left=(W-rw)>>1,N=W*H
  const data=new Float32Array(3*N)
  if(W!==rw||H!==rh)data.fill(114/255)
  const xs=linearMap(w,rw,dx*4),ys=linearMap(h,rh,dy*4)
  for(let y=0;y<rh;y++){
    const s=origin*4+ys[3*y],t=origin*4+ys[3*y+1]
    const b=ys[3*y+2],a=2048-b
    let j=(y+top)*W+left
    for(let x=0;x<rw;x++,j++){
      const u=xs[3*x],v=xs[3*x+1],r=xs[3*x+2],l=2048-r
      for(let k=0;k<3;k++){
        const p=(pixels[s+u+k]*l+pixels[s+v+k]*r)>>4
        const q=(pixels[t+u+k]*l+pixels[t+v+k]*r)>>4
        data[j+k*N]=(((p*a>>16)+(q*b>>16)+2)>>2)/255
      }
    }
  }
  return {type:'float32',data,dims:[1,3,H,W]}
}

// Equivalent to CPU crop_mask on one instance, bilinear upsample ×4
// (align_corners=false), threshold >0, then undo letterboxing with nearest.
// Evaluate only the upsampled locations queried by the final nearest resize.
function outputMap(n,d,pad,limit){
  const m=new Int32Array(3*n),scale=1/(n/d)
  for(let i=0;i<n;i++){
    const j=pad+Math.min(d-1,Math.floor(i*scale))
    const k=(2*j-3)>>3
    m[3*i]=Math.max(0,k)
    m[3*i+1]=Math.min(k+1,limit-1)
    m[3*i+2]=(2*j-3)&7
  }
  return m
}
function recover(logits,box,W,H,{w,h,origin,dx,dy}){
  const mw=W/4,mh=H/4
  if(logits.data?.length!==mw*mh||logits.dims?.at(-1)!==mw||logits.dims.at(-2)!==mh)
    throw Error('分割模型输出尺寸异常')
  const [cx,cy,bw,bh]=box
  const edge=v=>round(Math.max(0,Math.fround(v)/4))
  const x1=edge(cx-bw/2),x2=Math.min(mw,edge(cx+bw/2))
  const y1=edge(cy-bh/2),y2=Math.min(mh,edge(cy+bh/2))
  if(x1>=x2||y1>=y2)return null
  const a=new Float32Array(mw*mh)
  for(let y=y1;y<y2;y++)a.set(logits.data.subarray(y*mw+x1,y*mw+x2),y*mw+x1)
  const gain=Math.min(H/h,W/w),rw=round(w*gain),rh=round(h*gain)
  const xs=outputMap(w,rw,(W-rw)>>1,mw),ys=outputMap(h,rh,(H-rh)>>1,mh)
  const mask=new Uint8Array(w*h)
  let any=false
  for(let y=0;y<h;y++){
    const p=ys[3*y]*mw,q=ys[3*y+1]*mw,v=ys[3*y+2],u=8-v
    if(p>=y2*mw||q<y1*mw)continue
    let j=origin+y*dy
    for(let x=0;x<w;x++,j+=dx){
      const l=xs[3*x],r=xs[3*x+1],b=xs[3*x+2],c=8-b
      if((a[p+l]*c+a[p+r]*b)*u+(a[q+l]*c+a[q+r]*b)*v>0){
        mask[j]=255
        any=true
      }
    }
  }
  return any?mask:null
}

export async function legacyMask(rgba,session){
  const {width,height,data}=rgba
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||data?.length!==width*height*4)
    throw Error('分割需要完整的 RGBA 图像')
  for(const rotated of [false,true]){
    const frame=view(rgba,rotated),rgb=letterbox(data,frame)
    const {box,logits}=await session.run({rgb})
    if(box?.data?.length!==5||!box.data.every(Number.isFinite))throw Error('分割定位框异常')
    const score=box.data[4]
    if(score<=Math.fround(rotated?.1:.25))continue
    const mask=recover(logits,box.data,rgb.dims[3],rgb.dims[2],frame)
    if(mask)return {mask,score,rotated}
  }
  return {mask:new Uint8Array(width*height),score:0,rotated:false}
}
