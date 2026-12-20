from .helpers import HIST_HEADER, MOV_HEADER, import_sheets

PART_HEADER = ["fecha", "nombre", "accion"]


def test_get_all_orders_each_table_by_date_then_insertion_id_and_keeps_one_valuation_per_day(client):
    r = import_sheets(client, {
        "historial_fondo": [
            HIST_HEADER,
            ["2026-03-01", 300, 1, 300, 4000],
            ["2026-02-01", 200, 1, 200, 4000],
            ["2026-01-01", 100, 1, 100, 4000],
            ["2026-02-01", 210, 1, 210, 4000],
        ],
        "movimientos": [
            MOV_HEADER,
            ["2026-03-01", "Cata", "aporte", 1, 1, 1, 4000, 4000],
            ["2026-01-05", "Beto", "aporte", 1, 1, 1, 4000, 4000],
            ["2026-01-05", "Ana", "aporte", 1, 1, 1, 4000, 4000],
            ["2026-01-01", "Dani", "aporte", 1, 1, 1, 4000, 4000],
        ],
        "participantes_config": [
            PART_HEADER,
            ["2026-06-01", "Ana", "agregar"],
            ["2026-03-01", "Ana", "quitar"],
            ["2026-03-01", "Ana", "ocultar"],
            ["2026-01-01", "Ana", "agregar"],
        ],
    })
    assert r.status_code == 200

    data = client.get("/api/all").json()
    assert [h["valor_total"] for h in data["historial"]] == [100, 210, 300]
    assert [m["persona"] for m in data["movimientos"]] == ["Dani", "Beto", "Ana", "Cata"]
    assert [(p["fecha"], p["accion"]) for p in data["participantes_config"]] == [
        ("2026-01-01", "agregar"), ("2026-03-01", "quitar"), ("2026-03-01", "ocultar"), ("2026-06-01", "agregar"),
    ]
