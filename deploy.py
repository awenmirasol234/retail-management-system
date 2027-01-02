import os
import subprocess
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parent


def run(command, environment=None):
    subprocess.run(command, cwd=ROOT, check=True, env=environment)


def pull_updates():
    run(["git", "pull", "--ff-only", "origin", "main"])


def image_environment():
    environment = os.environ.copy()
    if not environment.get("IMAGE_TAG"):
        result = subprocess.run(
            ["git", "rev-parse", "HEAD"],
            cwd=ROOT,
            check=True,
            capture_output=True,
            text=True,
        )
        environment["IMAGE_TAG"] = "sha-" + result.stdout.strip()
    return environment


def pull_images(environment):
    run(["docker", "compose", "pull"], environment)


def deploy_backend(environment):
    run(["docker", "compose", "up", "-d", "--no-deps", "--wait", "backend"], environment)


def deploy_frontend(environment):
    run(
        ["docker", "compose", "exec", "-T", "frontend", "nginx", "-s", "reload"],
        environment,
    )
    run(
        ["docker", "compose", "up", "-d", "--no-deps", "--remove-orphans", "--wait", "frontend"],
        environment,
    )


def smoke_test():
    with urlopen("http://127.0.0.1:8080/api/health", timeout=10) as response:
        if response.status != 200:
            raise RuntimeError("Smoke test failed")


def main():
    pull_updates()
    environment = image_environment()
    pull_images(environment)
    deploy_backend(environment)
    deploy_frontend(environment)
    smoke_test()


if __name__ == "__main__":
    main()
