# Dilly Gaming deployment files

Public templates for running the backends:

| Path | What it is |
| --- | --- |
| `docker-compose.ha.yml` | Every backend plus PostgreSQL and Redis on one box. Needs a `deploy/.env` with `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `DILLY_SESSION_SECRET`, `DILLY_AUTH_JWT_SECRET` (and the other variables the file asks for); generate strong random values. |
| `k8s/` | Kubernetes manifests: namespace, PostgreSQL/Redis HA, one file per backend, ingress, backups and hardening (RBAC, NetworkPolicies, quotas). Fill in `k8s/secrets.yaml` before applying. |
| `sql/init.sql` | Database bootstrap used by the compose and k8s PostgreSQL. |
| `scripts/signin_monitor.py` | Public sign-in check, run by `.github/workflows/signin-monitor.yml`. |

Local test of one backend:

```bash
docker compose -f deploy/docker-compose.ha.yml up --build dilly-strike-server
```

Production deploy scripts, server hardening and the live host's setup are kept out of this
repository on purpose.
