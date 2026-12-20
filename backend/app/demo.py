import argparse
import json
from datetime import date, timedelta
from pathlib import Path

from .dates import today_local
from .db import db_path, fetch_all, init_db, replace_all

DEMO_DATA = Path(__file__).with_name("demo_data.json")


def shifted_demo_data(today: date) -> dict[str, list[dict]]:
    data = json.loads(DEMO_DATA.read_text())
    last = date.fromisoformat(data["historial_fondo"][-1]["fecha"])
    shift = timedelta(weeks=max(0, (today - last).days // 7))
    return {
        table: [{**row, "fecha": (date.fromisoformat(row["fecha"]) + shift).isoformat()} for row in rows]
        for table, rows in data.items()
    }


def seed_demo(today: date | None = None) -> None:
    data = shifted_demo_data(today or today_local())
    init_db()
    replace_all(data["historial_fondo"], data["movimientos"], data["participantes_config"])


def main() -> None:
    parser = argparse.ArgumentParser(description="Load a demo fund into DB_PATH to try the UI or capture screenshots.")
    parser.add_argument("--force", action="store_true", help="replace a database that already has data")
    args = parser.parse_args()
    init_db()
    if any(fetch_all().values()) and not args.force:
        raise SystemExit(f"{db_path()} ya tiene datos; usa --force para reemplazarlos")
    seed_demo()
    print(f"Demo cargada en {db_path()}")


if __name__ == "__main__":
    main()
