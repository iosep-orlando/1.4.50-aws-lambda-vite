"""DynamoDB simulada con moto: los tests no tocan AWS ni necesitan credenciales reales."""

import json
import sys
from pathlib import Path

import boto3
import pytest
from moto import mock_aws

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lambda"))

import handler  # noqa: E402

TABLE = "todo-tasks-test"


# Variables de una sesión real de AWS (por ejemplo, de `aws login`) que no
# deben influir en los tests: una AWS_CREDENTIAL_EXPIRATION vencida hace que
# boto3 rechace hasta las credenciales falsas.
REAL_SESSION_VARS = [
    "AWS_PROFILE",
    "AWS_REGION",
    "AWS_ACCOUNT_ID",
    "AWS_CREDENTIAL_EXPIRATION",
    "AWS_ENDPOINT_URL",
    "AWS_ENDPOINT_URL_DYNAMODB",
]


@pytest.fixture(autouse=True)
def aws_env(monkeypatch, tmp_path):
    for key in REAL_SESSION_VARS:
        monkeypatch.delenv(key, raising=False)
    # Ni ~/.aws/config ni ~/.aws/credentials: los tests no dependen de la máquina.
    monkeypatch.setenv("AWS_CONFIG_FILE", str(tmp_path / "config"))
    monkeypatch.setenv("AWS_SHARED_CREDENTIALS_FILE", str(tmp_path / "credentials"))
    for key, value in {
        "AWS_ACCESS_KEY_ID": "testing",
        "AWS_SECRET_ACCESS_KEY": "testing",
        "AWS_SESSION_TOKEN": "testing",
        "AWS_DEFAULT_REGION": "us-east-2",
        "TABLE_NAME": TABLE,
    }.items():
        monkeypatch.setenv(key, value)


@pytest.fixture
def ddb(aws_env):
    with mock_aws():
        boto3.client("dynamodb").create_table(
            TableName=TABLE,
            AttributeDefinitions=[{"AttributeName": "id", "AttributeType": "S"}],
            KeySchema=[{"AttributeName": "id", "KeyType": "HASH"}],
            BillingMode="PAY_PER_REQUEST",
        )
        handler.table.cache_clear()
        yield boto3.resource("dynamodb").Table(TABLE)
        handler.table.cache_clear()


def event(method, path, body=None, *, raw_body=None, b64=False, path_id=None):
    """Un evento como el que manda API Gateway v2 (payload 2.0)."""
    text = raw_body if raw_body is not None else (json.dumps(body) if body is not None else None)
    if b64 and text is not None:
        import base64

        text = base64.b64encode(text.encode()).decode()
    ev = {
        "version": "2.0",
        "routeKey": f"{method} {path}",
        "rawPath": path,
        "requestContext": {"http": {"method": method, "path": path}},
        "isBase64Encoded": b64,
    }
    if text is not None:
        ev["body"] = text
    if path_id:
        ev["pathParameters"] = {"id": path_id}
    return ev


def call(method, path, body=None, **kw):
    res = handler.lambda_handler(event(method, path, body, **kw), None)
    data = json.loads(res["body"]) if res["body"] else None
    return res["statusCode"], data, res["headers"]


@pytest.fixture
def api(ddb):
    return call
