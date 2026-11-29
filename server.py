#!/usr/bin/env python3
"""
server.py — Máy chủ cục bộ bảo mật cho Mechatronics Morning Hub
- Phục vụ danh sách trắng file tĩnh PWA (chặn .git, reports, .agents, mã backend, directory listing)
- /api/rss?url=...     : Proxy RSS đã khóa SSRF, ép Content-Type XML + sandbox CSP
- /api/article?url=... : Trích xuất văn bản bài viết tuyến tính O(n), khóa SSRF & giới hạn kích thước
- /api/tts?text=...    : Sinh MP3 giọng đọc tiếng Việt (whitelist giọng, giới hạn độ dài & RAM)
- /api/sync            : Đồng bộ cục bộ (token qua header X-Sync-Token, chống CSRF)
- /api/capabilities    : Trả về danh sách tính năng & giọng Cloud sẵn có
"""
import asyncio
import http.client
import ipaddress
import json
import os
import re
import socket
import ssl
import sys
import threading
import time
import urllib.parse
from collections import OrderedDict
from html.parser import HTMLParser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

try:
    import edge_tts

    HAS_EDGE_TTS = True
except ImportError:
    HAS_EDGE_TTS = False

PORT = int(os.environ.get("PORT", "5173"))
HOST = os.environ.get("HOST", "127.0.0.1")
BASE_DIR = os.path.realpath(os.path.dirname(os.path.abspath(__file__)))

# Danh sách trắng tệp tĩnh PWA được phép phục vụ
STATIC_EXACT_PATHS = {"/", "/index.html", "/manifest.json", "/sw.js"}
STATIC_ALLOWED_PREFIXES = ("/css/", "/js/", "/icons/")
STATIC_ALLOWED_EXTS = {".html", ".css", ".js", ".json", ".png", ".svg", ".ico", ".webp"}

# Giới hạn bảo vệ chống DoS / cạn RAM
MAX_RSS_BYTES = 2 * 1024 * 1024
MAX_ARTICLE_BYTES = 512 * 1024
MAX_TTS_BYTES = 512 * 1024
MAX_TTS_TEXT_LEN = 1500
MAX_TTS_CHUNKS = 8
MAX_TTS_CACHE_ITEMS = 60
MAX_TTS_CACHE_BYTES = 15 * 1024 * 1024
MAX_SYNC_BODY_BYTES = 524288
MAX_SYNC_KEYS = 200
MAX_REDIRECTS = 3

CLOUD_VOICES = [
    {"id": "edge:vi-VN-HoaiMyNeural", "label": "★ Hoài My Neural (Nữ VN — Tự nhiên)"},
    {"id": "edge:en-US-AndrewMultilingualNeural", "label": "★ Andrew Neural (Nam — Song ngữ Việt/Anh)"},
    {"id": "edge:en-US-AvaMultilingualNeural", "label": "★ Ava Neural (Nữ — Song ngữ Việt/Anh)"},
    {"id": "edge:en-US-BrianMultilingualNeural", "label": "★ Brian Neural (Nam — Phát thanh viên)"},
    {"id": "edge:en-US-EmmaMultilingualNeural", "label": "★ Emma Neural (Nữ — Dịu dàng, rõ chữ)"},
]
GOOGLE_VOICE = {"id": "google:vi", "label": "★ Google Tiếng Việt (Dự phòng)"}
ALLOWED_VOICE_IDS = {v["id"] for v in CLOUD_VOICES} | {GOOGLE_VOICE["id"]}

APP_CSP = (
    "default-src 'self'; "
    "script-src 'self'; "
    "style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data: blob:; "
    "media-src 'self' blob: https://translate.google.com; "
    "connect-src 'self' https://mecha-hub-api.hieuminh0945.workers.dev "
    "https://api.open-meteo.com https://air-quality-api.open-meteo.com "
    "https://geocoding-api.open-meteo.com https://api.bigdatacloud.net "
    "https://open.er-api.com https://api.github.com https://translate.googleapis.com "
    "https://generativelanguage.googleapis.com https://api.groq.com "
    "https://api.rss2json.com https://api.allorigins.win https://api.codetabs.com; "
    "object-src 'none'; "
    "base-uri 'self'; "
    "form-action 'self'; "
    "frame-ancestors 'none'"
)

# Cache MP3 tạm trong RAM (LRU có giới hạn số mục & tổng dung lượng)
TTS_CACHE = OrderedDict()
TTS_CACHE_BYTES = 0
TTS_LOCK = threading.Lock()

SYNC_STORE = OrderedDict()
SYNC_LOCK = threading.Lock()

SSL_CTX = ssl.create_default_context()
SSL_CTX.check_hostname = True
SSL_CTX.verify_mode = ssl.CERT_REQUIRED
SSL_CTX.minimum_version = ssl.TLSVersion.TLSv1_2


def _log_error(context: str, detail: str) -> None:
    safe_detail = re.sub(r"[\r\n]+", " ", str(detail))[:240]
    sys.stderr.write(json.dumps({"level": "error", "context": context, "detail": safe_detail}, ensure_ascii=False) + "\n")
    sys.stderr.flush()


class ArticleTextExtractor(HTMLParser):
    """Trích xuất text bài báo tuyến tính O(n), bỏ qua thẻ nhiễu/script chống ReDoS."""

    SKIP_TAGS = {"script", "style", "noscript", "svg", "iframe", "nav", "footer", "aside", "form"}

    def __init__(self, limit: int = 6500):
        super().__init__(convert_charrefs=True)
        self._skip_depth = 0
        self._parts = []
        self._len = 0
        self._limit = limit

    def handle_starttag(self, tag, attrs):
        if tag.lower() in self.SKIP_TAGS:
            self._skip_depth += 1

    def handle_endtag(self, tag):
        if tag.lower() in self.SKIP_TAGS and self._skip_depth > 0:
            self._skip_depth -= 1

    def handle_data(self, data):
        if self._skip_depth > 0 or self._len >= self._limit + 512:
            return
        cleaned = data.strip()
        if cleaned:
            self._parts.append(cleaned)
            self._len += len(cleaned) + 1

    def get_text(self) -> str:
        return re.sub(r"\s+", " ", " ".join(self._parts)).strip()[: self._limit]


def extract_article_text(html: str, limit: int = 6500) -> str:
    parser = ArticleTextExtractor(limit=limit)
    parser.feed(html)
    parser.close()
    return parser.get_text()


def _is_public_ip(ip_str: str) -> bool:
    try:
        ip = ipaddress.ip_address(ip_str)
        if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
            ip = ip.ipv4_mapped
        return (
            ip.is_global
            and not ip.is_private
            and not ip.is_loopback
            and not ip.is_link_local
            and not ip.is_multicast
            and not ip.is_reserved
            and not ip.is_unspecified
        )
    except ValueError:
        return False


def validate_outbound_url(raw_url: str):
    """Xác thực URL đầu ra chống SSRF: chỉ http/https, port 80/443, chỉ IP công cộng."""
    if not raw_url or len(raw_url) > 2048:
        raise ValueError("URL không hợp lệ")
    parsed = urllib.parse.urlsplit(raw_url.strip())
    scheme = parsed.scheme.lower()
    if scheme not in ("http", "https"):
        raise ValueError("Chỉ hỗ trợ giao thức http/https")
    if parsed.username or parsed.password:
        raise ValueError("Không hỗ trợ thông tin xác thực trong URL")
    host = (parsed.hostname or "").strip().lower().rstrip(".")
    if not host or host == "localhost" or host.endswith((".local", ".internal", ".localhost", ".arpa")):
        raise ValueError("Tên miền không được phép")
    try:
        port = parsed.port or (443 if scheme == "https" else 80)
    except ValueError as exc:
        raise ValueError("Cổng kết nối không hợp lệ") from exc
    if port not in (80, 443):
        raise ValueError("Chỉ hỗ trợ cổng 80 và 443")

    # Chặn trực tiếp IP literal nội bộ trước khi gọi DNS
    try:
        ipaddress.ip_address(host)
        if not _is_public_ip(host):
            raise ValueError("Địa chỉ IP nội bộ không được phép")
        resolved_ips = [host]
    except ValueError as exc:
        if "nội bộ" in str(exc):
            raise
        try:
            infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
        except socket.gaierror as gerr:
            raise ValueError("Không phân giải được tên miền") from gerr
        resolved_ips = []
        for info in infos:
            ip_addr = info[4][0]
            if not _is_public_ip(ip_addr):
                raise ValueError("Địa chỉ đích thuộc mạng nội bộ/riêng tư")
            if ip_addr not in resolved_ips:
                resolved_ips.append(ip_addr)
        if not resolved_ips:
            raise ValueError("Không tìm thấy địa chỉ IP hợp lệ")

    path = parsed.path or "/"
    if parsed.query:
        path = f"{path}?{parsed.query}"
    return scheme, host, port, path, resolved_ips[0]


def _read_limited(resp: http.client.HTTPResponse, max_bytes: int) -> bytes:
    chunks = []
    total = 0
    while True:
        chunk = resp.read(16384)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise ValueError("Phản hồi vượt quá giới hạn kích thước cho phép")
        chunks.append(chunk)
    return b"".join(chunks)


def safe_http_fetch(url: str, headers: dict, timeout: int = 12, max_bytes: int = MAX_RSS_BYTES):
    """Tải HTTP/HTTPS an toàn bằng http.client: khóa SSRF ở mỗi hop redirect & giới hạn byte đọc."""
    current_url = url
    for _ in range(MAX_REDIRECTS + 1):
        scheme, host, port, path, resolved_ip = validate_outbound_url(current_url)
        conn = None
        try:
            if scheme == "https":
                conn = http.client.HTTPSConnection(host, port, timeout=timeout, context=SSL_CTX)
            else:
                conn = http.client.HTTPConnection(resolved_ip, port, timeout=timeout)
            req_headers = {"Host": host, "Accept-Encoding": "identity", **headers}
            conn.request("GET", path, headers=req_headers)
            resp = conn.getresponse()
            if resp.status in (301, 302, 303, 307, 308):
                loc = resp.getheader("Location")
                resp.read(1024)
                if not loc:
                    raise ValueError("Redirect thiếu Location")
                current_url = urllib.parse.urljoin(current_url, loc)
                continue
            body = _read_limited(resp, max_bytes)
            return resp.status, dict(resp.getheaders()), body
        finally:
            if conn is not None:
                conn.close()
    raise ValueError("Quá nhiều lần chuyển hướng")


def _looks_like_feed_xml(data: bytes) -> bool:
    head = data[:2048].lstrip(b"\xef\xbb\xbf \t\r\n").lower()
    return any(tok in head for tok in (b"<?xml", b"<rss", b"<feed", b"<rdf:rdf", b"<channel"))


async def synth_edge_tts(text: str, voice: str, rate_pct: int) -> bytes:
    sign = "+" if rate_pct >= 0 else ""
    comm = edge_tts.Communicate(text, voice, rate=f"{sign}{rate_pct}%")
    chunks = []
    total = 0
    async for chunk in comm.stream():
        if chunk["type"] == "audio":
            data = chunk["data"]
            total += len(data)
            if total > MAX_TTS_BYTES * 4:
                raise ValueError("Audio vượt quá giới hạn")
            chunks.append(data)
    return b"".join(chunks)


def synth_google_tts(text: str) -> bytes:
    """Google Translate TTS qua kết nối HTTPS cố định tới translate.google.com (giới hạn tối đa 8 đoạn)."""
    parts = []
    cur = ""
    for seg in text.replace(";", ".").split("."):
        seg = seg.strip()
        if not seg:
            continue
        if len(cur) + len(seg) + 2 <= 170:
            cur = f"{cur}. {seg}" if cur else seg
        else:
            if cur:
                parts.append(cur)
            if len(seg) <= 170:
                cur = seg
            else:
                words = seg.split()
                buf = ""
                for w in words:
                    if len(buf) + len(w) + 1 <= 170:
                        buf = f"{buf} {w}".strip()
                    else:
                        if buf:
                            parts.append(buf)
                        buf = w
                cur = buf
    if cur:
        parts.append(cur)

    audio = bytearray()
    for p in parts[:MAX_TTS_CHUNKS]:
        q_path = "/translate_tts?ie=UTF-8&tl=vi&client=tw-ob&q=" + urllib.parse.quote(p)
        conn = http.client.HTTPSConnection("translate.google.com", 443, timeout=10, context=SSL_CTX)
        try:
            conn.request("GET", q_path, headers={"User-Agent": "Mozilla/5.0"})
            resp = conn.getresponse()
            if resp.status != 200:
                raise ValueError(f"Google TTS HTTP {resp.status}")
            audio.extend(_read_limited(resp, MAX_TTS_BYTES))
        finally:
            conn.close()
    return bytes(audio)


def _is_allowed_static_path(url_path: str) -> bool:
    decoded = urllib.parse.unquote(url_path)
    if "\x00" in decoded or "\\" in decoded:
        return False
    segments = [s for s in decoded.split("/") if s]
    if any(s.startswith(".") or s == ".." for s in segments):
        return False
    if decoded in STATIC_EXACT_PATHS:
        return True
    if any(decoded.startswith(pref) for pref in STATIC_ALLOWED_PREFIXES):
        _, ext = os.path.splitext(decoded.lower())
        return ext in STATIC_ALLOWED_EXTS
    return False


class HubHandler(SimpleHTTPRequestHandler):
    server_version = "MechaHub"
    sys_version = ""

    def __init__(self, *args, **kwargs):
        self._custom_csp = None
        super().__init__(*args, directory=BASE_DIR, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        self.send_header("Permissions-Policy", "camera=(self), geolocation=(self), microphone=(), payment=(), usb=()")
        self.send_header("Content-Security-Policy", self._custom_csp or APP_CSP)
        super().end_headers()

    def list_directory(self, path):
        self.send_error(403, "Forbidden")
        return None

    def _is_allowed_origin(self) -> bool:
        origin = self.headers.get("Origin")
        if not origin:
            return True
        parsed = urllib.parse.urlsplit(origin)
        allowed_hosts = {"127.0.0.1", "localhost"}
        try:
            if not ipaddress.ip_address(HOST).is_unspecified:
                allowed_hosts.add(HOST.lower())
        except ValueError:
            if HOST:
                allowed_hosts.add(HOST.lower())
        return parsed.scheme == "http" and (parsed.hostname or "").lower() in allowed_hosts and parsed.port == PORT

    def _send_json(self, obj, code=200):
        self._custom_csp = "default-src 'none'"
        raw = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        self._custom_csp = None
        parsed = urllib.parse.urlparse(self.path)
        qs = urllib.parse.parse_qs(parsed.query)

        if parsed.path.startswith("/api/") and not self._is_allowed_origin():
            return self._send_json({"error": "Origin không được phép"}, 403)

        if parsed.path == "/api/capabilities":
            voices = list(CLOUD_VOICES) if HAS_EDGE_TTS else []
            voices.append(GOOGLE_VOICE)
            return self._send_json({"rssProxy": True, "articleProxy": True, "cloudSync": True, "cloudVoices": voices})

        if parsed.path == "/api/sync":
            if "code" in qs:
                return self._send_json({"error": "Vui lòng truyền token đồng bộ qua header X-Sync-Token"}, 400)
            token = (self.headers.get("X-Sync-Token") or "").strip().lower()
            if not re.match(r"^[a-f0-9]{32,64}$", token):
                return self._send_json({"error": "Token đồng bộ không hợp lệ"}, 400)
            with SYNC_LOCK:
                payload = SYNC_STORE.get(token)
            if payload is None:
                return self._send_json({"ok": True, "empty": True})
            return self._send_json({"ok": True, "payload": payload})

        if parsed.path == "/api/article":
            url = (qs.get("url") or [""])[0].strip()
            try:
                validate_outbound_url(url)
            except ValueError as e:
                return self._send_json({"error": str(e)}, 400)
            try:
                status, _, body = safe_http_fetch(
                    url,
                    headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0 Safari/537.36"},
                    timeout=12,
                    max_bytes=MAX_ARTICLE_BYTES,
                )
                if status >= 400:
                    return self._send_json({"error": "Không tải được nội dung bài viết"}, 502)
                html = body.decode("utf-8", errors="ignore")
                txt = extract_article_text(html, limit=6500)
                return self._send_json({"ok": True, "text": txt})
            except Exception as e:
                _log_error("/api/article", str(e))
                return self._send_json({"error": "Không tải được nội dung bài viết"}, 502)

        if parsed.path == "/api/rss":
            url = (qs.get("url") or [""])[0].strip()
            try:
                validate_outbound_url(url)
            except ValueError as e:
                return self._send_json({"error": str(e)}, 400)
            try:
                status, _, data = safe_http_fetch(
                    url,
                    headers={
                        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36",
                        "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml, */*;q=0.5",
                    },
                    timeout=6,
                    max_bytes=MAX_RSS_BYTES,
                )
                if status >= 400:
                    return self._send_json({"error": "Nguồn RSS trả lỗi"}, 502)
                if not _looks_like_feed_xml(data):
                    return self._send_json({"error": "Nội dung trả về không phải RSS/XML hợp lệ"}, 415)
                self._custom_csp = "default-src 'none'; sandbox"
                self.send_response(200)
                self.send_header("Content-Type", "application/xml; charset=utf-8")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
            except Exception as e:
                _log_error("/api/rss", str(e))
                self._send_json({"error": "Không tải được nguồn RSS"}, 502)
            return

        if parsed.path == "/api/tts":
            text = (qs.get("text") or [""])[0].strip()
            voice = (qs.get("voice") or ["edge:vi-VN-HoaiMyNeural" if HAS_EDGE_TTS else "google:vi"])[0].strip()
            if voice not in ALLOWED_VOICE_IDS:
                return self._send_json({"error": "Giọng đọc không hợp lệ"}, 400)
            if not text or len(text) > MAX_TTS_TEXT_LEN:
                return self._send_json({"error": "Nội dung text trống hoặc vượt giới hạn"}, 400)
            try:
                rate = float((qs.get("rate") or ["1.0"])[0])
            except ValueError:
                rate = 1.0

            rate_pct = max(-40, min(50, round((rate - 1.0) * 100)))
            cache_key = (voice, rate_pct, text)
            with TTS_LOCK:
                cached = TTS_CACHE.get(cache_key)
                if cached is not None:
                    TTS_CACHE.move_to_end(cache_key)
            if cached is None:
                try:
                    if voice.startswith("edge:") and HAS_EDGE_TTS:
                        vname = voice.split(":", 1)[1]
                        try:
                            cached = asyncio.run(synth_edge_tts(text, vname, rate_pct))
                        except Exception:
                            cached = synth_google_tts(text)
                    else:
                        cached = synth_google_tts(text)
                    global TTS_CACHE_BYTES
                    with TTS_LOCK:
                        while (
                            len(TTS_CACHE) >= MAX_TTS_CACHE_ITEMS
                            or TTS_CACHE_BYTES + len(cached) > MAX_TTS_CACHE_BYTES
                        ) and TTS_CACHE:
                            _, evicted = TTS_CACHE.popitem(last=False)
                            TTS_CACHE_BYTES -= len(evicted)
                        TTS_CACHE[cache_key] = cached
                        TTS_CACHE_BYTES += len(cached)
                except Exception as e:
                    _log_error("/api/tts", str(e))
                    return self._send_json({"error": "Không tạo được âm thanh TTS"}, 502)

            self._custom_csp = "default-src 'none'"
            self.send_response(200)
            self.send_header("Content-Type", "audio/mpeg")
            self.send_header("Content-Length", str(len(cached)))
            self.end_headers()
            self.wfile.write(cached)
            return

        # Phục vụ tệp tĩnh PWA theo danh sách trắng nghiêm ngặt
        if not _is_allowed_static_path(parsed.path):
            self.send_error(404, "Not Found")
            return
        target = self.translate_path(parsed.path)
        if os.path.isdir(target):
            target = os.path.join(target, "index.html")
        real_target = os.path.realpath(target)
        try:
            if os.path.commonpath([BASE_DIR, real_target]) != BASE_DIR or not os.path.isfile(real_target):
                self.send_error(404, "Not Found")
                return
        except ValueError:
            self.send_error(404, "Not Found")
            return
        return super().do_GET()

    def do_POST(self):
        self._custom_csp = None
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path != "/api/sync":
            return self._send_json({"error": "Not found"}, 404)
        if not self._is_allowed_origin():
            return self._send_json({"error": "Origin không được phép"}, 403)
        ctype = (self.headers.get("Content-Type") or "").split(";", 1)[0].strip().lower()
        if ctype != "application/json":
            return self._send_json({"error": "Yêu cầu Content-Type: application/json"}, 415)
        try:
            length = int(self.headers.get("Content-Length") or "0")
        except ValueError:
            return self._send_json({"error": "Content-Length không hợp lệ"}, 400)
        if length <= 0 or length > MAX_SYNC_BODY_BYTES:
            return self._send_json({"error": "Kích thước payload không hợp lệ"}, 413)
        try:
            body = json.loads(self.rfile.read(length).decode("utf-8"))
        except Exception:
            return self._send_json({"error": "JSON không hợp lệ"}, 400)
        if not isinstance(body, dict):
            return self._send_json({"error": "Payload JSON không hợp lệ"}, 400)
        token = (self.headers.get("X-Sync-Token") or "").strip().lower()
        payload = body.get("payload")
        if not re.match(r"^[a-f0-9]{32,64}$", token) or not isinstance(payload, dict):
            return self._send_json({"error": "Thiếu token hoặc dữ liệu đồng bộ"}, 400)
        saved = {**payload, "syncedAt": int(time.time() * 1000)}
        with SYNC_LOCK:
            if token not in SYNC_STORE and len(SYNC_STORE) >= MAX_SYNC_KEYS:
                SYNC_STORE.popitem(last=False)
            SYNC_STORE[token] = saved
            SYNC_STORE.move_to_end(token)
        return self._send_json({"ok": True, "syncedAt": saved["syncedAt"]})

    def log_message(self, fmt, *args):
        # Chỉ ghi log lỗi (4xx/5xx) và luôn loại bỏ query string để tránh ghi lộ tham số nhạy cảm
        if len(args) >= 2 and str(args[1]).startswith(("4", "5")):
            req_line = str(args[0])
            parts = req_line.split(" ")
            if len(parts) >= 2:
                parts[1] = parts[1].split("?", 1)[0]
                req_line = " ".join(parts)
            _log_error("http", f"{req_line} -> {args[1]}")


class QuietThreadingHTTPServer(ThreadingHTTPServer):
    daemon_threads = True

    def handle_error(self, request, client_address):
        exc = sys.exc_info()[1]
        if isinstance(exc, (ConnectionAbortedError, ConnectionResetError, BrokenPipeError)):
            return
        super().handle_error(request, client_address)


if __name__ == "__main__":
    srv = QuietThreadingHTTPServer((HOST, PORT), HubHandler)
    print(f"Mechatronics Morning Hub running at http://{HOST}:{PORT} (edge_tts={HAS_EDGE_TTS})", flush=True)
    srv.serve_forever()
