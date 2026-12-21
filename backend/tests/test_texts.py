from datetime import date

import pytest

from app import messages, panel_messages
from app.dates import freshness, short_date, short_date_year
from app.participants import build_panel, build_participantes
from app.periods import period_labels
from app.movements_view import build_vista

from .helpers import ADMIN, aporte, with_ids

HIST = [{"fecha": "2026-03-02T08:43", "valor_total": 100, "precio_cuota": 1, "cuotas_circ": 100, "trm": 4000}]
MOVS = [{"fecha": "2026-03-02T08:43", "persona": "Ana", "tipo": "aporte", "monto": 100, "precio_cuota_dia": 1, "cuotas": 100, "monto_cop": 400000, "trm_dia": 4000}]
LOG = [{"fecha": "2026-01-01", "nombre": "Ana", "accion": "agregar"}, {"fecha": "2026-01-01", "nombre": "Beto", "accion": "agregar"}]


@pytest.mark.parametrize("today,text,stale", [
    (date(2026, 3, 2), "Actualizado hoy · última valuación 2 mar, 08:43", False),
    (date(2026, 3, 3), "Actualizado ayer · última valuación 2 mar, 08:43", False),
    (date(2026, 3, 4), "Actualizado hace 2 días · última valuación 2 mar, 08:43", False),
    (date(2026, 3, 9), "Actualizado hace 7 días · última valuación 2 mar, 08:43", False),
    (date(2026, 3, 10), "Actualizado hace 8 días · última valuación 2 mar, 08:43", True),
])
def test_freshness_phrase_and_the_stale_threshold(today, text, stale):
    assert freshness("2026-03-02T08:43", today) == {"texto": text, "obsoleta": stale}


def test_freshness_of_a_date_only_valuation_has_no_time():
    assert freshness("2026-03-02", date(2026, 3, 2))["texto"] == "Actualizado hoy · última valuación 2 mar"


@pytest.mark.team
def test_all_sends_the_freshness_computed_with_the_injected_day(client, today):
    today("2026-03-12")
    client.post("/api/movimiento", headers=ADMIN, json=aporte(fecha="2026-03-02T08:43"))
    body = client.get("/api/all").json()["fondo"]["frescura"]
    assert body == {"texto": "Actualizado hace 10 días · última valuación 2 mar, 08:43", "obsoleta": True}


def test_short_dates():
    assert (short_date("2026-01-05T10:00"), short_date_year("2026-12-31")) == ("5 ene", "31 dic 2026")


def test_the_participants_summary_counts_only_active_people_as_hidden(client):
    for name, action in [("Ana", "agregar"), ("Beto", "agregar"), ("Beto", "ocultar"), ("Cata", "agregar"), ("Cata", "quitar"), ("Cata", "ocultar")]:
        client.post("/api/participante", headers=ADMIN, json={"fecha": "2026-01-01", "nombre": name, "accion": action})
    assert client.get("/api/all").json()["participantes_resumen"] == "2 activos · 1 oculto"


@pytest.mark.parametrize("active,hidden,text", [(1, 0, "1 activo"), (3, 0, "3 activos"), (2, 1, "2 activos · 1 oculto"), (4, 2, "4 activos · 2 ocultos")])
def test_participants_summary_plurals(active, hidden, text):
    assert panel_messages.participantes_resumen(active, hidden) == text


def test_the_lock_warning_comes_from_the_configured_limits(client):
    assert client.get("/api/all").json()["meta"]["auth_aviso"] == messages.auth_aviso(10, 300)
    assert messages.auth_aviso(1, 60) == "Tras 1 intento fallido en 1 minuto, el acceso se bloquea unos minutos."


def test_eligibility_and_the_total_withdrawal_suggestion():
    log = LOG + [{"fecha": "2026-01-02", "nombre": "Beto", "accion": "ocultar"}, {"fecha": "2026-01-02", "nombre": "Cata", "accion": "agregar"}, {"fecha": "2026-01-03", "nombre": "Cata", "accion": "quitar"}]
    movs = MOVS + [{**MOVS[0], "persona": "Cata", "monto": 100, "cuotas": 100}, {**MOVS[0], "persona": "Dani", "cuotas": 0.0000005}]
    hist = [{**HIST[0], "valor_total": 400, "precio_cuota": 2}]
    rows = {p["nombre"]: p for p in build_participantes(hist, movs, log)}
    assert [(n, r["elegible"]) for n, r in rows.items()] == [("Ana", True), ("Beto", False), ("Cata", False), ("Dani", False)]
    assert rows["Ana"]["retiro_total"] == {"monto": 200, "valor_total_despues": 200}
    assert rows["Beto"]["retiro_total"] is None
    assert rows["Dani"]["retiro_total"] is None
    assert build_participantes(hist, [{**movs[0], "cuotas": 300}], log)[0]["retiro_total"] == {"monto": 600, "valor_total_despues": 0}


def test_panel_texts_for_an_active_person():
    panel = build_panel("Ana", HIST, MOVS, LOG, None, date(2026, 3, 5))
    assert panel["etiqueta_estado"] == "Con saldo"
    assert panel["resumen"] == "100% del fondo · 1 aporte · desde 2 mar 2026"
    assert panel["aviso"] is None
    usd, cop = panel["lados"]
    assert (usd["titulo"], usd["etiqueta_puesto"], usd["etiqueta_ganancia"]) == ("Hoy tiene, en dólares", "Tiene puesto", "Va ganando")
    assert cop["titulo"] == "Hoy tiene, en pesos"


def test_panel_texts_for_a_closed_and_a_new_person():
    closed_movs = MOVS + [{**MOVS[0], "fecha": "2026-03-04", "tipo": "retiro", "monto": 90, "cuotas": -100, "monto_cop": 360000}]
    closed = build_panel("Ana", HIST, closed_movs, LOG, None, date(2026, 3, 5))
    assert closed["etiqueta_estado"] == "Sin saldo"
    assert closed["aviso"] == {"titulo": "Retiró todo su dinero el 4 mar.", "detalle": "Esto es su historial en el fondo."}
    assert [(s["titulo"], s["etiqueta_puesto"], s["etiqueta_ganancia"]) for s in closed["lados"]][0] == ("Retiró, en dólares", "Puso en total", "Perdió")
    new = build_panel("Beto", HIST, MOVS, LOG, None, date(2026, 3, 5))
    assert new["aviso"]["titulo"] == "Todavía no ha aportado."
    assert new["resumen"] == "0 aportes"
    assert new["etiqueta_estado"] == "Sin aportes"


@pytest.mark.parametrize("gain,closed,text", [(1, False, "Va ganando"), (-1, False, "Va perdiendo"), (0, False, "Va ganando"), (0, True, "Ganó"), (1, True, "Ganó"), (-1, True, "Perdió")])
def test_gain_label(gain, closed, text):
    assert panel_messages.lado_etiqueta_ganancia(gain, closed) == text


@pytest.mark.parametrize("grain,start,fecha,expected", [
    ("week", date(2026, 1, 5), "2026-01-07", ("5 ene", "semana del 5 ene", "Esta semana (desde el 5 ene)")),
    ("month", date(2026, 5, 1), "2026-05-14", ("may 26", "mayo de 2026", "Mayo al 14")),
    ("year", date(2026, 1, 1), "2026-03-02", ("2026", "2026", "2026 a la fecha")),
])
def test_period_labels(grain, start, fecha, expected):
    labels = period_labels(grain, start, fecha)
    assert (labels["etiqueta"], labels["etiqueta_larga"], labels["etiqueta_actual"]) == expected


def test_a_gap_has_no_to_date_label_for_months_and_the_span_is_spelled_out():
    assert period_labels("month", date(2026, 2, 1), "")["etiqueta_actual"] == ""
    assert [panel_messages.periodo_span(g, 4) for g in ("week", "month", "year")] == ["4 semanas", "4 meses", "4 años"]


def test_panel_points_carry_labels_and_the_span_text():
    hist = HIST + [{**HIST[0], "fecha": "2026-03-30"}]
    movs = [{**MOVS[0], "fecha": "2026-03-02"}]
    points = build_panel("Ana", hist, movs, LOG, None, date(2026, 3, 30))["periodos"]["week"]
    assert [(p["etiqueta"], p["gap"], p["span_texto"]) for p in points] == [
        ("2 mar", False, ""), ("9 mar", True, ""), ("16 mar", True, ""), ("23 mar", True, ""), ("30 mar", False, "4 semanas"),
    ]


def test_timeline_rows_are_signed_and_groups_carry_their_titles():
    movs = [MOVS[0], {**MOVS[0], "fecha": "2026-04-01", "tipo": "retiro", "monto": 10, "cuotas": -10, "monto_cop": 0, "trm_dia": 0}, {**MOVS[0], "fecha": "2026-04-02"}]
    people = build_participantes(HIST, movs, LOG)
    view = build_vista(with_ids(movs), LOG, people, date(2026, 4, 5))
    assert [(g["mes"], g["titulo"], g["anio"], g["conteo"]) for g in view["grupos"]] == [("2026-04", "Abr", "2026", "2 mov."), ("2026-03", "Mar", "2026", "1 mov.")]
    april = view["grupos"][0]["items"]
    assert [(m["tipo"], m["monto_firmado"]) for m in april] == [("aporte", 100), ("retiro", -10)]
    assert set(april[0]) == {
        "id", "fecha", "persona", "tipo", "monto_firmado", "etiqueta_tipo", "cuando", "detalle",
    }


def test_timeline_rows_carry_their_ready_made_texts():
    movs = [MOVS[0], {**MOVS[0], "fecha": "2026-04-01", "tipo": "retiro", "monto": 50, "cuotas": -50, "precio_cuota_dia": 1, "monto_cop": 0, "trm_dia": 0}]
    people = build_participantes(HIST, movs, LOG)
    rows = {m["tipo"]: m for g in build_vista(with_ids(movs), LOG, people, date(2026, 4, 5))["grupos"] for m in g["items"]}
    assert (rows["aporte"]["etiqueta_tipo"], rows["aporte"]["cuando"]) == ("Aporte", "2 mar, 08:43")
    assert rows["aporte"]["detalle"] == "$ 400.000 · TRM 4.000"
    assert (rows["retiro"]["cuando"], rows["retiro"]["detalle"]) == ("1 abr", "Retiró 50,00% de su saldo")


def test_a_contribution_without_cop_or_rate_shows_dashes():
    assert messages.movimiento_detalle("aporte", None, 0, 0) == "— · TRM —"


def test_a_closed_participant_reports_the_date_of_the_last_withdrawal():
    movs = [
        MOVS[0],
        {**MOVS[0], "fecha": "2026-03-10", "tipo": "retiro", "monto": 40, "cuotas": -40, "monto_cop": 0, "trm_dia": 0},
        {**MOVS[0], "fecha": "2026-03-20", "tipo": "retiro", "monto": 60, "cuotas": -60, "monto_cop": 0, "trm_dia": 0},
    ]
    panel = build_panel("Ana", HIST, movs, LOG, None, date(2026, 4, 5))
    assert panel["estado"] == "cerrado"
    assert panel["aviso"]["titulo"] == "Retiró todo su dinero el 20 mar."


def test_two_calendar_periods_folded_into_one_say_so_but_a_single_one_does_not():
    hist = HIST + [{**HIST[0], "fecha": "2026-03-16"}]
    movs = [{**MOVS[0], "fecha": "2026-03-02"}]
    points = build_panel("Ana", hist, movs, LOG, None, date(2026, 3, 16))["periodos"]["week"]

    assert [(p["etiqueta"], p["gap"], p["span_texto"]) for p in points] == [
        ("2 mar", False, ""), ("9 mar", True, ""), ("16 mar", False, "2 semanas"),
    ]
