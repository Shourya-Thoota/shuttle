"""Package the built extension with stable ordering, timestamps and permissions."""
import hashlib
import json
import os
import re
import sys
import zipfile
from pathlib import Path

dist = Path(sys.argv[1] if len(sys.argv) > 1 else "dist")
manifest = json.loads((dist / "manifest.json").read_text())
version = manifest["version"]
if not re.fullmatch(r"(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)", version):
    raise ValueError("Expected a three-part numeric version")
archive = Path(f"shuttle-{version}{dist.name.removeprefix('dist')}.zip")
with zipfile.ZipFile(archive, "w") as bundle:
    for source in sorted(p for p in dist.rglob("*") if p.is_file()):
        entry = zipfile.ZipInfo(source.relative_to(dist).as_posix())
        entry.create_system = 3
        entry.external_attr = 0o100644 << 16
        bundle.writestr(entry, source.read_bytes(), compress_type=zipfile.ZIP_DEFLATED,
                        compresslevel=9)
checksum = hashlib.sha256(archive.read_bytes()).hexdigest()
archive.with_suffix(".zip.sha256").write_text(f"{checksum}  {archive.name}\n")
print(f"{archive.name}  {checksum}")
if "GITHUB_OUTPUT" in os.environ:
    with open(os.environ["GITHUB_OUTPUT"], "a") as output:
        print(f"asset={archive.name}", f"tag=v{version}",
              f"title=Shuttle {version}", sep="\n", file=output)
