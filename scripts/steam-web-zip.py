"""Build a depot-root ZIP for Steamworks Web Uploads from an unpacked package."""

import argparse
import os
from pathlib import Path
from shutil import make_archive
from tempfile import TemporaryDirectory
from zipfile import ZipFile

DESKTOP_DIST = Path(__file__).resolve().parents[1] / "desktop-dist"
TARGETS = {
    "windows": ("heavy-rig-win32-x64", "heavy-rig.exe"),
    "linux": ("heavy-rig-linux-x64", "heavy-rig"),
}


def build(platform):
    directory, executable = TARGETS[platform]
    source = DESKTOP_DIST / directory
    for path in [source / executable, source / "resources/app.asar"]:
        if not path.is_file() or not path.stat().st_size:
            raise ValueError(f"Missing packaged file: {path}")

    output = DESKTOP_DIST / "web" / f"heavy-rig-{platform}-depot.zip"
    output.parent.mkdir(parents=True, exist_ok=True)
    # Validate before replacing an existing upload file, including on a retry.
    with TemporaryDirectory(dir=output.parent) as stage:
        archive = make_archive(str(Path(stage) / "depot"), "zip", root_dir=source)
        with ZipFile(archive) as depot:
            depot.getinfo(executable)
            depot.getinfo("resources/app.asar")
            if platform == "linux":
                for name in [executable, "chrome_crashpad_handler", "chrome-sandbox"]:
                    info = depot.getinfo(name)
                    if info.create_system != 3 or not ((info.external_attr >> 16) & 0o100):
                        raise ValueError(f"{name} lacks its Linux executable bit. Use the Linux package on a POSIX host.")
        os.replace(archive, output)
    print(output)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("platform", choices=TARGETS)
    build(parser.parse_args().platform)
