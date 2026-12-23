#!/usr/bin/env python3
"""Build only deployable site files into Netlify's public directory."""
import os
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
STAGING = ROOT / "site"
PUBLIC = ROOT / "public"
GENERATED = ("blog", "sell-land", "sitemap.xml")
EXCLUDED = {
    ".git", ".github", "__pycache__", "content", "public", "scripts",
    "site", "template",
}
GENERATED_SOURCE_FILES = {"build_blog.py", "netlify.toml", "README.txt", ".gitignore"}


def main():
    if PUBLIC.exists():
        shutil.rmtree(PUBLIC)
    if STAGING.exists():
        shutil.rmtree(STAGING)
    STAGING.mkdir()
    shutil.copy2(ROOT / "sitemap.xml", STAGING / "sitemap.xml")

    environment = os.environ.copy()
    environment["RK_BUILD_SITE_DIR"] = str(STAGING)
    subprocess.run(
        [sys.executable, str(ROOT / "build_blog.py")],
        cwd=ROOT,
        env=environment,
        check=True,
    )

    PUBLIC.mkdir()
    for source in ROOT.iterdir():
        if source.name in EXCLUDED or source.name in GENERATED or source.name in GENERATED_SOURCE_FILES:
            continue
        if source.name.startswith("."):
            continue
        destination = PUBLIC / source.name
        if source.is_dir():
            shutil.copytree(source, destination)
        elif source.is_file():
            shutil.copy2(source, destination)

    for name in GENERATED:
        source = STAGING / name
        destination = PUBLIC / name
        if source.is_dir():
            shutil.copytree(source, destination)
        else:
            shutil.copy2(source, destination)


if __name__ == "__main__":
    main()
