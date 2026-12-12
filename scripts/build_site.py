#!/usr/bin/env python3
"""Copy the static site and data/market.json into docs/ for GitHub Pages."""

from __future__ import annotations

import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "site"
DATA = ROOT / "data" / "market.json"
LLAMA = ROOT / "data" / "defillama.json"
DIST = ROOT / "docs"


def main() -> int:
    if not DATA.is_file():
        print(f"Missing {DATA}. Run scripts/update_data.py first.", file=sys.stderr)
        return 1
    if DIST.exists():
        shutil.rmtree(DIST)
    shutil.copytree(SITE, DIST, ignore=shutil.ignore_patterns(".DS_Store"))
    target = DIST / "data"
    target.mkdir(exist_ok=True)
    shutil.copy2(DATA, target / "market.json")
    if LLAMA.is_file():
        shutil.copy2(LLAMA, target / "defillama.json")
    else:
        print(f"Warning: {LLAMA} is missing. The on-chain section will say so.", file=sys.stderr)
    print(f"Built {DIST}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
