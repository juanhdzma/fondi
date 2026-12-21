import concurrent.futures
import logging
import threading

import pytest
from fastapi.testclient import TestClient

import app.movement_flow as movement_flow
import app.writes as writes
from app.main import create_app

from .helpers import ADMIN, HIST_HEADER, MOV_HEADER, aporte, db_rows, import_sheets, retiro

pytestmark = pytest.mark.team


def post(client, path, body):
    return client.post(path, headers=ADMIN, json=body)


def test_aporte_responds_with_message(client):
    r = post(client, "/api/movimiento", aporte(monto=1000, fondo={"valor_total": 1000, "trm": 4000}))
    assert r.status_code == 201
    assert r.json() == {
        "ok": True,
        "message": "Aporte de Ana por US$ 1.000,00 guardado",
    }


def test_retiro_and_retiro_total_have_their_own_message(client):
    post(client, "/api/movimiento", aporte(monto=1000, fondo={"valor_total": 1000, "trm": 4000}))

    parcial = post(client, "/api/movimiento", retiro(monto=250.5, fondo={"valor_total": 749.5, "trm": 4000}))
    assert parcial.json()["message"] == "Retiro de Ana por US$ 250,50 guardado"

    total = post(client, "/api/movimiento", retiro(monto=760, retiro_total=True))
    assert total.json()["message"] == "Retiro total de Ana por US$ 760,00 guardado"


def test_valuation_responds_with_message(client):
    post(client, "/api/movimiento", aporte(fecha="2026-01-09"))
    r = post(client, "/api/fondo", {"fecha": "2026-01-10", "valor_total": 1103.91, "trm": 4000})
    assert r.json() == {"ok": True, "message": "Valuación del fondo en US$ 1.103,91 guardada"}


@pytest.mark.parametrize("accion,texto", [
    ("agregar", "agregado"), ("quitar", "quitado"), ("ocultar", "ocultado"), ("mostrar", "visible de nuevo"),
])
def test_participante_responds_with_message(client, accion, texto):
    if accion != "agregar":
        post(client, "/api/participante", {"fecha": "2026-01-09", "nombre": "Zeta", "accion": "agregar"})
    r = post(client, "/api/participante", {"fecha": "2026-01-10", "nombre": "Zeta", "accion": accion})
    assert r.json() == {"ok": True, "message": f"Participante Zeta {texto}"}


def test_all_exposes_meta_from_the_real_constants(client):
    meta = client.get("/api/all").json()["meta"]
    assert meta == {
        "tipos": [
            {"valor": "aporte", "etiqueta": "Aporte", "etiqueta_filtro": "Aportes", "requiere_conversion": True, "permite_retiro_total": False, "tono": "pos"},
            {"valor": "retiro", "etiqueta": "Retiro", "etiqueta_filtro": "Retiros", "requiere_conversion": False, "permite_retiro_total": True, "tono": "neg"},
        ],
        "tipo_defecto": "aporte",
        "filtro_tipos_todos": {"valor": "all", "etiqueta": "Todos"},
        "filtro_personas_todos": {"valor": "", "etiqueta": "Todos"},
        "etiquetas_participante": {"inactivo": "inactivo", "oculto": "Oculto", "activo": "Activo"},
        "auth_aviso": "Tras 10 intentos fallidos en 5 minutos, el acceso se bloquea unos minutos.",
        "nombre_max": 80,
        "idempotencia_reuso_s": 540,
        "retiro_total": {"recibo": "RETIRO TOTAL", "monto": "Monto recibido", "cuotas": "(todas)"},
        "etiqueta_monto": "Monto",
        "rango_hero_defecto": "1M",
        "periodos_movimientos": [
            {"valor": "todo", "etiqueta": "Todo el historial"}, {"valor": "30d", "etiqueta": "Últimos 30 días"},
            {"valor": "3m", "etiqueta": "Últimos 3 meses"}, {"valor": "6m", "etiqueta": "Últimos 6 meses"},
            {"valor": "1a", "etiqueta": "Último año"},
        ],
        "periodo_movimientos_defecto": "todo",
        "periodos_grafica": [
            {"valor": "week", "etiqueta": "Semana", "en_curso": "Semana en curso"},
            {"valor": "month", "etiqueta": "Mes", "en_curso": "Mes en curso"},
            {"valor": "year", "etiqueta": "Año", "en_curso": "Año en curso"},
        ],
        "periodo_grafica_defecto": "month",
        "rangos_hero": [
            {"valor": "1W", "nombre": "1 semana", "corto": "1S", "etiqueta": "1 semana", "frase": "En la última semana"},
            {"valor": "2W", "nombre": "2 semanas", "corto": "2S", "etiqueta": "2 semanas", "frase": "En las últimas 2 semanas"},
            {"valor": "1M", "nombre": "1 mes", "corto": "1M", "etiqueta": "1 mes", "frase": "En el último mes"},
            {"valor": "3M", "nombre": "3 meses", "corto": "3M", "etiqueta": "3 meses", "frase": "En los últimos 3 meses"},
            {"valor": "6M", "nombre": "6 meses", "corto": "6M", "etiqueta": "6 meses", "frase": "En los últimos 6 meses"},
            {"valor": "1A", "nombre": "1 año", "corto": "1A", "etiqueta": "1 año", "frase": "En el último año"},
            {"valor": "todo", "nombre": "Todo", "corto": "Todo", "etiqueta": "todo el período", "frase": "Desde el inicio"},
        ],
    }


def test_all_warns_when_the_shares_do_not_add_up(client):
    r = import_sheets(client, {
        "historial_fondo": [HIST_HEADER, ["2026-01-10", 200, 1, 200, 4000]],
        "movimientos": [MOV_HEADER, ["2026-01-10", "Ana", "aporte", 100, 1, 100, 400000, 4000]],
    })
    assert r.status_code == 200

    avisos = client.get("/api/all").json()["avisos"]
    assert [a["codigo"] for a in avisos] == ["cuotas_inconsistentes"]
    assert "100,0000" in avisos[0]["mensaje"] and "200,0000" in avisos[0]["mensaje"]


def test_all_warning_compares_against_the_latest_valuation_not_the_first(client):
    import_sheets(client, {
        "historial_fondo": [HIST_HEADER, ["2026-01-10", 100, 1, 100, 4000], ["2026-01-11", 300, 1, 300, 4000]],
        "movimientos": [MOV_HEADER, ["2026-01-10", "Ana", "aporte", 100, 1, 100, 400000, 4000]],
    })
    avisos = client.get("/api/all").json()["avisos"]
    assert [a["codigo"] for a in avisos] == ["cuotas_inconsistentes"]
    assert "300,0000" in avisos[0]["mensaje"]

    import_sheets(client, {
        "historial_fondo": [HIST_HEADER, ["2026-01-10", 300, 1, 300, 4000], ["2026-01-11", 100, 1, 100, 4000]],
        "movimientos": [MOV_HEADER, ["2026-01-10", "Ana", "aporte", 100, 1, 100, 400000, 4000]],
    })
    assert client.get("/api/all").json()["avisos"] == []


def test_all_has_no_warnings_when_the_shares_add_up(client):
    post(client, "/api/movimiento", aporte())
    assert client.get("/api/all").json()["avisos"] == []


def test_retiro_ignores_client_cop_and_uses_the_fondo_trm(client):
    post(client, "/api/movimiento", aporte(monto=1000, fondo={"valor_total": 1000, "trm": 4000}))
    r = post(client, "/api/movimiento", retiro(
        monto=100, monto_cop=999, trm_dia=1, fondo={"valor_total": 900, "trm": 4200},
    ))
    assert r.status_code == 201

    ultimo = db_rows("movimientos")[-1]
    assert ultimo["monto_cop"] == 420000
    assert ultimo["trm_dia"] == 4200


def test_aporte_keeps_the_cop_and_trm_sent(client):
    post(client, "/api/movimiento", aporte(monto_cop=333000, trm_dia=3330))
    mov = db_rows("movimientos")[0]
    assert (mov["monto_cop"], mov["trm_dia"]) == (333000, 3330)


def test_missing_trm_uses_the_latest_from_the_history(client):
    post(client, "/api/movimiento", aporte(fecha="2026-01-01", fondo={"valor_total": 100, "trm": 3900}))

    r = post(client, "/api/movimiento", aporte(persona="Beto", fecha="2026-01-10", fondo={"valor_total": 200, "trm": None}))
    assert r.status_code == 201
    assert db_rows("historial_fondo")[-1]["trm"] == 3900

    r = post(client, "/api/fondo", {"fecha": "2026-01-12", "valor_total": 120})
    assert r.status_code == 201
    assert db_rows("historial_fondo")[-1]["trm"] == 3900


def test_no_trm_and_no_history_responds_400(client):
    r = post(client, "/api/movimiento", retiro(fondo={"valor_total": 0}))
    assert r.status_code == 400
    assert r.json()["detail"] == "No hay una TRM disponible; ingresa una"

    r = post(client, "/api/fondo", {"fecha": "2026-01-10", "valor_total": 100})
    assert r.status_code == 400
    assert r.json()["detail"] == "No hay una TRM disponible; ingresa una"
    assert db_rows("historial_fondo") == []


def test_standalone_fondo_and_the_movimiento_share_the_value_rule(client):
    r = post(client, "/api/fondo", {"fecha": "2026-01-10", "valor_total": -1, "trm": 4000})
    assert r.status_code == 422
    assert r.json()["detail"] == "Valor del fondo: debe ser mayor o igual a 0"

    post(client, "/api/movimiento", aporte())
    assert post(client, "/api/movimiento", retiro(retiro_total=True)).status_code == 201


def test_old_write_fields_are_no_longer_accepted(client):
    body = aporte()
    body["monto_usd"] = body.pop("monto")
    r = post(client, "/api/movimiento", body)
    assert r.status_code == 422
    assert r.json()["detail"] == "Monto: es obligatorio; Campo no permitido: monto_usd"


@pytest.mark.parametrize("campo,valor,texto", [
    ("persona", "x" * 81, "Persona: no puede pasar de 80 caracteres"),
    ("persona", "Ana\nPérez", "Persona: no puede tener caracteres de control"),
    ("persona", "   ", "Persona: no puede estar vacío"),
    ("fecha", "2026-13-45", "Fecha: no es una fecha válida; usa AAAA-MM-DD o AAAA-MM-DDTHH:MM"),
    ("tipo", "regalo", "Tipo: debe ser uno de estos valores: aporte, retiro"),
    ("monto", "mucho", "Monto: debe ser un número"),
    ("trm_dia", -1, "TRM del día: debe ser mayor o igual a 0"),
])
def test_validation_errors_are_in_spanish_without_echoing_the_value(client, campo, valor, texto):
    r = post(client, "/api/movimiento", aporte(**{campo: valor}))
    assert r.status_code == 422
    assert r.json()["detail"] == texto


def test_persona_is_stored_trimmed_and_the_date_normalized(client):
    post(client, "/api/movimiento", aporte(persona="  Ana ", fecha="2026-01-10 08:30"))
    mov = db_rows("movimientos")[0]
    assert mov["persona"] == "Ana"
    assert mov["fecha"] == "2026-01-10T08:30"


def test_retiro_total_is_documented_in_the_schema(client, monkeypatch):
    monkeypatch.setenv("ENABLE_DOCS", "1")
    props = TestClient(create_app()).get("/openapi.json").json()["components"]["schemas"]["Movimiento"]["properties"]
    assert "recibió" in props["retiro_total"]["description"]
    assert "recibió" in props["monto"]["description"]


def test_concurrent_full_balance_withdrawals_let_only_one_through(client, monkeypatch):
    post(client, "/api/movimiento", aporte())
    second_request_started = threading.Event()
    begin_write_calls = []
    original_begin, original_sum = writes.begin_write, movement_flow.person_cuotas

    def counting_begin_write(conn):
        begin_write_calls.append(1)
        if len(begin_write_calls) == 2:
            second_request_started.set()
        original_begin(conn)

    def person_cuotas_after_the_other_request_arrived(*args, **kwargs):
        result = original_sum(*args, **kwargs)
        second_request_started.wait(timeout=10)
        return result

    monkeypatch.setattr(writes, "begin_write", counting_begin_write)
    monkeypatch.setattr(movement_flow, "person_cuotas", person_cuotas_after_the_other_request_arrived)

    with concurrent.futures.ThreadPoolExecutor(2) as pool:
        futures = [pool.submit(post, client, "/api/movimiento", retiro(retiro_total=True)) for _ in range(2)]
        statuses = sorted(f.result().status_code for f in futures)

    assert second_request_started.is_set()
    assert statuses == [201, 400]
    assert len(db_rows("movimientos")) == 2


def test_startup_logs_structured_configuration(tmp_path, monkeypatch, caplog):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "log.db"))
    monkeypatch.setenv("BACKUP_INTERVAL_H", "0")
    monkeypatch.setenv("LOG_LEVEL", "INFO")
    monkeypatch.setenv("APP_VERSION", "1.2.3")

    with caplog.at_level(logging.INFO, logger="fondi"), TestClient(create_app()):
        pass

    assert (
        f"arranque db_path={tmp_path / 'log.db'} version=1.2.3 backup_interval_h=0.0 log_level=INFO"
        in caplog.text
    )


def test_logs_use_repr_for_user_text(client, caplog):
    with caplog.at_level(logging.INFO, logger="fondi"):
        post(client, "/api/participante", {"fecha": "2026-01-10", "nombre": "Zeta", "accion": "agregar"})
    assert "participante nombre='Zeta'" in caplog.text


def test_every_write_route_takes_the_write_lock_once(client, monkeypatch):
    calls = []
    original = writes.begin_write
    monkeypatch.setattr(writes, "begin_write", lambda conn: (calls.append(1), original(conn))[1])
    post(client, "/api/participante", {"fecha": "2026-01-01", "nombre": "Zeta", "accion": "agregar"})
    post(client, "/api/movimiento", aporte(persona="Zeta"))
    post(client, "/api/fondo", {"fecha": "2026-01-11", "valor_total": 10, "trm": 4000})
    assert len(calls) == 3
