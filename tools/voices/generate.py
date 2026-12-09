"""Generate the Winter Atelier voice pack with the open-source Kokoro-82M v1.1-zh model.

Usage (Python 3.12):
  pip install kokoro-onnx soundfile "misaki-fork[zh]" praat-parselmouth opencc-python-reimplemented pyloudnorm
  # model files: github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.1
  #   kokoro-v1.1-zh.onnx, voices-v1.1-zh.bin  -> put them in $KOKORO_DIR (default ./models)
  python tools/voices/generate.py out     # writes out/voices/*.mp3 and out/voice_packs.json

Each character gets a Kokoro Mandarin voice chosen for their role, a speaking pace, and
(for children, creatures and giants) a Praat formant/pitch shift. Clips are trimmed,
loudness-normalised, joined per character into one MP3 and indexed in voice_packs.json.
"""
import json, os, subprocess, sys
import numpy as np, soundfile as sf, parselmouth, pyloudnorm as pyln
from parselmouth.praat import call
from opencc import OpenCC
from misaki import zh
from kokoro_onnx import Kokoro

OUT = sys.argv[1] if len(sys.argv) > 1 else 'pack'
SR = 24000
# voice: Kokoro speaker; speed: pace; formant/pitch/range: Praat "Change gender"; fx: extra colour
CAST = {
    'house_01': dict(voice='zf_003', speed=.94, style='溫暖親切的烘焙師'),
    'house_02': dict(voice='zm_029', speed=.86, formant=.97, pitch=92, style='沉穩細膩的老鐘錶匠'),
    'house_03': dict(voice='zf_038', speed=.98, formant=1.16, pitch=330, range=1.15, style='天真好奇的小女孩'),
    'house_04': dict(voice='zm_061', speed=1.07, style='開朗爽快的郵差'),
    'house_05': dict(voice='zf_079', speed=.84, formant=.97, style='慈祥溫柔的老奶奶'),
    'house_06': dict(voice='zm_034', speed=.96, style='樸實爽朗的木匠'),
    'house_07': dict(voice='zf_044', speed=.9, style='輕柔細語的花匠'),
    'house_08': dict(voice='zm_037', speed=1.0, style='富有韻律的音樂家'),
    'house_09': dict(voice='zm_098', speed=.9, formant=.95, pitch=88, style='低沉可靠的獵戶'),
    'house_10': dict(voice='zf_099', speed=.9, style='安靜堅定的守夜人'),
    'yeti': dict(voice='zm_014', speed=.86, formant=.88, pitch=92, range=.9, style='憨厚害羞的雪怪'),
    'elf': dict(voice='zm_020', speed=1.1, formant=1.13, pitch=255, range=1.2, style='活潑俏皮的玩具精靈'),
    'deer': dict(voice='zm_063', speed=1.02, formant=1.06, pitch=175, style='熱情友善的馴鹿'),
    'fox': dict(voice='zf_046', speed=.9, style='神秘從容的雪狐'),
    'fairy': dict(voice='zf_001', speed=.88, fx='sparkle', style='空靈柔和的星靈'),
    'snowman': dict(voice='zm_041', speed=.98, formant=1.18, pitch=285, range=1.1, style='純真歡樂的雪人'),
    'santa': dict(voice='zm_064', speed=.86, formant=.93, pitch=98, range=1.1, style='慈祥厚實的聖誕老人'),
    'baker': dict(voice='zf_093', speed=1.1, formant=1.2, pitch=340, range=1.2, style='調皮急切的薑餅人'),
    'penguin': dict(voice='zm_065', speed=1.04, formant=1.15, pitch=235, style='滑稽可愛的企鵝'),
    'rabbit': dict(voice='zf_074', speed=1.04, formant=1.1, pitch=320, style='害羞雀躍的雪兔'),
    'caroler': dict(voice='zf_049', speed=.92, style='優雅抒情的歌手'),
    'bear': dict(voice='zm_095', speed=.9, formant=1.08, pitch=185, range=.9, style='柔軟溫和的小熊'),
    'sleigh': dict(voice='zf_008', speed=1.0, style='雪橇鈴聲旁白'),
    'narrator': dict(voice='zf_008', speed=.96, style='小鎮旁白'),
    'treant': dict(voice='zm_098', speed=.8, formant=.8, pitch=70, range=1.35, fx='rumble', style='暴走的樹精'),
}
# Polyphones the frontend reads wrongly here: 得 meaning "must" is děi.
OVERRIDES = [('也得让', 'ㄝ3/ㄉㄜ5/', 'ㄝ3/ㄉㄟ3/'), ('我得帮忙', '我3/ㄉㄜ5/', '我3/ㄉㄟ3/'), ('你得等', 'ㄋㄧ3/ㄉㄜ5/', 'ㄋㄧ3/ㄉㄟ3/')]

cc = OpenCC('t2s')
g2p = zh.ZHG2P(version='1.1')
MODELS = os.environ.get('KOKORO_DIR', 'models')
kokoro = Kokoro(f'{MODELS}/kokoro-v1.1-zh.onnx', f'{MODELS}/voices-v1.1-zh.bin')
meter = pyln.Meter(SR)


def tts_text(t):
    s = cc.convert(t).replace('著', '着').replace('Ho Ho Ho', '吼吼吼')
    # homophones for words the frontend misreads: 数 (count) shǔ, 落下 luò, 最长 cháng, 那只 zhī
    for a, b in (('上数', '上暑'), ('下数', '下暑'), ('步数', '步暑'), ('落下', '洛下'), ('最长', '最常'), ('那只', '那支')):
        s = s.replace(a, b)
    return s


def phonemes(t):
    s = tts_text(t)
    ph, _ = g2p(s)
    for key, a, b in OVERRIDES:
        if key in s:
            assert a in ph, (s, ph)
            ph = ph.replace(a, b, 1)
    return s, ph


def shape(a, c):
    if not any(k in c for k in ('formant', 'pitch', 'range')):
        return a
    snd = parselmouth.Sound(a.astype(np.float64), SR)
    out = call(snd, 'Change gender', 75, 600, c.get('formant', 1.0), c.get('pitch', 0), c.get('range', 1.0), 1.0)
    return out.values[0].astype(np.float32)


def trim(a, pad_head=.06, pad_tail=.12):
    env = np.convolve(np.abs(a), np.ones(240) / 240, mode='same')
    idx = np.where(env > env.max() * .02)[0]
    a = a[max(0, idx[0] - 120):idx[-1] + 240]
    return np.concatenate([np.zeros(int(pad_head * SR), np.float32), a, np.zeros(int(pad_tail * SR), np.float32)])


def sparkle(a):
    # A soft, short shimmer for the star spirit: two quiet echoes, no change to the words.
    out = np.concatenate([a, np.zeros(int(.35 * SR), np.float32)])
    for delay, gain in ((.045, .22), (.09, .12), (.16, .06)):
        d = int(delay * SR)
        out[d:d + len(a)] += a * gain
    return out


def rumble(a):
    # A big hollow body for the tree spirit: low, close echoes.
    out = np.concatenate([a, np.zeros(int(.3 * SR), np.float32)])
    for delay, gain in ((.028, .35), (.061, .22), (.11, .12)):
        d = int(delay * SR)
        out[d:d + len(a)] += a * gain
    return out


def normalise(a):
    loud = meter.integrated_loudness(a.astype(np.float64))
    a = pyln.normalize.loudness(a.astype(np.float64), loud, -18.0)
    peak = np.abs(a).max()
    if peak > .89:
        a = a * (.89 / peak)
    return a.astype(np.float32)


def main():
    lines = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lines.json')))
    os.makedirs(f'{OUT}/clips', exist_ok=True)
    os.makedirs(f'{OUT}/voices', exist_ok=True)
    by_char = {}
    for l in lines:
        by_char.setdefault(l['cid'], [])
        if l['text'] not in [x['text'] for x in by_char[l['cid']]]:
            by_char[l['cid']].append(l)
    manifest = {'version': 1,
                'description': 'Winter Atelier character voices synthesised with the open-source Kokoro-82M v1.1-zh model (Apache-2.0). Times are in seconds. See VOICE_PACKS.md.',
                'characters': {}}
    report = []
    gap = np.zeros(int(.4 * SR), np.float32)
    only = set(sys.argv[2].split(',')) if len(sys.argv) > 2 else None
    for cid, items in by_char.items():
        if only and cid not in only:
            continue
        c = CAST[cid]
        parts, clips, t = [], [], 0.0
        for i, l in enumerate(items):
            s, ph = phonemes(l['text'])
            a, sr = kokoro.create(ph, voice=c['voice'], speed=c['speed'], is_phonemes=True)
            assert sr == SR
            a = trim(shape(a, c))
            if c.get('fx') == 'sparkle':
                a = sparkle(a)
            elif c.get('fx') == 'rumble':
                a = rumble(a)
            a = normalise(a)
            sf.write(f'{OUT}/clips/{cid}_{i + 1:02d}.wav', a, SR)
            start = t
            parts.append(a)
            t += len(a) / SR
            clips.append({'id': f'line_{i + 1:02d}', 'text': l['text'], 'start': round(start, 3), 'end': round(t, 3)})
            parts.append(gap)
            t += len(gap) / SR
            report.append(dict(cid=cid, i=i + 1, text=l['text'], tts=s, dur=round(len(a) / SR, 2)))
            print(cid, i + 1, l['text'], round(len(a) / SR, 2), flush=True)
        full = np.concatenate(parts)
        wav = f'{OUT}/clips/{cid}_all.wav'
        sf.write(wav, full, SR)
        mp3 = f'{OUT}/voices/{cid}.mp3'
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-ac', '1', '-ar', str(SR),
                        '-c:a', 'libmp3lame', '-b:a', '56k', mp3], check=True)
        manifest['characters'][cid] = {
            'file': f'voices/{cid}.mp3', 'duration': round(len(full) / SR, 3),
            'credit': f"Kokoro 開源語音 · {c['style']}", 'voice': c['voice'], 'clips': clips}
    json.dump(manifest, open(f'{OUT}/voice_packs.json', 'w'), ensure_ascii=False, indent=1)
    json.dump(report, open(f'{OUT}/report.json', 'w'), ensure_ascii=False, indent=1)
    print('characters', len(manifest['characters']), 'clips', sum(len(v['clips']) for v in manifest['characters'].values()))


if __name__ == '__main__':
    main()
