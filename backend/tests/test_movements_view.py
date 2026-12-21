from datetime import date

import pytest

from app.movements_view import build_vista

from .helpers import with_ids

ROWS = with_ids([
    {"fecha": "2026-08-15T10:00", "persona": "Ana", "tipo": "aporte", "monto": 2.5, "precio_cuota_dia": 1, "cuotas": 2.5, "monto_cop": 10000, "trm_dia": 4000},
    {"fecha": "2026-09-14", "persona": "Sofía", "tipo": "aporte", "monto": 1500, "precio_cuota_dia": 1, "cuotas": 1500, "monto_cop": 6000000, "trm_dia": 4000},
    {"fecha": "2026-09-20", "persona": "Ana", "tipo": "retiro", "monto": 1, "precio_cuota_dia": 2, "cuotas": -0.5, "monto_cop": 0, "trm_dia": 0},
])
LOG = [{"fecha": "2026-01-01", "nombre": n, "accion": "agregar"} for n in ("Ana", "Sofía")]
TODAY = date(2026, 9, 26)


def vista(**filters):
    result = build_vista(ROWS, LOG, [{"nombre": "Ana", "activo": True, "posicion": 1}, {"nombre": "Sofía", "activo": True, "posicion": 0}], TODAY, **filters)
    return [(m["persona"], m["fecha"][:10]) for group in result["grupos"] for m in group["items"]]


def test_a_period_includes_the_boundary_day_and_a_withdrawal_reports_its_share_of_the_balance():
    assert vista(periodo="30d") == [("Ana", "2026-09-20"), ("Sofía", "2026-09-14")]
    boundary = [{**ROWS[1], "fecha": "2026-08-27"}]
    result = build_vista(boundary, LOG, [], TODAY, periodo="30d")
    assert len(result["grupos"][0]["items"]) == 1
    day_31 = [{**ROWS[1], "fecha": "2026-08-26"}]
    assert build_vista(day_31, LOG, [], TODAY, periodo="30d")["grupos"] == []


def test_search_ignores_accents_and_rounds_amounts_half_up():
    assert vista(q="sofia") == [("Sofía", "2026-09-14")]
    assert vista(q="1.500") == [("Sofía", "2026-09-14")]
    assert vista(q="3", persona="Ana") == [("Ana", "2026-08-15")]


def test_groups_by_month_newest_first_and_chips_follow_position():
    result = build_vista(ROWS, LOG, [{"nombre": "Ana", "activo": True, "posicion": 1}, {"nombre": "Sofía", "activo": False, "posicion": 0}, {"nombre": "X", "activo": True, "posicion": None}], TODAY)
    assert [g["mes"] for g in result["grupos"]] == ["2026-09", "2026-08"]
    assert result["participantes"] == [{"nombre": "Sofía", "activo": False}, {"nombre": "Ana", "activo": True}]
    assert result["grupos"][0]["items"][0]["detalle"] == "Retiró 20,00% de su saldo"
    assert result["grupos"][1]["items"][0]["detalle"] == "$ 10.000 · TRM 4.000"


def test_movements_on_the_same_date_are_listed_newest_first():
    rows = with_ids([{**ROWS[1], "monto": amount} for amount in (1, 2, 3)])
    result = build_vista(rows, LOG, [], TODAY)
    assert [item["monto_firmado"] for item in result["grupos"][0]["items"]] == [3, 2, 1]


def test_a_months_period_counts_calendar_months_and_clamps_the_day():
    rows = with_ids([{**ROWS[1], "fecha": day, "persona": "Ana"} for day in ("2026-02-27", "2026-02-28", "2026-05-31")])
    result = build_vista(rows, LOG, [], date(2026, 5, 31), periodo="3m")
    assert [item["fecha"] for group in result["grupos"] for item in group["items"]] == ["2026-05-31", "2026-02-28"]


def test_a_query_with_letters_searches_names_only_even_if_it_contains_digits():
    assert vista(q="zz1") == []
    assert vista(q="ana2") == []


def test_a_purely_numeric_query_matches_rounded_amounts_with_separators():
    assert vista(q="1500") == [("Sofía", "2026-09-14")]
    assert vista(q="1,500") == [("Sofía", "2026-09-14")]


@pytest.mark.parametrize("month,title", [
    ("2026-01", "Ene"), ("2026-02", "Feb"), ("2026-03", "Mar"), ("2026-04", "Abr"), ("2026-05", "May"), ("2026-06", "Jun"),
    ("2026-07", "Jul"), ("2026-08", "Ago"), ("2026-09", "Sep"), ("2026-10", "Oct"), ("2026-11", "Nov"), ("2026-12", "Dic"),
])
def test_every_month_gets_its_own_title(month, title):
    rows = with_ids([{**ROWS[1], "fecha": f"{month}-10"}])
    group = build_vista(rows, LOG, [], date(2027, 1, 20))["grupos"][0]
    assert (group["mes"], group["titulo"], group["anio"]) == (month, title, "2026")


def test_search_matches_a_part_of_the_name_and_not_only_the_whole_name():
    assert vista(q="so") == [("Sofía", "2026-09-14")]
    assert vista(q="na") == [("Ana", "2026-09-20"), ("Ana", "2026-08-15")]


def test_a_digit_query_with_letters_searches_only_names():
    assert vista(q="zz1") == []


def test_the_empty_message_depends_on_whether_any_filter_is_active():
    only_period = build_vista([], LOG, [], TODAY, periodo="30d")
    nothing = build_vista([], LOG, [], TODAY)

    assert only_period["vacio"] != nothing["vacio"]
    assert "coincide" in only_period["vacio"]["texto"]


@pytest.mark.parametrize("filters", [{"persona": "Ana"}, {"q": "zzz"}, {"tipo": "retiro"}, {"periodo": "30d"}])
def test_each_filter_alone_makes_the_empty_message_talk_about_filters(filters):
    filtered = build_vista([], LOG, [], TODAY, **filters)

    assert "coincide" in filtered["vacio"]["texto"]
    assert "coincide" not in build_vista([], LOG, [], TODAY)["vacio"]["texto"]


def test_movements_on_the_same_date_keep_the_newest_first():
    rows = with_ids([
        {**ROWS[2], "fecha": "2026-09-20", "monto": 1},
        {**ROWS[2], "fecha": "2026-09-20", "monto": 2},
        {**ROWS[2], "fecha": "2026-09-20", "monto": 3},
    ])
    result = build_vista(rows, LOG, [], TODAY)

    assert [m["id"] for m in result["grupos"][0]["items"]] == [3, 2, 1]
