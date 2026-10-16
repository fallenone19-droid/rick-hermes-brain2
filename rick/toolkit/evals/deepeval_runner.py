"""Rick DeepEval engine (backup for promptfoo). Reads {"cases": [...], "rubrics": {...}} on stdin,
prints one JSON result on stdout. Deterministic pattern metric: no LLM, no network, no account."""
import json
import os
import re
import sys

os.environ.setdefault("DEEPEVAL_TELEMETRY_OPT_OUT", "YES")

from deepeval.metrics import BaseMetric  # noqa: E402
from deepeval.test_case import LLMTestCase  # noqa: E402


class RickRubricMetric(BaseMetric):
    def __init__(self, checks):
        self.checks = checks
        self.threshold = 1.0
        self.async_mode = False
        self.failed = []

    def measure(self, test_case, *args, **kwargs):
        text = test_case.actual_output or ""
        self.failed = []
        for c in self.checks:
            flags = sum({"i": re.I, "m": re.M}[f] for f in c.get("flags", ""))
            hit = re.search(c["regex"], text, flags) is not None
            if hit != c["mustMatch"]:
                self.failed.append(c["id"])
        self.score = (len(self.checks) - len(self.failed)) / len(self.checks)
        self.success = not self.failed
        self.reason = "ok" if self.success else "failed: " + ",".join(self.failed)
        return self.score

    async def a_measure(self, test_case, *args, **kwargs):
        return self.measure(test_case)

    def is_successful(self):
        return self.success

    @property
    def __name__(self):
        return "RickRubric"


def main():
    req = json.load(sys.stdin)
    out = []
    for case in req["cases"]:
        metric = RickRubricMetric(req["rubrics"][case["area"]])
        metric.measure(LLMTestCase(input=case["id"], actual_output=case["candidate"]))
        out.append({"id": case["id"], "area": case["area"], "score": metric.score,
                    "passed": metric.is_successful(), "failed": metric.failed})
    json.dump({"engine": "deepeval", "results": out}, sys.stdout)


if __name__ == "__main__":
    main()
