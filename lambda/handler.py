"""API REST de tareas: una sola Lambda que enruta según método y path.

API Gateway v2 (HTTP API, payload 2.0) le pasa cada petición como un evento;
este módulo decide qué operación de DynamoDB corresponde y siempre responde
JSON con cabeceras CORS.

    GET    /tasks        listar
    POST   /tasks        crear              {"title": "..."}
    GET    /tasks/{id}   obtener
    PUT    /tasks/{id}   actualizar         {"title"?: "...", "completed"?: bool}
    DELETE /tasks/{id}   eliminar
"""

from __future__ import annotations

import base64
import json
import os
import re
import uuid
from datetime import UTC, datetime
from functools import cache
from typing import Any

import boto3
from botocore.exceptions import ClientError

TITLE_MAX = 200
_TASK_PATH = re.compile(r"^/tasks/([^/]+)/?$")

CORS_HEADERS = {
    "Access-Control-Allow-Origin": os.environ.get("ALLOWED_ORIGIN", "*"),
    "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
}


class ApiError(Exception):
    """Error previsto: se responde con su código y un mensaje claro."""

    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


@cache
def table():
    """La tabla se crea una vez por contenedor de Lambda (y se reutiliza entre invocaciones)."""
    return boto3.resource("dynamodb").Table(os.environ["TABLE_NAME"])


def now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def response(status: int, body: Any = None) -> dict[str, Any]:
    headers = dict(CORS_HEADERS)
    if body is None:
        return {"statusCode": status, "headers": headers, "body": ""}
    headers["Content-Type"] = "application/json; charset=utf-8"
    return {"statusCode": status, "headers": headers, "body": json.dumps(body, ensure_ascii=False)}


# --- Validación de entrada -----------------------------------------------------------


def parse_body(event: dict[str, Any]) -> dict[str, Any]:
    raw = event.get("body") or ""
    if event.get("isBase64Encoded") and raw:
        raw = base64.b64decode(raw).decode("utf-8")
    if not raw.strip():
        raise ApiError(400, "Falta el cuerpo de la petición (JSON).")
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise ApiError(400, "El cuerpo no es un JSON válido.") from exc
    if not isinstance(data, dict):
        raise ApiError(400, "El cuerpo tiene que ser un objeto JSON.")
    return data


def clean_title(value: Any) -> str:
    if not isinstance(value, str):
        raise ApiError(400, "El título tiene que ser un texto.")
    title = " ".join(value.split())  # sin espacios de más ni saltos de línea
    if not title:
        raise ApiError(400, "El título no puede estar vacío.")
    if len(title) > TITLE_MAX:
        raise ApiError(400, f"El título admite hasta {TITLE_MAX} caracteres.")
    return title


def check_id(task_id: str) -> str:
    try:
        return str(uuid.UUID(task_id))
    except ValueError as exc:
        raise ApiError(404, "No existe esa tarea.") from exc


# --- Operaciones ----------------------------------------------------------------------


def list_tasks() -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    kwargs: dict[str, Any] = {}
    while True:  # Scan devuelve como mucho 1 MB por página: se siguen las páginas
        page = table().scan(**kwargs)
        items.extend(page.get("Items", []))
        if "LastEvaluatedKey" not in page:
            break
        kwargs["ExclusiveStartKey"] = page["LastEvaluatedKey"]
    return sorted(items, key=lambda t: t["createdAt"])


def create_task(data: dict[str, Any]) -> dict[str, Any]:
    stamp = now_iso()
    task = {
        "id": str(uuid.uuid4()),
        "title": clean_title(data.get("title")),
        "completed": False,
        "createdAt": stamp,
        "updatedAt": stamp,
    }
    # La condición impide pisar una tarea existente (un UUID repetido es improbable, no imposible).
    table().put_item(Item=task, ConditionExpression="attribute_not_exists(id)")
    return task


def get_task(task_id: str) -> dict[str, Any]:
    item = table().get_item(Key={"id": check_id(task_id)}).get("Item")
    if not item:
        raise ApiError(404, "No existe esa tarea.")
    return item


def update_task(task_id: str, data: dict[str, Any]) -> dict[str, Any]:
    key = check_id(task_id)
    sets = ["updatedAt = :updatedAt"]
    values: dict[str, Any] = {":updatedAt": now_iso()}
    names: dict[str, str] = {}
    if "title" in data:
        sets.append("title = :title")
        values[":title"] = clean_title(data["title"])
    if "completed" in data:
        if not isinstance(data["completed"], bool):
            raise ApiError(400, "«completed» tiene que ser true o false.")
        sets.append("#completed = :completed")
        names["#completed"] = "completed"
        values[":completed"] = data["completed"]
    if len(sets) == 1:
        raise ApiError(400, "Indicá «title» o «completed» para actualizar.")
    try:
        result = table().update_item(
            Key={"id": key},
            UpdateExpression="SET " + ", ".join(sets),
            # Sin esta condición, UpdateItem crearía una tarea nueva con un id inexistente.
            ConditionExpression="attribute_exists(id)",
            ExpressionAttributeValues=values,
            **({"ExpressionAttributeNames": names} if names else {}),
            ReturnValues="ALL_NEW",
        )
    except ClientError as exc:
        if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
            raise ApiError(404, "No existe esa tarea.") from exc
        raise
    return result["Attributes"]


def delete_task(task_id: str) -> None:
    try:
        table().delete_item(Key={"id": check_id(task_id)}, ConditionExpression="attribute_exists(id)")
    except ClientError as exc:
        if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
            raise ApiError(404, "No existe esa tarea.") from exc
        raise


# --- Enrutado -------------------------------------------------------------------------


def route(method: str, path: str, event: dict[str, Any]) -> dict[str, Any]:
    if method == "OPTIONS":  # preflight CORS (API Gateway lo responde solo; esto cubre el uso local)
        return response(204)

    if path.rstrip("/") == "/tasks":
        if method == "GET":
            return response(200, list_tasks())
        if method == "POST":
            return response(201, create_task(parse_body(event)))
        raise ApiError(405, f"Método {method} no permitido en /tasks.")

    match = _TASK_PATH.match(path)
    if match:
        task_id = (event.get("pathParameters") or {}).get("id") or match.group(1)
        if method == "GET":
            return response(200, get_task(task_id))
        if method == "PUT":
            return response(200, update_task(task_id, parse_body(event)))
        if method == "DELETE":
            delete_task(task_id)
            return response(204)
        raise ApiError(405, f"Método {method} no permitido en /tasks/{{id}}.")

    raise ApiError(404, "Ruta no encontrada.")


def lambda_handler(event: dict[str, Any], context: Any = None) -> dict[str, Any]:
    http = event.get("requestContext", {}).get("http", {})
    method = http.get("method", "GET").upper()
    path = event.get("rawPath") or http.get("path") or "/"
    try:
        result = route(method, path, event)
    except ApiError as err:
        result = response(err.status, {"error": err.message})
    except Exception:  # noqa: BLE001 - cualquier fallo inesperado: 500 sin filtrar detalles
        # El traceback queda en CloudWatch; el cliente recibe un mensaje genérico.
        import traceback

        traceback.print_exc()
        result = response(500, {"error": "Error interno. Probá de nuevo en un momento."})
    print(json.dumps({"method": method, "path": path, "status": result["statusCode"]}))
    return result
