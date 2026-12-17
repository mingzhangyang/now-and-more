"""Backup export/import against the real page, IndexedDB and localStorage.

- Export stops, with an error and no download, when the notes cannot be
  read: a file without the notes must never look like a good backup.
- My days merge against what is stored now: a day another tab added
  after this tab loaded survives an import, an add and a delete here.
- Two tabs importing the same file at once add each note only once.
- A storage write that fails (quota) is reported, not shown as success:
  the notes already committed are named, and after a reload the page
  holds exactly what the message said was kept."""
import functools
import json
import os
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
READY = "typeof initialDrawDone !== 'undefined' && initialDrawDone && !drawGate.pending"


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def backup(notes=(), days=()):
    return json.dumps({
        "format": "now-and-more-backup", "version": 1, "exportedAt": 1,
        "prefs": {}, "myDays": list(days), "notes": list(notes),
    })


def day(name, month=3, d=5):
    return {"name": name, "cal": "solar", "month": month, "day": d, "effect": "dress"}


def open_page(ctx, url):
    page = ctx.new_page()
    page.add_init_script('window.NOW_AND_MORE_CONFIG = { gossipApi: "" };')
    page.goto(url, wait_until="domcontentloaded")
    page.wait_for_function(READY)
    return page


def import_text(page, text):
    page.evaluate("t => importBackup(new File([t], 'b.json'))", text)
    return page.locator("#backup-status").inner_text()


def stored_days(page):
    return page.evaluate("JSON.parse(localStorage.getItem('nam-my-days') || '{\"days\":[]}').days.map(d => d.name)")


def check_export_read_failure(ctx, url):
    page = open_page(ctx, url)
    downloads = []
    page.on("download", lambda d: downloads.append(d))
    page.evaluate("setLang('en')")
    page.evaluate("notesReadAll = () => Promise.resolve(null)")  # blocked open / failed getAll
    page.evaluate("exportBackup()")
    page.wait_for_timeout(500)
    status = page.locator("#backup-status").inner_text()
    assert not downloads, "a failed read must not download a file"
    assert "nothing was exported" in status, status
    assert page.evaluate("document.getElementById('backup-status').classList.contains('error')")
    page.close()
    print("export stops when notes cannot be read ok")


def check_days_across_tabs(ctx, url):
    a = open_page(ctx, url)
    b = open_page(ctx, url)
    # B adds a day through the form; A still holds its list from load.
    b.evaluate("""() => {
      document.getElementById('myday-name').value = 'From B';
      document.getElementById('myday-add').click();
    }""")
    b.wait_for_function("(JSON.parse(localStorage.getItem('nam-my-days')) || {days: []}).days.length === 1")
    import_text(a, backup(days=[day("From file", 4, 1)]))
    assert sorted(stored_days(a)) == ["From B", "From file"], stored_days(a)
    # A deletes the imported day while B adds another: B's day stays.
    b.evaluate("""() => {
      document.getElementById('myday-name').value = 'From B again';
      document.getElementById('myday-add').click();
    }""")
    b.wait_for_function("(JSON.parse(localStorage.getItem('nam-my-days')) || {days: []}).days.length === 3")
    a.evaluate("""() => {
      const i = myDays.findIndex(d => d.name === 'From file');
      document.getElementById('my-days-list').querySelectorAll('.my-day-del')[i].click();
    }""")
    a.wait_for_function("!(JSON.parse(localStorage.getItem('nam-my-days')) || {days: []}).days.some(d => d.name === 'From file')")
    assert sorted(stored_days(a)) == ["From B", "From B again"], stored_days(a)
    a.close()
    b.close()
    print("my days merge across tabs ok")


def check_parallel_import(ctx, url):
    a = open_page(ctx, url)
    b = open_page(ctx, url)
    notes = [{"type": "memo", "text": f"note {i}", "date": None, "createdAt": 1700000000000 + i}
             for i in range(25)]
    text = backup(notes=notes)
    # A third tab holds the shared write lock while both imports start, so
    # both reach the lock before either writes: the race, made certain.
    holder = open_page(ctx, url)
    holder.evaluate("""() => new Promise(held => {
      navigator.locks.request('nam-decks-v2-write', () => new Promise(release => {
        window.__release = release;
        held();
      }));
    })""")
    for p in (a, b):
        p.evaluate("t => { window.__import = importBackup(new File([t], 'b.json')); }", text)
    a.wait_for_timeout(300)  # both tabs read (old code) and queue on the lock
    holder.evaluate("window.__release()")
    for p in (a, b):
        p.evaluate("window.__import")
    holder.close()
    count = a.evaluate("notesReadAll().then(n => n.filter(x => x.text.startsWith('note ')).length)")
    assert count == len(notes), count
    a.close()
    b.close()
    print("parallel import adds each note once ok")


def check_storage_quota(ctx, url):
    page = open_page(ctx, url)
    page.evaluate("setLang('en')")
    # From here every localStorage write throws, as when the quota is full.
    page.evaluate("""() => {
      Storage.prototype.setItem = function () {
        throw new DOMException('full', 'QuotaExceededError');
      };
    }""")
    note = {"type": "memo", "text": "kept in IndexedDB", "date": None, "createdAt": 1700000000000}
    status = import_text(page, backup(notes=[note], days=[day("Lost day")]))
    assert status.startswith("Imported 1 note, but"), status
    assert "not saved" in status, status
    assert page.evaluate("document.getElementById('backup-status').classList.contains('error')")
    page.reload(wait_until="domcontentloaded")  # the real setItem is back
    page.wait_for_function(READY)
    assert stored_days(page) == [], stored_days(page)
    texts = page.evaluate("notesReadAll().then(n => n.map(x => x.text))")
    assert texts == ["kept in IndexedDB"], texts
    page.close()
    print("storage quota failure is reported ok")


def main():
    handler = functools.partial(QuietHandler, directory=str(ROOT))
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    url = f"http://127.0.0.1:{server.server_port}/index.html"
    exe = os.environ.get("CHROMIUM_PATH")
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=exe) if exe else p.chromium.launch()
            try:
                for check in (check_export_read_failure, check_days_across_tabs, check_parallel_import,
                              check_storage_quota):
                    ctx = browser.new_context(accept_downloads=True)  # fresh storage per check
                    try:
                        check(ctx, url)
                    finally:
                        ctx.close()
            finally:
                browser.close()
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=2)
    print("backup browser ok")


if __name__ == "__main__":
    main()
