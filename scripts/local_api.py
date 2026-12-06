"""API local para desarrollar sin AWS: la MISMA Lambda, con DynamoDB simulada por moto.

    python scripts/local_api.py            # http://localhost:8000
    PORT=8100 python scripts/local_api.py

Convierte cada petición HTTP en un evento de API Gateway v2 (payload 2.0), llama a
`lambda_handler` y devuelve su respuesta. Los datos viven en memoria: se pierden
al cerrar el proceso.
"""

import json
import os
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import urlsplit

# Credenciales falsas SIEMPRE: aunque la terminal tenga una sesión real de AWS,
# la API local no debe usarla (ni fallar si esa sesión está vencida).
for _var in ("AWS_PROFILE", "AWS_REGION", "AWS_ACCOUNT_ID", "AWS_CREDENTIAL_EXPIRATION", "AWS_SESSION_TOKEN"):
    os.environ.pop(_var, None)
os.environ["AWS_ACCESS_KEY_ID"] = "local"
os.environ["AWS_SECRET_ACCESS_KEY"] = "local"  # noqa: S105 - valor falso para moto
os.environ["AWS_DEFAULT_REGION"] = "us-east-2"
os.environ["AWS_CONFIG_FILE"] = os.devnull
os.environ["AWS_SHARED_CREDENTIALS_FILE"] = os.devnull
os.environ.setdefault("TABLE_NAME", "todo-tasks-local")

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lambda"))

import boto3  # noqa: E402
from moto import mock_aws  # noqa: E402

import handler  # noqa: E402


class Proxy(BaseHTTPRequestHandler):
    def _forward(self) -> None:
        url = urlsplit(self.path)
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length).decode("utf-8") if length else None
        event = {
            "version": "2.0",
            "rawPath": url.path,
            "rawQueryString": url.query,
            "headers": {k.lower(): v for k, v in self.headers.items()},
            "requestContext": {"http": {"method": self.command, "path": url.path}},
            "isBase64Encoded": False,
        }
        if body is not None:
            event["body"] = body
        result = handler.lambda_handler(event, None)
        payload = (result.get("body") or "").encode("utf-8")
        self.send_response(result["statusCode"])
        for key, value in result.get("headers", {}).items():
            self.send_header(key, value)
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    do_GET = do_POST = do_PUT = do_DELETE = do_OPTIONS = _forward

    def log_message(self, fmt, *args):  # el handler ya imprime una línea por petición
        pass


def main() -> None:
    port = int(os.environ.get("PORT", "8000"))
    with mock_aws():
        boto3.client("dynamodb").create_table(
            TableName=os.environ["TABLE_NAME"],
            AttributeDefinitions=[{"AttributeName": "id", "AttributeType": "S"}],
            KeySchema=[{"AttributeName": "id", "KeyType": "HASH"}],
            BillingMode="PAY_PER_REQUEST",
        )
        print(json.dumps({"api_local": f"http://localhost:{port}", "tabla": os.environ["TABLE_NAME"]}), flush=True)
        HTTPServer(("127.0.0.1", port), Proxy).serve_forever()


if __name__ == "__main__":
    main()
