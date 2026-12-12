# goonj 1 82M -> the two files the browser needs. Run by build.mjs inside Docker,
# with no network. In: /w/in (model.pth, config.json, en_<name>.pt). Out: /w/out.

import math
import os
import sys

import numpy as np
import onnx
import torch
import torch.nn.functional as F
import kokoro.custom_stft as cs
from kokoro import KModel
from kokoro.model import KModelForONNX
from onnx import TensorProto, helper, numpy_helper
from onnxruntime.quantization import QuantType, quantize_dynamic
from onnxruntime.quantization.shape_inference import quant_pre_process

VOICES = sys.argv[1:]


# The library's export ends in an approximate inverse STFT, which only matched
# the real voice about 90%. This is the exact one (99%+, the same as two runs of
# the original).
def inverse(self, magnitude, phase, length=None):
    n_fft, hop = self.n_fft, self.hop_length
    n = torch.arange(n_fft, dtype=torch.float32)
    k = torch.arange(n_fft // 2 + 1, dtype=torch.float32)
    w = torch.hann_window(n_fft, periodic=True)
    c = torch.full((n_fft // 2 + 1,), 2.0)
    c[0] = c[-1] = 1.0
    scale = w / n_fft / ((w**2).sum() / hop)
    angle = 2 * math.pi * k[:, None] * n[None] / n_fft
    re = (c[:, None] * torch.cos(angle) * scale)[:, None]
    im = (c[:, None] * torch.sin(angle) * scale)[:, None]
    x = F.conv_transpose1d(magnitude * torch.cos(phase), re, stride=hop) - F.conv_transpose1d(magnitude * torch.sin(phase), im, stride=hop)
    return x[..., n_fft // 2 : -(n_fft // 2)]


cs.CustomSTFT.inverse = inverse

model = KModelForONNX(KModel(repo_id="hexgrad/Kokoro-82M", config="in/config.json", model="in/model.pth", disable_complex=True).eval()).eval()
ids = torch.zeros((1, 48), dtype=torch.long)
ids[0, 1:-1] = torch.randint(1, 100, (46,))
torch.onnx.export(
    model,
    args=(ids, torch.randn(1, 256), torch.tensor([1.3])),
    f="/tmp/raw.onnx",
    input_names=["input_ids", "style", "speed"],
    output_names=["waveform", "duration"],
    opset_version=17,
    dynamic_axes={"input_ids": {1: "n"}, "waveform": {0: "samples"}},
    do_constant_folding=True,
    dynamo=False,
)
quant_pre_process("/tmp/raw.onnx", "/tmp/pre.onnx", skip_symbolic_shape=True)

# Only the sound-making layers go to 8 bits. The ones that decide rhythm and
# melody stay exact, or the timing drifts. Two analysis layers and the last one
# stay exact too: in 8 bits the browser's runtime gives broken sound.
graph = onnx.load("/tmp/pre.onnx").graph
convs = [n.name for n in graph.node if n.op_type == "Conv"]
exact = [c for c in convs if "/decoder/" not in c or "conv_post" in c or c in ("/decoder/generator/Conv", "/decoder/generator/Conv_1")]
quantize_dynamic("/tmp/pre.onnx", "/tmp/q.onnx", weight_type=QuantType.QUInt8, op_types_to_quantize=["Conv"], nodes_to_exclude=exact)

# The exact weights are stored in 16 bits and turned back into 32 when loading:
# half the size, the same sums, nothing overflows.
m = onnx.load("/tmp/q.onnx")
casts = []
for t in list(m.graph.initializer):
    if t.data_type != TensorProto.FLOAT:
        continue
    a = numpy_helper.to_array(t)
    if a.size < 1024 or np.abs(a).max() > 6e4:
        continue
    name = t.name
    m.graph.initializer.remove(t)
    m.graph.initializer.append(numpy_helper.from_array(a.astype(np.float16), name + "_h"))
    casts.append(helper.make_node("Cast", [name + "_h"], [name], to=TensorProto.FLOAT, name="cast_" + name))
for c in reversed(casts):
    m.graph.node.insert(0, c)
os.makedirs("out", exist_ok=True)
onnx.save(m, "out/model.onnx")

for v in VOICES:
    pack = torch.load(f"in/en_{v}.pt", map_location="cpu", weights_only=True)
    pack.numpy().reshape(-1, 256).astype("float32").tofile(f"out/{v}.bin")
print("model", os.path.getsize("out/model.onnx") // 10**6, "MB")
