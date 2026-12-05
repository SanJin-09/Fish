"""Black aquarium window, served locally with automatic scene refresh."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote
import threading
import webbrowser

ROOT = Path(__file__).resolve().parent
SCENE = ROOT / 'scene.html'
ASSETS = {
    f'/{path}': (ROOT / path, 'text/javascript; charset=utf-8')
    for path in (
        'entities/depth.js',
        'entities/tank-view.js',
        'entities/seabed.js',
        'entities/fish-shadows.js',
        'entities/reef/renderer.js',
        'entities/reef/shaders.js',
        'entities/reef/landscape.js',
        'entities/reef/decoration-models.js',
        'entities/reef/decoration-canvas.js',
        'entities/reef/decoration-lab.js',
        'vendor/three-r180/three.module.min.js',
        'vendor/three-r180/three.core.min.js',
        'entities/distance-inspector.js',
        'entities/aquarium-camera.js',
        'entities/fish-drag.js',
        'entities/fish-traits.js',
        'entities/fish-world.js',
        'entities/fish-canvas.js',
        'entities/parametric-fish.js',
        'entities/tang-shapes.js',
        'entities/reef-fish-shapes.js',
        'entities/ocean-fish-shapes.js',
        'entities/blacktip-porcupine-shapes.js',
        'entities/fish-ascii.js',
        'entities/fish-lab.js',
        'entities/scene-batch.js',
        'entities/kelp-canvas.js',
        'entities/effects/bubble.js',
        'entities/effects/spark.js',
        'entities/organisms/blacktip.js',
        'entities/organisms/clownfish.js',
        'entities/organisms/coral.js',
        'entities/organisms/decoration.js',
        'entities/organisms/mahi-mahi.js',
        'entities/organisms/grouper.js',
        'entities/organisms/cornetfish.js',
        'entities/organisms/trevally.js',
        'entities/organisms/porcupinefish.js',
        'entities/organisms/sardine.js',
        'entities/organisms/seaweed.js',
        'entities/organisms/small-fish.js',
        'entities/organisms/sunfish.js',
    )
}

# Coral assets, colony simulation and the optional inspector share the local resource map.
for module in (ROOT / 'entities/reef/corals').glob('*.mjs'):
    ASSETS['/' + module.relative_to(ROOT).as_posix()] = (module, 'text/javascript; charset=utf-8')

class Handler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def do_GET(self):
        request_path = unquote(self.path.split('?', 1)[0])
        if request_path == '/version':
            paths = [SCENE, *(path for path, _ in ASSETS.values())]
            body = '-'.join(str(path.stat().st_mtime_ns) for path in paths).encode()
            content_type = 'text/plain'
        elif request_path in ('/', '/scene.html'):
            body = SCENE.read_bytes()
            content_type = 'text/html; charset=utf-8'
        elif request_path in ASSETS:
            path, content_type = ASSETS[request_path]
            body = path.read_bytes()
        else:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header('Content-Type', content_type)
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass

if __name__ == '__main__':
    server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
    url = 'http://127.0.0.1:{}/'.format(server.server_port)
    print('Window: ' + url, flush=True)
    print('Double-click to enter fullscreen; Esc to leave. Edit scene.html to refresh.', flush=True)
    threading.Timer(0.5, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
