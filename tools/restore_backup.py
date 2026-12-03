"""Put the private backup (datasets, training outputs, Kaggle uploads, documents) back into this project. See SETUP.md.

    gh release download --repo AhmedRaza-2/naqsha-backup --dir backup
    python tools/restore_backup.py backup
Checks every zip against manifest.json (size and SHA-256), then unpacks into the project root. Existing files are overwritten.
"""
import hashlib, json, sys, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main():
    d = Path(sys.argv[1] if len(sys.argv) > 1 else "backup")
    manifest = json.loads((d / "manifest.json").read_text())
    for m in manifest:                                          # check everything before unpacking anything
        z = d / m["file"]
        if not z.exists() or z.stat().st_size != m["bytes"]: sys.exit(f"missing or incomplete: {z} (download it again)")
        h = hashlib.sha256()
        with open(z, "rb") as f:
            for b in iter(lambda: f.read(1 << 20), b""): h.update(b)
        if h.hexdigest() != m["sha256"]: sys.exit(f"damaged: {z} (download it again)")
        print("checked", m["file"])
    for m in manifest:
        with zipfile.ZipFile(d / m["file"]) as z: z.extractall(ROOT)
        print("restored", m["file"], m["files"], "files:", ", ".join(m["folders"]))
    print("done. The backup folder can now be deleted.")


if __name__ == "__main__":
    main()
