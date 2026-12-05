import argparse
import socket
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread


class WebHandler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
    }

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


class WebServer(ThreadingHTTPServer):
    allow_reuse_address = not hasattr(socket, "SO_EXCLUSIVEADDRUSE")

    def server_bind(self):
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def main(argv=None):
    parser = argparse.ArgumentParser(description="Chạy mô phỏng SCARA Lab trên máy.")
    parser.add_argument("port", type=int, nargs="?", help="Mặc định thử 8082, 8765 rồi chọn một cổng trống.")
    parser.add_argument("--open", action="store_true", help="Mở SCARA Lab trong trình duyệt.")
    parser.add_argument("--offline", action="store_true", help="Tạo bản HTML mở trực tiếp từ mã trong dist.")
    args = parser.parse_args(argv)
    project = Path(__file__).resolve().parent
    if args.offline:
        if args.port is not None:
            parser.error("Chế độ mở trực tiếp không dùng số cổng.")
        from build_offline import build_offline

        try:
            page = build_offline(project / "SCARA-Lab-Mo-Truc-Tiep.html")
        except (OSError, ValueError) as error:
            parser.exit(1, f"Không thể tạo bản mở trực tiếp: {error}\n")
        print(f"SCARA Lab · Teaching và Code: {page}", flush=True)
        if args.open and not open_browser(page.as_uri()):
            parser.exit(1, "Bấm đúp tệp HTML đã tạo để mở SCARA Lab.\n")
        return

    if args.port is not None and not 1024 <= args.port <= 65535:
        parser.error("Cổng phải nằm trong khoảng 1024–65535.")

    dist = project / "dist"
    if not (dist / "index.html").is_file():
        parser.exit(1, "Không tìm thấy dist/index.html. Hãy giữ nguyên cấu trúc thư mục SCARA Lab.\n")

    host = "127.0.0.1"
    handler = partial(WebHandler, directory=str(dist))
    ports = (args.port,) if args.port is not None else (8082, 8765, 0)
    for port in ports:
        try:
            server = WebServer((host, port), handler)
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
            Thread(target=open_browser, args=(url,), daemon=True).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


def open_browser(url):
    try:
        if webbrowser.open_new_tab(url):
            return True
    except (OSError, webbrowser.Error):
        pass
    print(f"Mở địa chỉ sau trong trình duyệt: {url}", flush=True)
    return False


if __name__ == "__main__":
    main()
