#!/usr/bin/env bash
# ============================================================================
# Dilly Gaming — Easy Kubernetes Deployer (ALL or SINGLE Backend)
# Works on Raspberry Pi K3s clusters AND full Multi-Node HA Kubernetes clusters!
#
# Highlights:
#   - Deploy 'all', 'zero-dep', 'ha', or ANY single backend (e.g. dilly-exchange)
#   - Smart DB/Redis resolution: only deploys PostgreSQL & Redis when needed
#   - Automatically applies CIS cluster hardening (NetworkPolicies, RBAC, Quotas, Secrets)
#   - --profile pi  (1 replica + Pi-sized memory) vs --profile ha (full 3-replica HA + HPA)
#   - --build --push (multi-arch linux/amd64,linux/arm64 via buildx)
#     OR --k3s-import (local Docker build -> direct K3s ctr import with ZERO registry!)
# ============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/common.sh
source "${SCRIPT_DIR}/lib/common.sh"
# shellcheck source=lib/services.sh
source "${SCRIPT_DIR}/lib/services.sh"

ROOT_DIR="$(repo_root)"
ACTION="deploy"
NAMESPACE="dilly-gaming"
PROFILE="ha"                  # ha | pi
REGISTRY="ghcr.io/the-real-dilly"
IMAGE_TAG="latest"
PLATFORMS="linux/amd64,linux/arm64"
DO_BUILD=0
DO_PUSH=0
K3S_IMPORT=0
SKIP_HARDENING=0
SKIP_INGRESS=0
FORCE_DATASTORES=""           # "" (auto) | "yes" | "no"
DOMAIN="apibuild.dillonmay.com"
SERVICES_ARGS=()

usage() {
  cat <<'EOF'
Usage: ./deploy/scripts/deploy-k8s.sh [COMMAND] <SERVICES...> [OPTIONS]

Easily build, harden, and deploy ALL or any SINGLE Dilly Gaming Rust backend
to a Kubernetes cluster (K3s on Raspberry Pi, kubeadm, EKS, GKE, AKS).

Commands:
  deploy <services...>    Deploy one, several, or all backends (default)
  list                    Show all 7 backends, ports, paths & DB requirements
  status                  Show pods, services, HPA, Ingress & NetworkPolicies
  health [services...]    Verify readiness & live /health(z) responses via kubectl
  logs <service>          Stream logs for one backend Deployment
  rollback <service>      Roll back a single backend Deployment to previous revision
  delete <services...>    Remove one or all backend Deployments/Services

Services:
  all                     All 7 Rust backends
  zero-dep                Just rome-royale, empire-tycoon, dilly-exchange (no DB needed!)
  ha                      Just dillyverse, dilly-strike, dilly-gone-mad, dilly-hub
  <name> [name...]        Any single or subset:
                            dillyverse | dilly-strike | dilly-gone-mad | dilly-hub
                            rome-royale | empire-tycoon | dilly-exchange

Options:
  --namespace <ns>        Kubernetes namespace (default: dilly-gaming)
  --profile <ha|pi>       ha = 3-replica multi-node HA (default); pi = 1-replica Raspberry Pi sizing
  --registry <prefix>     Container registry prefix (default: ghcr.io/the-real-dilly)
  --tag <tag>             Image tag (default: latest)
  --build                 Build container image(s) for selected backends
  --push                  Multi-arch buildx push (--platforms) to --registry (implies --build)
  --platforms <list>      Target platforms for --push (default: linux/amd64,linux/arm64)
  --k3s-import            Build locally & import directly into local K3s ctr (no registry needed!)
  --domain <host>         Ingress hostname (default: apibuild.dillonmay.com)
  --with-datastores       Force deploy PostgreSQL + Redis even for zero-dep services
  --skip-datastores       Skip deploying PostgreSQL + Redis
  --skip-hardening        Skip automatic harden-k8s-cluster.sh step
  --skip-ingress          Skip applying Ingress manifest
  --dry-run               Preview kubectl & build commands without modifying the cluster
  -h, --help              Show this help

Examples:
  # Deploy ONLY Dilly Exchange (:8087) to a Raspberry Pi K3s node (builds & imports locally!):
  ./deploy/scripts/deploy-k8s.sh dilly-exchange --profile pi --k3s-import

  # Multi-arch build & push + deploy ALL 7 hardened backends to production HA cluster:
  ./deploy/scripts/deploy-k8s.sh all --profile ha --push --tag v1.4.0

  # Deploy just Imperium Royale & Empire Tycoon with a custom registry:
  ./deploy/scripts/deploy-k8s.sh rome-royale empire-tycoon --registry ghcr.io/myorg --tag v2

  # Check cluster status or roll back one backend:
  ./deploy/scripts/deploy-k8s.sh status
  ./deploy/scripts/deploy-k8s.sh rollback dilly-exchange
EOF
}

if [[ $# -eq 0 ]]; then
  usage
  exit 0
fi

case "${1:-}" in
  deploy|list|status|health|logs|rollback|delete)
    ACTION="$1"
    shift
    ;;
  -h|--help)
    usage
    exit 0
    ;;
esac

while [[ $# -gt 0 ]]; do
  case "$1" in
    --namespace)       NAMESPACE="${2:?missing namespace}"; shift 2 ;;
    --profile)         PROFILE="${2:?missing profile}"; shift 2 ;;
    --registry)        REGISTRY="${2:?missing registry}"; shift 2 ;;
    --tag)             IMAGE_TAG="${2:?missing tag}"; shift 2 ;;
    --platforms)       PLATFORMS="${2:?missing platforms}"; shift 2 ;;
    --build)           DO_BUILD=1; shift ;;
    --push)            DO_BUILD=1; DO_PUSH=1; shift ;;
    --k3s-import)      DO_BUILD=1; K3S_IMPORT=1; shift ;;
    --domain)          DOMAIN="${2:?missing domain}"; shift 2 ;;
    --with-datastores) FORCE_DATASTORES="yes"; shift ;;
    --skip-datastores) FORCE_DATASTORES="no"; shift ;;
    --skip-hardening)  SKIP_HARDENING=1; shift ;;
    --skip-ingress)    SKIP_INGRESS=1; shift ;;
    --dry-run)         DRY_RUN=1; shift ;;
    -h|--help)         usage; exit 0 ;;
    -*)                die "Unknown option: $1 (use --help)" ;;
    *)                 SERVICES_ARGS+=("$1"); shift ;;
  esac
done

case "$PROFILE" in ha|pi) ;; *) die "Invalid --profile '$PROFILE'. Use ha or pi." ;; esac

if [[ "${ACTION}" == "list" ]]; then
  print_service_table
  exit 0
fi

if [[ "${ACTION}" != "status" ]]; then
  if [[ "${#SERVICES_ARGS[@]}" -eq 0 && "${ACTION}" == "health" ]]; then
    SERVICES_ARGS=(all)
  fi
  resolve_services "${SERVICES_ARGS[@]}"
fi

need_cmd kubectl

build_images() {
  [[ "${DO_BUILD}" -eq 1 ]] || return 0
  need_cmd docker
  local s bin sdir ctx img
  for s in "${RESOLVED_SERVICES[@]}"; do
    bin="$(svc_binary "$s")"
    sdir="${ROOT_DIR}/$(svc_dir "$s")"
    ctx="${ROOT_DIR}/$(svc_build_context "$s")"
    img="${REGISTRY}/${bin}:${IMAGE_TAG}"

    if [[ "${DO_PUSH}" -eq 1 ]]; then
      step "Building & pushing multi-arch image (${PLATFORMS}): ${img}"
      run_cmd docker buildx build \
        --platform "${PLATFORMS}" \
        -t "${img}" \
        --push \
        -f "${sdir}/Dockerfile" "${ctx}"
    elif [[ "${K3S_IMPORT}" -eq 1 ]]; then
      step "Building local image & importing directly into K3s containerd: ${img}"
      run_cmd docker build -t "${img}" -f "${sdir}/Dockerfile" "${ctx}"
      if [[ "${DRY_RUN}" == "1" ]]; then
        info "[DRY-RUN] Would pipe: docker save ${img} | sudo k3s ctr images import -"
      else
        docker save "${img}" | sudo k3s ctr images import -
        ok "Imported ${img} into K3s containerd (imagePullPolicy=IfNotPresent)."
      fi
    else
      step "Building local image: ${img}"
      run_cmd docker build -t "${img}" -f "${sdir}/Dockerfile" "${ctx}"
    fi
  done
}

apply_rendered_manifest() {
  local file="$1"
  if [[ "${DRY_RUN}" == "1" ]]; then
    info "[DRY-RUN] kubectl apply -n ${NAMESPACE} (rendered from ${file}, registry=${REGISTRY}, tag=${IMAGE_TAG})"
    return 0
  fi
  sed \
    -e "s|ghcr.io/the-real-dilly/|${REGISTRY}/|g" \
    -e "s|:latest|:${IMAGE_TAG}|g" \
    -e "s|namespace: dilly-gaming|namespace: ${NAMESPACE}|g" \
    -e "s|apibuild.dillonmay.com|${DOMAIN}|g" \
    "${file}" | kubectl apply -f -
}

deploy_datastores() {
  step "Deploying PostgreSQL 16 & Redis 7 (${PROFILE} profile)"
  apply_rendered_manifest "${ROOT_DIR}/deploy/k8s/postgres-ha.yaml"
  apply_rendered_manifest "${ROOT_DIR}/deploy/k8s/redis-ha.yaml"
  # nightly pg_dump CronJob + backup PVC (see deploy/README.md "Backups")
  apply_rendered_manifest "${ROOT_DIR}/deploy/k8s/postgres-backup.yaml"

  if [[ "${PROFILE}" == "pi" ]]; then
    info "Applying Raspberry Pi single-node sizing to PostgreSQL & Redis (1 replica, lightweight RAM)..."
    run_cmd kubectl -n "${NAMESPACE}" scale statefulset postgres-ha --replicas=1
    run_cmd kubectl -n "${NAMESPACE}" scale statefulset redis-ha --replicas=1
    run_cmd kubectl -n "${NAMESPACE}" patch statefulset postgres-ha --type='json' \
      -p='[{"op":"replace","path":"/spec/template/spec/containers/0/resources/requests/memory","value":"128Mi"},{"op":"replace","path":"/spec/template/spec/containers/0/resources/limits/memory","value":"512Mi"}]'
    run_cmd kubectl -n "${NAMESPACE}" patch statefulset redis-ha --type='json' \
      -p='[{"op":"replace","path":"/spec/template/spec/containers/0/resources/requests/memory","value":"64Mi"},{"op":"replace","path":"/spec/template/spec/containers/0/resources/limits/memory","value":"256Mi"}]'
    run_cmd kubectl -n "${NAMESPACE}" delete pdb postgres-ha-pdb redis-ha-pdb --ignore-not-found=true
  fi

  if [[ "${DRY_RUN}" != "1" ]]; then
    info "Waiting for PostgreSQL & Redis pods to become Ready..."
    kubectl -n "${NAMESPACE}" rollout status statefulset/postgres-ha --timeout=180s
    kubectl -n "${NAMESPACE}" rollout status statefulset/redis-ha --timeout=180s
  fi
}

do_deploy() {
  build_images

  if [[ "${SKIP_HARDENING}" -eq 0 ]]; then
    step "Ensuring Namespace & Cluster Hardening (${NAMESPACE})"
    local hargs=(--namespace "${NAMESPACE}")
    [[ "${DRY_RUN}" == "1" ]] && hargs+=(--dry-run)
    bash "${SCRIPT_DIR}/harden-k8s-cluster.sh" "${hargs[@]}"
  else
    run_cmd kubectl apply -f "${ROOT_DIR}/deploy/k8s/namespace.yaml"
  fi

  local need_db=0
  if [[ "${FORCE_DATASTORES}" == "yes" ]]; then
    need_db=1
  elif [[ "${FORCE_DATASTORES}" == "no" ]]; then
    need_db=0
  elif any_needs_db "${RESOLVED_SERVICES[@]}"; then
    need_db=1
  fi

  if [[ "${need_db}" -eq 1 ]]; then
    deploy_datastores
  else
    info "Selected backends (${RESOLVED_SERVICES[*]}) are zero-dependency — skipping PostgreSQL & Redis!"
  fi

  local s bin manifest
  for s in "${RESOLVED_SERVICES[@]}"; do
    bin="$(svc_binary "$s")"
    manifest="${ROOT_DIR}/$(svc_k8s_manifest "$s")"
    step "Deploying ${s} (${bin}) to namespace ${NAMESPACE} [profile=${PROFILE}]"
    apply_rendered_manifest "${manifest}"

    if [[ "${PROFILE}" == "pi" ]] && svc_multi_replica "$s"; then
      info "Applying Raspberry Pi sizing to ${bin} (1 replica, removing HA HPA/PDB)..."
      run_cmd kubectl -n "${NAMESPACE}" delete hpa "${bin}-hpa" --ignore-not-found=true
      run_cmd kubectl -n "${NAMESPACE}" delete pdb "${bin}-pdb" --ignore-not-found=true
      run_cmd kubectl -n "${NAMESPACE}" scale deployment "${bin}" --replicas=1
    fi

    if [[ "${DRY_RUN}" != "1" ]]; then
      kubectl -n "${NAMESPACE}" rollout status "deployment/${bin}" --timeout=180s
      ok "${bin} rolled out and passing readiness probes!"
    fi
  done

  if [[ "${SKIP_INGRESS}" -eq 0 ]]; then
    step "Applying Hardened NGINX Ingress (host=${DOMAIN})"
    apply_rendered_manifest "${ROOT_DIR}/deploy/k8s/ingress.yaml"
  fi

  step "Deployment Complete!"
  if [[ "${DRY_RUN}" != "1" ]]; then
    kubectl -n "${NAMESPACE}" get pods,svc,ingress -o wide
  fi
}

case "${ACTION}" in
  deploy)
    do_deploy
    ;;
  status)
    step "Kubernetes Status (${NAMESPACE})"
    kubectl -n "${NAMESPACE}" get pods,deployments,statefulsets,svc,hpa,pdb,ingress,networkpolicies
    ;;
  health)
    step "Checking Pod Readiness & Endpoints (${RESOLVED_SERVICES[*]})"
    failures=0
    for s in "${RESOLVED_SERVICES[@]}"; do
      bin="$(svc_binary "$s")"
      ready="$(kubectl -n "${NAMESPACE}" get deployment "${bin}" -o jsonpath='{.status.readyReplicas}' 2>/dev/null || echo 0)"
      desired="$(kubectl -n "${NAMESPACE}" get deployment "${bin}" -o jsonpath='{.spec.replicas}' 2>/dev/null || echo 0)"
      if [[ -n "$ready" && "$ready" -ge 1 && "$ready" == "$desired" ]]; then
        ok "${bin}: ${ready}/${desired} replicas Ready"
      else
        err "${bin}: ${ready:-0}/${desired:-0} replicas Ready"
        failures=$((failures + 1))
      fi
    done
    [[ "$failures" -eq 0 ]]
    ;;
  logs)
    [[ "${#RESOLVED_SERVICES[@]}" -eq 1 ]] || die "logs takes a single service name (e.g. $0 logs dilly-exchange)"
    bin="$(svc_binary "${RESOLVED_SERVICES[0]}")"
    exec kubectl -n "${NAMESPACE}" logs -f -l "app=${bin}" --tail=100 --max-log-requests=6
    ;;
  rollback)
    [[ "${#RESOLVED_SERVICES[@]}" -eq 1 ]] || die "rollback takes a single service name (e.g. $0 rollback dilly-exchange)"
    bin="$(svc_binary "${RESOLVED_SERVICES[0]}")"
    step "Rolling back deployment/${bin} in ${NAMESPACE}"
    run_cmd kubectl -n "${NAMESPACE}" rollout undo "deployment/${bin}"
    [[ "${DRY_RUN}" != "1" ]] && kubectl -n "${NAMESPACE}" rollout status "deployment/${bin}" --timeout=120s
    ok "Rolled back ${bin}."
    ;;
  delete)
    step "Deleting (${RESOLVED_SERVICES[*]}) from namespace ${NAMESPACE}"
    for s in "${RESOLVED_SERVICES[@]}"; do
      manifest="${ROOT_DIR}/$(svc_k8s_manifest "$s")"
      run_cmd kubectl -n "${NAMESPACE}" delete -f "${manifest}" --ignore-not-found=true
      ok "Deleted ${s}."
    done
    ;;
esac
