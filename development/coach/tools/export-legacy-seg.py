"""Export the frozen YOLO segmenter for offline Coach use (single CPU).

Run with one CPU affinity and Python -B. Input 'rgb' is RGB float32 / 255
[1,3,H,W], centered letterbox, H and W multiples of 32. The outputs are
'box' [cx,cy,w,h,confidence] in network pixels and 'logits' [H/4,W/4].
The caller applies the confidence cutoff, crops the mask, upsamples and
undoes the letterbox. The highest scoring detection survives normal NMS.
"""
import argparse
from hashlib import sha256
from io import BytesIO
import os
from pathlib import Path
import tempfile

os.environ.update(OMP_NUM_THREADS='1', OPENBLAS_NUM_THREADS='1', MKL_NUM_THREADS='1',
                  CUDA_VISIBLE_DEVICES='', YOLO_OFFLINE='true', YOLO_AUTOINSTALL='false')
import cv2
import numpy as np
import onnx
import onnxruntime as ort
import torch

DEV = Path(__file__).resolve().parents[2]
WEIGHTS = DEV.parents[2] / 'old_seg_authorized_handoff_v1/seg_best_edition3.pt'
DIGEST = 'ebdcebe62555f602829a77fac9e00748e112438f815ee94f0733e5974c8d43e7'
ASSETS = DEV / 'assets/coach'


class BestMask(torch.nn.Module):
    def __init__(self, net):
        super().__init__()
        self.net = net

    def forward(self, rgb):
        detections, prototypes = self.net(rgb)
        best = torch.argmax(detections[0, 4], dim=0)
        winner = torch.index_select(detections[0], 1, best.reshape(1)).squeeze(1)
        coefficients = winner[5:].reshape(1, -1)
        logits = coefficients @ prototypes[0].flatten(1)
        return winner[:5].reshape(5), logits.reshape(prototypes.shape[2:])


def verify(payload, native, fixture):
    options = ort.SessionOptions()
    options.intra_op_num_threads = options.inter_op_num_threads = 1
    options.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
    runtime = ort.InferenceSession(payload, options, providers=['CPUExecutionProvider'])
    source = cv2.VideoCapture(str(fixture)) if fixture and fixture.is_file() else None
    if source:
        try:
            ok, bgr = source.read()
            if not ok:
                raise RuntimeError(f'Cannot read test frame from {fixture}')
            sample = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
        finally:
            source.release()
    else:
        sample = np.random.default_rng(42).integers(0, 256, (720, 1280, 3), np.uint8)
    if sample.shape[0] > sample.shape[1]:
        sample = cv2.rotate(sample, cv2.ROTATE_90_CLOCKWISE)
    ratio = min(1280/sample.shape[1], 736/sample.shape[0])
    w, h = round(sample.shape[1]*ratio), round(sample.shape[0]*ratio)
    canvas = np.full((736, 1280, 3), 114, np.uint8)
    y, x = (736-h)//2, (1280-w)//2
    canvas[y:y+h, x:x+w] = cv2.resize(sample, (w, h))
    for pixels in (canvas, cv2.rotate(canvas, cv2.ROTATE_90_COUNTERCLOCKWISE)):
        h, w = pixels.shape[:2]
        rgb = np.ascontiguousarray(pixels.transpose(2, 0, 1)[None], dtype=np.float32)/255
        (pred, proto), _ = native(torch.from_numpy(rgb))
        row = pred[0, :, pred[0, 4].argmax()]
        ref = (row[5:] @ proto[0].flatten(1)).reshape(h//4, w//4).numpy()
        box, logits = runtime.run(['box', 'logits'], {'rgb': rgb})
        assert box.shape == (5,) and logits.shape == ref.shape
        assert box.dtype == logits.dtype == np.float32
        np.testing.assert_allclose(box, row[:5].numpy(), rtol=1e-5, atol=1e-3)
        np.testing.assert_allclose(logits, ref, rtol=2e-4, atol=1e-3)
        print(f'{w}x{h}: box {box.tolist()}, logits {logits.shape}, '
              f'max abs diff {np.max(np.abs(logits-ref)):.6g}, '
              f'sign differences {np.count_nonzero((logits>0)!=(ref>0))}')


@torch.inference_mode()
def export(weights, output, fixture):
    if sha256(weights.read_bytes()).hexdigest() != DIGEST:
        raise ValueError('Segmenter does not match the deployment manifest')
    from ultralytics import YOLO
    import ultralytics.utils.torch_utils as tu
    tu.NUM_THREADS = 1
    torch.set_num_threads(1)
    torch.set_num_interop_threads(1)
    cv2.setNumThreads(1)
    net = YOLO(str(weights), task='segment').model.cpu().float().eval().fuse(verbose=False)
    head = net.model[-1]
    if head.nc != 1 or head.end2end:
        raise ValueError('Expected the frozen one-class Segment head')
    head.export, head.dynamic, head.format, head.xyxy = True, True, 'onnx', False
    wrapped = BestMask(net).eval()
    example = torch.zeros((1, 3, 320, 512))
    wrapped(example)
    buffer = BytesIO()
    torch.onnx.export(wrapped, example, buffer, input_names=['rgb'],
                      output_names=['box', 'logits'], opset_version=17, dynamo=False,
                      dynamic_axes={'rgb': {2: 'height', 3: 'width'},
                                    'logits': {0: 'height4', 1: 'width4'}})
    payload = buffer.getvalue()
    onnx.checker.check_model(payload)
    head.export = False
    verify(payload, net, fixture)
    output.parent.mkdir(exist_ok=True, parents=True)
    output.write_bytes(payload)
    print(f'{output}: {len(payload)} bytes SHA256 {sha256(payload).hexdigest()}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--weights', type=Path, default=WEIGHTS)
    parser.add_argument('--output', type=Path, default=ASSETS/'legacy-seg.onnx')
    parser.add_argument('--fixture', type=Path, default=ASSETS/'initial-0955.mp4')
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix='coach-seg-') as config:
        os.environ['YOLO_CONFIG_DIR'] = config
        export(args.weights, args.output, args.fixture)
