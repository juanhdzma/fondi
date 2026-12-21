def no_es_numero(value) -> str:
    return f"no es un número ('{value}')"


def no_es_numero_finito(value) -> str:
    return f"no es un número finito ('{value}')"


def xlsx_invalido() -> str:
    return "Archivo xlsx inválido"


def sin_hojas_conocidas(names: list[str]) -> str:
    return f"El archivo no tiene ninguna de las hojas esperadas ({', '.join(names)}); revisa que sea el export correcto"


def columnas_faltantes(sheet: str, missing: list[str]) -> str:
    return f"{sheet}: faltan columnas requeridas ({', '.join(missing)})"


def celda_vacia(sheet: str, row: int, column: str) -> str:
    return f"{sheet} fila {row}: '{column}' está vacío"


def celda_invalida(sheet: str, row: int, column: str, error) -> str:
    return f"{sheet} fila {row}: '{column}' {error}"


def fila_invalida(sheet: str, row: int, error) -> str:
    return f"{sheet} fila {row}: {error}"


def hoja(name: str) -> str:
    return f"La hoja '{name}'"


def columnas_repetidas(sheet: str, names: list[str]) -> str:
    return f"{sheet}: hay columnas repetidas ({', '.join(names)}); deja una sola de cada una"
