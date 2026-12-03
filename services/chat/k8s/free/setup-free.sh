#!/usr/bin/env bash
# One-time setup on a fresh Oracle Cloud Always Free Ubuntu ARM VM (run over SSH as the ubuntu user).
# Installs k3s and cert-manager, opens 80/443, and prints the kubeconfig to store as the GitHub secret KUBE_CONFIG.
set -euo pipefail
PUBLIC_IP=$(curl -s https://ifconfig.me)
sudo iptables -I INPUT -p tcp -m multiport --dports 80,443,6443 -j ACCEPT
sudo netfilter-persistent save 2>/dev/null || true
curl -sfL https://get.k3s.io | sh -s - --tls-san "$PUBLIC_IP" --write-kubeconfig-mode 644
kubectl apply -f https://github.com/cert-manager/cert-manager/releases/latest/download/cert-manager.yaml
kubectl -n cert-manager rollout status deploy/cert-manager-webhook --timeout=300s
echo "---- KUBE_CONFIG (copy everything below into the GitHub secret) ----"
sed "s/127.0.0.1/$PUBLIC_IP/" /etc/rancher/k3s/k3s.yaml
echo "---- then point DNS chat.creaivelabs.com (A record) to $PUBLIC_IP ----"
