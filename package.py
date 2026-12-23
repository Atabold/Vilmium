"""Build or verify the Chrome archive from a clean source directory."""
import json
from pathlib import Path
import posixpath
import re
import sys
from zipfile import ZipFile, ZipInfo

FILES = Path("package-files.txt").read_text().splitlines()


def validate(data):
    manifest = json.loads(data["manifest.json"])
    refs = [manifest["background"]["service_worker"], manifest["options_ui"]["page"],
            manifest["action"]["default_popup"], *manifest["icons"].values(),
            *manifest["action"]["default_icon"].values(), "MIT-LICENSE.txt", "CREDITS",
            "resources/tlds.txt"]
    for script in manifest["content_scripts"]:
        refs.extend(script.get("js", []) + script.get("css", []))
    for group in manifest["web_accessible_resources"]:
        refs.extend(r for r in group["resources"] if r != "_favicon/*")
    for name in data:
        if name.endswith((".js", ".html", ".css")):
            links = re.findall(r"""(?:\b(?:src|href)=|^\s*import\s+(?:.*?from\s+)?|url\()['"]([^'"]+)['"]""",
                               data[name].decode(), re.M)
            for link in links:
                if not link.startswith(("#", "https:", "data:", "${", "http:")):
                    refs.append(posixpath.normpath(posixpath.join(posixpath.dirname(name), link)).lstrip("/"))
    # Chrome resolves these locale and toolbar resources dynamically.
    for code in re.findall(r'code: "([a-z]+)"', data["lib/i18n.js"].decode()):
        refs.append(f"i18n/{code}.json")
    refs.extend(re.findall(r'"\.\./(icons/[^"]+\.png)"',
                           data[manifest["background"]["service_worker"]].decode()))
    missing = [ref for ref in refs if not data.get(ref)]
    if missing:
        raise ValueError(f"Missing resources {missing}")
    return manifest


def verify(path):
    with ZipFile(path) as archive:
        if sorted(archive.namelist()) != sorted(FILES):
            raise ValueError("Unexpected archive inventory")
        data = {n: archive.read(n) for n in FILES}
        validate(data)
        for n in FILES:
            if data[n] != Path(n).read_bytes():
                raise ValueError(f"Archive differs from source in {n}")


if __name__ == "__main__":
    if len(sys.argv) == 1:
        data = {n: Path(n).read_bytes() for n in FILES}
        manifest = validate(data)
        path = Path("dist") / f"{manifest['name']}-{manifest['version']}.zip"
        path.parent.mkdir(exist_ok=True)
        with ZipFile(path, "w") as archive:
            for name in sorted(data):
                entry = ZipInfo(name)
                entry.create_system = 3
                archive.writestr(entry, data[name])
    elif len(sys.argv) == 3 and sys.argv[1] == "--verify":
        path = Path(sys.argv[2])
    else:
        sys.exit("Usage: python package.py [--verify archive.zip]")
    verify(path)
    print(f"Verified {path} ({len(FILES)} files)")
