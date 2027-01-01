"""Check the SKY130 NMOS transfer curve, voltages in V and currents in A."""
from pathlib import Path

rows = Path("transfer.dat").read_text().splitlines()[1:]
points = [tuple(map(float, row.split())) for row in rows]
assert len(points) == 37
assert all(abs(v - i * 0.05) < 1e-8 for i, (v, _) in enumerate(points))
current = [i for _, i in points]
assert 0 < current[0] < 1e-9 and 1e-4 < current[-1] < 1e-3
assert all(a < b for a, b in zip(current, current[1:]))
print(f"PASS  Id(0 V) = {current[0]*1e12:.3f} pA, Id(1.8 V) = {current[-1]*1e6:.2f} uA")
