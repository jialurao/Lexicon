"""Serve Lexicon locally. --lan enables trusted Wi-Fi access with no password."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import ipaddress
import json
from pathlib import Path
import socket
import threading
import webbrowser

from build import ROOT, build, read_groups
from progress import Progress

PRIVATE = [ipaddress.ip_network(c) for c in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")]


def private_ipv4(value):
    ip = ipaddress.IPv4Address(value)
    return any(ip in subnet for subnet in PRIVATE)


def address(manual=None):
    if manual:
        if private_ipv4(manual):
            return manual
        raise ValueError("Use a private IPv4 address from your Wi-Fi adapter.")
    possible = socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET, socket.SOCK_STREAM)
    ips = list(dict.fromkeys(s[4][0] for s in possible if private_ipv4(s[4][0])))
    # Prefer Wi-Fi over virtual adapters on typical PCs.
    ips.sort(key=lambda s: 0 if s.startswith("192.168.") else 1 if s.startswith("10.") else 2)
    for candidate in ips:
        # Do not advertise a stale DNS entry from a disconnected adapter.
        try:
            with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
                sock.bind((candidate, 0))
                return candidate
        except OSError:
            continue
    raise ValueError("No private LAN address found. Try --lan --ip YOUR_WIFI_IPV4")


class Handler(BaseHTTPRequestHandler):
    server_version = "Lexicon"
    sys_version = ""

    def log_message(self, *args):
        pass

    def reply(self, code, data=b"", kind="text/plain; charset=utf-8", extra=()):
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Cache-Control", "no-store" if kind != "audio/mpeg" else "no-cache")
        for k, v in extra:
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            try:
                self.wfile.write(data)
            except (ConnectionResetError, BrokenPipeError):
                pass

    def permitted(self):
        origin = self.headers.get("Origin")
        return (self.headers.get("Host") == self.server.host_port
                and (not origin or origin == "http://" + self.server.host_port)
                and self.headers.get("Sec-Fetch-Site", "none") != "cross-site")

    def progress(self):
        data = json.dumps({"records": self.server.db.snapshot()}, ensure_ascii=False)
        self.reply(200, data.encode(), "application/json; charset=utf-8")

    def do_GET(self):
        if not self.permitted():
            return self.reply(403)
        path = self.path.split("?", 1)[0]
        if path in ("/", "/index.html"):
            return self.reply(200, self.server.html, "text/html; charset=utf-8")
        if path == "/progress":
            return self.progress()
        if path in self.server.audio:
            try:
                data = self.server.audio[path].read_bytes()
            except OSError:
                return self.reply(404)
            # These short clips are small enough to serve as complete resources.
            return self.reply(200, data, "audio/mpeg")
        self.reply(404)

    do_HEAD = do_GET

    def do_POST(self):
        if not self.permitted() or self.headers.get("Origin") != "http://" + self.server.host_port:
            return self.reply(403)
        if self.path != "/progress":
            return self.reply(404)
        if self.headers.get_content_type() != "application/json":
            return self.reply(415)
        try:
            size = int(self.headers.get("Content-Length", "-1"))
            if not 0 < size <= 5_000_000:
                return self.reply(413)
            self.connection.settimeout(8)
            obj = json.loads(self.rfile.read(size).decode("utf8"))
            self.server.db.update(obj)
        except (ValueError, RecursionError):
            return self.reply(400)
        except OSError:
            return self.reply(500)
        self.progress()


def server(ip, port, mode, directory):
    html, audio = build(mode)
    groups, _ = read_groups()
    words = {w["word"] for g in groups for w in g["words"]}
    db = Progress(directory / "progress.json", words)
    srv = ThreadingHTTPServer((ip, port), Handler)
    srv.host_port = ip + ":" + str(srv.server_port)
    srv.html, srv.audio, srv.db = html.encode(), audio, db
    return srv


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--lan", action="store_true")
    cli.add_argument("--ip", help="private IPv4 adapter, requires --lan")
    cli.add_argument("--port", type=int, default=8765)
    cli.add_argument("--data-dir", type=Path, default=ROOT / "local-data")
    cli.add_argument("--no-browser", action="store_true")
    args = cli.parse_args()
    if args.ip and not args.lan:
        cli.error("--ip needs --lan")
    if not 0 <= args.port < 65536:
        cli.error("Invalid port")
    try:
        ip = address(args.ip) if args.lan else "127.0.0.1"
        with server(ip, args.port, "lan" if args.lan else "pc", args.data_dir) as srv:
            url = "http://" + srv.host_port + "/"
            if args.lan:
                print("No password. Only use on private Wi-Fi you trust.")
                print("Anyone who can reach this address can read and update your progress.")
            print("Open " + url, flush=True)
            print("Keep this window open. Press Ctrl+C to stop.", flush=True)
            if not args.no_browser:
                threading.Timer(0.25, webbrowser.open, (url,)).start()
            srv.serve_forever()
    except KeyboardInterrupt:
        print("Stopped.")
    except (OSError, ValueError, KeyError) as err:
        cli.error(str(err))


if __name__ == "__main__":
    main()
