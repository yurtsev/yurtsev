"""Build a public snapshot. Only the workflow needs GitHub credentials."""
import json
import re
import subprocess
from datetime import datetime, timedelta, timezone
from pathlib import Path

end = datetime.now(timezone.utc).date()
years = range(2023, end.year + 1)


def graphql(fields):
    raw = subprocess.check_output([
        "gh", "api", "graphql", "-f", f"query={{ {fields} }}",
    ], timeout=90)
    return json.loads(raw)["data"]


def calendar(year):
    # Read the signed-out calendar even when running locally as the account owner.
    page = subprocess.check_output([
        "curl", "-fsSL", "--retry", "2", "--max-time", "25",
        f"https://github.com/users/yurtsev/contributions?from={year}-01-01&to={year}-12-31",
    ], text=True)
    counts = dict(re.findall(r'for="(contribution-day-component-[\d-]+)"[^>]*>(No|[\d,]+) contributions? on', page))
    days = re.findall(r'data-date="([\d-]+)"[^>]*id="([^"]+)"', page)
    values = {day: int(counts[key].replace(",", "").replace("No", "0"))
              for day, key in days if str(year) == day[:4] and day <= end.isoformat()}
    return values


def public_repos():
    fields = []
    for year in years:
        until = f',to:"{year}-12-31T23:59:59Z"' if year < end.year else ""
        fields.append(f'y{year}: contributionsCollection(from:"{year}-01-01T00:00:00Z"{until})'
                      '{commitContributionsByRepository(maxRepositories:100){repository{visibility nameWithOwner}}}')
    user = graphql('user(login:"yurtsev"){id ' + " ".join(fields) + "}")["user"]
    repos = {item["repository"]["nameWithOwner"] for year in years
             for item in user[f"y{year}"]["commitContributionsByRepository"]
             if item["repository"]["visibility"] == "PUBLIC"}
    return user["id"], sorted(repos)


def history():
    author, repos = public_repos()
    pending = [(name, None) for name in repos]
    results = {}
    while pending:
        batch, pending = pending[:12], pending[12:]
        fields = []
        for i, (name, cursor) in enumerate(batch):
            owner, slug = name.split("/")
            fields.append(
                f'r{i}:repository(owner:"{owner}",name:"{slug}")'
                '{visibility primaryLanguage{name} defaultBranchRef{target{... on Commit{'
                f'history(first:100,after:{json.dumps(cursor)},author:{{id:"{author}"}})'
                '{nodes{authoredDate abbreviatedOid} pageInfo{hasNextPage endCursor}}}}}}'
            )
        response = graphql(" ".join(fields))
        for i, (name, _) in enumerate(batch):
            repo = response[f"r{i}"]
            if not repo or repo["visibility"] != "PUBLIC" or not repo["defaultBranchRef"]:
                continue
            language = (repo["primaryLanguage"] or {}).get("name", "Без языка")
            commits = results.setdefault(name, {"language": language, "commits": []})["commits"]
            page = repo["defaultBranchRef"]["target"]["history"]
            commits.extend([node["authoredDate"], node["abbreviatedOid"]] for node in page["nodes"])
            if page["pageInfo"]["hasNextPage"]:
                pending.append((name, page["pageInfo"]["endCursor"]))
    return results


days = {}
for year in years:
    days.update(calendar(year))
start = datetime(2023, 10, 31).date()
if any((start + timedelta(days=i)).isoformat() not in days for i in range((end - start).days + 1)):
    raise ValueError("Incomplete public calendar")
repos = history()
if not repos:
    raise ValueError("Missing public history")
snapshot = {"through": end.isoformat(), "days": days, "repos": repos}
Path(__file__).with_name("site").joinpath("data.json").write_text(
    json.dumps(snapshot, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
)
print(end, len(days), "days,", len(repos), "public repos,", sum(len(r["commits"]) for r in repos.values()), "commits")
