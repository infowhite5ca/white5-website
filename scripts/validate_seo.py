"""Read-only SEO checks against a running Pages preview or production URL.

Usage: python scripts/validate_seo.py http://127.0.0.1:8788
Does not submit forms, request indexing, or call external business APIs.
"""
import json
import re
import sys
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit

ORIGIN = "https://www.white5.ca"
BASE = sys.argv[1].rstrip("/") if len(sys.argv) > 1 else "http://127.0.0.1:8788"
PATHS = ["/", "/window-cleaning", "/gutter-cleaning", "/pressure-washing",
         "/deck-fence-cleaning", "/flooring", "/services", "/gallery", "/faq", "/privacy"]
UTILITY = ["/font-preview", "/meta-admin", "/zoho-admin", "/zoho-token-exchange"]


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.canonicals, self.titles, self.h1s, self.links = [], [], [], []
        self.descriptions, self.robots, self.schemas, self.ids = [], [], [], set()
        self.capture, self.text = None, ""
        self.scripts = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if a.get("id"):
            self.ids.add(a["id"])
        if tag == "link" and a.get("rel") == "canonical":
            self.canonicals.append(a.get("href"))
        if tag == "a" and a.get("href"):
            self.links.append(a["href"])
        if tag == "script" and a.get("src", "").startswith("/"):
            self.scripts.append(a["src"])
        if tag == "meta" and a.get("name") == "description":
            self.descriptions.append(a.get("content", ""))
        if tag == "meta" and a.get("name") == "robots":
            self.robots.append(a.get("content", ""))
        if tag in ("title", "h1") or (tag == "script" and a.get("type") == "application/ld+json"):
            self.capture, self.text = tag, ""

    def handle_data(self, data):
        if self.capture:
            self.text += data

    def handle_endtag(self, tag):
        if tag == self.capture:
            if tag == "script":
                self.schemas.append(json.loads(self.text))
            else:
                (self.titles if tag == "title" else self.h1s).append(self.text.strip())
            self.capture = None


def fetch(path):
    try:
        response = urllib.request.urlopen(BASE + path, timeout=30)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        body = response.read().decode("utf-8")
        return response.status, response.url, body


def main():
    pages = {}
    for path in PATHS:
        status, final, body = fetch(path)
        assert status == 200, (path, status)
        assert final == BASE + path, (path, "unexpected redirect", final)
        page = Page()
        page.feed(body)
        assert page.canonicals == [ORIGIN + path], (path, page.canonicals)
        assert len(page.titles) == 1 and page.titles[0], (path, "title")
        assert len(page.descriptions) == 1 and page.descriptions[0], (path, "description")
        assert len(page.h1s) == 1, (path, "H1 count", page.h1s)
        assert not any("noindex" in value.lower() for value in page.robots), path
        pages[path] = page
    assert len({p.titles[0] for p in pages.values()}) == len(PATHS), "duplicate titles"
    print(f"PASS: {len(PATHS)} public pages, canonical URLs, titles, descriptions, H1s, indexability, JSON-LD")

    for path, page in pages.items():
        for link in page.links:
            target = urlsplit(urljoin(ORIGIN + path, link))
            if target.netloc != "www.white5.ca":
                continue
            assert not target.path.endswith(".html"), (path, "redirecting internal HTML link", link)
            if target.path in pages and target.fragment:
                assert target.fragment in pages[target.path].ids, (path, "missing anchor", link)
    print("PASS: internal canonical links and public-page fragment destinations")

    for script in {src for page in pages.values() for src in page.scripts}:
        status, _, body = fetch(script)
        assert status == 200, ("script unavailable", script, status)
        for link in re.findall(r'''href=["']([^"']+)["']''', body):
            target = urlsplit(urljoin(ORIGIN, link))
            if target.netloc == "www.white5.ca":
                assert not target.path.endswith(".html"), (script, "redirecting generated link", link)
                if target.path in pages and target.fragment:
                    assert target.fragment in pages[target.path].ids, (script, "missing generated anchor", link)
    print("PASS: generated links in first-party scripts use canonical routes and valid anchors")

    status, _, body = fetch("/sitemap.xml")
    assert status == 200
    locations = [node.text for node in ET.fromstring(body).iter("{http://www.sitemaps.org/schemas/sitemap/0.9}loc")]
    assert len(locations) == len(set(locations))
    assert set(locations) == {ORIGIN + path for path in PATHS}, locations
    status, _, robots = fetch("/robots.txt")
    assert status == 200 and f"Sitemap: {ORIGIN}/sitemap.xml" in robots
    print("PASS: XML sitemap matches public canonical pages and robots advertises sitemap")

    for path in UTILITY:
        status, _, body = fetch(path)
        page = Page()
        page.feed(body)
        assert status == 200 and any("noindex" in value for value in page.robots), path
    for path in ("/seo-validation-missing", "/images/seo-validation-missing.png", "/nested/seo-validation-missing"):
        status, _, body = fetch(path)
        assert status == 404, (path, "must be HTTP 404", status)
        assert "Page not found" in body and 'content="noindex,follow"' in body
    print("PASS: utility pages stay noindex; missing pages and assets return HTTP 404")

    for source, destination in (("/index.html", "/"), ("/gallery.html", "/gallery"),
                                ("/privacy.html", "/privacy"), ("/flooring.html", "/flooring"), ("/deck-fence-quote.html", "/deck-fence-cleaning")):
        status, final, _ = fetch(source + "?utm_source=seo-validation")
        assert status == 200 and final == BASE + destination + "?utm_source=seo-validation", (source, final)
    print("PASS: legacy links resolve and retain attribution query parameters")


if __name__ == "__main__":
    main()
