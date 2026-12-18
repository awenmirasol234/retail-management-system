import hmac
import os
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path


TOKEN = os.environ["RMS_DEPLOY_TOKEN"]
SCRIPT_DIR = Path(__file__).resolve().parent
COMPOSE_DIR = os.environ.get("RMS_COMPOSE_DIR", "")
PROJECT_DIR = SCRIPT_DIR.parent
LOG_PATH = Path(__file__).resolve().with_name("deploy-rms.log")
DEPLOYMENT_LOCK = threading.Lock()

if COMPOSE_DIR:
    PROJECT_DIR = Path(COMPOSE_DIR)

if len(TOKEN) < 32 or not PROJECT_DIR.is_dir():
    raise SystemExit("Set a 32+ character token and a valid project directory")


def deploy():
    try:
        with LOG_PATH.open("a", encoding="utf-8") as log:
            for command in (
                ("docker", "compose", "pull"),
                ("docker", "compose", "up", "-d"),
            ):
                result = subprocess.run(
                    command,
                    cwd=PROJECT_DIR,
                    stdout=log,
                    stderr=subprocess.STDOUT,
                    timeout=600,
                )
                if result.returncode:
                    log.write(f"{command} failed: {result.returncode}\n")
                    break
    except (OSError, subprocess.TimeoutExpired) as error:
        print(f"Could not run deployment: {error}", file=sys.stderr)
    finally:
        DEPLOYMENT_LOCK.release()


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        if self.path != "/rms":
            self.send_error(404)
            return

        authorization = self.headers.get("Authorization", "")
        expected_authorization = f"Bearer {TOKEN}"
        if not hmac.compare_digest(authorization, expected_authorization):
            self.send_error(403)
            return

        if not DEPLOYMENT_LOCK.acquire(blocking=False):
            self.send_error(409, "Deployment already running")
            return

        try:
            threading.Thread(target=deploy, daemon=True).start()
        except RuntimeError:
            DEPLOYMENT_LOCK.release()
            self.send_error(500)
            return

        self.send_response(202)
        self.end_headers()


HTTPServer(("127.0.0.1", 18743), Handler).serve_forever()
