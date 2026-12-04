import subprocess
import sys
from pathlib import Path


ROOT_DIR = Path(__file__).resolve().parent
COMMANDS = (
    ["docker", "compose", "pull"],
    ["docker", "compose", "up", "-d", "--remove-orphans"],
)


def main():
    for command in COMMANDS:
        try:
            result = subprocess.run(command, cwd=ROOT_DIR)
        except FileNotFoundError:
            print("Docker was not found. Install Docker Desktop and try again.")
            return 1

        if result.returncode != 0:
            return result.returncode

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
