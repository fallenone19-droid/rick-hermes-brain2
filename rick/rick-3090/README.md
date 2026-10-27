# rick-3090 status reader

`rick_status.py` runs on rick-3090 and prints one JSON object: what the card is doing (factory, training, evaluating, a server test, a local job, idle), examples made today, GPU temperature, power and memory, and the last adapter with its scores on both tests.
It reads files and `nvidia-smi` and writes nothing.

The Command Center runs it as `ssh rick-3090 /srv/rick-ai/status/rick_status.py --once` (read-only, 3 second connect limit, answer kept for 20 seconds) for the "Right Now" panel and the phone app. Install: copy the file to `/srv/rick-ai/status/` on rick-3090 and `chmod +x` it.
