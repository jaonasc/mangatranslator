"""Compare CPU configurations on a fixed LaMa input without touching user pages."""
import json, os, time
import numpy as np
import onnxruntime as ort

def main():
    rng = np.random.default_rng(42)
    image = rng.random((1,3,512,512), dtype=np.float32)
    mask = np.zeros((1,1,512,512), dtype=np.float32)
    mask[:,:,220:280,200:300] = 1
    reference = None
    rows = []
    for threads in (0,2,4,6):
        options = ort.SessionOptions()
        if threads: options.intra_op_num_threads = threads
        session = ort.InferenceSession('models/lama/lama_fp32.onnx',sess_options=options,providers=['CPUExecutionProvider'])
        durations = []
        for _ in range(2):
            start = time.perf_counter()
            output = session.run(['output'],{'image':image,'mask':mask})[0]
            durations.append(time.perf_counter()-start)
        pixels = output.clip(0,255).astype(np.uint8)
        if reference is None: reference = pixels.copy()
        rows.append({'threads':threads,'seconds':sum(durations)/len(durations),'equivalent':bool(np.array_equal(reference,pixels)), 'maxPixelDifference':int(np.abs(reference.astype(int)-pixels.astype(int)).max())})
        del session
    eligible = [r for r in rows if r['equivalent']]
    print(json.dumps({'rows':rows,'recommended':min(eligible,key=lambda r:r['seconds'])['threads']}),flush=True)

if __name__ == '__main__': main()
