# ---------- Tier 3: Database (PostgreSQL) ----------
FROM postgres:16-alpine

# Any *.sql / *.sh file placed here is executed automatically
# the FIRST time the database is initialised.
COPY init.sql /docker-entrypoint-initdb.d/01-init.sql

# Postgres listens on 5432 inside the container.
# We deliberately do NOT publish this port to the host in docker-compose.yml.
EXPOSE 5432
