"""Independently verify the public Library publication using only hub files."""

import gzip
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FEED = ROOT / "agl/v1"


def check(condition, where):
    if not condition:
        raise ValueError(
            f"Library release mismatch at {where}. Rebuild the reading feed before publication."
        )


def sha(blob):
    return hashlib.sha256(blob).hexdigest()


def read(kind, digest, expected_size=None):
    check(re.fullmatch("[0-9a-f]{64}", digest), kind)
    path = FEED / kind / digest[:2] / (digest + ".json.gz")
    with gzip.open(path) as stream:
        raw = stream.read(128 * 1024**2 + 1)
    check(len(raw) <= 128 * 1024**2 and sha(raw) == digest, path)
    if expected_size is not None:
        check(len(raw) == expected_size, path)
    return json.loads(raw)


def verify():
    sums = json.loads((ROOT / "checksums.json").read_bytes())["files"]
    for name, digest in sums.items():
        if name.startswith(("agl/", "assets/editions/translations/")) or name in (
            "build_receipt.json",
            "assets/search-index.js",
        ):
            path = ROOT / name
            check(
                path.resolve().is_relative_to(ROOT)
                and sha(path.read_bytes()) == digest,
                name,
            )
    receipt = json.loads((ROOT / "build_receipt.json").read_bytes())
    release = json.loads((FEED / "latest.json").read_bytes())
    check(release == receipt["agl"] and release["schema"] == 1, "release pointer")
    catalog = read("catalogs", release["release"], release["size"])
    works = catalog["works"]
    script = (ROOT / "assets/search-index.js").read_text(encoding="utf-8")
    records = json.loads(script.split(" = ", 1)[1].strip().removesuffix(";"))
    index = [row for row in records if "e" in row]
    pap = receipt["papyri"]
    expected = {row["e"] for row in index}
    check(len(expected) == len(index) == receipt["works_count"], "edition identities")
    if pap["total"]:
        expected.add("ddbdp:ddbdp")
    check(
        expected == works.keys() and len(works) == release["entries"], "work coverage"
    )
    for row in index:
        info = works[row["e"]]
        check(
            info["url"] == "https://ancientgreeklibrary.github.io/" + row["u"], row["e"]
        )
        check(
            row["t"] in (info["title"], info["author"] + " — " + info["title"]),
            row["e"],
        )

    alternatives = json.loads(
        (ROOT / "assets/editions/translations/catalog.json").read_bytes()
    )
    for item in alternatives["works"].values():
        info = works[item["identity"]]
        check(
            info["primary"] == item["primary"]
            and info["greek"]["count"] == item["rows"],
            item["identity"],
        )
        for key, edition in item["editions"].items():
            witness = info["translations"][key]
            check(
                witness["kind"] == "human" and witness["count"] == edition["count"], key
            )

    passages = translations = human_rows = drafts = 0
    for key, info in works.items():
        asset = info["greek"]
        n = len(read("objects", asset["sha256"], asset["size"]))
        check(n == asset["count"] and info["license"] and info["id"] == key, key)
        passages += n
        for name, witness in info["translations"].items():
            translations += 1
            rows = read("objects", witness["sha256"], witness["size"])["rows"]
            indexes = {row[0] for row in rows}
            check(
                len(indexes) == len(rows) == witness["count"]
                and all(0 <= i < n for i in indexes),
                key,
            )
            if name == "ai":
                drafts += len(rows)
                check(witness["kind"] == "ai" and info["primary"] != name, key)
            else:
                check(witness["kind"] == "human" and witness["license"], key)
                if name == info["primary"]:
                    human_rows += len(rows)
    check(
        passages == release["passages"] == receipt["passages_rendered"] + pap["total"],
        "passages",
    )
    check(translations == release["translations"], "witnesses")
    check(
        drafts == release["ai_rows"] == receipt["ai_passages_rendered"] + pap["ai"],
        "drafts",
    )
    check(
        human_rows
        == release["primary_human_rows"]
        == receipt["human_passages_rendered"] + pap["hgv"],
        "primary English",
    )
    print(
        f"Verified {len(works):,} entries, {passages:,} rows and {translations:,} witnesses at {release['release']}"
    )


if __name__ == "__main__":
    verify()
