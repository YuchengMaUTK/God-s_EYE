"""Export the deployed 7-class colour head. Use an offline CPU environment."""
from pathlib import Path
import argparse
import hashlib
import sys
import numpy as np
import torch
import onnxruntime as ort

DEV = Path(__file__).resolve().parents[2]
ROOT = DEV.parents[2]
SOURCE = ROOT / 'test_1023/validation_20261023/models/color_A_35k_seed42'
WEIGHT = ROOT / 'color_generalization_20261025/delivery/color_A_global_balance_seed42.pt'
FROZEN = '8bef041f1b3e4f9f515945927ef1ff4692126a0f678ff906efef1b3c0164cdab'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=SOURCE)
    parser.add_argument('--weight', type=Path, default=WEIGHT)
    args = parser.parse_args()
    torch.set_num_threads(1)
    torch.set_num_interop_threads(1)
    if hashlib.sha256(args.weight.read_bytes()).hexdigest() != FROZEN:
        raise ValueError('Expected the frozen global-balance A checkpoint')
    sys.path.insert(0, str(args.source.resolve()))
    from context_models import ContextColorNet, CLASSES
    ck = torch.load(args.weight, map_location='cpu', weights_only=True)
    if (ck['variant'] != 'A' or ck['seed'] != 42 or ck.get('classes', CLASSES) !=
            ['white','yellow','green','blue','red','orange','uncertain']):
        raise ValueError('Unexpected classifier metadata')
    model = ContextColorNet('A').eval()
    model.load_state_dict(ck['state_dict'], strict=True)
    graph = torch.nn.Sequential(model, torch.nn.Softmax(dim=1)).eval()
    target = DEV / 'assets/coach/legacy-colour.onnx'
    target.parent.mkdir(exist_ok=True, parents=True)
    rng = torch.Generator().manual_seed(42)
    x = torch.rand(9, 4, 64, 64, generator=rng)
    x[:, 3] = x[:, 3] >= .3
    x[:, :3] *= x[:, 3:]
    with torch.inference_mode():
        torch.onnx.export(graph, x, str(target), input_names=['patches'],
                          output_names=['prob'], opset_version=17, dynamo=False)
        options = ort.SessionOptions()
        options.intra_op_num_threads = options.inter_op_num_threads = 1
        session = ort.InferenceSession(str(target), options, providers=['CPUExecutionProvider'])
        y, = session.run(['prob'], {'patches': x.numpy()})
        np.testing.assert_allclose(y, graph(x).numpy(), rtol=1e-4, atol=2e-6)
    print(target.name, target.stat().st_size, hashlib.sha256(target.read_bytes()).hexdigest())


if __name__ == '__main__':
    main()
