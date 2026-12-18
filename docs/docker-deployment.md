# Docker Deployment Guide

Tactical deployment instructions for containerized execution with Docker Compose.

Use this guide before changing or operating the Docker deployment. Confirm the target environment and data-preservation requirements before any operation that can remove volumes or stored data.

---

## 1. Architecture & Port Mapping

Docker Compose orchestrates two container services and one persistent volume:

```
[ Host: Port 8080 ]
        ↓
  [ frontend container (Nginx static assets & reverse proxy) ]
        ↓ (Private Compose Network: backend:3001)
  [ backend (Node.js Express API) ]
        ↓
  [ store_data Volume: /data/store.db & /data/uploads ]
```

- **`frontend`**: Runs Nginx, serves the Vite production build, and proxies `/api` and `/uploads` to `backend:3001`. Publicly exposed on host port `8080`.
- **`backend`**: Node.js Express API listening on private port `3001`. Does not expose ports directly to the host.
- **`store_data`**: Named volume mounted to `/data` across containers, storing `store.db` and uploaded images in `/data/uploads`.

---

## 2. Initial Setup & Startup

### Step 1: Build and Launch Containers

Run from the project root:

```bash
docker compose up -d --build
```

### Step 2: Initialize Database and Seed Data

Execute the seed script inside the running backend container:

```bash
docker compose exec backend node src/db/seed.js
```

This seeds base units and product categories only. Add `--demo` when a demo
catalog and sample sales are needed:

```bash
docker compose exec backend node src/db/seed.js --demo
```

### Step 3: Verify Running Services

```bash
docker compose ps
```

Both containers must report `healthy` status. Open `http://localhost:8080` in a browser.

---

## 3. Creating Another Owner Account

Run the interactive account tool in the backend container. Use `-it` so it can securely prompt for the account details and hidden PIN:

```bash
docker compose exec -it backend node create-admin.js
```

The script creates an `OWNER` account in the configured database. The new owner can sign in through the app with the username and PIN entered at the prompt.

---

## 4. Published Images and CI

The CI workflow at `.github/workflows/ci.yml` runs on pushes to `main`. It runs
both test suites, then publishes successful Docker builds to GitHub Container
Registry (GHCR):
- `ghcr.io/awenmirasol234/retail-management-system-backend`
- `ghcr.io/awenmirasol234/retail-management-system-frontend`

After CI completes successfully, the separate `.github/workflows/cd.yml`
workflow sends an authenticated `POST` request to the deployment webhook. Add
this repository secret in GitHub:

```text
Settings → Secrets and variables → Actions → New repository secret
Name: RMS_DEPLOY_TOKEN
Value: the same token configured on the deployment server
```

The deployment job fails if the webhook cannot be reached or rejects the
request.

### Webhook Deployment

Place `deploy/deploy-webhook.py` in the project. Run it from the project root
with this environment variable:

| Variable | Description |
| :--- | :--- |
| `RMS_DEPLOY_TOKEN` | A random token with at least 32 characters |

```bash
python deploy/deploy-webhook.py
```

For a persistent Linux setup, copy `deploy/rms-deploy-webhook.service` to
`/etc/systemd/system/` and copy `deploy/deploy-webhook.env.example` to
`/etc/rms/deploy-webhook.env`:

```env
RMS_DEPLOY_TOKEN=replace-with-a-random-32-character-secret
```

The webhook automatically uses the project root, one folder above the script,
as the Compose directory. Set `RMS_COMPOSE_DIR` only when `compose.yaml` is in
a different folder.

Protect the environment file and start the service:

```bash
sudo chmod 600 /etc/rms/deploy-webhook.env
sudo systemctl daemon-reload
sudo systemctl enable --now rms-deploy-webhook
sudo systemctl status rms-deploy-webhook
```

The service keeps the webhook running after logout and restarts it after a
failure or reboot.

#### systemd Service File

`deploy/rms-deploy-webhook.service` tells Linux how to run the webhook:

- `After` and `Requires` wait for Docker and require it to be available.
- `User=admin` runs the process without using root.
- `Group=docker` allows the process to run Docker commands. Membership in this
  group grants root-level control of Docker, so use a dedicated deployment
  user.
- `WorkingDirectory` and `ExecStart` identify the project and Python script.
- `EnvironmentFile` loads the deployment token. The script uses its own folder
  as the Compose directory unless `RMS_COMPOSE_DIR` is set.
- `Restart=always` starts the webhook again after a failure or reboot.
- `WantedBy=multi-user.target` enables startup during normal server boot.

The service currently uses the `admin` user and the
`/home/apps/retail-management-system` project path. Change them in
`deploy/rms-deploy-webhook.service` if the deployment server uses different
values.

Use these commands to manage it:

```bash
sudo systemctl status rms-deploy-webhook
sudo systemctl restart rms-deploy-webhook
sudo journalctl -u rms-deploy-webhook -f
```

The webhook listens only on `127.0.0.1:18743`. Use a reverse proxy for HTTPS.
The included `deploy/Caddyfile` forwards
`https://deploy.duane.sryze.cc/rms` to the local webhook. Install Caddy,
copy that file to the Caddy configuration directory, and reload Caddy.

Send a `POST /rms` request with this header:

```text
Authorization: Bearer <RMS_DEPLOY_TOKEN>
```

The webhook listens on port `18743`, runs `docker compose pull` followed by
`docker compose up -d`, and writes command output to
`deploy/deploy-rms.log`. Keep the endpoint behind HTTPS or restrict it to a
trusted private network.

#### Set Up a Linux Deployment Server

Use these steps on the selected Ubuntu or Debian server. They assume:

- Linux user: `admin`
- Project directory: `/home/apps/retail-management-system`
- Public hostname: `deploy.duane.sryze.cc`

1. Install Docker, the Docker Compose plugin, Git, Python 3, Nginx, and
   Certbot. Follow the Docker installation instructions for your Linux
   distribution.

2. Place the project in the selected directory and verify the required files:

   ```bash
   ls /home/apps/retail-management-system/compose.yaml
   ls /home/apps/retail-management-system/deploy/deploy-webhook.py
   ```

3. Allow the `admin` user to run Docker:

   ```bash
   sudo usermod -aG docker admin
   ```

   Log out and back in before continuing so the new group membership applies.

4. Create the protected webhook environment file:

   ```bash
   sudo mkdir -p /etc/rms
   sudo cp /home/apps/retail-management-system/deploy/deploy-webhook.env.example \
     /etc/rms/deploy-webhook.env
   sudo nano /etc/rms/deploy-webhook.env
   sudo chmod 600 /etc/rms/deploy-webhook.env
   ```

   Set a real random token:

   ```env
   RMS_DEPLOY_TOKEN=replace-with-a-random-secret-of-at-least-32-characters
   ```

5. Install and start the systemd service:

   ```bash
   sudo cp /home/apps/retail-management-system/deploy/rms-deploy-webhook.service \
     /etc/systemd/system/rms-deploy-webhook.service
   sudo systemctl daemon-reload
   sudo systemctl enable --now rms-deploy-webhook
   sudo systemctl status rms-deploy-webhook
   ```

6. Configure Nginx to forward the HTTPS endpoint to the local webhook. Create
   an Nginx site configuration with:

   ```nginx
   server {
       listen 80;
       server_name deploy.duane.sryze.cc;

       location = /rms {
           proxy_pass http://127.0.0.1:18743;
           proxy_set_header Host $host;
           proxy_set_header Authorization $http_authorization;
           proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       }
   }
   ```

   Enable the site, validate Nginx, and request the HTTPS certificate:

   ```bash
   sudo nginx -t
   sudo systemctl reload nginx
   sudo certbot --nginx -d deploy.duane.sryze.cc
   ```

7. Test the deployment endpoint from a trusted machine:

   ```bash
   curl -i -X POST https://deploy.duane.sryze.cc/rms \
     -H "Authorization: Bearer YOUR_RMS_DEPLOY_TOKEN"
   ```

   A successful request returns `HTTP 202`. The deployment output is written
   to `/home/apps/retail-management-system/deploy/deploy-rms.log`.

8. Check the services when troubleshooting:

   ```bash
   sudo systemctl status rms-deploy-webhook
   sudo journalctl -u rms-deploy-webhook -f
   sudo systemctl status nginx
   ```

Do not expose port `18743` publicly. The webhook binds to `127.0.0.1`, and
only Nginx should receive public traffic.

### Deploying a Specific Release / Tag

1. Authenticate to GHCR:
   ```bash
   docker login ghcr.io
   ```
2. Pull pinned images and recreate services:
   ```bash
   IMAGE_TAG=sha-abc1234 docker compose pull
   IMAGE_TAG=sha-abc1234 docker compose up -d
   ```

### Rolling Back to a Previous Build

Set `IMAGE_TAG` to the desired earlier SHA or release tag and re-run:

```bash
IMAGE_TAG=sha-previous docker compose pull
IMAGE_TAG=sha-previous docker compose up -d
```
*Note: SQLite data in `store_data` is preserved during rollbacks.*

---

## 5. Recreating Services & Upstream Resolution

Nginx resolves `backend:3001` at container startup. When recreating only the backend container, always restart Nginx to refresh DNS resolution:

```bash
docker compose up -d --force-recreate backend
docker compose restart frontend
```

---

## 6. Routine Management Commands

- **Stream Backend Logs**:
  ```bash
  docker compose logs -f backend
  ```
- **Stream Nginx Proxy Logs**:
  ```bash
  docker compose logs -f frontend
  ```
- **Stop Services (Preserve Data)**:
  ```bash
  docker compose down
  ```
- **Permanently Wipe Data and Volumes**:
  ```bash
  docker compose down -v
  ```
  > [!CAUTION]
  > `docker compose down -v` permanently deletes the `store_data` volume containing the SQLite database and all uploaded product images. Never run this on active systems.

---

## 7. Container Environment Variables

The root `compose.yaml` passes these required values to the backend:

| Variable | Container Value | Description |
| :--- | :--- | :--- |
| `PORT` | `3001` | Internal HTTP listening port |
| `DATABASE_PATH` | `/data/store.db` | Absolute SQLite database file path on the `store_data` volume |
| `UPLOADS_DIR` | `/data/uploads` | Directory for product image attachments |
| `SETUP_TOKEN` | empty | When set, first-time owner setup requires this token; leave empty only on trusted networks |

The backend also supports these optional environment variables. Compose does
not set them by default, so the application defaults apply unless they are
added to the service environment:

| Variable | Application Default | Description |
| :--- | :--- | :--- |
| `CORS_ORIGIN` | empty | Comma-separated trusted origins when exposing the backend directly; leave empty behind the frontend proxy |
| `ENABLE_CASH_DRAWER` | `true` | Enables shifts, cash movements, and drawer reconciliation |
| `ENABLE_CUSTOMER_CREDIT` | `true` | Enables customer credit and payment features |
| `ENABLE_SELLING_OPTIONS` | `true` | Enables packs, bundles, and other selling options |
| `ENABLE_CUSTOM_AMOUNT_SALES` | `true` | Enables custom peso or “tingi” sales |
| `ENABLE_PRODUCT_CATALOG_EXTRAS` | `true` | Enables categories, suppliers, and related catalog extras |
| `ENABLE_PRODUCT_IMAGES` | `true` | Enables product image uploads and remote image imports |
| `ENABLE_DATABASE_BACKUP` | `true` | Enables the database backup endpoint |
