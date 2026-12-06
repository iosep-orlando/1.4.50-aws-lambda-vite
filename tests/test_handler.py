import uuid

from botocore.exceptions import ClientError

import handler


def crear(api, title="Comprar pan"):
    status, task, _ = api("POST", "/tasks", {"title": title})
    assert status == 201
    return task


# --- Flujo completo ------------------------------------------------------------------


def test_crud_completo(api):
    task = crear(api)
    assert task["title"] == "Comprar pan"
    assert task["completed"] is False
    assert uuid.UUID(task["id"])
    assert task["createdAt"] == task["updatedAt"]
    assert task["createdAt"].endswith("Z")

    status, lista, _ = api("GET", "/tasks")
    assert status == 200 and [t["id"] for t in lista] == [task["id"]]

    status, una, _ = api("GET", f"/tasks/{task['id']}", path_id=task["id"])
    assert status == 200 and una == task

    status, hecha, _ = api("PUT", f"/tasks/{task['id']}", {"completed": True}, path_id=task["id"])
    assert status == 200
    assert hecha["completed"] is True and hecha["title"] == "Comprar pan"
    assert hecha["updatedAt"] >= task["updatedAt"]

    status, renombrada, _ = api("PUT", f"/tasks/{task['id']}", {"title": "  Comprar   pan integral "})
    assert status == 200 and renombrada["title"] == "Comprar pan integral"
    assert renombrada["completed"] is True  # el PUT parcial no toca lo que no se manda

    status, body, _ = api("DELETE", f"/tasks/{task['id']}")
    assert status == 204 and body is None
    assert api("GET", "/tasks")[1] == []


def test_lista_ordenada_por_creacion(api, monkeypatch):
    stamps = iter(["2026-01-01T10:00:00.000Z", "2026-01-01T09:00:00.000Z", "2026-01-01T11:00:00.000Z"])
    monkeypatch.setattr(handler, "now_iso", lambda: next(stamps))
    for t in ["b", "a", "c"]:
        crear(api, t)
    assert [t["title"] for t in api("GET", "/tasks")[1]] == ["a", "b", "c"]


def test_lista_sigue_las_paginas_del_scan(api, monkeypatch):
    for i in range(3):
        crear(api, f"t{i}")
    real_scan = handler.table().scan
    calls = []

    def scan_de_a_uno(**kw):  # simula que DynamoDB corta en páginas de 1 elemento
        calls.append(kw)
        todos = real_scan()["Items"]
        todos.sort(key=lambda t: t["id"])
        start = 0
        if "ExclusiveStartKey" in kw:
            start = [t["id"] for t in todos].index(kw["ExclusiveStartKey"]["id"]) + 1
        page = {"Items": todos[start : start + 1]}
        if start + 1 < len(todos):
            page["LastEvaluatedKey"] = {"id": todos[start]["id"]}
        return page

    tabla = handler.table()
    monkeypatch.setattr(tabla, "scan", scan_de_a_uno)
    assert len(api("GET", "/tasks")[1]) == 3
    assert len(calls) == 3


# --- Validaciones ----------------------------------------------------------------------


def test_titulo_obligatorio_y_limpio(api):
    for body, msg in [
        ({}, "texto"),
        ({"title": 5}, "texto"),
        ({"title": "   \n "}, "vacío"),
        ({"title": "x" * 201}, "200"),
    ]:
        status, data, _ = api("POST", "/tasks", body)
        assert status == 400 and msg in data["error"]
    assert crear(api, "x" * 200)["title"] == "x" * 200


def test_cuerpo_invalido(api):
    assert api("POST", "/tasks", raw_body="")[0] == 400
    status, data, _ = api("POST", "/tasks", raw_body="{no json")
    assert status == 400 and "JSON" in data["error"]
    status, data, _ = api("POST", "/tasks", raw_body="[1, 2]")
    assert status == 400 and "objeto" in data["error"]


def test_cuerpo_en_base64(api):
    status, task, _ = api("POST", "/tasks", {"title": "Desde base64"}, b64=True)
    assert status == 201 and task["title"] == "Desde base64"


def test_put_valida_campos(api):
    task = crear(api)
    path = f"/tasks/{task['id']}"
    status, data, _ = api("PUT", path, {"completed": "si"})
    assert status == 400 and "true o false" in data["error"]
    status, data, _ = api("PUT", path, {"otro": 1})
    assert status == 400 and "title" in data["error"]
    assert api("PUT", path, {"title": ""})[0] == 400


# --- Tareas que no existen y rutas ------------------------------------------------------


def test_id_inexistente_da_404(api):
    nuevo = str(uuid.uuid4())
    for method, body in [("GET", None), ("PUT", {"completed": True}), ("DELETE", None)]:
        status, data, _ = api(method, f"/tasks/{nuevo}", body)
        assert status == 404 and data["error"] == "No existe esa tarea."
    assert api("GET", "/tasks")[1] == []  # el PUT no creó una tarea por accidente


def test_id_mal_formado_da_404(api):
    assert api("GET", "/tasks/no-es-un-uuid")[0] == 404


def test_rutas_y_metodos(api):
    assert api("DELETE", "/tasks")[0] == 405
    assert api("POST", f"/tasks/{uuid.uuid4()}", {"title": "x"})[0] == 405
    assert api("GET", "/otra")[0] == 404
    status, body, headers = api("OPTIONS", "/tasks")
    assert status == 204 and body is None
    assert headers["Access-Control-Allow-Methods"] == "GET,POST,PUT,DELETE,OPTIONS"


def test_respuestas_json_con_cors(api):
    status, _, headers = api("GET", "/tasks")
    assert headers["Access-Control-Allow-Origin"] == "*"
    assert headers["Content-Type"].startswith("application/json")


def test_error_inesperado_da_500_sin_detalles(api, monkeypatch, capsys):
    def rompe():
        raise RuntimeError("secreto interno")

    monkeypatch.setattr(handler, "list_tasks", rompe)
    status, data, _ = api("GET", "/tasks")
    assert status == 500 and "secreto" not in data["error"]
    assert "secreto interno" in capsys.readouterr().err  # queda en el log (CloudWatch)


def test_error_de_dynamodb_que_no_es_condicion_se_propaga(api, monkeypatch):
    task = crear(api)
    tabla = handler.table()

    def falla(**kw):
        raise ClientError({"Error": {"Code": "ProvisionedThroughputExceededException", "Message": "x"}}, "Op")

    monkeypatch.setattr(tabla, "update_item", falla)
    monkeypatch.setattr(tabla, "delete_item", falla)
    assert api("PUT", f"/tasks/{task['id']}", {"completed": True})[0] == 500
    assert api("DELETE", f"/tasks/{task['id']}")[0] == 500


def test_log_por_peticion(api, capsys):
    api("GET", "/tasks")
    assert '"status": 200' in capsys.readouterr().out
