import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { isMock } from "../phase2/mode";
import { notificationApi, type NotificationItem } from "../services/api";

export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const navigate = useNavigate();
  const location = useLocation();

  async function fetchNotifications() {
    if (isMock) return;
    try {
      const res = await notificationApi.list(20);
      if (res.success && res.data) {
        setUnreadCount(res.data.unreadCount || 0);
        setItems(Array.isArray(res.data.items) ? res.data.items : []);
      }
    } catch {
      // Bỏ qua lỗi mạng tạm thời để không làm gián đoạn thao tác chính
    }
  }

  useEffect(() => {
    void fetchNotifications();
    const timer = window.setInterval(() => {
      void fetchNotifications();
    }, 20000);
    const onFocus = () => {
      void fetchNotifications();
    };
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [location.pathname]);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener("mousedown", handleOutsideClick);
    }
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [open]);

  async function handleToggle() {
    const next = !open;
    setOpen(next);
    if (next) {
      setLoading(true);
      await fetchNotifications();
      setLoading(false);
    }
  }

  async function handleClickItem(item: NotificationItem) {
    if (!item.isRead) {
      try {
        await notificationApi.markRead(item.id);
        setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, isRead: true } : x)));
        setUnreadCount((c) => Math.max(0, c - 1));
      } catch {
        // ignore
      }
    }
    setOpen(false);
    if (item.link) {
      navigate(item.link);
    }
  }

  async function handleMarkAllRead() {
    try {
      await notificationApi.markAllRead();
      setItems((prev) => prev.map((x) => ({ ...x, isRead: true })));
      setUnreadCount(0);
    } catch {
      // ignore
    }
  }

  return (
    <div ref={wrapRef} style={{ position: "relative", display: "flex", justifyContent: "flex-end", marginBottom: "12px" }}>
      <button
        type="button"
        className="btn btn-outline"
        onClick={handleToggle}
        aria-label="Thông báo"
        style={{ position: "relative", display: "inline-flex", alignItems: "center", gap: "6px" }}
      >
        <span>🔔 Thông báo</span>
        {unreadCount > 0 && (
          <span
            style={{
              background: "#dc2626",
              color: "#ffffff",
              borderRadius: "999px",
              padding: "1px 7px",
              fontSize: "11px",
              fontWeight: 700,
              lineHeight: "16px",
            }}
          >
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          className="card"
          role="region"
          aria-label="Danh sách thông báo"
          style={{
            position: "absolute",
            top: "calc(100% + 8px)",
            right: 0,
            width: "360px",
            maxWidth: "90vw",
            maxHeight: "420px",
            overflowY: "auto",
            zIndex: 50,
            padding: "14px",
            boxShadow: "0 12px 30px rgba(0,0,0,0.14)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
            <strong style={{ fontSize: "14px" }}>Thông báo ({unreadCount} chưa đọc)</strong>
            {unreadCount > 0 && (
              <button
                type="button"
                className="btn btn-outline"
                style={{ padding: "4px 8px", fontSize: "11px" }}
                onClick={handleMarkAllRead}
              >
                Đọc tất cả
              </button>
            )}
          </div>

          {loading ? (
            <p className="muted" style={{ fontSize: "13px" }}>Đang tải thông báo...</p>
          ) : items.length === 0 ? (
            <p className="muted" style={{ fontSize: "13px" }}>Chưa có thông báo mới.</p>
          ) : (
            <div style={{ display: "grid", gap: "8px" }}>
              {items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void handleClickItem(item)}
                  style={{
                    textAlign: "left",
                    width: "100%",
                    border: "1px solid #e2e8f0",
                    borderRadius: "8px",
                    padding: "10px",
                    cursor: "pointer",
                    background: item.isRead ? "#ffffff" : "#eff6ff",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", gap: "8px", marginBottom: "4px" }}>
                    <strong style={{ fontSize: "13px", color: "#0f172a" }}>{item.title}</strong>
                    {!item.isRead && (
                      <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#2563eb", flexShrink: 0, marginTop: "4px" }} />
                    )}
                  </div>
                  <p style={{ margin: 0, fontSize: "12px", color: "#334155", lineHeight: 1.4 }}>{item.message}</p>
                  <span style={{ display: "block", marginTop: "4px", fontSize: "11px", color: "#64748b" }}>
                    {new Date(item.createdAt).toLocaleString("vi-VN")}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
