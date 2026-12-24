# Stands where api.github.com is for ios/check.sh: hands each call to `gh`, which is signed in on this Mac.
import http.server, re, subprocess, sys

class Door(http.server.BaseHTTPRequestHandler):
    def pass_on(self):
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        # only what the app itself asks for
        if not re.fullmatch(r"/(user|repos/[\w-]+/chess-progress(/[\w/.?=-]*)?)", self.path): return self.send_error(403)
        args = ["gh", "api", self.path.lstrip("/"), "-X", self.command]
        if "raw" in self.headers.get("Accept", ""): args += ["-H", "Accept: application/vnd.github.raw+json"]
        if body: args += ["--input", "-"]
        r = subprocess.run(args, input=body, capture_output=True)
        said = re.search(rb"HTTP (\d{3})", r.stderr)
        self.send_response(200 if r.returncode == 0 else int(said[1]) if said else 502)
        self.send_header("Content-Length", str(len(r.stdout)))
        self.end_headers()
        self.wfile.write(r.stdout)
    do_GET = do_POST = do_PATCH = pass_on
    def log_message(self, *a): pass

http.server.ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), Door).serve_forever()
