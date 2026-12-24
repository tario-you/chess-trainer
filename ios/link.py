# The file both ends of the phone's link read (mac/link.swift): link.py FILE HOST PORT [COPY]. The key is made once and kept.
import base64, json, os, secrets, sys

file, host, port, *copy = sys.argv[1:]
try: key = json.load(open(file))["key"]
except (OSError, ValueError, KeyError): key = base64.b64encode(secrets.token_bytes(32)).decode()
os.makedirs(os.path.dirname(file), mode=0o700, exist_ok=True)
for path in [file, *copy]:
    with open(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f: json.dump({"host": host, "port": int(port), "key": key}, f)
    os.chmod(path, 0o600)
