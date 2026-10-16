"""rick-hear engine: whisper.cpp through pywhispercpp (MIT), CPU only.
stdin {"path", "model", "language"} -> stdout {"text", "language", "seconds"}. Input must be a WAV (any rate, mono or stereo, 16-bit PCM)."""
import json
import os
import sys
import wave

import numpy as np
from pywhispercpp.model import Model

MODELS = os.path.join(os.path.expanduser("~"), ".rick-toolkit", "models", "whisper")


def load_wav_16k(path):
    with wave.open(path, "rb") as w:
        if w.getsampwidth() != 2:
            raise ValueError("rick-hear needs 16-bit PCM WAV")
        rate, ch = w.getframerate(), w.getnchannels()
        raw = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
    if ch > 1:
        raw = raw.reshape(-1, ch).mean(axis=1)
    if rate != 16000:
        n = int(round(len(raw) * 16000 / rate))
        raw = np.interp(np.linspace(0, len(raw) - 1, n), np.arange(len(raw)), raw).astype(np.float32)
    return raw


def main():
    req = json.load(sys.stdin)
    audio = load_wav_16k(req["path"])
    os.makedirs(MODELS, exist_ok=True)
    model = Model(req.get("model", "tiny.en"), models_dir=MODELS, print_progress=False, print_realtime=False)
    segments = model.transcribe(audio, language=req.get("language", "en"))
    text = " ".join(s.text.strip() for s in segments).strip()
    json.dump({"text": text, "language": req.get("language", "en"), "seconds": round(len(audio) / 16000, 2)}, sys.stdout)


if __name__ == "__main__":
    main()
