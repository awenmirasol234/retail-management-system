import subprocess
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parent


def run(command):
    subprocess.run(command, cwd=ROOT, check=True)


def pull_updates():
    run(["git", "pull", "--ff-only", "origin", "main"])
    run(["docker", "compose", "pull"])


def deploy_backend():
    run(["docker", "compose", "up", "-d", "--no-deps", "--wait", "backend"])


def deploy_frontend():
    run(["docker", "compose", "exec", "-T", "frontend", "nginx", "-s", "reload"])
    run(["docker", "compose", "up", "-d", "--no-deps", "--remove-orphans", "--wait", "frontend"])


def smoke_test():
    with urlopen("http://127.0.0.1:8080/api/health", timeout=10) as response:
        if response.status != 200:
            raise RuntimeError("Smoke test failed")


def main():
    pull_updates()
    deploy_backend()
    deploy_frontend()
    smoke_test()


if __name__ == "__main__":
    main()