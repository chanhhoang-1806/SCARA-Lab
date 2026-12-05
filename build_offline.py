import argparse
import base64
import json
import os
import re
import tempfile
from pathlib import Path
from urllib.parse import urljoin, urlsplit


ROOT = Path(__file__).resolve().parent
IMPORT_PATTERN = re.compile(r"""(\b(?:from\s+|import\s*(?:\(\s*)?))(['"])(\.{1,2}/[^'"\r\n]+)\2""")
EXTERNAL_SCRIPT = re.compile(r'<script type="module" src="[^"]+"></script>')
EXTRACTION_GUIDANCE = "Hãy tải bản GitHub mới rồi giải nén toàn bộ thư mục."


def read_source(name: str) -> str:
    try:
        return (ROOT / name).read_bytes().decode("utf-8")
    except FileNotFoundError as error:
        raise ValueError(f"Thiếu tệp {name}. {EXTRACTION_GUIDANCE}") from error


def build_offline(output: Path) -> Path:
    """Bundle the current source, including Teaching, Code and charts."""
    index = read_source("dist/index.html")
    modules = {}
    loading = set()

    def collect(name: str) -> None:
        if name in modules:
            return
        if name in loading:
            raise ValueError(f"Các mô-đun có vòng phụ thuộc tại {name}. {EXTRACTION_GUIDANCE}")
        loading.add(name)
        source = read_source(f"dist/{name}")
        imports = [
            urlsplit(urljoin(f"https://scara.invalid/{name}", match[3])).path.lstrip("/")
            for match in IMPORT_PATTERN.finditer(source)
        ]
        for dependency in imports:
            collect(dependency)
        modules[name] = {"source": source, "imports": imports}
        loading.remove(name)

    collect("app.mjs")
    collect("charts.mjs")
    if not (
        'data-panel="teaching"' in index and 'data-panel="code"' in index
        and {"teaching-panel.mjs", "code-progress.mjs"}.issubset(modules)
    ):
        raise ValueError(f"Bản hiện tại thiếu Teaching hoặc Code & tiến trình. {EXTRACTION_GUIDANCE}")

    chart_body = re.search(r"<body[^>]*>([\s\S]*)</body>", read_source("dist/charts.html"))
    if not chart_body:
        raise ValueError(f"Không tìm thấy nội dung trang đồ thị. {EXTRACTION_GUIDANCE}")
    charts = EXTERNAL_SCRIPT.sub("", chart_body[1], count=1).replace('href="./"', 'href="?view=3d"', 1)
    favicon = base64.b64encode(read_source("dist/favicon.svg").encode("utf-8")).decode("ascii")
    css = read_source("dist/styles.css")
    sources = json.dumps(modules, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")
    footer = "\n".join([
        f'<template id="scara-offline-charts">{charts}</template>',
        f'<script type="application/json" id="scara-offline-modules">{sources}</script>',
        f'<script type="text/plain" id="scara-three-license">{read_source("dist/vendor/THREE-LICENSE.txt")}</script>',
        f'<script>{read_source("offline-loader.js")}</script>',
    ])

    page = index.replace('href="favicon.svg"', f'href="data:image/svg+xml;base64,{favicon}"', 1)
    page = re.sub(r'<link rel="stylesheet" href="styles\.css[^"]*">', lambda _: f"<style>\n{css}\n</style>", page, count=1)
    page = page.replace('href="charts.html?run=1"', 'href="?view=charts&amp;run=1"', 1)
    page, replaced = EXTERNAL_SCRIPT.subn(lambda _: footer, page, count=1)
    if not replaced:
        raise ValueError(f"Không tìm thấy mô-đun mở SCARA Lab. {EXTRACTION_GUIDANCE}")

    output = output.resolve()
    temporary_path = None
    try:
        with tempfile.NamedTemporaryFile(dir=output.parent, suffix=".tmp", delete=False) as temporary:
            temporary_path = Path(temporary.name)
            temporary.write(page.encode("utf-8"))
        os.replace(temporary_path, output)
    finally:
        if temporary_path is not None:
            temporary_path.unlink(missing_ok=True)
    return output


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Đóng gói SCARA Lab để mở trực tiếp trong trình duyệt.")
    parser.add_argument("output", type=Path, nargs="?", default=Path("SCARA-Lab-Mo-Truc-Tiep.html"))
    options = parser.parse_args()
    try:
        print(f"SCARA Lab: {build_offline(options.output)}")
    except (ValueError, OSError) as error:
        parser.exit(1, f"{error}\n")
