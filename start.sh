#!/bin/sh
# Starts Outrobe on macOS and Linux. Sets it up inside this folder the first time.
cd "$(dirname "$0")" || exit 1

if [ ! -x .venv/bin/python ]; then
  if ! python3 -c 'import sys; sys.exit(sys.version_info < (3, 12))' 2>/dev/null; then
    echo "Outrobe needs Python 3.12 or newer: https://www.python.org/downloads/"
    exit 1
  fi
  echo "Setting up Outrobe for the first time. This takes a few minutes."
  python3 install.py
fi

if [ -x .venv/bin/python ]; then
  exec .venv/bin/python -m outrobe "$@"
fi
exec python3 -m outrobe "$@"
