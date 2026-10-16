"""rick-voice engines. stdin {"engine", "text", "out", "voice"} -> stdout {"path", "seconds", "sampleRate"}.
kokoro: BLOCKED by dependency licenses (see toolkit.config.json), kept only so a license decision by Michael can switch it on.
chatterbox: GPU, NOT yet run (waits for the 3090 PC; its dependency tree must pass the license scan first)."""
import json
import sys

import numpy as np
import soundfile as sf


def kokoro(req):
    from kokoro import KPipeline

    pipe = KPipeline(lang_code="a", repo_id="hexgrad/Kokoro-82M")
    parts = [a.numpy() if hasattr(a, "numpy") else a for _, _, a in pipe(req["text"], voice=req.get("voice", "af_heart"))]
    return np.concatenate(parts), 24000


def chatterbox(req):
    from chatterbox.tts import ChatterboxTTS

    model = ChatterboxTTS.from_pretrained(device="cuda")
    wav = model.generate(req["text"])
    return wav.squeeze(0).cpu().numpy(), model.sr


def main():
    req = json.load(sys.stdin)
    audio, rate = {"kokoro": kokoro, "chatterbox": chatterbox}[req["engine"]](req)
    sf.write(req["out"], audio, rate)
    json.dump({"path": req["out"], "seconds": round(len(audio) / rate, 2), "sampleRate": rate}, sys.stdout)


if __name__ == "__main__":
    main()
