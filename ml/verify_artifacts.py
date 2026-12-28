"""Verify the archived JSON model artifacts without training or changing them."""
from pathlib import Path
import hashlib
import json

def verify(root: Path) -> int:
    count = 0
    for manifest_path in sorted(root.rglob("manifest.json")):
        weights_path = manifest_path.with_name("weights.json")
        if not weights_path.is_file():
            continue
        manifest = json.loads(manifest_path.read_text(encoding="utf-8-sig"))
        actual = hashlib.sha256(weights_path.read_bytes()).hexdigest()
        if actual != manifest["sha256"]:
            raise ValueError(f"Weight checksum differs: {weights_path}")
        count += 1
    if not count:
        raise ValueError("No model artifacts found")
    return count

if __name__ == "__main__":
    print(f"Verified {verify(Path(__file__).resolve().parent)} model artifacts")
