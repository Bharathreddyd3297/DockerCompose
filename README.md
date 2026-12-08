# 🐳 Docker Compose – Hands-on with **GiggleCalc** 🤓

> A 3-tier "calculator with an attitude" that runs in the browser, built from **3 containers** and started with **one command**.

```
            ┌──────────────────────── Ubuntu VM (Docker host) ──────────────────────────┐
            │                                                                            │
 Browser ───┼──► :8080 ──► [ frontend ]  ──►  [ backend ]  ──►  [ database ]            │
 (public IP)│              Nginx :80          Node.js :5000      PostgreSQL :5432       │
            │              UI + /api proxy    math + jokes       history (volume 💾)     │
            │             └─ frontend-net ─┘ └──── backend-net ────┘                     │
            └────────────────────────────────────────────────────────────────────────────┘
```

## Table of contents

1. [What is Docker Compose and why do we need it if we already have Docker?](#1-what-is-docker-compose-and-why-do-we-need-it)
2. [Installing Docker and Docker Compose on Ubuntu](#2-installing-docker--docker-compose-on-ubuntu)
3. [The 3-tier application: one folder per tier, each with a Dockerfile](#3-the-3-tier-application--gigglecalc)
4. [Running the app with Docker Compose and opening it in a browser](#4-run-it--bring-the-application-online)
5. [How a compose file is structured and how to write one from scratch](#5-docker-compose-file-architecture--writing-one-from-scratch)
6. [Production use cases](#6-production-use-cases)
7. [Cheat sheet and troubleshooting](#7-cheat-sheet--troubleshooting)

---

## 1. What is Docker Compose and why do we need it?

**Docker** builds and runs **one container at a time**.
**Docker Compose** defines and runs **an application made of many containers**, described in one YAML file (`docker-compose.yml`).

### The problem: running 3 containers with plain Docker

To run GiggleCalc without Compose, you would type all of this, in the right order, every time:

```bash
docker network create frontend-net
docker network create backend-net
docker volume create db-data

docker build -t gigglecalc/database:1.0 ./database
docker build -t gigglecalc/backend:1.0  ./backend
docker build -t gigglecalc/frontend:1.0 ./frontend

docker run -d --name database --network backend-net \
  -e POSTGRES_DB=calcdb -e POSTGRES_USER=calcuser -e POSTGRES_PASSWORD=changeme \
  -v db-data:/var/lib/postgresql/data gigglecalc/database:1.0

# ...wait until Postgres is ready...

docker run -d --name backend --network backend-net \
  -e DB_HOST=database -e DB_USER=calcuser -e DB_PASSWORD=changeme -e DB_NAME=calcdb \
  gigglecalc/backend:1.0
docker network connect frontend-net backend

docker run -d --name frontend --network frontend-net -p 8080:80 gigglecalc/frontend:1.0
```

Then you need a different set of commands to stop it, clean it up, or update it.

### The solution: Docker Compose

```bash
docker compose up -d --build      # build + create networks + volumes + start everything in order
docker compose down               # stop and remove it all
```

| Plain Docker | Docker Compose |
|---|---|
| Long `docker run` commands that are easy to mistype | Configuration kept in a version-controlled YAML file (*infrastructure as code*) |
| You create networks and volumes by hand | Networks and volumes are created automatically |
| You start containers in order and wait yourself | `depends_on` with `condition: service_healthy` handles start order |
| Containers find each other by IP address | Containers find each other by **service name** through Docker's built-in DNS (`backend`, `database`) |
| Scaling means more `docker run` commands | `docker compose up --scale backend=3` |
| Logs are read one container at a time | `docker compose logs -f` shows all services together |
| Hard for a teammate to reproduce | `git clone` then `docker compose up`, and they have the same setup |

> 💡 **Analogy:** Docker is a **musician** and Docker Compose is the **conductor with the sheet music**. Each musician plays one instrument; the conductor makes them play together, in order, from the same score.

**Compose v1 vs v2:** the old `docker-compose` (with a hyphen, written in Python) is **deprecated**. Use **`docker compose`** (with a space), which is a Docker CLI plugin. The `version:` line at the top of older compose files is no longer needed.

---

## 2. Installing Docker & Docker Compose on Ubuntu

Works on Ubuntu 22.04 / 24.04. Compose v2 is installed as the `docker-compose-plugin` package from Docker's official repository.

```bash
# 1. Remove old or conflicting packages (safe to run even if none are installed)
for pkg in docker.io docker-doc docker-compose docker-compose-v2 podman-docker containerd runc; do
  sudo apt-get remove -y $pkg
done

# 2. Add Docker's official GPG key
sudo apt-get update
sudo apt-get install -y ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc

# 3. Add the Docker apt repository
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] \
https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

# 4. Install Docker Engine + Buildx + Compose plugin
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

# 5. Run docker without sudo (log out and back in, or use newgrp)
sudo usermod -aG docker $USER
newgrp docker

# 6. Verify
docker --version
docker compose version        # e.g. "Docker Compose version v2.x.x"
docker run --rm hello-world
```

> Already have Docker installed and only need Compose? Run `sudo apt-get install -y docker-compose-plugin`.

### Open the port on the VM (needed to reach the app from a browser)

The app is published on **port 8080** of the VM. Traffic has to be allowed at **two** levels:

| Where | How |
|---|---|
| **Cloud firewall** – Azure NSG | Portal → VM → *Networking* → *Add inbound port rule* → Destination port `8080`, Protocol TCP, Allow. Or with the CLI: `az vm open-port -g <resource-group> -n <vm-name> --port 8080 --priority 1010` |
| **Cloud firewall** – AWS | EC2 → Security Group → *Inbound rules* → Custom TCP `8080`, source `0.0.0.0/0` (or your own IP) |
| **OS firewall** (only if `ufw` is enabled) | `sudo ufw allow 8080/tcp` |

---

## 3. The 3-tier application – GiggleCalc

GiggleCalc is a browser calculator with a personality. Each time you press `=`, it does the math in the **backend container**, adds a sarcastic comment, saves the calculation in **PostgreSQL**, and shows which **container ID** served the request (useful for the scaling demo).

Try these in class:

| Type | Response |
|---|---|
| `6 × 7 =` | *"The answer to life, the universe and everything."* 🌌 |
| `1 + 1 =` | *"You needed a computer for that? Seriously?"* 🙄 |
| `2 + 2 =` | *"It's 4. Not 5. Sorry, Orwell."* |
| `5 ÷ 0 =` | the display shakes: *"Nice try. I'm not breaking the universe today."* |
| `3 − 10 =` | *"Negative?! Cheer up, buddy."* |
| `9999 × 9999 =` | *"Whoa! That's bigger than my salary."* 🤑 |

The keyboard works too: digits, `+ - * / % ^`, `Enter`, `Esc`, `Backspace`.

### Project layout

```
DockerCompose/
├── docker-compose.yml        ← the "conductor": defines all 3 services
├── .env.example              ← variables (port, DB password) → copy to .env
├── README.md
│
├── frontend/                 ← TIER 1 – Presentation
│   ├── Dockerfile            (nginx:1.27-alpine)
│   ├── nginx.conf            serves the UI and proxies /api → backend:5000
│   └── html/
│       ├── index.html
│       ├── style.css
│       └── app.js            calls /api/calculate and /api/history
│
├── backend/                  ← TIER 2 – Application / business logic
│   ├── Dockerfile            (node:20-alpine, runs as non-root user)
│   ├── .dockerignore
│   ├── package.json          express + pg
│   └── server.js             REST API: /api/calculate, /api/history, /api/health
│
└── database/                 ← TIER 3 – Data
    ├── Dockerfile            (postgres:16-alpine)
    └── init.sql              creates the "calculations" table and a seed row
```

### The three Dockerfiles

**`frontend/Dockerfile`** – static files plus a reverse proxy
```dockerfile
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY html/ /usr/share/nginx/html/
EXPOSE 80
```

**`backend/Dockerfile`** – Node.js API
```dockerfile
FROM node:20-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev && npm cache clean --force   # cached layer
COPY server.js ./
USER node                                               # don't run as root
ENV PORT=5000
EXPOSE 5000
CMD ["node", "server.js"]
```

**`database/Dockerfile`** – Postgres with the schema built in
```dockerfile
FROM postgres:16-alpine
COPY init.sql /docker-entrypoint-initdb.d/01-init.sql   # runs on first start only
EXPOSE 5432
```

### How a request flows through the tiers

```
1. Browser  GET  http://<VM-IP>:8080/          → frontend serves index.html, style.css, app.js
2. Browser  POST http://<VM-IP>:8080/api/calculate {a:6, op:"*", b:7}
3. frontend (nginx) proxies → http://backend:5000/api/calculate     ← "backend" = service name
4. backend computes 42, picks a joke, INSERTs into database:5432     ← "database" = service name
5. backend returns {result:42, quip:"...", servedBy:"a1b2c3d4"} → nginx → browser
```

The browser only ever talks to **port 8080**. The backend and the database have **no published ports**, so they cannot be reached from outside the VM.

---

## 4. Run it – bring the application online

On the Ubuntu VM:

```bash
# 1. Copy the project to the VM (pick one)
git clone <your-repo-url> && cd DockerCompose
#   or from your laptop:  scp -r DockerCompose/ azureuser@<VM-IP>:~/

cd ~/DockerCompose

# 2. (Optional) set your own port and DB password
cp .env.example .env
nano .env

# 3. Check the compose file (prints the final config with variables filled in)
docker compose config

# 4. Build the images and start everything in the background
docker compose up -d --build

# 5. Watch the containers come up: database → healthy → backend → healthy → frontend
docker compose ps

# 6. Follow the logs of all services (Ctrl+C to stop following)
docker compose logs -f
```

Expected `docker compose ps` output:

```
NAME                    SERVICE    STATUS                   PORTS
gigglecalc-backend-1    backend    Up 30 seconds (healthy)  5000/tcp
gigglecalc-database-1   database   Up 41 seconds (healthy)  5432/tcp
gigglecalc-frontend-1   frontend   Up 19 seconds            0.0.0.0:8080->80/tcp
```

### 🌐 Open it in the browser

```bash
curl -s ifconfig.me          # prints the VM's public IP
```

Then open **`http://<VM-PUBLIC-IP>:8080`** 🎉

Quick check from the VM itself:

```bash
curl http://localhost:8080/api/health
# {"status":"ok","db":"ok","servedBy":"a1b2c3d4e5f6"}
```

### 🎓 Classroom demo script

| # | Demo | Command | What it shows |
|---|---|---|---|
| 1 | Start everything | `docker compose up -d --build` | One command builds 3 images, creates 2 networks and 1 volume, and starts 3 containers |
| 2 | Start order | `docker compose ps` while it starts | `depends_on` and healthchecks in action |
| 3 | Service discovery | `docker compose exec backend ping -c 2 database` | Containers find each other by service name |
| 4 | Network isolation | `docker compose exec frontend ping -c 2 database` | ❌ fails: the frontend is not on `backend-net` |
| 5 | Look inside the DB | `docker compose exec database psql -U calcuser -d calcdb -c "SELECT * FROM calculations;"` | The data really is in Postgres |
| 6 | Persistence | `docker compose down` then `docker compose up -d` and reload the page | History is still there because of the named volume 💾 |
| 7 | Self-healing | `docker compose kill backend`, use the calculator (it shows an error), then `docker compose up -d` | Only the missing service is recreated |
| 8 | **Scaling** | `docker compose up -d --scale backend=3` | Press `=` a few times and watch **"Served by container"** change (Nginx spreads requests across the 3 backends) |
| 9 | Change and redeploy | Edit a joke in `backend/server.js`, then `docker compose up -d --build backend` | Only the changed service is rebuilt and replaced |
| 10 | Full cleanup | `docker compose down -v` | Removes containers, networks **and the volume** (the data is gone) |

> **How scaling works (step 8):** Docker's built-in DNS (`127.0.0.11`) returns **one IP per replica** for the name `backend`. [nginx.conf](frontend/nginx.conf) uses `resolver 127.0.0.11 valid=5s`, so Nginx looks the name up again every 5 seconds and picks up new or removed replicas without a restart.
>
> ⚠️ **Gotcha:** a later `docker compose up -d` (or `up -d frontend`) **without** `--scale` puts `backend` back to 1 replica. Keep the flag on the command, or set `deploy: { replicas: 3 }` in the compose file.

---

## 5. Docker Compose file architecture – writing one from scratch

### 5.1 The skeleton

A compose file has **4 main top-level keys**:

```yaml
name: myproject        # optional – project name (default: the folder name)

services:              # REQUIRED – the containers that make up your app
  <service-name>:
    ...

networks:              # optional – custom networks (otherwise one "default" network is created)
  <network-name>:

volumes:               # optional – named volumes for persistent data
  <volume-name>:

# Also available: configs:, secrets:
```

```
docker-compose.yml
├── name
├── services ──────┬── frontend ─┬─ build / image
│                  │             ├─ ports
│                  │             ├─ depends_on
│                  │             └─ networks
│                  ├── backend ──┬─ build / image
│                  │             ├─ environment
│                  │             ├─ depends_on (condition: service_healthy)
│                  │             ├─ healthcheck
│                  │             └─ networks
│                  └── database ─┬─ image
│                                ├─ environment
│                                ├─ volumes
│                                ├─ healthcheck
│                                └─ networks
├── networks ──── frontend-net, backend-net
└── volumes ───── db-data
```

### 5.2 The most-used keys under a service

| Key | Purpose | Example |
|---|---|---|
| `image` | Image to run (pulled if it isn't local). With `build`, this is the name the built image gets | `image: postgres:16-alpine` |
| `build` | Build an image from a Dockerfile | `build: ./backend` or `build: { context: ./backend, dockerfile: Dockerfile.prod }` |
| `ports` | Publish `HOST:CONTAINER` ports to the outside world | `- "8080:80"` |
| `expose` | Document internal ports (not published to the host) | `- "5000"` |
| `environment` | Environment variables | `DB_HOST: database` |
| `env_file` | Load variables from a file | `env_file: .env` |
| `volumes` | Named volume or bind mount | `- db-data:/var/lib/postgresql/data`, `- ./html:/usr/share/nginx/html` |
| `networks` | Networks the service joins | `- backend-net` |
| `depends_on` | Start order, optionally waiting for health | `database: { condition: service_healthy }` |
| `healthcheck` | Command that tells Docker whether the service is healthy | `test: ["CMD", "curl", "-f", "http://localhost"]` |
| `restart` | Restart policy | `no`, `always`, `on-failure`, `unless-stopped` |
| `command` / `entrypoint` | Override the image's CMD / ENTRYPOINT | `command: ["npm", "run", "dev"]` |
| `deploy.resources` | CPU and memory limits | `limits: { cpus: "0.5", memory: 256M }` |
| `container_name` | Fixed container name (⚠️ prevents scaling) | `container_name: my-db` |

### 5.3 Write one from scratch – step by step

A good habit: **build up the file one layer at a time, and run `docker compose config` after each step** to check it.

**Step 1 – list your services (one per tier)**
```yaml
services:
  database:
    image: postgres:16-alpine
  backend:
    build: ./backend
  frontend:
    build: ./frontend
```

**Step 2 – publish only the entry point to the outside**
```yaml
  frontend:
    build: ./frontend
    ports:
      - "8080:80"
```

**Step 3 – configure with environment variables (no hard-coding)**
```yaml
  database:
    image: postgres:16-alpine
    environment:
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-changeme}   # read from .env, with a default
  backend:
    build: ./backend
    environment:
      DB_HOST: database        # service name = hostname
      DB_PASSWORD: ${POSTGRES_PASSWORD:-changeme}
```

**Step 4 – persist data with a volume**
```yaml
  database:
    volumes:
      - db-data:/var/lib/postgresql/data

volumes:
  db-data:
```

**Step 5 – control start order with healthchecks**
```yaml
  database:
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U $${POSTGRES_USER}"]   # $$ = a literal $ inside the container
      interval: 5s
      retries: 10
  backend:
    depends_on:
      database:
        condition: service_healthy
```

**Step 6 – isolate the tiers with networks**
```yaml
  frontend:  { networks: [frontend-net] }
  backend:   { networks: [frontend-net, backend-net] }
  database:  { networks: [backend-net] }

networks:
  frontend-net:
  backend-net:
```

**Step 7 – make it resilient**
```yaml
    restart: unless-stopped
```

**Step 8 – validate and run**
```bash
docker compose config      # checks the syntax and shows the merged result
docker compose up -d --build
```

The complete result is [docker-compose.yml](docker-compose.yml) in this folder. Every line has a comment.

### 5.4 Common YAML mistakes

- **Indentation uses spaces only, never tabs.** Use 2 spaces per level.
- Put port mappings in quotes (`"8080:80"`). Without quotes, YAML can read some values such as `22:22` as base-60 numbers.
- `localhost` inside a container means **that container only**. To reach another container, use its **service name**.
- `depends_on` without `condition: service_healthy` waits only for the container to **start**, not for it to be **ready**.
- Variables in `.env` fill in `${VAR}` in the compose file. They are **not** passed into the containers unless you list them under `environment:` or `env_file:`.

---

## 6. Production use cases

### Where Compose is a good fit ✅

| Use case | Why |
|---|---|
| **Local development environments** | New developer runs `git clone` and `docker compose up`, and the full stack (app, DB, Redis, queue) runs in minutes, the same on every laptop |
| **CI/CD integration tests** | In an Azure DevOps or GitHub Actions pipeline: `docker compose up -d` → run the tests against real services → `docker compose down -v` |
| **Single-server production** | Small apps, internal tools, MVPs, PoCs, on-prem boxes and edge devices. Many small companies run production this way |
| **Demo, QA and staging environments** | Spin up a throwaway copy of production per feature branch |
| **Self-hosted tools** | Grafana + Prometheus, GitLab, Jenkins, SonarQube, Nextcloud and many others ship a `docker-compose.yml` |
| **Reproducing bugs** | Pin the exact versions of every dependency in one file |

### Typical single-VM production setup

```yaml
services:
  proxy:                 # Traefik / Nginx / Caddy with automatic HTTPS (Let's Encrypt)
    ports: ["80:80", "443:443"]
  app:
    image: myregistry.azurecr.io/app:1.4.2     # pinned versions from a registry, not "latest", not built on the server
    restart: always
    deploy:
      resources:
        limits: { cpus: "1.0", memory: 512M }
    logging:
      driver: json-file
      options: { max-size: "10m", max-file: "3" }
  db:
    volumes: ["db-data:/var/lib/postgresql/data"]   # back this up! (or use a managed DB such as Azure Database for PostgreSQL)
secrets:
  db_password:
    file: ./secrets/db_password.txt                  # instead of plain-text env vars
```

**Production checklist**

- 🏷️ Use **pinned image tags** pushed from CI to a registry (ACR, Docker Hub, ECR). Don't run `--build` on the production server.
- 🔐 Keep secrets in `secrets:`, Azure Key Vault or similar, **never** in git. Add `.env` to `.gitignore`.
- 🔒 Put **HTTPS** in front with a reverse proxy. Publish **only** ports 80 and 443. Keep databases off the public internet.
- ❤️ Add a `healthcheck` and a `restart:` policy to every service.
- 📏 Set **resource limits** and **log rotation**.
- 💾 Plan **volume backups** (`pg_dump` from a cron job).
- 📂 Use **override files**: `docker-compose.yml` for the base, `docker-compose.prod.yml` for production changes:
  `docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d`

### When to move beyond Compose ⚠️

Compose manages containers on **one host**. You need an orchestrator when you need:

| Need | Tool |
|---|---|
| Many servers, automatic failover if a node dies | **Kubernetes** (AKS / EKS / GKE), Docker Swarm |
| Auto-scaling with traffic | Kubernetes HPA, Azure Container Apps |
| Zero-downtime rolling updates across nodes | Kubernetes Deployments |
| A managed service with no servers to run | Azure Container Apps, AWS ECS/Fargate, Cloud Run |

> 🧭 **Common path:** `docker run` → **Docker Compose** (dev, CI, small production) → **Kubernetes** (scale). Tools such as **Kompose** (`kompose convert`) can turn a compose file into Kubernetes manifests, and Azure Container Apps can deploy compose-style apps.

---

## 7. Cheat sheet & troubleshooting

| Command | What it does |
|---|---|
| `docker compose up -d --build` | Build (if needed) and start everything in the background |
| `docker compose ps` | List the services and their status and health |
| `docker compose logs -f backend` | Follow the logs of one service |
| `docker compose exec backend sh` | Open a shell inside a running container |
| `docker compose stop` / `start` | Pause or resume without removing anything |
| `docker compose restart frontend` | Restart one service |
| `docker compose up -d --scale backend=3` | Run 3 backend replicas |
| `docker compose build --no-cache backend` | Rebuild one image from scratch |
| `docker compose down` | Remove containers and networks (**volumes are kept**) |
| `docker compose down -v --rmi local` | Remove everything, including data and the built images |
| `docker compose config` | Validate the file and show the merged config |
| `docker compose top` | Show the processes running in each container |

### Troubleshooting

| Symptom | Fix |
|---|---|
| Browser can't reach `http://<IP>:8080` | Check the **NSG / Security Group** inbound rule for 8080, check `sudo ufw status`, run `curl localhost:8080` on the VM, and run `docker compose ps` |
| `permission denied ... docker.sock` | `sudo usermod -aG docker $USER`, then log out and log back in |
| `docker: 'compose' is not a docker command` | `sudo apt-get install docker-compose-plugin` |
| `port is already allocated` | Change `APP_PORT` in `.env`, or find what is using the port: `sudo lsof -i :8080` |
| Backend stays `unhealthy` | `docker compose logs backend database`. Usually a wrong DB password |
| Changed the DB password but login still fails | `init` runs only on an **empty** volume. Run `docker compose down -v`, then `up` again |
| Calculator shows *"My backend isn't answering"* | `docker compose ps backend`, then `docker compose up -d backend` |

---

Happy composing! 🐳 *GiggleCalc is still judging your math.* 🤓
