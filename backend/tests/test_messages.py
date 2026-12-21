import pytest

from app import messages


@pytest.mark.parametrize("value,expected", [
    (0, "US$ 0,00"), (1000, "US$ 1.000,00"), (1234567.891, "US$ 1.234.567,89"), (0.5, "US$ 0,50"),
])
def test_usd_uses_es_co_format(value, expected):
    assert messages.usd(value) == expected


def test_cop_has_no_decimals_and_uses_dots():
    assert messages.cop(48230000) == "$ 48.230.000"
    assert messages.cop(1234.6) == "$ 1.235"


def test_movimiento_messages():
    assert messages.movimiento_guardado("aporte", "Ana", 1000) == "Aporte de Ana por US$ 1.000,00 guardado"
    assert messages.movimiento_guardado("retiro", "Ana", 5.5) == "Retiro de Ana por US$ 5,50 guardado"
    assert messages.movimiento_guardado("retiro", "Ana", 5, retiro_total=True) == "Retiro total de Ana por US$ 5,00 guardado"


def test_import_message_singular_and_plural():
    counts = {"historial_fondo": 2, "movimientos": 1, "participantes_config": 0}
    assert messages.import_aplicado(counts) == (
        "Importación completada: 2 valuaciones, 1 movimiento y 0 cambios de participantes"
    )


def test_shares_warning_includes_the_figures():
    aviso = messages.aviso_cuotas_inconsistentes(150.5, 100)
    assert aviso["codigo"] == "cuotas_inconsistentes"
    assert "150,5000" in aviso["mensaje"] and "100,0000" in aviso["mensaje"]


def test_size_limit_message_names_the_subject_and_the_megabytes():
    assert messages.exceeds_max_mb("El archivo", 5 * 1024 * 1024) == "El archivo supera el máximo de 5 MB"
    assert messages.exceeds_max_mb("El archivo descomprimido", 20 * 1024 * 1024) == (
        "El archivo descomprimido supera el máximo de 20 MB"
    )


def test_count_limit_message_uses_thousand_dots():
    assert messages.exceeds_max("La hoja 'x'", "filas", 100_000) == "La hoja 'x' supera el máximo de 100.000 filas"
    assert messages.exceeds_max("La hoja 'x'", "columnas", 30) == "La hoja 'x' supera el máximo de 30 columnas"


def test_bound_and_option_messages():
    assert messages.must_be_greater(0) == "debe ser mayor que 0"
    assert messages.must_be_at_least(0) == "debe ser mayor o igual a 0"
    assert messages.must_be_one_of(["a", "b"]) == "debe ser uno de estos valores: a, b"


def test_numeric_limits_use_the_spanish_format_never_a_point_decimal_or_an_exponent():
    assert messages.must_be_at_least(0.01) == "debe ser mayor o igual a 0,01"
    assert messages.must_be_at_least(0) == "debe ser mayor o igual a 0"
    assert messages.must_be_at_least(-1e15) == "debe ser mayor o igual a -1.000.000.000.000.000"
    assert messages.must_be_greater(0) == "debe ser mayor que 0"
