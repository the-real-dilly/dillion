#!/usr/bin/env bash
# ============================================================================
# Dilly Gaming — Kubernetes Cluster Hardening & Security Compliance Audit
# Works on ANY Kubernetes cluster (K3s, Raspberry Pi cluster, kubeadm, EKS/GKE)
#
# Applies:
#   - Pod Security Standards labels on dilly-gaming namespace
#   - Zero-Trust NetworkPolicies (default-deny + least-privilege service rules)
#   - Least-privilege RBAC + disabled automountServiceAccountToken (including default SA)
#   - LimitRange & ResourceQuota anti-OOM/DoS guardrails
#   - Automatic generation of cryptographically strong Secrets (replaces placeholders!)
#   - Optional --audit mode verifying cluster + host CIS security posture
# ============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/common.sh
source "${SCRIPT_DIR}/lib/common.sh"

ROOT_DIR="$(repo_root)"
NAMESPACE="dilly-gaming"
DO_AUDIT=0
ONLY_AUDIT=0
ROTATE_SECRETS=0
SKIP_NETPOL=0

usage() {
  cat <<'EOF'
Usage: ./deploy/scripts/harden-k8s-cluster.sh [OPTIONS]

Hardens an existing Kubernetes cluster for Dilly Gaming workloads and optionally
runs a live security compliance audit across the cluster and host OS.

Options:
  --namespace <ns>    Target namespace (default: dilly-gaming)
  --rotate-secrets    Force-regenerate strong random Postgres/Redis/Session secrets
  --skip-netpol       Skip NetworkPolicies (only if CNI lacks NetworkPolicy support)
  --audit             Run compliance audit after applying hardening
  --audit-only        Only run compliance audit (makes zero changes)
  --dry-run           Preview kubectl actions without modifying the cluster
  -h, --help          Show this help

Examples:
  ./deploy/scripts/harden-k8s-cluster.sh --audit
  ./deploy/scripts/harden-k8s-cluster.sh --audit-only
  ./deploy/scripts/harden-k8s-cluster.sh --rotate-secrets
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --namespace)      NAMESPACE="${2:?missing namespace}"; shift 2 ;;
    --rotate-secrets) ROTATE_SECRETS=1; shift ;;
    --skip-netpol)    SKIP_NETPOL=1; shift ;;
    --audit)          DO_AUDIT=1; shift ;;
    --audit-only)     DO_AUDIT=1; ONLY_AUDIT=1; shift ;;
    --dry-run)        DRY_RUN=1; shift ;;
    -h|--help)        usage; exit 0 ;;
    *)                die "Unknown option: $1 (use --help)" ;;
  esac
done

need_cmd kubectl

apply_ns_manifest() {
  local file="$1"
  if [[ "${DRY_RUN}" == "1" ]]; then
    info "[DRY-RUN] kubectl apply -n ${NAMESPACE} (rendered from ${file})"
    return 0
  fi
  sed -e "s|namespace: dilly-gaming|namespace: ${NAMESPACE}|g" \
      -e "s|name: dilly-gaming$|name: ${NAMESPACE}|g" \
      "${file}" | kubectl apply -f -
}

apply_hardening() {
  step "1/5 — Enforcing Namespace & Pod Security Admission Labels (${NAMESPACE})"
  apply_ns_manifest "${ROOT_DIR}/deploy/k8s/namespace.yaml"
  run_cmd kubectl label namespace "${NAMESPACE}" \
    pod-security.kubernetes.io/enforce=baseline \
    pod-security.kubernetes.io/audit=restricted \
    pod-security.kubernetes.io/warn=restricted \
    --overwrite

  step "2/5 — Applying Least-Privilege RBAC & Disabling Default ServiceAccount Token Automount"
  apply_ns_manifest "${ROOT_DIR}/deploy/k8s/hardening/rbac.yaml"
  run_cmd kubectl -n "${NAMESPACE}" patch serviceaccount default \
    -p '{"automountServiceAccountToken": false}'

  step "3/5 — Applying LimitRange & ResourceQuota Guardrails"
  apply_ns_manifest "${ROOT_DIR}/deploy/k8s/hardening/limit-range-quota.yaml"

  if [[ "${SKIP_NETPOL}" -eq 0 ]]; then
    step "4/5 — Applying Zero-Trust NetworkPolicies"
    apply_ns_manifest "${ROOT_DIR}/deploy/k8s/hardening/network-policies.yaml"
  else
    warn "Skipping NetworkPolicies (--skip-netpol set)."
  fi

  step "5/5 — Provisioning Strong Random Production Secrets (dilly-ha-secrets)"
  local need_create=0
  if [[ "${ROTATE_SECRETS}" -eq 1 ]]; then
    need_create=1
  elif ! kubectl -n "${NAMESPACE}" get secret dilly-ha-secrets >/dev/null 2>&1; then
    need_create=1
  else
    local cur_pg
    cur_pg="$(kubectl -n "${NAMESPACE}" get secret dilly-ha-secrets -o jsonpath='{.data.POSTGRES_PASSWORD}' 2>/dev/null | base64 -d 2>/dev/null || true)"
    if [[ "${cur_pg}" == *"CHANGE_ME"* || -z "${cur_pg}" ]]; then
      warn "Detected placeholder password in dilly-ha-secrets — replacing with cryptographically strong random secrets!"
      need_create=1
    else
      ok "Secret 'dilly-ha-secrets' already configured with non-placeholder credentials."
    fi
  fi

  if [[ "${need_create}" -eq 1 ]]; then
    if [[ "${DRY_RUN}" == "1" ]]; then
      info "[DRY-RUN] Would generate random POSTGRES_PASSWORD, REDIS_PASSWORD, DILLY_SESSION_SECRET, DILLY_AUTH_JWT_SECRET and DILLY_DATA_KEY into Secret dilly-ha-secrets"
    else
      local pg_pass redis_pass sess_secret jwt_secret
      pg_pass="$(gen_secret 24)"
      redis_pass="$(gen_secret 24)"
      sess_secret="$(gen_secret 32)"
      jwt_secret="$(gen_secret 32)"
      # Never rotate the data-at-rest key here: values encrypted with it would become unreadable.
      local data_key
      data_key="$(kubectl -n "${NAMESPACE}" get secret dilly-ha-secrets -o jsonpath='{.data.DILLY_DATA_KEY}' 2>/dev/null | base64 -d 2>/dev/null || true)"
      [[ -n "${data_key}" ]] || data_key="$(gen_secret 32)"
      kubectl -n "${NAMESPACE}" create secret generic dilly-ha-secrets \
        --from-literal=POSTGRES_USER="dilly" \
        --from-literal=POSTGRES_PASSWORD="${pg_pass}" \
        --from-literal=POSTGRES_DB="dillygaming" \
        --from-literal=REDIS_PASSWORD="${redis_pass}" \
        --from-literal=DATABASE_URL="postgres://dilly:${pg_pass}@postgres-ha-primary.${NAMESPACE}.svc.cluster.local:5432/dillygaming" \
        --from-literal=REDIS_URL="redis://:${redis_pass}@redis-ha.${NAMESPACE}.svc.cluster.local:6379" \
        --from-literal=DILLY_SESSION_SECRET="${sess_secret}" \
        --from-literal=DILLY_AUTH_JWT_SECRET="${jwt_secret}" \
        --from-literal=DILLY_DATA_KEY="${data_key}" \
        --dry-run=client -o yaml | kubectl apply -f -
      ok "Created/rotated strong random 'dilly-ha-secrets' in namespace '${NAMESPACE}'."
    fi
  fi
}

run_audit() {
  step "Running Dilly Gaming Kubernetes & Host Security Compliance Audit"
  local pass=0 warn_cnt=0 fail=0

  check_ok()   { ok   "PASS: $*"; pass=$((pass + 1)); }
  check_warn() { warn "WARN: $*"; warn_cnt=$((warn_cnt + 1)); }
  check_fail() { err  "FAIL: $*"; fail=$((fail + 1)); }

  # 1. Namespace Pod Security labels
  local pss
  pss="$(kubectl get ns "${NAMESPACE}" -o jsonpath='{.metadata.labels.pod-security\.kubernetes\.io/enforce}' 2>/dev/null || true)"
  if [[ "$pss" == "baseline" || "$pss" == "restricted" ]]; then
    check_ok "Namespace '${NAMESPACE}' enforces Pod Security Standard: ${pss}"
  else
    check_fail "Namespace '${NAMESPACE}' missing pod-security.kubernetes.io/enforce label!"
  fi

  # 2. Default-deny NetworkPolicy present
  if kubectl -n "${NAMESPACE}" get networkpolicy default-deny-all >/dev/null 2>&1; then
    check_ok "Zero-Trust NetworkPolicy 'default-deny-all' is present in ${NAMESPACE}"
  else
    check_fail "Missing 'default-deny-all' NetworkPolicy in ${NAMESPACE}!"
  fi

  # 3. Default ServiceAccount token automount disabled
  local sa_auto
  sa_auto="$(kubectl -n "${NAMESPACE}" get sa default -o jsonpath='{.automountServiceAccountToken}' 2>/dev/null || true)"
  if [[ "$sa_auto" == "false" ]]; then
    check_ok "Default ServiceAccount has automountServiceAccountToken=false"
  else
    check_warn "Default ServiceAccount automountServiceAccountToken is not explicitly false"
  fi

  # 4. Placeholder secrets check
  local pg_val
  pg_val="$(kubectl -n "${NAMESPACE}" get secret dilly-ha-secrets -o jsonpath='{.data.POSTGRES_PASSWORD}' 2>/dev/null | base64 -d 2>/dev/null || true)"
  if [[ -z "$pg_val" ]]; then
    check_warn "Secret 'dilly-ha-secrets' not found yet (fine if only zero-dep backends are deployed)"
  elif [[ "$pg_val" == *"CHANGE_ME"* ]]; then
    check_fail "Secret 'dilly-ha-secrets' STILL contains placeholder CHANGE_ME password!"
  else
    check_ok "Secret 'dilly-ha-secrets' uses non-placeholder credentials"
  fi

  # 5. Check running game backend pods for privileged/root containers
  local priv_pods
  priv_pods="$(kubectl -n "${NAMESPACE}" get pods -l dilly.role=game-backend \
    -o jsonpath='{range .items[*]}{.metadata.name}:{range .spec.containers[*]}{.securityContext.privileged}/{.securityContext.allowPrivilegeEscalation}/{.securityContext.readOnlyRootFilesystem} {end}{"\n"}{end}' 2>/dev/null || true)"
  if [[ -z "$priv_pods" ]]; then
    check_warn "No game-backend pods currently running in ${NAMESPACE}"
  elif echo "$priv_pods" | grep -q "true/"; then
    check_fail "Privileged container detected in game-backend pods!"
  else
    check_ok "All running game-backend pods enforce non-privileged hardened securityContexts"
  fi

  # 6. ResourceQuota & LimitRange
  if kubectl -n "${NAMESPACE}" get resourcequota dilly-namespace-quota >/dev/null 2>&1 \
     && kubectl -n "${NAMESPACE}" get limitrange dilly-container-limits >/dev/null 2>&1; then
    check_ok "ResourceQuota and LimitRange guardrails are active in ${NAMESPACE}"
  else
    check_warn "ResourceQuota or LimitRange missing in ${NAMESPACE}"
  fi

  # 7. Host-level quick checks (if running on a cluster node)
  if [[ -f /etc/rancher/k3s/k3s.yaml ]]; then
    local mode
    mode="$(stat -c '%a' /etc/rancher/k3s/k3s.yaml 2>/dev/null || true)"
    if [[ "$mode" == "600" ]]; then
      check_ok "K3s kubeconfig /etc/rancher/k3s/k3s.yaml has strict 600 permissions"
    else
      check_fail "K3s kubeconfig permissions are ${mode} (should be 600)!"
    fi
  fi
  if command -v ufw >/dev/null 2>&1; then
    if ufw status 2>/dev/null | grep -qi "Status: active"; then
      check_ok "Host firewall (UFW) is active"
    else
      check_warn "Host firewall (UFW) is inactive or requires sudo to inspect"
    fi
  fi

  printf '\n%bAudit Summary:%b %d PASS, %d WARN, %d FAIL\n' "$C_BOLD" "$C_RESET" "$pass" "$warn_cnt" "$fail"
  [[ "$fail" -eq 0 ]]
}

if [[ "${ONLY_AUDIT}" -eq 0 ]]; then
  apply_hardening
fi

if [[ "${DO_AUDIT}" -eq 1 ]]; then
  run_audit
fi
