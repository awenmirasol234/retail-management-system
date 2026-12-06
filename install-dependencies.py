from pathlib import Path
import subprocess
import sys


PROJECT_ROOT = Path(__file__).resolve().parent


def install_dependencies(directory_name):
    directory = PROJECT_ROOT / directory_name
    print("Installing dependencies in " + directory_name + "...")
    return subprocess.run(["npm", "ci"], cwd=directory).returncode


def main():
    for directory_name in ("frontend", "backend"):
        exit_code = install_dependencies(directory_name)
        if exit_code != 0:
            print("Dependency installation failed in " + directory_name + ".")
            return exit_code

    print("Frontend and backend dependencies installed successfully.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
