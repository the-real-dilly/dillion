#!/usr/bin/env bash
# ============================================================================
# Dilly Gaming — Hardened Kubernetes Installer (K3s OR Upstream kubeadm)
# Supports ARM64 (Raspberry Pi 4/5 64-bit) and AMD64 Linux servers!
#
# Built-in CIS Kubernetes Benchmark hardening:
#   - Secrets encryption at rest (AES-CBC)
#   - Kubernetes Audit Logging with structured audit-policy.yaml
#   - anonymous-auth=false & profiling=false on control-plane components
#   - protect-kernel-defaults=true + Pod Security Admission config
#   - Locked-down PKI & kubeconfig file permissions (chmod 600)
#   - Optional hardened add-ons: ingress-nginx, cert-manager, metrics-server,
#     and Let's Encrypt ClusterIssuer
# ============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/common.sh
source "${SCRIPT_DIR}/lib/common.sh"

ENGINE="k3s"            # k3s | kubeadm
ROLE="control-plane"    # control-plane | worker
HA_INIT=0
SERVER_URL=""
JOIN_TOKEN=""
TLS_SAN=""
POD_CIDR="10.42.0.0/16"
SVC_CIDR="10.43.0.0/16"
K8S_MINOR="1.31"
INSTALL_ADDONS=0
ACME_EMAIL=""
SKIP_HOST_HARDEN=0

usage() {
  cat <<'EOF'
Usage: sudo ./deploy/scripts/install-k8s.sh [OPTIONS]

Installs and CIS-hardens a Kubernetes control-plane or worker node using
K3s (recommended for Raspberry Pi & lightweight clusters) or kubeadm.

Options:
  --engine <k3s|kubeadm>    Kubernetes distribution (default: k3s)
  --role <role>             Node role: control-plane (default) | worker
  --ha-init                 Initialize embedded etcd HA cluster (K3s multi-control-plane)
  --server-url <url>        Control-plane URL when joining worker/extra server (e.g. https://10.0.0.10:6443)
  --token <token>           Cluster join token (for worker or extra HA control-plane)
  --tls-san <host-or-ip>    Extra TLS SAN (domain or public IP, e.g. apibuild.dillonmay.com)
  --pod-cidr <cidr>         Pod CIDR (default: 10.42.0.0/16; for kubeadm+Calico use 192.168.0.0/16)
  --k8s-version <minor>     kubeadm minor version (default: 1.31)
  --install-addons          Install ingress-nginx, cert-manager, metrics-server
  --acme-email <email>      Also create letsencrypt-prod ClusterIssuer (requires --install-addons)
  --skip-host-harden        Skip automatic call to harden-linux-server.sh
  --dry-run                 Print actions without modifying the system
  -h, --help                Show this help

Examples:
  # 1. Single-node or first HA Raspberry Pi / VPS control-plane (K3s + ingress-nginx + cert-manager):
  sudo ./deploy/scripts/install-k8s.sh --engine k3s --role control-plane --ha-init \
    --tls-san apibuild.dillonmay.com --install-addons --acme-email ops@dillonmay.com

  # 2. Join a second Raspberry Pi as a K3s worker node:
  sudo ./deploy/scripts/install-k8s.sh --engine k3s --role worker \
    --server-url https://192.168.1.10:6443 --token <NODE_TOKEN>

  # 3. Full upstream kubeadm hardened control-plane with Calico CNI:
  sudo ./deploy/scripts/install-k8s.sh --engine kubeadm --role control-plane \
    --tls-san apibuild.dillonmay.com --install-addons
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --engine)           ENGINE="${2:?missing engine}"; shift 2 ;;
    --role)             ROLE="${2:?missing role}"; shift 2 ;;
    --ha-init)          HA_INIT=1; shift ;;
    --server-url)       SERVER_URL="${2:?missing server-url}"; shift 2 ;;
    --token)            JOIN_TOKEN="${2:?missing token}"; shift 2 ;;
    --tls-san)          TLS_SAN="${2:?missing tls-san}"; shift 2 ;;
    --pod-cidr)         POD_CIDR="${2:?missing pod-cidr}"; shift 2 ;;
    --k8s-version)      K8S_MINOR="${2:?missing k8s-version}"; shift 2 ;;
    --install-addons)   INSTALL_ADDONS=1; shift ;;
    --acme-email)       ACME_EMAIL="${2:?missing acme-email}"; shift 2 ;;
    --skip-host-harden) SKIP_HOST_HARDEN=1; shift ;;
    --dry-run)          DRY_RUN=1; shift ;;
    -h|--help)          usage; exit 0 ;;
    *)                  die "Unknown option: $1 (use --help)" ;;
  esac
done

case "$ENGINE" in k3s|kubeadm) ;; *) die "Invalid --engine '$ENGINE'. Use k3s or kubeadm." ;; esac
case "$ROLE" in control-plane|worker) ;; *) die "Invalid --role '$ROLE'. Use control-plane or worker." ;; esac

if [[ "${DRY_RUN}" != "1" ]]; then
  need_root "$@"
fi

ARCH="$(detect_arch)"
step "Installing Hardened Kubernetes (engine=${ENGINE}, role=${ROLE}, arch=${ARCH}, dry_run=${DRY_RUN})"

# 1. Harden underlying Linux server first (unless explicitly skipped)
if [[ "${SKIP_HOST_HARDEN}" -eq 0 ]]; then
  info "Running underlying host hardening for role=${ROLE}..."
  harden_args=(--role "${ROLE}")
  [[ "${DRY_RUN}" == "1" ]] && harden_args+=(--dry-run)
  bash "${SCRIPT_DIR}/harden-linux-server.sh" "${harden_args[@]}"
fi

write_audit_policy() {
  local dest="$1"
  if [[ "${DRY_RUN}" == "1" ]]; then
    info "[DRY-RUN] Would write CIS Kubernetes audit policy to ${dest}"
    return 0
  fi
  mkdir -p "$(dirname "$dest")"
  cat > "$dest" <<'EOF'
apiVersion: audit.k8s.io/v1
kind: Policy
omitStages:
  - "RequestReceived"
rules:
  - level: None
    resources:
      - group: ""
        resources: ["events"]
  - level: Metadata
    resources:
      - group: ""
        resources: ["secrets", "configmaps", "tokenreviews"]
  - level: RequestResponse
    verbs: ["create", "update", "patch", "delete"]
    resources:
      - group: ""
        resources: ["pods", "services", "serviceaccounts"]
      - group: "rbac.authorization.k8s.io"
        resources: ["roles", "rolebindings", "clusterroles", "clusterrolebindings"]
      - group: "networking.k8s.io"
        resources: ["networkpolicies", "ingresses"]
  - level: Metadata
    omitStages:
      - "RequestReceived"
EOF
  chmod 600 "$dest"
  ok "Wrote CIS Kubernetes audit policy: ${dest}"
}

write_psa_config() {
  local dest="$1"
  if [[ "${DRY_RUN}" == "1" ]]; then
    info "[DRY-RUN] Would write PodSecurityConfiguration to ${dest}"
    return 0
  fi
  mkdir -p "$(dirname "$dest")"
  cat > "$dest" <<'EOF'
apiVersion: apiserver.config.k8s.io/v1
kind: AdmissionConfiguration
plugins:
  - name: PodSecurity
    configuration:
      apiVersion: pod-security.admission.config.k8s.io/v1
      kind: PodSecurityConfiguration
      defaults:
        enforce: "baseline"
        enforce-version: "latest"
        audit: "restricted"
        audit-version: "latest"
        warn: "restricted"
        warn-version: "latest"
      exemptions:
        namespaces: ["kube-system", "ingress-nginx", "cert-manager"]
EOF
  chmod 600 "$dest"
  ok "Wrote cluster-wide Pod Security Admission config: ${dest}"
}

# ============================================================================
# ENGINE A: K3s (Recommended for Raspberry Pi 4/5 & Lightweight HA Clusters)
# ============================================================================
install_k3s() {
  step "Configuring CIS-Hardened K3s (${ROLE})"

  if is_raspberry_pi && [[ "${DRY_RUN}" != "1" ]]; then
    if ! grep -q "memory" /proc/cgroups 2>/dev/null || [[ "$(awk '$1=="memory"{print $4}' /proc/cgroups 2>/dev/null || echo 0)" == "0" ]]; then
      die "Raspberry Pi memory cgroup is NOT active yet! Reboot the Pi first (cmdline.txt was updated) and re-run this script."
    fi
  fi

  if [[ "${ROLE}" == "control-plane" ]]; then
    write_audit_policy "/var/lib/rancher/k3s/server/audit.yaml"
    write_psa_config   "/var/lib/rancher/k3s/server/psa.yaml"

    if [[ "${DRY_RUN}" != "1" ]]; then
      mkdir -p /etc/rancher/k3s /var/lib/rancher/k3s/server/logs
      chmod 700 /var/lib/rancher/k3s/server/logs
      {
        echo "# Managed by Dilly Gaming install-k8s.sh (CIS-Hardened K3s)"
        echo "write-kubeconfig-mode: \"0600\""
        echo "protect-kernel-defaults: true"
        echo "secrets-encryption: true"
        echo "cluster-cidr: \"${POD_CIDR}\""
        echo "service-cidr: \"${SVC_CIDR}\""
        echo "disable:"
        echo "  - traefik"
        if [[ "${HA_INIT}" -eq 1 && -z "${SERVER_URL}" ]]; then
          echo "cluster-init: true"
        fi
        if [[ -n "${SERVER_URL}" ]]; then
          echo "server: \"${SERVER_URL}\""
        fi
        if [[ -n "${JOIN_TOKEN}" ]]; then
          echo "token: \"${JOIN_TOKEN}\""
        fi
        if [[ -n "${TLS_SAN}" ]]; then
          echo "tls-san:"
          echo "  - \"${TLS_SAN}\""
        fi
        cat <<'EOF'
kube-apiserver-arg:
  - "anonymous-auth=false"
  - "profiling=false"
  - "audit-log-path=/var/lib/rancher/k3s/server/logs/audit.log"
  - "audit-policy-file=/var/lib/rancher/k3s/server/audit.yaml"
  - "audit-log-maxage=30"
  - "audit-log-maxbackup=10"
  - "audit-log-maxsize=100"
  - "admission-control-config-file=/var/lib/rancher/k3s/server/psa.yaml"
  - "tls-min-version=VersionTLS12"
kube-controller-manager-arg:
  - "profiling=false"
  - "terminated-pod-gc-threshold=100"
  - "use-service-account-credentials=true"
kube-scheduler-arg:
  - "profiling=false"
kubelet-arg:
  - "protect-kernel-defaults=true"
  - "streaming-connection-idle-timeout=5m"
  - "make-iptables-util-chains=true"
  - "event-qps=0"
EOF
      } > /etc/rancher/k3s/config.yaml
      chmod 600 /etc/rancher/k3s/config.yaml
    else
      info "[DRY-RUN] Would write CIS-hardened /etc/rancher/k3s/config.yaml"
    fi

    if [[ "${DRY_RUN}" == "1" ]]; then
      info "[DRY-RUN] Would run: curl -sfL https://get.k3s.io | sh -s - server"
    else
      curl -sfL https://get.k3s.io | sh -s - server
      chmod 600 /etc/rancher/k3s/k3s.yaml 2>/dev/null || true
      chmod 700 /var/lib/rancher/k3s/server/db/etcd 2>/dev/null || true

      # Copy kubeconfig to invoking sudo user's ~/.kube/config safely
      if [[ -n "${SUDO_USER:-}" && -d "/home/${SUDO_USER}" ]]; then
        mkdir -p "/home/${SUDO_USER}/.kube"
        cp /etc/rancher/k3s/k3s.yaml "/home/${SUDO_USER}/.kube/config"
        chown -R "${SUDO_USER}:${SUDO_USER}" "/home/${SUDO_USER}/.kube"
        chmod 600 "/home/${SUDO_USER}/.kube/config"
        ok "Installed kubeconfig to /home/${SUDO_USER}/.kube/config (chmod 600)."
      fi
      export KUBECONFIG=/etc/rancher/k3s/k3s.yaml
      ok "K3s CIS-hardened control-plane installed!"
      info "Worker Join Token (keep secret): $(cat /var/lib/rancher/k3s/server/node-token 2>/dev/null || echo 'see /var/lib/rancher/k3s/server/node-token')"
    fi
  else
    [[ -n "${SERVER_URL}" && -n "${JOIN_TOKEN}" ]] || die "Worker join requires --server-url and --token"
    if [[ "${DRY_RUN}" != "1" ]]; then
      mkdir -p /etc/rancher/k3s
      cat > /etc/rancher/k3s/config.yaml <<EOF
server: "${SERVER_URL}"
token: "${JOIN_TOKEN}"
protect-kernel-defaults: true
kubelet-arg:
  - "protect-kernel-defaults=true"
  - "streaming-connection-idle-timeout=5m"
  - "make-iptables-util-chains=true"
EOF
      chmod 600 /etc/rancher/k3s/config.yaml
      curl -sfL https://get.k3s.io | sh -s - agent
      ok "K3s CIS-hardened worker joined ${SERVER_URL}!"
    else
      info "[DRY-RUN] Would write /etc/rancher/k3s/config.yaml and run K3s agent joining ${SERVER_URL}"
    fi
  fi
}

# ============================================================================
# ENGINE B: Upstream Vanilla Kubernetes (kubeadm + containerd + Calico CNI)
# ============================================================================
install_kubeadm() {
  step "Installing containerd + kubeadm ${K8S_MINOR} (${ROLE})"

  run_cmd env DEBIAN_FRONTEND=noninteractive apt-get update -qq
  run_cmd env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq containerd apt-transport-https curl gpg

  if [[ "${DRY_RUN}" != "1" ]]; then
    mkdir -p /etc/containerd
    containerd config default > /etc/containerd/config.toml
    sed -i 's/SystemdCgroup = false/SystemdCgroup = true/' /etc/containerd/config.toml
    systemctl enable --now containerd
    systemctl restart containerd

    mkdir -p -m 755 /etc/apt/keyrings
    curl -fsSL "https://pkgs.k8s.io/core:/stable:/v${K8S_MINOR}/deb/Release.key" \
      | gpg --dearmor --yes -o /etc/apt/keyrings/kubernetes-apt-keyring.gpg
    echo "deb [signed-by=/etc/apt/keyrings/kubernetes-apt-keyring.gpg] https://pkgs.k8s.io/core:/stable:/v${K8S_MINOR}/deb/ /" \
      > /etc/apt/sources.list.d/kubernetes.list

    apt-get update -qq
    apt-get install -y -qq kubelet kubeadm kubectl
    apt-mark hold kubelet kubeadm kubectl
    systemctl enable --now kubelet
  else
    info "[DRY-RUN] Would configure containerd (SystemdCgroup=true) and install kubelet/kubeadm/kubectl v${K8S_MINOR}"
  fi

  if [[ "${ROLE}" == "worker" ]]; then
    info "Worker packages ready! Run the exact 'kubeadm join ...' command printed on your control-plane node."
    return 0
  fi

  write_audit_policy "/etc/kubernetes/audit-policy.yaml"
  write_psa_config   "/etc/kubernetes/psa-config.yaml"

  if [[ "${DRY_RUN}" != "1" ]]; then
    mkdir -p /etc/kubernetes/enc /var/log/kubernetes/audit
    chmod 700 /etc/kubernetes/enc /var/log/kubernetes/audit
    ENC_KEY="$(head -c 32 /dev/urandom | base64 -w 0)"
    cat > /etc/kubernetes/enc/encryption-config.yaml <<EOF
apiVersion: apiserver.config.k8s.io/v1
kind: EncryptionConfiguration
resources:
  - resources:
      - secrets
    providers:
      - aescbc:
          keys:
            - name: key1
              secret: ${ENC_KEY}
      - identity: {}
EOF
    chmod 600 /etc/kubernetes/enc/encryption-config.yaml

    local kubeadm_pod_cidr="${POD_CIDR}"
    [[ "${kubeadm_pod_cidr}" == "10.42.0.0/16" ]] && kubeadm_pod_cidr="192.168.0.0/16"

    cat > /etc/kubernetes/dilly-kubeadm-config.yaml <<EOF
apiVersion: kubeadm.k8s.io/v1beta3
kind: ClusterConfiguration
kubernetesVersion: stable-${K8S_MINOR}
networking:
  podSubnet: "${kubeadm_pod_cidr}"
  serviceSubnet: "${SVC_CIDR}"
apiServer:
  certSANs:
    - "${TLS_SAN:-$(hostname -f 2>/dev/null || hostname)}"
  extraArgs:
    anonymous-auth: "false"
    profiling: "false"
    encryption-provider-config: "/etc/kubernetes/enc/encryption-config.yaml"
    audit-policy-file: "/etc/kubernetes/audit-policy.yaml"
    audit-log-path: "/var/log/kubernetes/audit/audit.log"
    audit-log-maxage: "30"
    audit-log-maxbackup: "10"
    audit-log-maxsize: "100"
    admission-control-config-file: "/etc/kubernetes/psa-config.yaml"
    tls-min-version: "VersionTLS12"
  extraVolumes:
    - name: audit-policy
      hostPath: /etc/kubernetes/audit-policy.yaml
      mountPath: /etc/kubernetes/audit-policy.yaml
      readOnly: true
      pathType: File
    - name: audit-log
      hostPath: /var/log/kubernetes/audit
      mountPath: /var/log/kubernetes/audit
      pathType: DirectoryOrCreate
    - name: psa-config
      hostPath: /etc/kubernetes/psa-config.yaml
      mountPath: /etc/kubernetes/psa-config.yaml
      readOnly: true
      pathType: File
    - name: enc-config
      hostPath: /etc/kubernetes/enc
      mountPath: /etc/kubernetes/enc
      readOnly: true
      pathType: Directory
controllerManager:
  extraArgs:
    profiling: "false"
    bind-address: "127.0.0.1"
    terminated-pod-gc-threshold: "100"
scheduler:
  extraArgs:
    profiling: "false"
    bind-address: "127.0.0.1"
---
apiVersion: kubelet.config.k8s.io/v1beta1
kind: KubeletConfiguration
cgroupDriver: systemd
protectKernelDefaults: true
readOnlyPort: 0
streamingConnectionIdleTimeout: "5m"
EOF
    chmod 600 /etc/kubernetes/dilly-kubeadm-config.yaml

    kubeadm init --config /etc/kubernetes/dilly-kubeadm-config.yaml
    chmod 600 /etc/kubernetes/admin.conf /etc/kubernetes/manifests/*.yaml 2>/dev/null || true
    export KUBECONFIG=/etc/kubernetes/admin.conf

    if [[ -n "${SUDO_USER:-}" && -d "/home/${SUDO_USER}" ]]; then
      mkdir -p "/home/${SUDO_USER}/.kube"
      cp /etc/kubernetes/admin.conf "/home/${SUDO_USER}/.kube/config"
      chown -R "${SUDO_USER}:${SUDO_USER}" "/home/${SUDO_USER}/.kube"
      chmod 600 "/home/${SUDO_USER}/.kube/config"
    fi

    step "Installing Calico CNI (supports Kubernetes NetworkPolicies)"
    kubectl apply -f https://raw.githubusercontent.com/projectcalico/calico/v3.28.2/manifests/calico.yaml
    ok "Upstream kubeadm cluster initialized with CIS hardening + Calico CNI!"
    info "To allow pods on a single-node control-plane, run: kubectl taint nodes --all node-role.kubernetes.io/control-plane-"
  else
    info "[DRY-RUN] Would generate CIS kubeadm config, run kubeadm init, and install Calico CNI"
  fi
}

# ============================================================================
# OPTIONAL CLUSTER ADD-ONS (ingress-nginx, cert-manager, metrics-server)
# ============================================================================
install_cluster_addons() {
  [[ "${ROLE}" == "control-plane" ]] || return 0
  step "Installing Kubernetes Add-Ons (ingress-nginx, cert-manager, metrics-server)"
  run_cmd kubectl apply -f https://raw.githubusercontent.com/kubernetes/ingress-nginx/controller-v1.11.3/deploy/static/provider/cloud/deploy.yaml
  run_cmd kubectl apply -f https://github.com/cert-manager/cert-manager/releases/download/v1.16.1/cert-manager.yaml
  if [[ "${ENGINE}" == "kubeadm" ]]; then
    run_cmd kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml
  fi

  if [[ -n "${ACME_EMAIL}" ]]; then
    step "Creating Let's Encrypt production ClusterIssuer (${ACME_EMAIL})"
    if [[ "${DRY_RUN}" != "1" ]]; then
      kubectl -n cert-manager rollout status deployment/cert-manager-webhook --timeout=120s || true
      cat <<EOF | kubectl apply -f -
apiVersion: cert-manager.io/v1
kind: ClusterIssuer
metadata:
  name: letsencrypt-prod
spec:
  acme:
    email: ${ACME_EMAIL}
    server: https://acme-v02.api.letsencrypt.org/directory
    privateKeySecretRef:
      name: letsencrypt-prod-account-key
    solvers:
      - http01:
          ingress:
            ingressClassName: nginx
EOF
      ok "Created ClusterIssuer letsencrypt-prod."
    else
      info "[DRY-RUN] Would create ClusterIssuer letsencrypt-prod for ${ACME_EMAIL}"
    fi
  fi
}

if [[ "${ENGINE}" == "k3s" ]]; then
  install_k3s
else
  install_kubeadm
fi

if [[ "${INSTALL_ADDONS}" -eq 1 ]]; then
  install_cluster_addons
fi

step "Next Steps"
info "1. Apply cluster-level hardening (Zero-Trust NetworkPolicies, RBAC, Quotas, real Secrets):"
info "     ./deploy/scripts/harden-k8s-cluster.sh"
info "2. Deploy all or a single Dilly Gaming backend:"
info "     ./deploy/scripts/deploy-k8s.sh all --profile pi      # (or --profile ha)"
info "     ./deploy/scripts/deploy-k8s.sh dilly-exchange"
