"""rick-image engine for the 3090 PC: FLUX.1 schnell through diffusers (Apache-2.0 model; the Hugging Face repo is gated: accept the terms once).
NOT RUN YET: written for the 3090 PC, where the install script runs the dependency license scan first.
stdin {"prompt", "out", "width", "height", "seed"} -> stdout one JSON line {path, width, height}."""
import json
import sys

import torch
from diffusers import FluxPipeline


def main():
    req = json.load(sys.stdin)
    pipe = FluxPipeline.from_pretrained("black-forest-labs/FLUX.1-schnell", torch_dtype=torch.bfloat16)
    pipe.enable_model_cpu_offload()  # fits a 24 GB card with room to spare
    gen = torch.Generator("cpu").manual_seed(int(req.get("seed", 0)))
    img = pipe(req["prompt"], guidance_scale=0.0, num_inference_steps=4, max_sequence_length=256,
               width=int(req.get("width", 1024)), height=int(req.get("height", 1024)), generator=gen).images[0]
    img.save(req["out"])
    json.dump({"path": req["out"], "width": img.width, "height": img.height}, sys.stdout)


if __name__ == "__main__":
    main()
