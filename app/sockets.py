"""Socket.IO: nhận sự kiện cảm biến / thao tác UI, chuyển cho StationController của đúng trạm.

Kết nối:  io({query: {station: <id>}})  -> client vào room 'st:<id>' (nhận state / sự kiện của trạm đó).
Trang admin (đã đăng nhập) kết nối với query role=admin -> room 'admin' (nhận 'admin:update' của mọi trạm).

Client -> server:
  join            {role: 'sim' | 'screen'}       scene 3D vào room 'sim:<id>' để nhận lệnh cơ cấu
  sensor          {name, value}                  cảm biến cửa khoang nạp (đóng cửa = quét) / cửa sau / xe thùng
  slot_item       {}                             cảm biến cuối ống lỗ từ thiện: có vật rơi vào phễu
  public_bin      {side: 'left'|'right'}         có rác bỏ vào thùng rác mini 2 bên trạm
  funnel_clear    {}                             nhân viên đã gỡ vật kẹt trong phễu
  security        {name, value}                  cảm biến an ninh: impact{g} | tamper | camera_blocked{giây, 0 = hết che}
  ui              {action, ...}                  phone_lookup{phone} | phone_login{phone} | guest{phone}
                                                 | register{phone, name, code} | otp_send{phone?} | otp_verify{code}
                                                 | otp_close | logout | continue | activity | print_voucher
                                                 | payout{method: save|voucher|transfer|charity, amount?, bank?, account?}
  sim:ack         {id, data?}                    scene 3D báo đã chạy xong lệnh actuator
Server -> client:
  state, screen:message, result, session:countdown, actuator, payout, slot:result,
  scan:frame, scan:result, sorter:scan, belt:frame, security, admin:update, admin:security
"""
from flask import current_app, request, session
from flask_socketio import emit, join_room

from app.station.hal import SimulatedHardware

_client_station: dict[str, str] = {}     # socket sid -> id trạm (hoặc mã lượt Xem tự động)


def register_socket_handlers(socketio):
    from app import get_controller, tour

    def ctrl():
        sid = _client_station.get(request.sid, current_app.config["STATION_ID"])
        return get_controller(current_app._get_current_object(), sid)

    @socketio.on("connect")
    def on_connect(auth=None):
        if request.args.get("role") == "admin":
            if not session.get("admin"):
                return False                     # chưa đăng nhập admin: từ chối kết nối
            join_room("admin")
            return
        c = get_controller(current_app._get_current_object(), request.args.get("station"))
        if c is None:
            emit("station:missing", {"station": request.args.get("station")})
            return
        _client_station[request.sid] = c.key
        join_room(f"st:{c.key}")
        if t := tour.get(current_app._get_current_object(), c.key):
            t.clients.add(request.sid)
        emit("state", c.snapshot())  # chỉ gửi cho client vừa kết nối

    @socketio.on("disconnect")
    def on_disconnect(*_):
        key = _client_station.pop(request.sid, None)
        if t := tour.get(current_app._get_current_object(), key):
            t.clients.discard(request.sid)

    @socketio.on("join")
    def on_join(data):
        c = ctrl()
        if c is None:
            return {"ok": False, "error": "Trạm không tồn tại"}
        role = (data or {}).get("role")
        if role == "sim":
            join_room(f"sim:{c.key}")
        return {"ok": True, "state": c.snapshot()}

    @socketio.on("sensor")
    def on_sensor(data):
        try:
            ctrl().on_sensor(data["name"], bool(data["value"]))
        except (KeyError, TypeError):
            return {"ok": False, "error": "Cảm biến không hợp lệ"}
        return {"ok": True}

    @socketio.on("security")
    def on_security(data):
        try:
            return {"ok": True, "reported": ctrl().on_security(str(data["name"]), data.get("value"))}
        except (KeyError, TypeError, ValueError):
            return {"ok": False, "error": "Cảm biến an ninh không hợp lệ"}

    @socketio.on("slot_item")
    def on_slot_item(_data=None):
        return {"ok": ctrl().on_slot_item()}

    @socketio.on("funnel_clear")
    def on_funnel_clear(_data=None):
        return {"ok": ctrl().clear_jam()}

    @socketio.on("public_bin")
    def on_public_bin(data):
        return {"ok": ctrl().public_drop(str((data or {}).get("side")))}

    @socketio.on("ui")
    def on_ui(data):
        data = data or {}
        action = data.get("action")
        c = ctrl()
        if action == "phone_lookup":
            return c.lookup_phone(str(data.get("phone", "")))
        if action == "phone_login":
            return c.login_phone(str(data.get("phone", "")))
        if action == "register":
            return c.register(str(data.get("phone", "")), str(data.get("name", "")), str(data.get("code", "")))
        if action == "guest":
            return c.login_guest(str(data.get("phone", "")))
        if action == "otp_send":
            return c.otp_send(str(data["phone"]) if data.get("phone") else None)
        if action == "otp_verify":
            return c.otp_verify(str(data.get("code", "")))
        if action == "logout":
            c.logout("user")
        elif action == "continue":
            return {"ok": c.continue_session()}
        elif action == "print_voucher":
            return c.print_voucher()           # in phiếu voucher ra khe dưới màn hình
        elif action == "payout":
            base = current_app.config["PUBLIC_BASE_URL"] or request.host_url
            return c.payout(str(data.get("method")), data.get("bank"), data.get("account"), base_url=base,
                            amount=data.get("amount"))
        elif action == "otp_close":
            c.otp_close()
        elif action == "activity":
            c.touch()
        else:
            return {"ok": False, "error": f"action không hợp lệ: {action}"}
        return {"ok": True}

    @socketio.on("sim:ack")
    def on_ack(data):
        hal = ctrl().hal
        if isinstance(hal, SimulatedHardware):
            hal.ack(int(data["id"]), data.get("data"))
