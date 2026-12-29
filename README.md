# Ancient Greek Library

Permanent static HTML open-access reading library of Ancient Greek literature, parallel human translations, linked commentaries, documentary papyri, and exploratory AI drafts.

- **Live site:** https://ancientgreeklibrary.github.io/
- **Interactive workbench:** Ancient Greek Archive (powered by [pyaegean](https://github.com/ryanpavlicek/pyaegean))
- **Collection shards:** `/classical/`, `/imperial/`, `/late-antique/`, `/patristics-early/`, `/patristics-late/`, `/byzantine/`, `/bible/`, `/papyri/`

## Download reading editions with PyAegean

The [versioned Library catalog](https://ancientgreeklibrary.github.io/agl/v1/latest.json)
describes the same readings as the public pages. The [PyAegean provider](https://github.com/ryanpavlicek/pyaegean/blob/main/docs/ancient-greek-library.md)
can fetch one work or one translation at a time. Greek, human translations and
explicitly requested exploratory AI drafts have separate downloads.

```python
import aegean

release = aegean.agl.refresh()
works = aegean.agl.search("Rhetorius", release=release)
reading = aegean.agl.fetch("grws.rhetorius_planets", release=release)
print(reading.greek[0][:2])
print(aegean.agl.lookup("John", release=release)["translations"].keys())
```

The release is the SHA-256 of the decompressed UTF-8 catalog. The catalog and
content files live under `agl/v1/catalogs/XX/SHA.json.gz` and
`agl/v1/objects/XX/SHA.json.gz` respectively, where XX is the first two
hexadecimal characters of the digest. Verify size and SHA-256 after decompression.
Keep the release ID and edition key with your results. Each source retains
its own credit and reuse terms. A Greek reading's license does not automatically
cover its English witnesses. Translation ranges can span multiple references.
