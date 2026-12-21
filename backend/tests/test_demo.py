from datetime import date

import pytest

from app import demo
from app.demo import seed_demo, shifted_demo_data


def test_dates_move_by_whole_weeks_so_the_last_valuation_lands_in_the_current_week():
    data = shifted_demo_data(date(2026, 10, 10))
    assert data["historial_fondo"][-1]["fecha"] == "2026-10-05"
    assert data["movimientos"][0]["fecha"] == "2024-10-14"


def test_dates_never_move_backwards():
    assert shifted_demo_data(date(2026, 9, 20))["historial_fondo"][-1]["fecha"] == "2026-09-28"


def test_the_seeded_fund_serves_every_view(client, today):
    today("2026-10-10")
    seed_demo(date(2026, 10, 10))

    resumen = client.get("/api/resumen").json()
    assert resumen["tiene_valuacion"] and len(resumen["participantes"]) == 6
    assert client.get("/api/grafica/hero").json()["rangos"]["todo"]["puntos"]
    assert client.get("/api/movimientos/vista").json()["grupos"]
    assert client.get("/api/all").json()["avisos"] == []


def test_loading_the_demo_over_an_existing_fund_needs_force(db, monkeypatch, capsys):
    seed_demo(date(2026, 10, 10))
    monkeypatch.setattr("sys.argv", ["demo"])

    with pytest.raises(SystemExit, match="--force"):
        demo.main()

    monkeypatch.setattr("sys.argv", ["demo", "--force"])
    demo.main()
    assert "Demo cargada" in capsys.readouterr().out
