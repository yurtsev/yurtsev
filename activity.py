"""Refresh the public contribution calendar and weekly chart."""
import re
import subprocess
from datetime import date
from pathlib import Path

html = subprocess.check_output([
    "curl", "-fsSL", "--retry", "2", "--max-time", "25",
    "https://github.com/users/yurtsev/contributions",
], text=True)
counts = dict(re.findall(r'for="(contribution-day-component-[\d-]+)"[^>]*>(No|[\d,]+) contributions? on', html))
cells = sorted(re.findall(r'data-date="([\d-]+)"[^>]*id="([^"]+)"[^>]*data-level="(\d)"', html))
if not 365 <= len(cells) <= 371 or len(counts) != len(cells):
    raise ValueError("Incomplete contribution calendar")

palette = ["#202c34", "#155451", "#11877e", "#22bba9", "#55f3d9"]
months = "янв фев мар апр май июн июл авг сен окт ноя дек".split()
svg = ['<svg xmlns="http://www.w3.org/2000/svg" width="900" height="355" viewBox="0 0 900 355">',
       '<rect width="900" height="355" rx="8" fill="#11161c"/>',
       '<g font-family="Arial,sans-serif" fill="#aebfc8" font-size="16">']


def label(x, y, text, style=""):
    svg.append(f'<text x="{x}" y="{y}" {style}>{text}</text>')


weeks = [0] * 53
active = streak = longest = 0
for i, (day, key, level) in enumerate(cells):
    week, row = divmod(i, 7)
    n = int(counts[key].replace(",", "").replace("No", "0"))
    weeks[week] += n
    active += bool(n)
    streak = streak + 1 if n else 0
    longest = max(longest, streak)
    x = 28 + week * 16
    dt = date.fromisoformat(day)
    if dt.day == 1 and week < 51:
        label(x, 101, months[dt.month - 1])
    svg.append(f'<rect x="{x}" y="{112 + row*16}" width="13" height="13" rx="3" fill="{palette[int(level)]}"/>')

for x, number, title in [(28, sum(weeks), "Контрибуций за год"), (320, active, "Активных дней"),
                         (596, f"{longest} дн.", "Самая длинная серия")]:
    label(x, 31, title)
    label(x, 66, number, 'font-size="32" fill="#34e4ce" font-weight="bold"')
label(28, 251, "По неделям")
peak = max(weeks)
label(872, 251, f"Пик: {peak}", 'text-anchor="end"')
points = " ".join(f"{34+i*16},{330-round(62*n/max(1,peak))}" for i, n in enumerate(weeks))
svg.append(f'<polygon points="34,330 {points} 866,330" fill="#34e4ce" opacity=".12"/>')
svg.append(f'<polyline points="{points}" stroke="#34e4ce" stroke-width="3" stroke-linejoin="round" fill="none"/>')
svg.append("</g></svg>")
Path(__file__).with_name("calendar.svg").write_text("\n".join(svg))
