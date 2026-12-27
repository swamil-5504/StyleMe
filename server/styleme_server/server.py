"""Local HTTP server the StyleMe app talks to over your Wi-Fi.

Privacy: photos are processed in memory on this PC and never written to disk or sent anywhere else.
Security: every request needs the pairing token printed at start-up (stored in server/.pairing-token).
"""

from __future__ import annotations

import argparse
import base64
import json
import secrets
import socket
import sys
import threading
import time
import traceback
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import cv2
import numpy as np

from . import __version__, imaging, models, shopping, trends
from .labels import PROMPTS
from .ml import TAGGER_BACKENDS, GarmentParser, Segmenter, Tagger
from .pipeline import Pipeline

MAX_BODY = 25 * 1024 * 1024
TOKEN_FILE = Path(__file__).resolve().parent.parent / ".pairing-token"
LOG_FILE = Path(__file__).resolve().parent.parent / "logs" / "requests.log"
_log_lock = threading.Lock()


def log(message: str) -> None:
    """Prints a timestamped line and appends it to server/logs/requests.log (no image data is ever logged)."""
    line = f"{time.strftime('%Y-%m-%d %H:%M:%S')} {message}"
    print(line, flush=True)
    with _log_lock:
        LOG_FILE.parent.mkdir(exist_ok=True)
        with open(LOG_FILE, "a", encoding="utf-8") as f:
            f.write(line + "\n")


def load_token(reset: bool = False) -> str:
    if TOKEN_FILE.exists() and not reset:
        token = TOKEN_FILE.read_text(encoding="utf-8").strip()
        if len(token) >= 16:
            return token
    token = secrets.token_urlsafe(18)
    TOKEN_FILE.write_text(token, encoding="utf-8")
    return token


def lan_addresses() -> list[str]:
    found: list[str] = []
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))  # no packet is sent; picks the interface used for the LAN
        found.append(s.getsockname()[0])
        s.close()
    except OSError:
        pass
    for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
        ip = info[4][0]
        if not ip.startswith("127.") and ip not in found:
            found.append(ip)
    return found


def b64(data: bytes) -> str:
    return base64.b64encode(data).decode("ascii")


class State:
    def __init__(self, token: str, quality: str, tagger: str = "siglip"):
        self.token = token
        self.default_quality = quality
        self.tagger_backend = tagger
        self.embedding_model: str | None = None
        self.pipeline: Pipeline | None = None
        self.ready = threading.Event()
        self.error: str | None = None
        self.busy = threading.Semaphore(1)  # one photo at a time keeps memory use predictable
        self.trends = trends.Trends()

    def outfit_in(self, rgb) -> list[dict] | None:
        """The clothes in a trend photo. Takes its turn with the user's own photos."""
        with self.busy:
            return trends.outfit_in(rgb, self.pipeline.parser, self.pipeline.tags)

    def load(self) -> None:
        try:
            print("Loading models (first run downloads ~1 GB)…", flush=True)
            for spec in models.ALL_MODELS:
                models.ensure(spec)  # FashionCLIP (optional) is fetched by Tagger only when chosen
            tagger = Tagger(PROMPTS, backend=self.tagger_backend)
            self.embedding_model = tagger.model_key
            self.pipeline = Pipeline(tagger, GarmentParser(), {self.default_quality: Segmenter(self.default_quality)})
            self.ready.set()
            print("Models ready.", flush=True)
        except Exception as exc:  # noqa: BLE001
            self.error = f"{type(exc).__name__}: {exc}"
            traceback.print_exc()


def garment_json(g, embedding_model: str | None = None) -> dict:
    # The master is always the garment alone, never the wearer; the room light's colour cast is removed.
    w, h, sample = imaging.color_sample(g.rgba, gains=g.white_balance)
    thumb = cv2.resize(g.preview, imaging.THUMB_SIZE, interpolation=cv2.INTER_AREA)
    out = {
        "kind": g.kind,
        "master": {"png": b64(imaging.encode_png(g.rgba)), "width": g.rgba.shape[1], "height": g.rgba.shape[0]},
        "preview": {"jpeg": b64(imaging.encode_jpeg(g.preview, 90)), "width": g.preview.shape[1], "height": g.preview.shape[0]},
        "thumbnail": {"jpeg": b64(imaging.encode_jpeg(thumb, 82)), "width": thumb.shape[1], "height": thumb.shape[0]},
        "sample": {"width": w, "height": h, "rgba": b64(sample)},
        "tags": g.tags,
        "steps": g.steps,
    }
    if g.embedding is not None and embedding_model:
        # float16 keeps it small (1.5 kB for 768 dims) with no measurable loss for cosine similarity.
        vec = np.asarray(g.embedding, np.float16)
        out["embedding"] = {"model": embedding_model, "dims": int(vec.size), "f16": b64(vec.tobytes())}
    return out


def make_handler(state: State):
    class Handler(BaseHTTPRequestHandler):
        server_version = f"StyleMe/{__version__}"

        def log_message(self, fmt, *args):  # one line per response, no request bodies
            log(f"{self.address_string()} {fmt % args}")

        def _cors(self):
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, X-StyleMe-Token")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")

        def _json(self, status: int, payload: dict):
            body = json.dumps(payload).encode("utf-8")
            self.send_response(status)
            self._cors()
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def _authorised(self) -> bool:
            given = self.headers.get("X-StyleMe-Token", "")
            if secrets.compare_digest(given, state.token):
                return True
            self._json(HTTPStatus.UNAUTHORIZED, {"error": "unauthorised", "message": "Wrong or missing pairing code."})
            return False

        def do_OPTIONS(self):  # noqa: N802
            self.send_response(HTTPStatus.NO_CONTENT)
            self._cors()
            self.end_headers()

        def do_GET(self) -> None:  # noqa: N802
            if self.path == "/v1/shop/status":
                if self._authorised():
                    self._json(HTTPStatus.OK, {"providers": shopping.status()})
                return
            if self.path == "/v1/trends":
                if self._authorised():
                    if state.ready.is_set():
                        state.trends.refresh_if_due(state.outfit_in)
                    looks = state.trends.snapshot()
                    # Until the models are loaded nothing can be looked up yet: tell the app to ask again.
                    looks["refreshing"] = looks["refreshing"] or not (state.ready.is_set() or state.error)
                    self._json(HTTPStatus.OK, looks)
                return
            if self.path != "/v1/health":
                self._json(HTTPStatus.NOT_FOUND, {"error": "not_found"})
                return
            if not self._authorised():
                return
            self._json(
                HTTPStatus.OK,
                {
                    "ok": True,
                    "version": __version__,
                    "ready": state.ready.is_set(),
                    "error": state.error,
                    "models": [
                        {"key": m.key, "license": m.license}
                        for m in (*models.ALL_MODELS, *models.OPTIONAL_MODELS)
                        if m.key != models.TAGGER.key or state.embedding_model == m.key
                    ],
                    "tagger": state.embedding_model,
                },
            )

        def _shop_search(self):
            length = int(self.headers.get("Content-Length") or 0)
            if length <= 0 or length > 10_000:
                return self._json(HTTPStatus.BAD_REQUEST, {"error": "bad_request", "message": "Invalid search."})
            try:
                req = json.loads(self.rfile.read(length))
                query = str(req.get("query", "")).strip()
                max_price = float(req["maxPrice"]) if req.get("maxPrice") else None
                limit = int(req.get("limit", 30))
                condition = req.get("condition")
            except (ValueError, TypeError, KeyError):
                return self._json(HTTPStatus.BAD_REQUEST, {"error": "bad_request", "message": "Invalid search."})
            if not query:
                return self._json(HTTPStatus.BAD_REQUEST, {"error": "bad_request", "message": "Enter what to search for."})
            log(f"<- {self.address_string()} POST /v1/shop/search ({len(query)} chars, max {max_price})")
            try:
                products = shopping.search(str(req.get("provider", "ebay")), query, max_price, limit, condition)
            except shopping.ShopError as e:
                status = HTTPStatus.SERVICE_UNAVAILABLE if e.code == "not_configured" else HTTPStatus.BAD_GATEWAY
                return self._json(status, {"error": e.code, "message": str(e)})
            return self._json(HTTPStatus.OK, {"products": products})

        def do_POST(self):  # noqa: N802
            if self.path == "/v1/shop/search":
                if self._authorised():
                    self._shop_search()
                return
            if self.path != "/v1/process":
                return self._json(HTTPStatus.NOT_FOUND, {"error": "not_found"})
            if not self._authorised():
                return
            length = int(self.headers.get("Content-Length") or 0)
            log(
                f"<- {self.address_string()} POST /v1/process {length / 1e6:.2f} MB "
                f"(transfer-encoding={self.headers.get('Transfer-Encoding')}, expect={self.headers.get('Expect')})"
            )
            if length <= 0 or length > MAX_BODY:
                return self._json(HTTPStatus.REQUEST_ENTITY_TOO_LARGE, {"error": "too_large", "message": "Photo too large."})
            if not state.ready.wait(timeout=600) or state.pipeline is None:
                return self._json(HTTPStatus.SERVICE_UNAVAILABLE, {"error": "not_ready", "message": state.error or "Models are still loading."})
            try:
                t_read = time.perf_counter()
                raw = self.rfile.read(length)
                log(f"   body received in {time.perf_counter() - t_read:.2f}s")
                request = json.loads(raw)
                image = base64.b64decode(request["image"], validate=True)
                mode = request.get("mode", "single")
                quality = request.get("quality", state.default_quality)
                finish = request.get("finish", "standard")
                if mode not in ("single", "outfit") or quality not in ("quality", "fast") or finish not in imaging.FINISH_LEVELS:
                    raise ValueError("bad options")
            except Exception:  # noqa: BLE001
                return self._json(HTTPStatus.BAD_REQUEST, {"error": "bad_request", "message": "Malformed request."})
            started = time.perf_counter()
            try:
                rgb = imaging.load_image(image)
                with state.busy:
                    result = state.pipeline.process(
                        rgb,
                        mode=mode,
                        quality=quality,
                        enhance=bool(request.get("enhance", True)),
                        straighten=bool(request.get("straighten", True)),
                        finish=finish,
                    )
                garments = [garment_json(g, state.embedding_model) for g in result.garments]
            except imaging.InvalidImage as exc:
                return self._json(HTTPStatus.UNPROCESSABLE_ENTITY, {"error": "invalid_image", "message": str(exc)})
            except Exception:  # noqa: BLE001
                traceback.print_exc()
                return self._json(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": "failed", "message": "Processing failed on the PC."})
            total = round(time.perf_counter() - started, 2)
            payload = {"mode": result.mode, "garments": garments, "timings": {**result.timings, "total": total}}
            log(
                f"   processed {rgb.shape[1]}x{rgb.shape[0]} ({mode}/{quality}) as {result.mode}: "
                f"{len(garments)} garment(s) in {total}s, sending {len(json.dumps(payload)) / 1e6:.1f} MB"
            )
            t_send = time.perf_counter()
            self._json(HTTPStatus.OK, payload)
            log(f"-> sent in {time.perf_counter() - t_send:.2f}s")

    return Handler


def print_pairing(port: int, token: str) -> None:
    addresses = lan_addresses()
    url = f"http://{addresses[0]}:{port}" if addresses else f"http://<this-pc-ip>:{port}"
    print("\n  StyleMe processing server")
    print(f"  Address:      {url}")
    for extra in addresses[1:]:
        print(f"                http://{extra}:{port}")
    print(f"  Pairing code: {token}\n")
    payload = json.dumps({"styleme": 1, "url": url, "token": token})
    try:
        import qrcode

        qr = qrcode.QRCode(border=1)
        qr.add_data(payload)
        qr.print_ascii(invert=True)
        print("  In StyleMe: Profile > Settings > Photo processing > Scan pairing code\n", flush=True)
    except Exception:  # noqa: BLE001
        pass


def main() -> None:
    parser = argparse.ArgumentParser(description="StyleMe local processing server")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--host", default="0.0.0.0")
    parser.add_argument("--quality", choices=("quality", "fast"), default="fast",
                        help="default background model: fast = IS-Net (~1 s), quality = BiRefNet (~10 s on CPU)")
    parser.add_argument("--tagger", choices=TAGGER_BACKENDS, default="siglip",
                        help="garment tagger: siglip = Marqo-FashionSigLIP (default), fashion-clip = FashionCLIP")
    parser.add_argument("--new-code", action="store_true", help="generate a new pairing code")
    args = parser.parse_args()
    shopping.load_env()
    token = load_token(reset=args.new_code)
    state = State(token, args.quality, args.tagger)
    threading.Thread(target=state.load, daemon=True).start()
    server = ThreadingHTTPServer((args.host, args.port), make_handler(state))
    print_pairing(args.port, token)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("Stopped.")


if __name__ == "__main__":
    main()
