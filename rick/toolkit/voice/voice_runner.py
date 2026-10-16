"""rick-voice engines. stdin {"engine", "text", "out", "voice"} -> stdout {"path", "seconds", "sampleRate"}.
kokoro: BLOCKED by dependency licenses (see toolkit.config.json), kept only so a license decision by Michael can switch it on.
parler: Apache-2.0 code and weights, CPU, installed 2026-10-16 (weights download on first real use, Michael OKs that).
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


def parler(req):
    import torch
    from parler_tts import ParlerTTSForConditionalGeneration
    from transformers import AutoTokenizer

    model_id = req.get("model", "parler-tts/parler-tts-mini-v1")
    model = ParlerTTSForConditionalGeneration.from_pretrained(model_id)
    tok = AutoTokenizer.from_pretrained(model_id)
    # The same named-speaker description and the same seed give the same voice every time.
    torch.manual_seed(int(req.get("seed", 42)))
    desc = tok(req["description"], return_tensors="pt")
    prompt = tok(req["text"], return_tensors="pt")
    audio = model.generate(input_ids=desc.input_ids, attention_mask=desc.attention_mask, prompt_input_ids=prompt.input_ids, prompt_attention_mask=prompt.attention_mask)
    return audio.cpu().numpy().squeeze(), model.config.sampling_rate


def chatterbox(req):
    from chatterbox.tts import ChatterboxTTS

    model = ChatterboxTTS.from_pretrained(device="cuda")
    wav = model.generate(req["text"])
    return wav.squeeze(0).cpu().numpy(), model.sr


def main():
    req = json.load(sys.stdin)
    audio, rate = {"kokoro": kokoro, "parler": parler, "chatterbox": chatterbox}[req["engine"]](req)
    sf.write(req["out"], audio, rate)
    json.dump({"path": req["out"], "seconds": round(len(audio) / rate, 2), "sampleRate": rate}, sys.stdout)


if __name__ == "__main__":
    main()
