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
    parser.add_argument("port", type=int, nargs="?", help="Mặc định thử 8082, 8765 rồi chọn một cổng trống.")
    parser.add_argument("--open", action="store_true", help="Mở trình duyệt sau khi máy chủ sẵn sàng.")
    args = parser.parse_args()
    if args.port is not None and not 1024 <= args.port <= 65535:
        parser.error("Cổng phải nằm trong khoảng 1024–65535.")

    dist = Path(__file__).resolve().parent / "dist"
    if not (dist / "index.html").is_file():
        parser.exit(1, "Không tìm thấy dist/index.html. Hãy giữ nguyên cấu trúc thư mục SCARA Lab.\n")

    host = "127.0.0.1"
    handler = partial(WebHandler, directory=str(dist))
    ports = (args.port,) if args.port is not None else (8082, 8765, 0)
    for port in ports:
        try:
            server = ThreadingHTTPServer((host, port), handler)
        except OSError as error:
            if args.port is not None:
                parser.exit(1, f"Không thể mở cổng {port}: {error}\nBỏ số cổng để SCARA Lab tự chọn.\n")
            if port == 0:
                parser.exit(1, f"Windows không cho máy chủ mở cổng cục bộ: {error}\n")
            print(f"Cong {port} khong dung duoc. Dang thu cong khac.", flush=True)
        else:
            break

    with server:
        url = f"http://{host}:{server.server_address[1]}/"
        print(f"SCARA Lab: {url}", flush=True)
        if args.open:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
