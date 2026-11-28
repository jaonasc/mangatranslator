"""Explicit CPU tuning; the default retains ONNX Runtime's own settings."""
import os
import onnxruntime

def session_settings():
    result = {'providers': ['CPUExecutionProvider']}
    threads = int(os.environ.get('QUADRO_ORT_THREADS', '0'))
    if threads in (2,4,6):
        options = onnxruntime.SessionOptions()
        options.intra_op_num_threads = threads
        result['sess_options'] = options
    return result
