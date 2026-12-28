"""Package only files required to inspect, reproduce or run TraceCrew."""
from hashlib import sha256
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

root = Path(__file__).resolve().parents[1]
sources = [
    ".gitignore", ".gitattributes", "README.md", "Demo.html", "requirements.txt", "requirements-dev.txt",
    "no-penalty.json", "tracecrew/*.py", "tracecrew/training.json", "tracecrew/static/*.html",
    "tracecrew/static/*.js", "tracecrew/static/*.css", "tests/test_*.py", "scripts/*.py",
    "docs/*.md", "docs/Design.pdf", "docs/screenshots/*.jpg", "docs/licenses/*.txt",
    "evidence/*.json", "Dockerfile",
    ".dockerignore", ".env.example", "render.yaml", "frontend/*.json", "frontend/*.html",
    "frontend/*.ts", "frontend/*.md", "frontend/.env.example", "frontend/.gitignore",
    "frontend/src/**/*", "frontend/public/**/*", "frontend/dist/**/*",
]
archive = root / "TraceCrew-Deployment.zip"
items = sorted({path for pattern in sources for path in root.glob(pattern) if path.is_file()})
with ZipFile(archive, "w", ZIP_DEFLATED, compresslevel=9) as output:
    for path in items:
        if path.is_symlink() or b"-----BEGIN " + b"PRIVATE KEY-----" in path.read_bytes():
            raise ValueError(f"Unexpected input {path.name}")
        output.write(path, "TraceCrew/" + path.relative_to(root).as_posix())
with ZipFile(archive) as check:
    if check.testzip() is not None:
        raise ValueError("ZIP integrity check failed")
print(archive.name, len(items), "files", archive.stat().st_size, "bytes")
print("SHA256", sha256(archive.read_bytes()).hexdigest())
