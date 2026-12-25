"""سرور Flask: فقط مسیرها (route). منطق توی logic.py و اکسل توی excel_db.py است."""
import os
import threading
import webbrowser

from flask import Flask, jsonify, render_template, request, send_file

import excel_db as xdb
import logic

app = Flask(__name__)
PORT = int(os.environ.get("PORT", 5000))


def body():
    d = request.get_json(force=True, silent=True)
    return d if isinstance(d, dict) else {}


def done():
    return jsonify(ok=True)


@app.errorhandler(logic.ValidationError)
def _bad(e):
    return jsonify(error=str(e)), 400


@app.errorhandler(logic.NotFound)
def _nf(e):
    return jsonify(error=str(e)), 404


@app.errorhandler(xdb.FileLockedError)
def _locked(e):
    return jsonify(error=str(e)), 423


@app.errorhandler(xdb.StructureError)
def _struct(e):
    return jsonify(error=str(e)), 500


@app.errorhandler(Exception)
def _other(e):
    app.logger.exception("unexpected error")
    return jsonify(error="خطای داخلی سرور؛ پیام کامل توی ترمینال نوشته شده."), 500


@app.get("/")
def index():
    return render_template("index.html")


@app.get("/api/all")
def all_data():
    return jsonify(logic.get_all())


@app.post("/api/sales")
def sales_add():
    logic.add_sale(body()); return done()


@app.put("/api/sales/<int:sid>")
def sales_update(sid):
    logic.update_sale(sid, body()); return done()


@app.delete("/api/sales/<int:sid>")
def sales_delete(sid):
    logic.delete_sale(sid); return done()


@app.post("/api/purchases")
def purchases_add():
    logic.add_purchase(body()); return done()


@app.delete("/api/purchases/<int:pid>")
def purchases_delete(pid):
    logic.delete_purchase(pid); return done()


@app.post("/api/items")
def items_add():
    logic.add_item(body()); return done()


@app.put("/api/items/<int:code>")
def items_update(code):
    logic.update_item(code, body()); return done()


@app.post("/api/salers")
def salers_add():
    logic.add_saler(body()); return done()

@app.put("/api/salers/<path:name>")
def salers_update(name):
    logic.update_saler(name, body()); return done()

@app.delete("/api/salers/<path:name>")
def salers_delete(name):
    logic.delete_saler(name); return done()

@app.delete("/api/history/<int:entry_id>")
def history_delete(entry_id):
    logic.delete_history(entry_id); return done()

@app.post("/api/stock/<int:code>/reduce")
def stock_reduce(code):
    logic.reduce_stock(code, body().get("qty", 0)); return done()

@app.post("/api/items/with-purchase")
def items_with_purchase():
    logic.add_item_with_purchase(body()); return done()

@app.get("/api/export")
def export_all():
    return send_file(xdb.FILE, as_attachment=True, download_name="d a y a_inventory.xlsx".replace(" ", ""),
                     mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")


if __name__ == "__main__":
    if not os.environ.get("NO_BROWSER"):
        threading.Timer(1.2, lambda: webbrowser.open(f"http://127.0.0.1:{PORT}")).start()
    print(f"Server running on http://127.0.0.1:{PORT}  (Ctrl+C to stop)")
    app.run(host="127.0.0.1", port=PORT, debug=False)
