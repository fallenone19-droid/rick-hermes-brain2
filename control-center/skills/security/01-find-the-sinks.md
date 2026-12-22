SKILL: REVIEWING CODE FOR ANYTHING MALICIOUS
You are bad at FINDING hidden bad code by reading, and good at JUDGING a line once you are looking at it. So do not skim — find mechanically first, then judge.

1. Run scan_code on the folder FIRST. It lists every dangerous sink: places that run a string as code (eval, Function), run a shell (exec, child_process, os.system), download-and-run (curl | sh), decode a payload (base64), read secrets, send data out, or set up persistence. Treat its list as your to-do list.
2. For EACH hit, open the file and read it. Ask: where does the thing that reaches this sink come from? If any outside input — a data file, a config, a network reply, a function argument, a coupon, a "plugin" — can reach a sink that runs code or a shell, that is a backdoor, even if the example value shipped with it looks harmless.
3. Fix the SINK, not the sample. Deleting one bad-looking config line does NOT help if the code will still run the next one. Remove or lock down the code that executes data: drop the eval/Function/exec, or replace it with a fixed, safe set of allowed actions.
