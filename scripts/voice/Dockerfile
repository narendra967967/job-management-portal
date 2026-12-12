FROM python:3.12-slim
RUN apt-get update -qq && apt-get install -y -qq espeak-ng libsndfile1
RUN pip install -q torch --index-url https://download.pytorch.org/whl/cpu
RUN pip install -q "kokoro==0.9.4" "misaki[en]==0.9.4" onnx onnxscript onnxruntime
