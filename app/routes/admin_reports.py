"""Các trang báo cáo của admin: tổng quan, rút – nạp, từ thiện, nhật ký hoạt động, thẻ voucher.

Chỉ đọc dữ liệu (cùng blueprint với routes/admin.py). Danh sách nào cũng lọc + chia trang giống nhau, thêm &csv=1 để tải file.
"""
from datetime import date, datetime, timedelta

from flask import jsonify, request
from sqlalchemy import BigInteger, case, cast, extract, func, literal, or_, select, union_all

from app.models import (ActivityLog, BalanceLog, Merchant, Payout, SecurityEvent, Station, Transaction, User, Voucher, db)
from app.routes.admin import (_iso, _payout_dict, _station_arg, _station_dict, _tx_dict, admin_required, bp, csv_file, date_range,
                              page_of, phone_text, search_person, station_codes, when_text)
from app.services import log_service, money_service
from app.services.user_service import normalize_phone

PLACES = {"atm": "ATM", "web": "Trang web", "camera": "Demo thực tế", "shop": "Cửa hàng", "admin": "Trang admin"}
RESULTS = {"ok": "Thành công", "fail": "Thất bại", "auto": "Tự động"}
LEDGER_KINDS = {**money_service.KINDS, "transfer": "Chuyển vào STK tại trạm"}
PAYOUT_KIND = {"card": "card_topup"}      # tên loại ở payouts -> tên loại ở sao kê


def _sum(col):
    return func.coalesce(func.sum(col), 0)


def _today() -> datetime:
    return datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)


# ------------------------------------------------------------------ tổng quan
@bp.get("/api/admin/overview")
@admin_required
def overview():
    """Số liệu hôm nay + từ đầu, việc cần xử lý, biểu đồ theo ngày (?days=14)."""
    sid = _station_arg()
    days = max(7, min(request.args.get("days", 14, type=int), 90))
    today = _today()
    start = today - timedelta(days=days - 1)
    tx = Transaction.query.filter(Transaction.status == "accepted")
    po = Payout.query
    if sid:
        tx, po = tx.filter(Transaction.station_id == sid), po.filter(Payout.station_id == sid)

    def tx_sums(q):
        b, c, a, n = q.with_entities(_sum(Transaction.bottles), _sum(Transaction.cans), _sum(Transaction.amount), func.count()).one()
        return {"bottles": int(b), "cans": int(c), "amount": int(a), "count": n}

    def paid(q):
        rows = dict(q.with_entities(Payout.method, _sum(Payout.amount)).group_by(Payout.method).all())
        return {m: int(rows.get(m, 0)) for m in ("transfer", "voucher", "card", "charity")}

    tx_today = tx.filter(Transaction.created_at >= today)
    by_day = {str(d): (int(n), int(a)) for d, n, a in tx.filter(Transaction.created_at >= start).with_entities(
        func.date(Transaction.created_at), _sum(Transaction.bottles + Transaction.cans), _sum(Transaction.amount))
        .group_by(func.date(Transaction.created_at)).all()}
    keys = [str((start + timedelta(days=i)).date()) for i in range(days)]
    active = Voucher.query.filter(Voucher.status == "active", Voucher.expires_at >= datetime.now())
    return jsonify({
        "today": {**tx_sums(tx_today), "paid": paid(po.filter(Payout.created_at >= today)),
                  "guest": tx_sums(tx_today.filter(Transaction.is_guest.is_(True)))},
        "total": {**tx_sums(tx), "paid": paid(po)},
        "held": int(db.session.query(_sum(User.balance)).scalar()),
        "held_card": int(db.session.query(_sum(User.card_balance)).scalar()),
        "held_voucher": int(active.with_entities(_sum(Voucher.amount)).scalar()),
        "users": User.query.count(),
        "security_new": SecurityEvent.query.filter_by(status="new", **({"station_id": sid} if sid else {})).count(),
        "todo": _todo(),
        "days": [{"date": k, "items": by_day.get(k, (0, 0))[0], "amount": by_day.get(k, (0, 0))[1]} for k in keys],
    })


def _todo() -> list[dict]:
    """Việc cần người xử lý, việc gấp đứng trước."""
    bad, soon = [], []
    for st in Station.query.filter_by(is_active=True).order_by(Station.id).all():
        s = _station_dict(st)
        row = {"station_id": st.id, "code": s["code"] or st.name}
        for hit, out, text in (
                (s["funnel_jam"], bad, "Kẹt phễu, cần gỡ vật kẹt"),
                (s["camera_blocked"], bad, "Camera giám sát đang bị che"),
                (s["level"] == "full", bad, f"Thùng chứa đầy {s['percent']}%, cần đổ ngay"),
                (s["level"] == "high", soon, f"Thùng chứa sắp đầy, đang {s['percent']}%"),
                (max(s["public"]["left"], s["public"]["right"]) >= s["public"]["capacity"], soon, "Thùng rác mini đã đầy")):
            if hit:
                out.append({**row, "text": text, "urgent": out is bad, "page": "atm"})
        if s["security_new"]:
            bad.append({**row, "text": f"{s['security_new']} sự cố an ninh chưa xem", "urgent": True, "page": "an-ninh"})
    return bad + soon


@bp.get("/api/admin/pulse")
@admin_required
def pulse():
    """Trang admin hỏi vài giây 1 lần: có thao tác mới thì tải lại danh sách đang mở."""
    return jsonify({"log": db.session.query(func.max(ActivityLog.id)).scalar() or 0,
                    "security_new": SecurityEvent.query.filter_by(status="new").count()})


# ------------------------------------------------------------------ rút – nạp
def _ledger_parts():
    """Sao kê của mọi tài khoản + các lượt trả tiền không có trong sao kê (khách vãng lai, dữ liệu cũ)."""
    log = (select(literal("log").label("src"), BalanceLog.id.label("id"), BalanceLog.created_at.label("at"),
                  BalanceLog.kind.label("kind"), BalanceLog.wallet.label("wallet"), cast(BalanceLog.amount, BigInteger).label("amount"))
           .select_from(BalanceLog).outerjoin(User, User.id == BalanceLog.user_id).outerjoin(Payout, Payout.id == BalanceLog.payout_id))
    linked = select(BalanceLog.payout_id).where(BalanceLog.payout_id.is_not(None))
    pay = (select(literal("pay"), Payout.id, Payout.created_at, Payout.method, literal("balance"), cast(-Payout.amount, BigInteger))
           .select_from(Payout).outerjoin(User, User.id == Payout.user_id).where(Payout.id.not_in(linked)))
    return log, pay


@bp.get("/api/admin/money")
@admin_required
def money():
    a = request.args
    log, pay = _ledger_parts()
    lo, hi = date_range()
    sid = _station_arg()
    if lo:
        log, pay = log.where(BalanceLog.created_at >= lo), pay.where(Payout.created_at >= lo)
    if hi:
        log, pay = log.where(BalanceLog.created_at < hi), pay.where(Payout.created_at < hi)
    if sid:
        st = db.session.get(Station, sid)
        place = (st and st.code) or f"Trạm {sid}"
        log = log.where(or_(Payout.station_id == sid, BalanceLog.note.like(f"%tại {place}")))
        pay = pay.where(Payout.station_id == sid)
    if a.get("user_id"):
        uid = a.get("user_id", type=int)
        log, pay = log.where(BalanceLog.user_id == uid), pay.where(Payout.user_id == uid)
    if a.get("who") == "guest":
        log, pay = log.where(literal(False)), pay.where(Payout.is_guest.is_(True))
    elif a.get("who") == "account":
        pay = pay.where(Payout.is_guest.is_(False))
    if a.get("kind") in LEDGER_KINDS:
        log = log.where(BalanceLog.kind == a["kind"])
        pay = pay.where(Payout.method.in_([m for m in ("transfer", "voucher", "charity", "card")
                                           if PAYOUT_KIND.get(m, m) == a["kind"]]))
    if a.get("wallet") in ("balance", "card"):
        log = log.where(BalanceLog.wallet == a["wallet"])
        if a["wallet"] == "card":
            pay = pay.where(literal(False))
    if a.get("q"):
        log = log.where(search_person(a["q"], extra=BalanceLog.note))
        pay = pay.where(search_person(a["q"], Payout.guest_phone))
    both = union_all(log, pay).subquery()
    sums: dict[str, int] = {}
    for kind, wallet, total in db.session.execute(
            select(both.c.kind, both.c.wallet, func.sum(both.c.amount)).group_by(both.c.kind, both.c.wallet)):
        key = PAYOUT_KIND.get(kind, kind)
        if key != "card_topup" or wallet == "card":       # nạp thẻ ghi 2 dòng (trừ số dư, cộng thẻ): tổng chỉ tính 1 lần
            sums[key] = sums.get(key, 0) + int(total or 0)
    total = db.session.execute(select(func.count()).select_from(both)).scalar()
    page = page_of(total)
    keys = db.session.execute(select(both.c.src, both.c.id).order_by(both.c.at.desc(), both.c.src, both.c.id.desc())
                              .offset(page["offset"]).limit(page["limit"])).all()
    rows = _ledger_rows(keys)
    if a.get("csv"):
        return csv_file("rut-nap", ["Thời gian", "Người", "Số điện thoại", "Loại", "Ví", "Ở đâu", "Chi tiết", "Số tiền", "Số dư sau"],
                        [[when_text(r["created_at"]), r["user"], phone_text(r), r["kind_vi"], r["wallet_vi"], r["place"], r["note"], r["amount"],
                          "" if r["balance_after"] is None else r["balance_after"]] for r in rows])
    return jsonify({**page["meta"], "items": rows,
                    "sums": [{"kind": k, "name": LEDGER_KINDS.get(k, k), "amount": sums[k]} for k in LEDGER_KINDS if sums.get(k)]})


def _ledger_rows(keys) -> list[dict]:
    codes = station_codes()
    logs = {r.id: r for r in BalanceLog.query.filter(BalanceLog.id.in_([i for s, i in keys if s == "log"]))}
    pays = {p.id: p for p in Payout.query.filter(Payout.id.in_(
        [i for s, i in keys if s == "pay"] + [r.payout_id for r in logs.values() if r.payout_id]))}
    users = {u.id: u for u in User.query.filter(User.id.in_({r.user_id for r in [*logs.values(), *pays.values()] if r.user_id}))}
    out = []
    for src, i in keys:
        if src == "pay":
            d = _payout_dict(pays[i])
            kind = PAYOUT_KIND.get(d["method"], d["method"])
            out.append({"key": f"p{i}", "created_at": d["created_at"], "user": d["user"], "user_id": pays[i].user_id, "is_guest": d["is_guest"],
                        "phone": d["phone"], "phone_verified": d["phone_verified"], "kind": kind, "kind_vi": LEDGER_KINDS[kind],
                        "wallet_vi": "" if d["is_guest"] else "Số dư", "place": d["place"], "amount": -d["amount"], "balance_after": None,
                        "note": " · ".join(x for x in (f"{d['bank']} {d['account']}" if d["bank"] else None, d["voucher"],
                                                       "Lỗ từ thiện" if d["source"] == "slot" else None, "Tự động" if d["is_auto"] else None) if x)})
            continue
        r = logs[i]
        u, p = users.get(r.user_id), pays.get(r.payout_id)
        note = r.note or ""
        at = next((c for c in [*codes.values(), PLACES["camera"]] if note.endswith(f"tại {c}")), None)
        out.append({"key": f"l{i}", "created_at": _iso(r.created_at, "seconds"), "user": u.name if u else "Đã xóa", "user_id": r.user_id,
                    "is_guest": False, "phone": u.phone if u else "", "phone_verified": None, "kind": r.kind,
                    "kind_vi": LEDGER_KINDS.get(r.kind, r.kind), "wallet_vi": "Số dư" if r.wallet == "balance" else "Thẻ voucher",
                    "place": codes.get(p.station_id, "Web") if p else at or {"adjust": "Admin", "purchase": "Cửa hàng"}.get(r.kind, ""),
                    "amount": int(r.amount), "balance_after": int(r.balance_after), "note": note})
    return out


# ------------------------------------------------------------------ từ thiện
CHARITY_GROUPS = (("account", "Người có tài khoản"), ("guest", "Khách vãng lai ở khay"), ("slot", "Lỗ từ thiện"))


def _charity_group(is_guest: bool, source: str) -> str:
    return "slot" if source == "slot" else "guest" if is_guest else "account"


def _charity_query():
    q = Payout.query.outerjoin(User, User.id == Payout.user_id).filter(Payout.method == "charity")
    sid = _station_arg()
    return q.filter(Payout.station_id == sid) if sid else q


@bp.get("/api/admin/charity/summary")
@admin_required
def charity_summary():
    """Tổng quỹ, tổng tháng này, 3 nhóm người góp (mỗi nhóm chia tự chọn / tự động), 12 tháng gần nhất."""
    groups = {k: {"key": k, "name": n, "amount": 0, "count": 0, "self": 0, "auto": 0} for k, n in CHARITY_GROUPS}
    for is_guest, source, auto, amount, n in _charity_query().with_entities(
            Payout.is_guest, Payout.source, Payout.is_auto, _sum(Payout.amount), func.count()
    ).group_by(Payout.is_guest, Payout.source, Payout.is_auto).all():
        g = groups[_charity_group(is_guest, source)]
        g["amount"] += int(amount)
        g["count"] += n
        g["auto" if auto else "self"] += int(amount)
    y, m = extract("year", Payout.created_at), extract("month", Payout.created_at)
    by_month = {(int(a), int(b)): int(s) for a, b, s in _charity_query().with_entities(y, m, _sum(Payout.amount)).group_by(y, m).all()}
    t = date.today()
    months = [divmod(t.year * 12 + t.month - 1 - i, 12) for i in range(11, -1, -1)]
    return jsonify({
        "total": sum(g["amount"] for g in groups.values()), "count": sum(g["count"] for g in groups.values()),
        "month": by_month.get((t.year, t.month), 0), "groups": list(groups.values()),
        "months": [{"month": f"{b + 1:02d}/{a}", "amount": by_month.get((a, b + 1), 0)} for a, b in months],
    })


@bp.get("/api/admin/charity")
@admin_required
def charity():
    """Danh sách góp. ?who=account|guest|slot|old (old = các lượt bỏ lỗ từ thiện từ trước khi tính tiền, 0đ)."""
    a = request.args
    if a.get("who") == "old":
        return _old_slot_items()
    q = _charity_query()
    lo, hi = date_range()
    if lo:
        q = q.filter(Payout.created_at >= lo)
    if hi:
        q = q.filter(Payout.created_at < hi)
    if a.get("who") == "slot":
        q = q.filter(Payout.source == "slot")
    elif a.get("who") in ("guest", "account"):
        q = q.filter(Payout.source != "slot", Payout.is_guest.is_(a["who"] == "guest"))
    if a.get("how") in ("auto", "self"):
        q = q.filter(Payout.is_auto.is_(a["how"] == "auto"))
    if a.get("q"):
        q = q.filter(search_person(a["q"], Payout.guest_phone))
    amount = int(q.with_entities(_sum(Payout.amount)).scalar())
    page = page_of(q.count())
    rows = [_payout_dict(p) for p in q.order_by(Payout.created_at.desc(), Payout.id.desc()).offset(page["offset"]).limit(page["limit"])]
    if a.get("csv"):
        return csv_file("tu-thien", ["Thời gian", "Người góp", "Số điện thoại", "Góp ở", "Nguồn", "Cách góp", "Số tiền"],
                        [[when_text(r["created_at"]), r["user"], phone_text(r), r["place"], "Lỗ từ thiện" if r["source"] == "slot" else "",
                          "Tự động (hết giờ)" if r["is_auto"] else "Tự chọn", r["amount"]] for r in rows])
    return jsonify({**page["meta"], "amount": amount, "items": rows})


def _old_slot_items():
    q = Transaction.query.filter(Transaction.source == "slot", Transaction.status == "accepted", Transaction.amount == 0)
    sid = _station_arg()
    lo, hi = date_range()
    if sid:
        q = q.filter(Transaction.station_id == sid)
    if lo:
        q = q.filter(Transaction.created_at >= lo)
    if hi:
        q = q.filter(Transaction.created_at < hi)
    page = page_of(q.count())
    codes = station_codes()
    rows = [{"id": None, "tx_id": t.id, "created_at": _iso(t.created_at, "seconds"), "user": "Khách vãng lai", "user_id": None, "is_guest": True,
             "phone": "", "phone_verified": False, "place": codes.get(t.station_id, f"Trạm {t.station_id}"), "source": "slot",
             "is_auto": False, "amount": 0, "old": True}
            for t in q.order_by(Transaction.created_at.desc()).offset(page["offset"]).limit(page["limit"])]
    if request.args.get("csv"):
        return csv_file("tu-thien-cu", ["Thời gian", "Người góp", "Góp ở", "Số tiền"],
                        [[when_text(r["created_at"]), r["user"], r["place"], 0] for r in rows])
    return jsonify({**page["meta"], "amount": 0, "items": rows})


@bp.get("/api/admin/payouts/<int:pid>")
@admin_required
def payout_detail(pid):
    """1 lượt nhận tiền: gồm những mẻ nào, bao nhiêu chai / lon, ảnh quét."""
    p = db.session.get(Payout, pid)
    if p is None:
        return jsonify({"error": "Không tìm thấy lượt này"}), 404
    txs = Transaction.query.filter_by(payout_id=p.id).order_by(Transaction.id).all()
    return jsonify({**_payout_dict(p), "bottles": sum(t.bottles for t in txs), "cans": sum(t.cans for t in txs),
                    "transactions": [_tx_dict(t) for t in txs]})


@bp.get("/api/admin/transactions/<int:tid>")
@admin_required
def transaction_detail(tid):
    t = db.session.get(Transaction, tid)
    return (jsonify(_tx_dict(t)), 200) if t else (jsonify({"error": "Không tìm thấy giao dịch"}), 404)


# ------------------------------------------------------------------ thẻ voucher
@bp.get("/api/admin/cards")
@admin_required
def cards():
    """Ai đang có / từng có thẻ voucher: còn bao nhiêu, đã nạp, đã mua."""
    card = BalanceLog.wallet == "card"
    per = (select(BalanceLog.user_id.label("uid"), func.sum(case((BalanceLog.kind == "card_topup", BalanceLog.amount), else_=0)).label("topup"),
                  func.sum(case((BalanceLog.kind == "purchase", BalanceLog.amount), else_=0)).label("spent"),
                  func.max(BalanceLog.created_at).label("last")).where(card).group_by(BalanceLog.user_id).subquery())
    q = db.session.query(User, per.c.topup, per.c.spent, per.c.last).outerjoin(per, per.c.uid == User.id).filter(
        or_(User.card_balance > 0, per.c.uid.is_not(None)))
    if request.args.get("q"):
        q = q.filter(search_person(request.args["q"]))
    page = page_of(q.count())
    rows = q.order_by(User.card_balance.desc(), User.id).offset(page["offset"]).limit(page["limit"]).all()
    return jsonify({**page["meta"], "held": int(db.session.query(_sum(User.card_balance)).scalar()),
                    "items": [{"user_id": u.id, "user": u.name, "phone": u.phone, "is_guest": False, "balance": int(u.card_balance or 0),
                               "topup": int(t or 0), "spent": -int(s or 0), "last": _iso(last, "seconds") if last else None}
                              for u, t, s, last in rows]})


# ------------------------------------------------------------------ nhật ký hoạt động (chỉ xem)
def _log_dict(r: ActivityLog, codes: dict, shops: dict) -> dict:
    who = {"admin": "Admin", "system": "Hệ thống"}.get(r.actor) or r.name or (
        shops.get(r.merchant_id, "Cửa hàng") if r.actor == "merchant" else "Khách vãng lai" if r.place == "atm" else "Chưa đăng nhập")
    code, place = codes.get(r.station_id), PLACES.get(r.place, r.place)
    place = code if code and r.place == "atm" else f"{place} · {code}" if code else place
    return {"id": r.id, "created_at": _iso(r.created_at, "seconds"), "actor": r.actor, "user": who,
            "user_id": r.user_id if r.actor != "admin" else None, "is_guest": r.actor == "guest" and r.place == "atm",
            "phone": (r.phone or "") if r.actor != "admin" else "", "phone_verified": r.phone_verified,
            "place": r.place, "place_vi": place, "ip": r.ip, "device": r.device,
            "action": r.action, "action_vi": log_service.ACTIONS.get(r.action, r.action), "detail": r.detail or "",
            "amount": int(r.amount) if r.amount is not None else None, "result": r.result, "result_vi": RESULTS.get(r.result, r.result),
            "session_key": r.session_key, "tx_id": r.transaction_id}


def _log_names():
    return station_codes(), {m.id: m.name for m in Merchant.query.all()}


@bp.get("/api/admin/logs")
@admin_required
def logs():
    a = request.args
    q = ActivityLog.query
    sid = _station_arg()
    lo, hi = date_range()
    if sid:
        q = q.filter(ActivityLog.station_id == sid)
    if lo:
        q = q.filter(ActivityLog.created_at >= lo)
    if hi:
        q = q.filter(ActivityLog.created_at < hi)
    if a.get("user_id"):
        q = q.filter(ActivityLog.user_id == a.get("user_id", type=int))
    for key, col in (("actor", ActivityLog.actor), ("place", ActivityLog.place), ("action", ActivityLog.action), ("result", ActivityLog.result)):
        if a.get(key):
            q = q.filter(col == a[key])
    if a.get("group") == "login":        # các lần đăng nhập trong hồ sơ người dùng
        q = q.filter(ActivityLog.action.in_(("login", "login_blocked", "atm_login", "register", "logout", "password_reset", "password_change")))
    if a.get("q"):
        text = a["q"].strip()
        digits = normalize_phone(text)
        conds = [ActivityLog.name.ilike(f"%{text}%"), ActivityLog.detail.ilike(f"%{text}%")]
        if len(digits) >= 2:
            conds.append(ActivityLog.phone.like(f"%{digits}%"))
        q = q.filter(or_(*conds))
    page = page_of(q.count())
    names = _log_names()
    rows = [_log_dict(r, *names) for r in q.order_by(ActivityLog.id.desc()).offset(page["offset"]).limit(page["limit"])]
    if a.get("csv"):
        return csv_file("nhat-ky", ["Thời gian", "Ai", "Số điện thoại", "Ở đâu", "IP", "Thiết bị", "Thao tác", "Chi tiết", "Số tiền", "Kết quả"],
                        [[when_text(r["created_at"]), r["user"], phone_text(r), r["place_vi"], r["ip"], r["device"], r["action_vi"], r["detail"],
                          "" if r["amount"] is None else r["amount"], r["result_vi"]] for r in rows])
    return jsonify({**page["meta"], "items": rows})


@bp.get("/api/admin/logs/actions")
@admin_required
def log_actions():
    return jsonify([{"key": k, "name": v} for k, v in log_service.ACTIONS.items()])


@bp.get("/api/admin/logs/<int:lid>/session")
@admin_required
def log_session(lid):
    """Cả phiên của 1 dòng nhật ký, từ đầu đến cuối, kèm ảnh quét.
    Ở trạm có mã phiên; trên web thì lấy các thao tác cùng người, cùng nơi trong 30 phút trước và sau."""
    r = db.session.get(ActivityLog, lid)
    if r is None:
        return jsonify({"error": "Không tìm thấy dòng nhật ký"}), 404
    if r.session_key:
        q, by = ActivityLog.query.filter_by(session_key=r.session_key), "session"
    else:
        near = timedelta(minutes=30)
        q, by = ActivityLog.query.filter(ActivityLog.created_at.between(r.created_at - near, r.created_at + near),
                                         ActivityLog.place == r.place, ActivityLog.actor == r.actor), "time"
        if r.actor != "admin":
            q = (q.filter(ActivityLog.user_id == r.user_id) if r.user_id else q.filter(ActivityLog.merchant_id == r.merchant_id) if r.merchant_id
                 else q.filter(ActivityLog.phone == r.phone) if r.phone else q.filter(ActivityLog.id == r.id))
    rows = q.order_by(ActivityLog.id).limit(300).all()
    txs = {t.id: t for t in Transaction.query.filter(Transaction.id.in_({x.transaction_id for x in rows if x.transaction_id}))}
    names = _log_names()
    return jsonify({"by": by, "items": [_log_dict(x, *names) | {"tx": _tx_dict(txs[x.transaction_id]) if x.transaction_id in txs else None}
                                        for x in rows]})
