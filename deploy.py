import subprocess
from pathlib import Path
from urllib.request import urlopen

root = Path(__file__).resolve().parent

subprocess.run(["git", "pull", "--ff-only", "origin", "main"], cwd=root, check=True)
subprocess.run(["docker", "compose", "pull"], cwd=root, check=True)
subprocess.run(
    ["docker", "compose", "up", "-d", "--no-deps", "--wait", "backend"],
    cwd=root,
    check=True,
)
subprocess.run(
    ["docker", "compose", "exec", "-T", "frontend", "nginx", "-s", "reload"],
    cwd=root,
    check=True,
)
subprocess.run(
    [
        "docker",
        "compose",
        "up",
        "-d",
        "--no-deps",
        "--remove-orphans",
        "--wait",
        "frontend",
    ],
    cwd=root,
    check=True,
)

with urlopen("http://127.0.0.1:8080/api/health", timeout=10) as response:
    if response.status != 200:
        raise RuntimeError("Smoke test failed")
