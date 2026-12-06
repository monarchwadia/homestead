#!/bin/bash
set -euo pipefail

# Necessary apt packages
sudo apt-get update
export DEBIAN_FRONTEND=noninteractive
sudo apt-get -y install --no-install-recommends postgresql-client
sudo apt-get -y install ripgrep tmux xclip
sudo rm -rf /var/lib/apt/lists/* # Cleanup our apt list, like a good samaritan.

# Ensure the pi home volume is writable by the vscode user. When Docker
# creates a named volume for a path that does not exist in the image, the
# mount point is owned by root.
sudo mkdir -p /home/vscode/.pi
sudo chown -R vscode:vscode /home/vscode/.pi

# bun and pi 
npm install -g --ignore-scripts @earendil-works/pi-coding-agent

# Install Drift
curl -fsSL https://raw.githubusercontent.com/SteelSprint/Drift/main/scripts/install.sh | bash

