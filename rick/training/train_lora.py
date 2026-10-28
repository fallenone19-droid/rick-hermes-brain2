#!/usr/bin/env python3
"""LoRA / QLoRA fine-tune of a permissively licensed base model on Rick's scrubbed data (build_data.py output).

  python train_lora.py --dry-run --data <dir> --out <dir>            # proves the whole pipeline on CPU with a tiny random model (no download, no GPU, no cost)
  python train_lora.py --base Qwen/Qwen2.5-Coder-7B-Instruct --qlora --data <dir> --out <dir>      # the real run, on the 3090s
  python train_lora.py --base <id> --check-license-only              # prints LICENSE_OK or LICENSE_REFUSED and stops

Rules built in (Michael, 2026-10-15 license rule): a real run refuses any base model that is not listed in BASE-MODELS.json with an MIT / Apache-2.0 / BSD / ISC license.
It reads sft.jsonl (and, with --dpo-weight > 0, prefs.jsonl), trains a LoRA adapter (4-bit QLoRA when --qlora and a CUDA GPU exist), saves the adapter and run.json.
The adapter is only a CANDIDATE: it is kept only if it beats the fixed test set (scripts/rick-eval-set.mts compare); nothing here decides that.
"""
from __future__ import annotations

import argparse
import json
import os
import random
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import provenance  # noqa: E402

ALLOWED = {"mit", "apache-2.0", "bsd-2-clause", "bsd-3-clause", "isc"}


def check_base_model(model_id: str, path: str = os.path.join(HERE, "BASE-MODELS.json")) -> tuple[bool, str]:
    """The license gate: listed in BASE-MODELS.json with an allowed license, or refused. Unknown means refused."""
    try:
        with open(path, encoding="utf-8") as fh:
            rows = json.load(fh).get("models", [])
    except Exception as exc:  # fail closed
        return False, f"cannot read BASE-MODELS.json: {exc}"
    row = next((r for r in rows if r.get("id") == model_id), None)
    if not row:
        return False, f"{model_id} is not in BASE-MODELS.json (unknown license means not allowed)"
    lic = str(row.get("license", "")).strip().lower()
    if lic not in ALLOWED:
        return False, f"{model_id} has license {row.get('license')!r}, which is not MIT / Apache-2.0 / BSD / ISC"
    return True, f"{model_id} license {row.get('license')} (checked {row.get('revision', '?')})"


def read_jsonl(path: str) -> list[dict]:
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf-8") as fh:
        return [json.loads(line) for line in fh if line.strip()]


class CharTokenizer:
    """The dry-run tokenizer: one id per character. Built from nothing, so no download is needed."""

    PAD, BOS, EOS, UNK = 0, 1, 2, 3

    def __init__(self) -> None:
        self.chars = [chr(c) for c in range(32, 127)] + ["\n"]
        self.index = {c: i + 4 for i, c in enumerate(self.chars)}
        self.vocab_size = len(self.chars) + 4
        self.eos_token_id = self.EOS
        self.pad_token_id = self.PAD

    def ids(self, text: str) -> list[int]:
        return [self.index.get(c, self.UNK) for c in text]

    def decode(self, ids: list[int]) -> str:
        inv = {v: k for k, v in self.index.items()}
        return "".join(inv.get(i, "") for i in ids)

    def save(self, path: str) -> None:
        with open(os.path.join(path, "char_tokenizer.json"), "w", encoding="utf-8") as fh:
            json.dump({"chars": self.chars}, fh)

    def prompt_ids(self, messages: list[dict]) -> list[int]:
        text = "".join(f"{m['role'].capitalize()}: {m['content']}\n" for m in messages) + "Assistant: "
        return [self.BOS] + self.ids(text)

    def completion_ids(self, text: str) -> list[int]:
        return self.ids(text) + [self.EOS]


class HFTokenizer:
    def __init__(self, tok) -> None:
        self.tok = tok
        if tok.pad_token_id is None:
            tok.pad_token = tok.eos_token
        self.eos_token_id = tok.eos_token_id
        self.pad_token_id = tok.pad_token_id

    def prompt_ids(self, messages: list[dict]) -> list[int]:
        return list(self.tok.apply_chat_template(messages, add_generation_prompt=True, tokenize=True))

    def completion_ids(self, text: str) -> list[int]:
        return list(self.tok(text, add_special_tokens=False)["input_ids"]) + [self.eos_token_id]


def encode(tok, messages: list[dict], max_len: int) -> tuple[list[int], list[int]]:
    """input ids and labels: only the assistant's answer is learned (-100 on the prompt)."""
    prompt = tok.prompt_ids(messages[:-1])
    answer = tok.completion_ids(messages[-1]["content"])
    ids = (prompt + answer)[:max_len]
    labels = ([-100] * len(prompt) + answer)[:max_len]
    return ids, labels


def render(m: dict) -> dict:
    """One message as plain role + text. An assistant turn that called tools shows its calls as JSON after its words; a tool result is shown to the model as a user turn (v1 teaches a plain JSON tool-call form)."""
    text = m.get("content") or ""
    if m.get("tool_calls"):
        text = (text + "\n" if text else "") + json.dumps({"tool_calls": m["tool_calls"]})
    if m.get("role") == "tool":
        return {"role": "user", "content": "Tool result: " + text}
    return {"role": m["role"], "content": text}


def encode_example(tok, messages: list[dict], max_len: int) -> list[tuple[list[int], list[int]]]:
    """One training row per ASSISTANT turn: everything before it is context (masked), only that turn is learned. A chat with one final answer gives the same single row as encode()."""
    rows = []
    for j, m in enumerate(messages):
        if m.get("role") != "assistant":
            continue
        prompt = tok.prompt_ids([render(x) for x in messages[:j]])
        answer = tok.completion_ids(render(m)["content"])
        rows.append(((prompt + answer)[:max_len], ([-100] * len(prompt) + answer)[:max_len]))
    return rows


def pad_batch(rows: list[tuple[list[int], list[int]]], pad_id: int):
    import torch

    n = max(len(r[0]) for r in rows)
    ids = torch.full((len(rows), n), pad_id, dtype=torch.long)
    lab = torch.full((len(rows), n), -100, dtype=torch.long)
    att = torch.zeros((len(rows), n), dtype=torch.long)
    for i, (a, b) in enumerate(rows):
        ids[i, : len(a)] = torch.tensor(a)
        lab[i, : len(b)] = torch.tensor(b)
        att[i, : len(a)] = 1
    return ids, lab, att


def seq_logprob(model, ids, labels, att):
    import torch

    logits = model(input_ids=ids, attention_mask=att).logits[:, :-1, :]
    target = labels[:, 1:]
    mask = target != -100
    lp = torch.log_softmax(logits.float(), dim=-1).gather(-1, target.clamp(min=0).unsqueeze(-1)).squeeze(-1)
    return (lp * mask).sum(-1)


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="")
    ap.add_argument("--dry-run", action="store_true", help="tiny random model on CPU: proves the pipeline, never a real model")
    ap.add_argument("--check-license-only", action="store_true")
    ap.add_argument("--data", default="")
    ap.add_argument("--out", default="")
    ap.add_argument("--qlora", action="store_true")
    ap.add_argument("--epochs", type=int, default=1)
    ap.add_argument("--steps", type=int, default=0, help="stop after this many optimizer steps (0 = all epochs)")
    ap.add_argument("--lr", type=float, default=2e-4)
    ap.add_argument("--batch", type=int, default=2)
    ap.add_argument("--max-len", type=int, default=1024)
    ap.add_argument("--lora-r", type=int, default=16)
    ap.add_argument("--lora-alpha", type=int, default=32)
    ap.add_argument("--critique-fix", action="store_true", help="also learn from critique_fix.jsonl: the real fail-then-pass data (a failed try's critique -> the plan that passed)")
    ap.add_argument("--dpo-weight", type=float, default=0.0, help="0 = SFT only; >0 adds a preference loss from prefs.jsonl (CONTRAST pairs: a good plan against a poor plan of the same job type, a different task)")
    ap.add_argument("--dpo-beta", type=float, default=0.1)
    ap.add_argument("--seed", type=int, default=7)
    a = ap.parse_args(argv)

    if a.check_license_only or not a.dry_run:
        ok, why = check_base_model(a.base)
        print(("LICENSE_OK " if ok else "LICENSE_REFUSED ") + why)
        if not ok:
            return 3
        if a.critique_fix or a.dpo_weight > 0:   # the stamp covers sft.jsonl only: prefs.jsonl and critique_fix.jsonl are never gated, so a real run may not read them
            print("TRAIN_REFUSED --critique-fix and --dpo-weight read files the provenance gate does not check; dry runs only")
            return 3
        if a.check_license_only:
            return 0
    if not a.data or not a.out:
        print("TRAIN_FAIL --data and --out are required")
        return 2

    if not a.dry_run:
        ok, why = provenance.verify_stamp(a.data)   # a real run reads only data the provenance gate stamped; build_data.py output is dry-run only
        print(("PROVENANCE_OK " if ok else "TRAIN_REFUSED ") + why)
        if not ok:
            return 3

    import torch
    from peft import LoraConfig, PeftModel, get_peft_model

    random.seed(a.seed)
    torch.manual_seed(a.seed)
    sft = read_jsonl(os.path.join(a.data, "sft.jsonl"))
    prefs = read_jsonl(os.path.join(a.data, "prefs.jsonl")) if a.dpo_weight > 0 else []
    critique_fix = read_jsonl(os.path.join(a.data, "critique_fix.jsonl")) if a.critique_fix else []
    if not sft:
        print("TRAIN_FAIL no sft.jsonl examples: nothing to learn from")
        return 2
    sft = sft + critique_fix
    os.makedirs(a.out, exist_ok=True)

    if a.dry_run:
        from transformers import GPT2Config, GPT2LMHeadModel

        tok = CharTokenizer()
        cfg = GPT2Config(vocab_size=tok.vocab_size, n_positions=a.max_len, n_embd=64, n_layer=2, n_head=2, bos_token_id=1, eos_token_id=2, pad_token_id=0)
        base = GPT2LMHeadModel(cfg)
        base.save_pretrained(os.path.join(a.out, "base"))
        lora = LoraConfig(r=8, lora_alpha=16, target_modules=["c_attn", "c_proj"], fan_in_fan_out=True, lora_dropout=0.0, task_type="CAUSAL_LM")
        base_id = "tiny-random-gpt2"
    else:
        from transformers import AutoModelForCausalLM, AutoTokenizer

        tok = HFTokenizer(AutoTokenizer.from_pretrained(a.base))
        kwargs: dict = {}
        use_4bit = a.qlora and torch.cuda.is_available()
        if a.qlora and not torch.cuda.is_available():
            print("TRAIN_NOTE --qlora needs a CUDA GPU; running plain LoRA instead")
        if use_4bit:
            from transformers import BitsAndBytesConfig

            kwargs["quantization_config"] = BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type="nf4", bnb_4bit_compute_dtype=torch.bfloat16, bnb_4bit_use_double_quant=True)
        kwargs["dtype"] = torch.bfloat16 if torch.cuda.is_available() else torch.float32
        if torch.cuda.is_available():
            kwargs["device_map"] = "auto"
        base = AutoModelForCausalLM.from_pretrained(a.base, **kwargs)
        if use_4bit:
            from peft import prepare_model_for_kbit_training

            base = prepare_model_for_kbit_training(base)
        lora = LoraConfig(r=a.lora_r, lora_alpha=a.lora_alpha, target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"], lora_dropout=0.05, task_type="CAUSAL_LM")
        base_id = a.base

    model = get_peft_model(base, lora)
    model.train()
    params = [p for p in model.parameters() if p.requires_grad]
    opt = torch.optim.AdamW(params, lr=a.lr)
    device = next(model.parameters()).device
    encoded_all = [e for r in sft for e in encode_example(tok, r["messages"], a.max_len)]
    # an example whose prompt alone fills the window has no answer tokens left to learn from (its loss would be NaN): it is skipped and counted
    encoded = [e for e in encoded_all if any(x != -100 for x in e[1])]
    too_long = len(encoded_all) - len(encoded)
    if not encoded:
        print(f"TRAIN_FAIL every example is longer than --max-len {a.max_len} before its answer starts: nothing to learn from")
        return 2
    pref_enc = []
    for p in prefs:
        c = encode(tok, [{"role": "user", "content": p["prompt"]}, {"role": "assistant", "content": p["chosen"]}], a.max_len)
        r = encode(tok, [{"role": "user", "content": p["prompt"]}, {"role": "assistant", "content": p["rejected"]}], a.max_len)
        pref_enc.append((c, r))

    losses: list[float] = []
    step = 0
    done = False
    t0 = time.time()
    for epoch in range(a.epochs):
        order = list(range(len(encoded)))
        random.shuffle(order)
        for i in range(0, len(order), a.batch):
            ids, lab, att = pad_batch([encoded[j] for j in order[i : i + a.batch]], tok.pad_token_id)
            out = model(input_ids=ids.to(device), attention_mask=att.to(device), labels=lab.to(device))
            loss = out.loss
            if a.dpo_weight > 0 and pref_enc:
                c, r = pref_enc[step % len(pref_enc)]
                ci, cl, ca = pad_batch([c], tok.pad_token_id)
                ri, rl, ra = pad_batch([r], tok.pad_token_id)
                ci, cl, ca, ri, rl, ra = (x.to(device) for x in (ci, cl, ca, ri, rl, ra))
                pc, pr = seq_logprob(model, ci, cl, ca), seq_logprob(model, ri, rl, ra)
                with torch.no_grad(), model.disable_adapter():
                    rc, rr = seq_logprob(model, ci, cl, ca), seq_logprob(model, ri, rl, ra)
                dpo = -torch.nn.functional.logsigmoid(a.dpo_beta * ((pc - rc) - (pr - rr))).mean()
                loss = loss + a.dpo_weight * dpo
            if not torch.isfinite(loss):
                print(f"TRAIN_FAIL the loss became {float(loss)} at step {step + 1}: lower --lr or check the data")
                return 1
            loss.backward()
            torch.nn.utils.clip_grad_norm_(params, 1.0)
            opt.step()
            opt.zero_grad()
            losses.append(float(loss.detach()))
            step += 1
            if a.steps and step >= a.steps:
                done = True
                break
        if done:
            break

    adapter_dir = os.path.join(a.out, "adapter")
    model.save_pretrained(adapter_dir)
    if a.dry_run:
        tok.save(a.out)
    q = max(1, len(losses) // 4)
    first, last = sum(losses[:q]) / q, sum(losses[-q:]) / q
    run = {"base": base_id, "dry_run": bool(a.dry_run), "examples": len(encoded), "preference_pairs": len(pref_enc), "dpo_weight": a.dpo_weight, "critique_fix_examples": len(critique_fix), "skipped_too_long": too_long, "steps": step, "seconds": round(time.time() - t0, 1), "loss_first_quarter": round(first, 4), "loss_last_quarter": round(last, 4), "loss_dropped": last < first, "adapter": adapter_dir, "qlora": bool(a.qlora and torch.cuda.is_available()), "note": "a CANDIDATE: keep it only if it beats the fixed test set"}
    with open(os.path.join(a.out, "run.json"), "w", encoding="utf-8") as fh:
        json.dump(run, fh, indent=1)
    print(f"TRAIN_STEPS={step} LOSS_FIRST={first:.4f} LOSS_LAST={last:.4f} LOSS_DROPPED={'YES' if last < first else 'NO'}")

    if a.dry_run:
        # the adapter must load again into a fresh copy of the base model and change its output
        from transformers import GPT2LMHeadModel

        fresh = GPT2LMHeadModel.from_pretrained(os.path.join(a.out, "base")).eval()
        probe = torch.tensor([tok.prompt_ids([{"role": "user", "content": "Task: probe"}])])
        with torch.no_grad():
            before = fresh(input_ids=probe).logits
            loaded = PeftModel.from_pretrained(fresh, adapter_dir).eval()
            after = loaded(input_ids=probe).logits
        changed = float((before - after).abs().max())
        print(f"ADAPTER_RELOAD_OK={'YES' if changed > 1e-6 else 'NO'} (max logit change {changed:.6f})")
        if changed <= 1e-6:
            return 1
    return 0 if run["loss_dropped"] else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
