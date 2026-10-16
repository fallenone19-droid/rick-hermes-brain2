"""rick-memory engine: embedded Chroma (Apache-2.0), persistent on disk, no server, no Docker, no telemetry.
stdin {"op": "store"|"search"|"count"|"delete", "dir", "collection", ...} -> stdout one JSON line.
Embeddings: offline feature hashing (word unigrams + bigrams, 256 dims). Lexical similarity, deterministic, no model download.
A semantic embedder (Ollama nomic-embed-text, ONNX MiniLM) can replace `embed` later without changing the interface."""
import hashlib
import json
import os
import re
import sys

os.environ["ANONYMIZED_TELEMETRY"] = "False"

import chromadb  # noqa: E402
import numpy as np  # noqa: E402

DIMS = 256


def embed(text):
    words = re.findall(r"[a-z0-9]+", text.lower())
    grams = words + [a + " " + b for a, b in zip(words, words[1:])]
    v = np.zeros(DIMS, dtype=np.float32)
    for g in grams:
        h = int.from_bytes(hashlib.blake2b(g.encode(), digest_size=8).digest(), "big")
        v[h % DIMS] += 1.0 if (h >> 63) & 1 else -1.0
    n = np.linalg.norm(v)
    return (v / n if n else v).tolist()


def main():
    req = json.load(sys.stdin)
    client = chromadb.PersistentClient(path=req["dir"])
    col = client.get_or_create_collection(req["collection"], embedding_function=None, metadata={"hnsw:space": "cosine"})
    op = req["op"]
    if op == "store":
        items = req["items"]
        col.upsert(
            ids=[i["id"] for i in items],
            documents=[i["text"] for i in items],
            embeddings=[embed(i["text"]) for i in items],
            metadatas=[i.get("metadata") or {"source": "rick"} for i in items],
        )
        out = {"stored": len(items), "count": col.count()}
    elif op == "search":
        n = min(int(req.get("k", 5)), max(col.count(), 1))
        r = col.query(query_embeddings=[embed(req["query"])], n_results=n)
        out = {"hits": [{"id": i, "text": d, "distance": round(float(x), 4), "metadata": m}
                        for i, d, x, m in zip(r["ids"][0], r["documents"][0], r["distances"][0], r["metadatas"][0])]}
    elif op == "count":
        out = {"count": col.count()}
    elif op == "delete":
        col.delete(ids=req["ids"])
        out = {"count": col.count()}
    else:
        raise ValueError("unknown op " + op)
    print(json.dumps(out))


if __name__ == "__main__":
    main()
