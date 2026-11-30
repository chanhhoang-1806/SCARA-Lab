import argparse
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class WebHandler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
    }


def main():
    parser = argparse.ArgumentParser(description="Chạy mô phỏng SCARA Lab trên máy.")
    parser.add_argument("port", type=int, nargs="?", default=8082)
    parser.add_argument("--open", action="store_true", help="Mở trình duyệt sau khi máy chủ sẵn sàng.")
    args = parser.parse_args()
    if not 1024 <= args.port <= 65535:
        parser.error("Cổng phải nằm trong khoảng 1024–65535.")

    dist = Path(__file__).resolve().parent / "dist"
    if not (dist / "index.html").is_file():
        parser.exit(1, "Không tìm thấy dist/index.html. Hãy giữ nguyên cấu trúc thư mục SCARA Lab.\n")

    host = "127.0.0.1"
    handler = partial(WebHandler, directory=str(dist))
    try:
        server = ThreadingHTTPServer((host, args.port), handler)
    except OSError as error:
        parser.exit(1, f"Không thể mở cổng {args.port}: {error}\nCó thể thử một cổng khác, ví dụ 8083.\n")

    with server:
        url = f"http://{host}:{args.port}/"
        print(f"SCARA Lab: {url}", flush=True)
        if args.open:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
