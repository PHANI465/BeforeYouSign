"""Starts a private run on Kaggle's computers, so the heavy work stays off the laptop.

    python training/kaggle.py <your Kaggle name> collect
    python training/kaggle.py <your Kaggle name> small
    python training/kaggle.py <your Kaggle name> bigger

Sign in first with: uvx kaggle auth login. The two training runs read what the collect run saved, so that one goes first.
"""

import json
import pathlib
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).parent
RUNS = {
    "collect": {"files": ["collect.py"], "command": "collect.py /tmp/files /kaggle/working/real.jsonl", "gpu": False},
    "small": {"files": ["simulate.py", "train.py", "samples.json"], "command": "train.py small", "gpu": True},
    "bigger": {"files": ["simulate.py", "train.py", "samples.json"], "command": "train.py bigger", "gpu": True},
}


def main(user, name, *extra):
    run = RUNS[name]
    files = {file: (HERE / file).read_text(encoding="utf-8") for file in run["files"]}
    script = f"""import pathlib, subprocess, sys
for name, text in {files!r}.items():
    pathlib.Path(name).write_text(text, encoding="utf-8")
sys.exit(subprocess.run([sys.executable, "-u", *{run["command"].split() + list(extra)!r}]).returncode)
"""
    settings = {
        "id": f"{user}/beforeyousign-{name}", "title": f"beforeyousign-{name}", "code_file": "run.py", "language": "python", "kernel_type": "script",
        "is_private": True, "enable_gpu": run["gpu"], "enable_internet": True, "dataset_sources": [], "competition_sources": [], "model_sources": [],
        "kernel_sources": [f"{user}/beforeyousign-collect"] if run["gpu"] else [],
    }
    with tempfile.TemporaryDirectory() as folder:
        pathlib.Path(folder, "run.py").write_text(script, encoding="utf-8")
        pathlib.Path(folder, "kernel-metadata.json").write_text(json.dumps(settings), encoding="utf-8")
        gpu = ["--accelerator", "NvidiaTeslaT4"] if run["gpu"] else []
        sys.exit(subprocess.run(["uvx", "kaggle", "kernels", "push", "-p", folder, "--timeout", "14400", *gpu]).returncode)


if __name__ == "__main__":
    main(*sys.argv[1:])
