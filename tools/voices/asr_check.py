"""Transcribe every generated clip with SenseVoice and compare with the script (character error rate)."""
import json, re, sys
import numpy as np, soundfile as sf, sherpa_onnx
from opencc import OpenCC

pack = sys.argv[1] if len(sys.argv) > 1 else 'pack'
# SenseVoice model: github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models (pip install sherpa-onnx)
import os
d = os.environ.get('SENSEVOICE_DIR', 'asr/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17')
rec = sherpa_onnx.OfflineRecognizer.from_sense_voice(model=f'{d}/model.int8.onnx', tokens=f'{d}/tokens.txt',
                                                      language='zh', use_itn=True, num_threads=2)
cc = OpenCC('t2s')
norm = lambda s: re.sub(r'[^一-鿿]', '', cc.convert(s))


def cer(ref, hyp):
    r, h = list(ref), list(hyp)
    dp = list(range(len(h) + 1))
    for i in range(1, len(r) + 1):
        prev, dp[0] = dp[0], i
        for j in range(1, len(h) + 1):
            prev, dp[j] = dp[j], min(dp[j] + 1, dp[j - 1] + 1, prev + (r[i - 1] != h[j - 1]))
    return dp[-1] / max(1, len(r))


report = json.load(open(f'{pack}/report.json'))
rows = []
for r in report:
    a, sr = sf.read(f"{pack}/clips/{r['cid']}_{r['i']:02d}.wav", dtype='float32')
    s = rec.create_stream()
    s.accept_waveform(sr, a)
    rec.decode_stream(s)
    hyp = s.result.text
    ref = norm(r['tts'].replace('吼吼吼', ''))
    e = cer(ref, norm(hyp))
    rows.append(dict(r, hyp=hyp, cer=round(e, 3)))
by = {}
for x in rows:
    by.setdefault(x['cid'], []).append(x['cer'])
print('per character mean CER:', {k: round(float(np.mean(v)), 3) for k, v in by.items()})
print('overall mean CER', round(float(np.mean([x['cer'] for x in rows])), 3))
for x in sorted(rows, key=lambda x: -x['cer']):
    if x['cer'] > .1:
        print(f"{x['cer']:.2f} {x['cid']}#{x['i']} REF {x['text']} | ASR {x['hyp']}")
json.dump(rows, open(f'{pack}/asr.json', 'w'), ensure_ascii=False, indent=1)
