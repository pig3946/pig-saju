"""절입(節入) 시각 표 생성기 — index.html 의 JIE_KST 블록을 다시 만든다.

    python3 tools/gen_jie_table.py            # 표 계산 → index.html 의 <JIE_KST> 블록 교체
    python3 tools/gen_jie_table.py --kasi     # + 한국천문연구원 24절기 API와 대조 (DATA_GO_KR_API_KEY 필요)

- 1940~2031년, 해마다 절 12개(소한·입춘·경칩·청명·입하·망종·소서·입추·백로·한로·입동·대설).
  2031년은 소한만.
- 태양의 겉보기 황경(진황도 기준)이 285°, 315°, … 255°를 지나는 순간을 astropy로 찾는다.
- 한국 표준시 UTC+9 고정, 분 단위 반올림. 과거 표준시 변경(UTC+8:30)과 서머타임은 반영하지 않는다.
- 처음 생성: 2026-12-18, astropy 6.1.3.
"""
import re
import sys
from datetime import datetime, timedelta
from pathlib import Path

from astropy.coordinates import GeocentricTrueEcliptic, get_sun
from astropy.time import Time

INDEX = Path(__file__).resolve().parent.parent / "index.html"
NAMES = ["소한", "입춘", "경칩", "청명", "입하", "망종", "소서", "입추", "백로", "한로", "입동", "대설"]
FIRST, LAST = 1940, 2031


def sun_lon(jd):
    t = Time(jd, format="jd", scale="utc")
    return get_sun(t).transform_to(GeocentricTrueEcliptic(equinox=t)).lon.deg


def jie_kst(year, k):
    """year년의 k번째 절(0=소한 … 11=대설) → 한국 표준시 datetime(분 단위 반올림)."""
    tgt = (285 + k * 30) % 360
    jd = 2451544.5 + (year - 2000) * 365.2422 + ((tgt - 280.0) % 360) / 360 * 365.2422
    for _ in range(12):  # 뉴턴 반복: 황경 차이 → 날짜 보정
        jd += ((tgt - sun_lon(jd) + 180) % 360 - 180) * 365.2422 / 360
    t = datetime(2000, 1, 1, 12) + timedelta(days=jd - 2451545.0, hours=9)
    return (t + timedelta(seconds=30)).replace(second=0, microsecond=0)


def build():
    return {y: [jie_kst(y, k) for k in range(12 if y < LAST else 1)] for y in range(FIRST, LAST + 1)}


def kasi_check(table):
    import os, time, requests
    key = os.environ["DATA_GO_KR_API_KEY"]
    same = diff1 = other = 0
    lines = []
    for y in table:
        r = requests.get(
            "https://apis.data.go.kr/B090041/openapi/service/SpcdeInfoService/get24DivisionsInfo",
            params={"serviceKey": key, "solYear": str(y), "numOfRows": "50", "_type": "json"},
            headers={"User-Agent": "Mozilla/5.0"}, timeout=20)
        items = (r.json()["response"]["body"].get("items") or {})
        items = items.get("item", []) if isinstance(items, dict) else []
        items = [items] if isinstance(items, dict) else items
        got = {i["dateName"]: datetime.strptime(f'{i["locdate"]}{i["kst"].strip()}', "%Y%m%d%H%M")
               for i in items if i["dateName"] in NAMES}  # 중기(대한·우수…)는 안 씀
        for k, t in enumerate(table[y]):
            if NAMES[k] not in got:
                continue
            d = round((t - got[NAMES[k]]).total_seconds() / 60)
            if d == 0:
                same += 1
            else:
                diff1 += abs(d) == 1
                other += abs(d) > 1
                lines.append(f"{y} {NAMES[k]}: 표 {t:%m-%d %H:%M} / 천문연 {got[NAMES[k]]:%m-%d %H:%M} ({d:+d}분)")
        time.sleep(0.25)
    print(f"천문연 대조: 일치 {same} · 1분 차이 {diff1} · 그 이상 {other}")
    print("\n".join(lines))
    return other == 0


def main():
    table = build()
    rows = "\n".join(f"{y}:'{' '.join(t.strftime('%m%d%H%M') for t in ts)}'," for y, ts in table.items())
    block = (
        "// <JIE_KST> tools/gen_jie_table.py가 만든 표 — 손으로 고치지 말고 스크립트를 다시 돌릴 것.\n"
        "// 절입 시각, 한국 표준시(UTC+9 고정) 분 단위. 해마다 소한·입춘·경칩·청명·입하·망종·소서·입추·백로·한로·입동·대설, 'MMDDHHmm'.\n"
        f"const JIE_KST = {{\n{rows}\n}};\n"
        "// </JIE_KST>"
    )
    src = INDEX.read_text(encoding="utf-8")
    new, n = re.subn(r"// <JIE_KST>.*?// </JIE_KST>", lambda _: block, src, flags=re.S)
    if n != 1:
        sys.exit("index.html에서 <JIE_KST> 블록을 찾지 못함")
    INDEX.write_text(new, encoding="utf-8")
    print(f"JIE_KST {FIRST}~{LAST} 기록 ({sum(map(len, table.values()))}개)")
    if "--kasi" in sys.argv and not kasi_check(table):
        sys.exit(1)


if __name__ == "__main__":
    main()
