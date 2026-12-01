#!/usr/bin/env bash
# ============================================================================
# Dilly Gaming — Underlying Linux / Raspberry Pi OS Server Hardening Script
# Target OS: Ubuntu 22.04/24.04, Debian 12 (Bookworm), Raspberry Pi OS (64-bit)
#
# Applies CIS-aligned host hardening before running Raspberry Pi standalone
# backends OR Kubernetes (K3s / kubeadm) control-plane & worker nodes:
#   - Unattended security updates
#   - Hardened SSH drop-in (verified with sshd -t; safe authorized_keys check)
#   - Role-based UFW firewall (default deny incoming)
#   - Fail2ban SSH brute-force protection
#   - Kernel & network sysctl hardening + high-concurrency WebSocket tuning
#   - auditd security watch rules (passwd, shadow, sudoers, sshd, kubernetes)
#   - Raspberry Pi auto-detection: enables memory cgroups, optional headless mode
#   - Kubernetes node prep: disables swap, enables br_netfilter & overlay modules
# ============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/common.sh
source "${SCRIPT_DIR}/lib/common.sh"

ROLE="pi-standalone"       # pi-standalone | control-plane | worker
SSH_PORT="22"
SSH_USER="${SUDO_USER:-}"
DISABLE_PASSWORD_AUTH=0
ALLOW_LAN_CIDR=""
HEADLESS_PI=0
OPEN_BACKEND_PORTS=0
K8S_DISABLE_SWAP=0

usage() {
  cat <<'EOF'
Usage: sudo ./deploy/scripts/harden-linux-server.sh [OPTIONS]

Hardens an Ubuntu, Debian, or Raspberry Pi OS server underneath Kubernetes
or standalone Dilly Gaming backends.

Options:
  --role <role>            Node role: pi-standalone (default), control-plane, worker
  --ssh-port <port>        SSH port to allow & configure (default: 22)
  --ssh-user <user>        Restrict SSH AllowUsers to this user (optional)
  --disable-password-auth  Disable SSH password login (only if authorized_keys exists!)
  --allow-lan <cidr>       Restrict K8s control-plane/node ports to LAN CIDR (e.g. 192.168.1.0/24)
  --open-backend-ports     Open TCP 8080-8087 in UFW (for direct non-proxied access)
  --headless-pi            Disable Bluetooth/Avahi on headless Raspberry Pi servers
  --dry-run                Print actions without modifying the system
  -h, --help               Show this help

Examples:
  # Harden a Raspberry Pi running standalone Dilly backends behind Caddy (80/443):
  sudo ./deploy/scripts/harden-linux-server.sh --role pi-standalone --disable-password-auth --headless-pi

  # Harden a Kubernetes control-plane node (Raspberry Pi or VPS):
  sudo ./deploy/scripts/harden-linux-server.sh --role control-plane --allow-lan 10.0.0.0/24 --disable-password-auth

  # Harden a Kubernetes worker node:
  sudo ./deploy/scripts/harden-linux-server.sh --role worker --allow-lan 10.0.0.0/24
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --role)                  ROLE="${2:?missing role}"; shift 2 ;;
    --ssh-port)              SSH_PORT="${2:?missing ssh port}"; shift 2 ;;
    --ssh-user)              SSH_USER="${2:?missing ssh user}"; shift 2 ;;
    --disable-password-auth) DISABLE_PASSWORD_AUTH=1; shift ;;
    --allow-lan)             ALLOW_LAN_CIDR="${2:?missing CIDR}"; shift 2 ;;
    --open-backend-ports)    OPEN_BACKEND_PORTS=1; shift ;;
    --headless-pi)           HEADLESS_PI=1; shift ;;
    --dry-run)               DRY_RUN=1; shift ;;
    -h|--help)               usage; exit 0 ;;
    *)                       die "Unknown option: $1 (use --help)" ;;
  esac
done

case "$ROLE" in
  pi-standalone) K8S_DISABLE_SWAP=0 ;;
  control-plane|worker) K8S_DISABLE_SWAP=1 ;;
  *) die "Invalid --role '$ROLE'. Expected: pi-standalone | control-plane | worker" ;;
esac

if [[ "${DRY_RUN}" != "1" ]]; then
  need_root "$@"
fi

ARCH="$(detect_arch)"
IS_PI=0
if is_raspberry_pi; then
  IS_PI=1
fi

step "Host Hardening Preflight (role=${ROLE}, arch=${ARCH}, raspberry_pi=${IS_PI}, dry_run=${DRY_RUN})"

# 1. Security Packages & Unattended Upgrades
step "1/8 — Installing security tooling & unattended upgrades"
run_cmd env DEBIAN_FRONTEND=noninteractive apt-get update -qq
run_cmd env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq \
  ufw fail2ban unattended-upgrades apt-listchanges auditd audispd-plugins \
  curl ca-certificates gnupg lsb-release jq

if [[ "${DRY_RUN}" != "1" ]]; then
  cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Download-Upgradeable-Packages "1";
APT::Periodic::AutocleanInterval "7";
APT::Periodic::Unattended-Upgrade "1";
EOF
  cat > /etc/apt/apt.conf.d/51dilly-unattended <<'EOF'
Unattended-Upgrade::Remove-Unused-Kernel-Packages "true";
Unattended-Upgrade::Remove-Unused-Dependencies "true";
Unattended-Upgrade::Automatic-Reboot "false";
EOF
  ok "Configured automatic daily security updates (no surprise auto-reboots)."
else
  info "[DRY-RUN] Would write /etc/apt/apt.conf.d/20auto-upgrades & 51dilly-unattended"
fi

# 2. SSH Hardening (Zero-Lockout Safe)
step "2/8 — Hardening OpenSSH daemon"
PASS_AUTH_VAL="yes"
if [[ "${DISABLE_PASSWORD_AUTH}" -eq 1 ]]; then
  key_found=0
  if [[ -n "${SSH_USER}" ]] && [[ -s "/home/${SSH_USER}/.ssh/authorized_keys" ]]; then
    key_found=1
  elif [[ -s "/root/.ssh/authorized_keys" ]]; then
    key_found=1
  fi
  if [[ "$key_found" -eq 1 ]]; then
    PASS_AUTH_VAL="no"
    ok "Verified SSH authorized_keys present; disabling password authentication."
  else
    warn "No non-empty authorized_keys found! Keeping PasswordAuthentication=yes to prevent SSH lockout."
    warn "Copy your SSH public key first with: ssh-copy-id <user>@<host>, then re-run with --disable-password-auth."
  fi
fi

if [[ "${DRY_RUN}" != "1" ]]; then
  mkdir -p /etc/ssh/sshd_config.d
  {
    echo "# Managed by Dilly Gaming harden-linux-server.sh"
    echo "Port ${SSH_PORT}"
    echo "Protocol 2"
    echo "PermitRootLogin no"
    echo "PasswordAuthentication ${PASS_AUTH_VAL}"
    echo "KbdInteractiveAuthentication no"
    echo "PermitEmptyPasswords no"
    echo "PubkeyAuthentication yes"
    echo "MaxAuthTries 3"
    echo "MaxSessions 4"
    echo "LoginGraceTime 30"
    echo "X11Forwarding no"
    echo "AllowAgentForwarding no"
    echo "AllowTcpForwarding no"
    echo "ClientAliveInterval 300"
    echo "ClientAliveCountMax 2"
    echo "UsePAM yes"
    if [[ -n "${SSH_USER}" ]]; then
      echo "AllowUsers ${SSH_USER}"
    fi
  } > /etc/ssh/sshd_config.d/99-dilly-hardening.conf
  chmod 600 /etc/ssh/sshd_config.d/99-dilly-hardening.conf

  if sshd -t; then
    systemctl reload ssh 2>/dev/null || systemctl reload sshd 2>/dev/null || true
    ok "OpenSSH hardened and validated with sshd -t (port=${SSH_PORT}, password_auth=${PASS_AUTH_VAL})."
  else
    rm -f /etc/ssh/sshd_config.d/99-dilly-hardening.conf
    die "sshd -t validation failed! Reverted /etc/ssh/sshd_config.d/99-dilly-hardening.conf safely."
  fi
else
  info "[DRY-RUN] Would write /etc/ssh/sshd_config.d/99-dilly-hardening.conf (Port=${SSH_PORT}, PasswordAuth=${PASS_AUTH_VAL})"
fi

# 3. Kernel & Network Sysctl Hardening (+ K8s CIS protect-kernel-defaults compliance!)
step "3/8 — Applying CIS kernel & network sysctl hardening"
if [[ "${DRY_RUN}" != "1" ]]; then
  cat > /etc/modules-load.d/99-dilly-k8s.conf <<'EOF'
overlay
br_netfilter
EOF
  modprobe overlay 2>/dev/null || true
  modprobe br_netfilter 2>/dev/null || true

  IP_FORWARD="0"
  [[ "${ROLE}" != "pi-standalone" ]] && IP_FORWARD="1"

  cat > /etc/sysctl.d/99-dilly-hardening.conf <<EOF
# Managed by Dilly Gaming harden-linux-server.sh
# Network & Anti-Spoofing Hardening
net.ipv4.tcp_syncookies = 1
net.ipv4.conf.all.rp_filter = 1
net.ipv4.conf.default.rp_filter = 1
net.ipv4.conf.all.accept_source_route = 0
net.ipv4.conf.default.accept_source_route = 0
net.ipv4.conf.all.accept_redirects = 0
net.ipv4.conf.default.accept_redirects = 0
net.ipv4.conf.all.secure_redirects = 0
net.ipv4.conf.default.secure_redirects = 0
net.ipv4.conf.all.send_redirects = 0
net.ipv4.conf.default.send_redirects = 0
net.ipv6.conf.all.accept_redirects = 0
net.ipv6.conf.default.accept_redirects = 0
net.ipv4.icmp_echo_ignore_broadcasts = 1
net.ipv4.icmp_ignore_bogus_error_responses = 1
net.ipv4.conf.all.log_martians = 1

# Kernel Hardening & CIS Kubernetes protect-kernel-defaults=true Compliance
kernel.kptr_restrict = 2
kernel.dmesg_restrict = 1
kernel.yama.ptrace_scope = 1
kernel.randomize_va_space = 2
fs.protected_hardlinks = 1
fs.protected_symlinks = 1
fs.suid_dumpable = 0
vm.overcommit_memory = 1
vm.panic_on_oom = 0
kernel.panic = 10
kernel.panic_on_oops = 1

# Kubernetes Networking & High-Concurrency WebSocket Tuning
net.ipv4.ip_forward = ${IP_FORWARD}
net.bridge.bridge-nf-call-iptables = 1
net.bridge.bridge-nf-call-ip6tables = 1
net.core.somaxconn = 4096
net.ipv4.tcp_max_syn_backlog = 4096
fs.inotify.max_user_watches = 524288
fs.inotify.max_user_instances = 512
EOF
  sysctl --system >/dev/null
  ok "Applied CIS sysctl hardening & WebSocket socket tuning."
else
  info "[DRY-RUN] Would write /etc/sysctl.d/99-dilly-hardening.conf and run sysctl --system"
fi

# 4. Kubernetes Swap & Raspberry Pi Hardware Hardening
step "4/8 — Configuring swap & Raspberry Pi hardware flags"
if [[ "${K8S_DISABLE_SWAP}" -eq 1 ]]; then
  run_cmd swapoff -a
  if [[ "${DRY_RUN}" != "1" ]]; then
    sed -i.bak '/\sswap\s/s/^/# /' /etc/fstab || true
    systemctl disable --now dphys-swapfile 2>/dev/null || true
    ok "Disabled swap permanently for Kubernetes kubelet stability."
  fi
fi

if [[ "${IS_PI}" -eq 1 ]]; then
  CMDLINE=""
  [[ -f /boot/firmware/cmdline.txt ]] && CMDLINE="/boot/firmware/cmdline.txt"
  [[ -z "$CMDLINE" && -f /boot/cmdline.txt ]] && CMDLINE="/boot/cmdline.txt"
  if [[ -n "$CMDLINE" ]]; then
    if ! grep -q "cgroup_enable=memory" "$CMDLINE"; then
      if [[ "${DRY_RUN}" != "1" ]]; then
        cp "$CMDLINE" "${CMDLINE}.bak"
        sed -i 's/$/ cgroup_memory=1 cgroup_enable=memory cgroup_enable=cpuset/' "$CMDLINE"
        warn "Added cgroup_memory=1 cgroup_enable=memory to ${CMDLINE} — REBOOT REQUIRED before starting K3s/Docker!"
      else
        info "[DRY-RUN] Would append cgroup_memory=1 cgroup_enable=memory to ${CMDLINE}"
      fi
    else
      ok "Raspberry Pi memory cgroups already enabled in ${CMDLINE}."
    fi
  fi
  if [[ "${HEADLESS_PI}" -eq 1 ]]; then
    run_cmd systemctl disable --now bluetooth.service hciuart.service avahi-daemon.service triggerhappy.service 2>/dev/null || true
    ok "Disabled unnecessary headless Raspberry Pi daemons (Bluetooth, Avahi, triggerhappy)."
  fi
else
  info "Non-Raspberry Pi host detected; skipping Pi-specific /boot/cmdline.txt tweaks."
fi

# 5. UFW Firewall (Role-Specific Least Privilege)
step "5/8 — Configuring UFW firewall (role=${ROLE})"
ufw_allow_src() {
  local port_proto="$1" comment="$2"
  if [[ -n "${ALLOW_LAN_CIDR}" ]]; then
    run_cmd ufw allow from "${ALLOW_LAN_CIDR}" to any port "${port_proto%/*}" proto "${port_proto#*/}" comment "$comment"
  else
    run_cmd ufw allow "${port_proto}" comment "$comment"
  fi
}

run_cmd ufw default deny incoming
run_cmd ufw default allow outgoing
run_cmd ufw limit "${SSH_PORT}/tcp" comment "SSH rate-limited"
run_cmd ufw allow 80/tcp comment "HTTP / ACME TLS challenge"
run_cmd ufw allow 443/tcp comment "HTTPS / WSS Ingress"

if [[ "${ROLE}" == "control-plane" ]]; then
  ufw_allow_src "6443/tcp"  "K8s API server"
  ufw_allow_src "2379/tcp"  "etcd client"
  ufw_allow_src "2380/tcp"  "etcd peer"
  ufw_allow_src "10250/tcp" "Kubelet API"
  ufw_allow_src "10257/tcp" "kube-controller-manager"
  ufw_allow_src "10259/tcp" "kube-scheduler"
  ufw_allow_src "8472/udp"  "Flannel/K3s VXLAN"
  ufw_allow_src "4789/udp"  "Calico VXLAN"
  ufw_allow_src "179/tcp"   "Calico BGP"
  ufw_allow_src "51820/udp" "WireGuard Flannel/Cilium"
elif [[ "${ROLE}" == "worker" ]]; then
  ufw_allow_src "10250/tcp" "Kubelet API"
  ufw_allow_src "8472/udp"  "Flannel/K3s VXLAN"
  ufw_allow_src "4789/udp"  "Calico VXLAN"
  ufw_allow_src "179/tcp"   "Calico BGP"
  ufw_allow_src "51820/udp" "WireGuard Flannel/Cilium"
fi

if [[ "${OPEN_BACKEND_PORTS}" -eq 1 ]]; then
  for p in 8080 8081 8082 8083 8085 8086 8087; do
    run_cmd ufw allow "${p}/tcp" comment "Dilly Gaming backend :${p}"
  done
fi

run_cmd ufw --force enable
ok "UFW firewall enabled with default-deny incoming."

# 6. Fail2ban SSH Protection
step "6/8 — Configuring Fail2ban"
if [[ "${DRY_RUN}" != "1" ]]; then
  cat > /etc/fail2ban/jail.d/99-dilly-sshd.local <<EOF
[sshd]
enabled = true
port = ${SSH_PORT}
backend = systemd
maxretry = 4
findtime = 10m
bantime = 1h
EOF
  systemctl enable --now fail2ban
  systemctl restart fail2ban
  ok "Fail2ban active on SSH port ${SSH_PORT} (4 retries -> 1h ban)."
else
  info "[DRY-RUN] Would write /etc/fail2ban/jail.d/99-dilly-sshd.local and enable fail2ban"
fi

# 7. Auditd Rules for Identity & Kubernetes Configuration Files
step "7/8 — Configuring Linux auditd security watches"
if [[ "${DRY_RUN}" != "1" ]]; then
  mkdir -p /etc/audit/rules.d
  cat > /etc/audit/rules.d/99-dilly-hardening.rules <<'EOF'
-w /etc/passwd -p wa -k identity
-w /etc/group -p wa -k identity
-w /etc/shadow -p wa -k identity
-w /etc/sudoers -p wa -k sudoers
-w /etc/sudoers.d/ -p wa -k sudoers
-w /etc/ssh/sshd_config -p wa -k sshd
-w /etc/ssh/sshd_config.d/ -p wa -k sshd
-w /etc/kubernetes/ -p wa -k k8s_config
-w /etc/rancher/k3s/ -p wa -k k3s_config
EOF
  systemctl enable --now auditd 2>/dev/null || true
  augenrules --load 2>/dev/null || systemctl restart auditd 2>/dev/null || true
  ok "auditd file-integrity watches installed."
else
  info "[DRY-RUN] Would install /etc/audit/rules.d/99-dilly-hardening.rules"
fi

# 8. Lock Down Critical File Permissions & Dedicated Service User
step "8/8 — Locking down file permissions & creating non-root 'dilly' user"
if [[ "${DRY_RUN}" != "1" ]]; then
  chmod 600 /etc/shadow /etc/gshadow 2>/dev/null || true
  chmod 644 /etc/passwd /etc/group 2>/dev/null || true
  if ! id -u dilly >/dev/null 2>&1; then
    groupadd --gid 10001 dilly 2>/dev/null || true
    useradd --system --uid 10001 --gid 10001 --shell /usr/sbin/nologin --no-create-home dilly 2>/dev/null || true
    ok "Created locked-down system user 'dilly' (uid=10001, nologin)."
  else
    ok "System user 'dilly' already exists."
  fi
else
  info "[DRY-RUN] Would tighten /etc/shadow permissions and create system user 'dilly' (uid=10001)"
fi

step "Host Hardening Complete!"
info "Summary:"
info "  - Firewall: UFW default-deny incoming (check: sudo ufw status verbose)"
info "  - SSH: Port ${SSH_PORT}, PermitRootLogin=no, PasswordAuth=${PASS_AUTH_VAL}, Fail2ban active"
info "  - Kernel: CIS sysctl + auditd + unattended security upgrades active"
if [[ "${IS_PI}" -eq 1 ]]; then
  info "  - Raspberry Pi: If memory cgroups were newly added, run 'sudo reboot' before installing K3s/Docker."
fi
