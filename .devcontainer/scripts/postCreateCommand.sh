#!/bin/bash
set -euo pipefail

# Necessary apt packages
sudo apt-get update
export DEBIAN_FRONTEND=noninteractive
sudo apt-get -y install --no-install-recommends postgresql-client
sudo apt-get -y install ripgrep tmux xclip
sudo rm -rf /var/lib/apt/lists/* # Cleanup our apt list, like a good samaritan.

# Apt packages for electron
sudo apt-get install -y libnss3 libatk1.0-0 libatk-bridge2.0-0 libgtk-3-0 libgbm1 libasound2 libxss1 libxshmfence1

# Ensure the pi home volume is writable by the node user. When Docker
# creates a named volume for a path that does not exist in the image, the
# mount point is owned by root.
sudo mkdir -p /home/node/.pi
sudo chown -R node:node /home/node/.pi

# bun and pi 
npm install -g --ignore-scripts @earendil-works/pi-coding-agent

# Install Drift
curl -fsSL https://raw.githubusercontent.com/SteelSprint/Drift/main/scripts/install.sh | bash

