#!/usr/bin/env python3
"""Pruebas del aviso de tablas con montos en los .md (COD-065).

    python3 scripts/revisar-publicos.test.py
"""
import importlib.util
from pathlib import Path

spec = importlib.util.spec_from_file_location("revisar", Path(__file__).with_name("revisar-publicos.py"))
r = importlib.util.module_from_spec(spec)
spec.loader.exec_module(r)

# Numeros inventados.
casos = [
    ("una tabla de meses con plata", "| Mes | Ventas |\n|---|--:|\n| enero | $4.000.000 |\n| febrero | $ 3.500.000 |\n", [3]),
    ("dos montos en el mismo renglon", "texto\n\n| a | b | c |\n|---|---|---|\n| x | $ 1.000 | $ 2.000 |\n", [5]),
    ("una sola celda de plata no alcanza", "| Qué | Cuánto |\n|---|---|\n| umbral | $ 2.000 |\n| otra | 3 |\n", []),
    ("montos chicos o porcentajes no cuentan", "| a | b |\n|---|---|\n| $ 500 | 50 % |\n| $ 900 | 1.500 |\n", []),
    ("dicho de ejemplo justo antes, pasa", "Un ejemplo con números inventados:\n\n| a | b |\n|---|---|\n| $ 1.000 | $ 2.000 |\n", []),
    ("el ejemplo de una tabla no vale para la siguiente", "Ejemplo:\n\n| a |\n|---|\n| 1 |\n\nuno\ndos\ntres\n| a | b |\n|---|---|\n| $ 1.000 | $ 2.000 |\n", [12]),
    ("una tabla sangrada en una lista tambien cuenta", "- [ ] algo:\n\n      | Fecha | Monto |\n      |---|---|\n      | 21/03 | $ 193.000 |\n      | 13/05 | $ 1.210.000 |\n", [5]),
    ("dos tablas con montos: avisa las dos", "| a | b |\n|---|---|\n| $ 1.000 | $ 2.000 |\n\nx\ny\nz\n| c |\n|---|\n| $ 3.000 |\n| $ 4.000 |\n", [3, 10]),
]

mal = 0
for nombre, texto, esperado in casos:
    obtenido = r.tablas_con_montos(texto)
    ok = obtenido == esperado
    mal += not ok
    print(f"{'ok ' if ok else 'MAL'} {nombre}" + ("" if ok else f": dio {obtenido}, tenía que dar {esperado}"))
print(f"\n{len(casos) - mal}/{len(casos)} pruebas pasaron")
raise SystemExit(1 if mal else 0)
