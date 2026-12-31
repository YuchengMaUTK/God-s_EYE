"""Local one-pass CPU inference, shared by all three lighting conditions."""
import json
import os
import hashlib
import sys
from pathlib import Path
for k in ('OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','OMP_NUM_THREADS'):
    os.environ[k]='1'
import numpy as np
import onnxruntime as ort

dev=Path(__file__).resolve().parents[2]
base=dev/'assets/coach/light-abc'
d=base
clips=json.loads((base/'clips.json').read_text())
if '--lamp' in sys.argv:
    # Additional controlled stress test, not another independent real dataset.
    # The same plane, known source, ramped intensity. No answer key or net
    # predictions are consulted when placing or tinting the reflection.
    d=base/'lamp'
    (d/'frames').mkdir(parents=True,exist_ok=True)
    lamps={}
    y,x=np.mgrid[0:192,0:192]
    for j,clip in enumerate(clips):
        clip['clip']=clip['id']
        f=clip['frames'][0]
        H=np.array(f['H'])
        a,b,c=H@np.array([j%3+.5,j//3%3+.5,1])
        v=np.array([f['cx']-a/c,f['cy']-b/c,f['fx']])
        v/=np.linalg.norm(v)
        n=np.array(f['normal'])
        L=2*np.dot(n,v)*n-v
        lamps[clip['id']]=L.tolist()
        # A distant source reflected in a slightly glossy planar patch.
        rays=np.stack([f['cx']-x,f['cy']-y,np.full_like(x,f['fx'],dtype=float)],axis=-1)
        rays/=np.linalg.norm(rays,axis=-1,keepdims=True)
        angle=np.arccos(np.clip(rays@v,-1,1))
        sigma=.42*25.6/f['fx']
        uv=np.stack([x,y,np.ones_like(x)],axis=-1)@np.linalg.inv(H).T
        uv=uv[:,:,:2]/uv[:,:,2:3]
        mask=((uv>0)&(uv<3)).all(axis=2)
        light=np.exp(-.5*(angle/sigma)**2)*mask
        tint=np.array([1,.69,.42] if j%2 else [1,1,1])
        pixels=np.fromfile(base/f['file'],np.uint8).reshape(192,192,4)
        linear=(pixels[:,:,:3]/255.)**2.2
        clip['frames']=[]
        for k,power in enumerate([0,.24,.63,.75,.95,.95,.85,.12]):
            rgba=pixels.copy()
            rgb=np.clip(linear+power*light[:,:,None]*tint,0,1)**(1/2.2)
            rgba[:,:,:3]=np.rint(rgb*255)
            name=f"frames/{clip['id']}-{k}.rgba"
            rgba.tofile(d/name)
            clip['frames'].append(dict(f,t=k/14,file=name))
    (d/'clips.json').write_text(json.dumps(clips))
    (d/'directions.json').write_text(json.dumps(lamps))
model=dev/'assets/private/A.onnx'
assert hashlib.sha256(model.read_bytes()).hexdigest()=='263e40ebc854edfd1c79c5148dd349001454b446b5db22410c0147aaff690fb5'
opts=ort.SessionOptions()
opts.inter_op_num_threads=opts.intra_op_num_threads=1
engine=ort.InferenceSession(str(model),opts,providers=['CPUExecutionProvider'])
with (d/'coach.f32').open('wb') as fp:
    for clip in clips:
        for raw in clip['frames']:
            x=np.fromfile(d/raw['file'],np.uint8).reshape(192,192,4)
            img=x[None,:,:,:3].transpose(0,3,1,2).astype('f')/127.5-1
            pred=engine.run(None,{engine.get_inputs()[0].name:img})[0]
            assert pred.size==29*2304
            fp.write(pred.astype('<f',copy=False).tobytes())
    print(fp.tell()//(29*2304*4),'frames')
