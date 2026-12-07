import { ChangeEvent, FormEvent, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import PageHeader from "../components/PageHeader";
import { authApi, userApi } from "../services/api";

const POPULAR_BANKS = [
  { bin: "", name: "-- Chọn ngân hàng (nếu dùng VietQR động) --" },
  { bin: "970422", name: "MB Bank (Quân Đội)" },
  { bin: "970436", name: "Vietcombank (VCB)" },
  { bin: "970407", name: "Techcombank (TCB)" },
  { bin: "970418", name: "BIDV" },
  { bin: "970415", name: "VietinBank" },
  { bin: "970416", name: "ACB (Á Châu)" },
  { bin: "970432", name: "VPBank" },
  { bin: "970423", name: "TPBank" },
  { bin: "970405", name: "Agribank" },
  { bin: "970403", name: "Sacombank" },
  { bin: "970448", name: "OCB" },
  { bin: "970426", name: "MSB" },
  { bin: "970441", name: "VIB" },
  { bin: "970437", name: "HDBank" },
  { bin: "970443", name: "SHB" },
];

function compressImageToDataUrl(file: File, maxSize = 600): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Không thể đọc tệp ảnh"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Tệp không phải là ảnh hợp lệ"));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const mime = file.type === "image/png" ? "image/png" : "image/jpeg";
        const dataUrl = canvas.toDataURL(mime, 0.85);
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export default function ProfilePage() {
  const location = useLocation();
  const [profile, setProfile] = useState({
    name: "",
    email: "",
    studentId: "",
    faculty: "",
    cohort: "K68",
    campus: "HOA_LAC" as "HOA_LAC" | "NOI_THANH",
    dormBuilding: "",
    district: "",
    distanceKm: "",
    locationDetail: "",
    phone: "",
    zalo: "",
    sleepSchedule: "NIGHT_OWL" as "EARLY" | "NIGHT_OWL",
    cleanliness: 4,
    noiseLevel: "QUIET" as "QUIET" | "NORMAL",
    smoking: false,
    hasPet: false,
    bio: "",
    budget: 1500000
  });

  const [payment, setPayment] = useState({
    bankBin: "",
    bankAccount: "",
    bankAccountName: "",
    qrImageUrl: ""
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  const [paymentSaving, setPaymentSaving] = useState(false);
  const [paymentSaved, setPaymentSaved] = useState(false);
  const [paymentError, setPaymentError] = useState("");

  useEffect(() => {
    loadProfile();
  }, []);

  useEffect(() => {
    if (!loading && location.hash === "#payment-qr") {
      const el = document.getElementById("payment-qr");
      el?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [loading, location.hash]);

  async function loadProfile() {
    try {
      setLoading(true);
      const res = await userApi.getMe();
      if (res.success && res.data) {
        const u = res.data;
        const p = u.profile || {};
        const h = p.habits || {};
        const pay = u.payment || {};
        setProfile({
          name: u.fullName || "",
          email: u.email || "",
          studentId: u.studentId || "",
          faculty: p.faculty || "",
          cohort: p.cohort || "K68",
          campus: (p.campus === "NOI_THANH" ? "NOI_THANH" : "HOA_LAC"),
          dormBuilding: p.dormBuilding || "",
          district: p.district || "",
          distanceKm: p.distanceKm !== null && p.distanceKm !== undefined ? String(p.distanceKm) : "",
          locationDetail: p.locationDetail || "",
          phone: p.phone || "",
          zalo: p.zalo || "",
          sleepSchedule: (h.sleepSchedule === "EARLY" ? "EARLY" : "NIGHT_OWL"),
          cleanliness: h.cleanliness || 4,
          noiseLevel: (h.noiseLevel === "NORMAL" ? "NORMAL" : "QUIET"),
          smoking: !!h.smoking,
          hasPet: !!h.hasPet,
          bio: p.bio || "",
          budget: p.budget || 1500000
        });
        setPayment({
          bankBin: pay.bankBin || "",
          bankAccount: pay.bankAccount || "",
          bankAccountName: pay.bankAccountName || "",
          qrImageUrl: pay.qrImageUrl || ""
        });
      } else {
        // Fallback to local user
        const local = authApi.getUser();
        if (local) {
          setProfile((curr) => ({
            ...curr,
            name: local.fullName,
            email: local.email,
            studentId: local.studentId
          }));
        }
      }
    } catch (err: any) {
      setError(err.message || "Không thể tải hồ sơ");
    } finally {
      setLoading(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();

    if (!profile.faculty.trim()) {
      setError("Vui lòng nhập Khoa / Trường của bạn.");
      return;
    }

    try {
      setSaving(true);
      setError("");

      const payload = {
        faculty: profile.faculty.trim(),
        cohort: profile.cohort,
        campus: profile.campus,
        dormBuilding: profile.campus === "HOA_LAC" ? profile.dormBuilding.trim() || null : null,
        district: profile.campus === "NOI_THANH" ? profile.district.trim() || null : null,
        distanceKm: profile.campus === "NOI_THANH" && profile.distanceKm.trim() !== "" ? Number(profile.distanceKm) : null,
        locationDetail: profile.locationDetail.trim() || null,
        phone: profile.phone.trim() || null,
        zalo: profile.zalo.trim() || null,
        budget: profile.budget,
        bio: profile.bio,
        habits: {
          sleepSchedule: profile.sleepSchedule,
          cleanliness: profile.cleanliness,
          noiseLevel: profile.noiseLevel,
          smoking: profile.smoking,
          hasPet: profile.hasPet
        }
      };

      const res = await userApi.updateProfile(payload);
      if (!res.success) {
        setError(res.message || "Không thể lưu hồ sơ");
        return;
      }

      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err: any) {
      setError(err.message || "Lỗi lưu hồ sơ vào Database");
    } finally {
      setSaving(false);
    }
  }

  async function handleQrFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setPaymentError("Chỉ hỗ trợ ảnh định dạng PNG, JPG hoặc WebP.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setPaymentError("Ảnh gốc vượt quá 5MB. Vui lòng chọn ảnh nhỏ hơn.");
      return;
    }
    try {
      setPaymentError("");
      const compressed = await compressImageToDataUrl(file);
      setPayment((curr) => ({ ...curr, qrImageUrl: compressed }));
    } catch (err: any) {
      setPaymentError(err.message || "Không thể xử lý ảnh QR.");
    }
  }

  async function submitPayment(e: FormEvent) {
    e.preventDefault();
    setPaymentError("");
    setPaymentSaved(false);

    if ((payment.bankBin && !payment.bankAccount.trim()) || (!payment.bankBin && payment.bankAccount.trim())) {
      setPaymentError("Vui lòng nhập đầy đủ cả Ngân hàng và Số tài khoản (hoặc bỏ trống cả hai).");
      return;
    }

    try {
      setPaymentSaving(true);
      const res = await userApi.updatePaymentQr({
        bankBin: payment.bankBin || null,
        bankAccount: payment.bankAccount.trim() || null,
        bankAccountName: payment.bankAccountName.trim() || null,
        qrImageUrl: payment.qrImageUrl || null,
      });
      if (!res.success) {
        setPaymentError(res.message || "Không thể lưu thông tin thanh toán.");
        return;
      }
      setPaymentSaved(true);
      setTimeout(() => setPaymentSaved(false), 4000);
    } catch (err: any) {
      setPaymentError(err.message || "Lỗi lưu thông tin thanh toán.");
    } finally {
      setPaymentSaving(false);
    }
  }

  const previewVietQrUrl =
    payment.bankBin && payment.bankAccount.trim()
      ? `https://img.vietqr.io/image/${payment.bankBin}-${encodeURIComponent(payment.bankAccount.trim())}-compact2.png?accountName=${encodeURIComponent(payment.bankAccountName.trim() || profile.name)}`
      : "";

  if (loading) {
    return (
      <div className="card" style={{ padding: "40px", textAlign: "center" }}>
        Đang nạp hồ sơ từ PostgreSQL Docker...
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title="Hồ sơ cá nhân"
        description="Thông tin được lưu trữ trong Database Docker và dùng để matching bạn cùng phòng."
      />

      <form className="card profile-form" onSubmit={submit}>
        {saved && (
          <div className="alert success">
            ✅ Đã lưu cập nhật vào Database PostgreSQL Docker thành công!
          </div>
        )}

        {error && (
          <div className="alert error">
            ❌ {error}
          </div>
        )}

        <div className="profile-head">
          <div className="avatar large">
            {profile.name ? profile.name.charAt(0).toUpperCase() : "U"}
          </div>

          <div>
            <h3>{profile.name || "Sinh viên VNU"}</h3>
            <p>{profile.email} · MSSV: {profile.studentId}</p>
          </div>
        </div>

        <div className="form-grid">
          <label>
            Họ và tên (Từ tài khoản)
            <input
              value={profile.name}
              disabled
              title="Họ và tên gắn liền với tài khoản đăng ký"
            />
          </label>

          <label>
            Khoa / Trường
            <input
              value={profile.faculty}
              onChange={(e) =>
                setProfile({
                  ...profile,
                  faculty: e.target.value
                })
              }
              placeholder="VD: Công nghệ Thông tin"
              required
            />
          </label>

          <label>
            Khóa học
            <select
              value={profile.cohort}
              onChange={(e) =>
                setProfile({
                  ...profile,
                  cohort: e.target.value
                })
              }
            >
              {["K65", "K66", "K67", "K68", "K69", "K70"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>

          <label>
            Cơ sở học tập
            <select
              value={profile.campus}
              onChange={(e) =>
                setProfile({
                  ...profile,
                  campus: e.target.value as "HOA_LAC" | "NOI_THANH"
                })
              }
            >
              <option value="HOA_LAC">Hòa Lạc</option>
              <option value="NOI_THANH">Nội thành Hà Nội</option>
            </select>
          </label>

          {profile.campus === "HOA_LAC" ? (
            <label>
              Tòa KTX (Hòa Lạc)
              <input
                list="profile-dorms"
                value={profile.dormBuilding}
                onChange={(e) => setProfile({ ...profile, dormBuilding: e.target.value })}
                placeholder="VD: A1, A2, Dom A..."
              />
              <datalist id="profile-dorms">
                {["A1", "A2", "A3", "Dom A", "Dom B"].map((x) => (
                  <option key={x} value={x} />
                ))}
              </datalist>
            </label>
          ) : (
            <>
              <label>
                Quận / khu vực (Nội thành)
                <input
                  list="profile-districts"
                  value={profile.district}
                  onChange={(e) => setProfile({ ...profile, district: e.target.value })}
                  placeholder="VD: Cầu Giấy, Thanh Xuân..."
                />
                <datalist id="profile-districts">
                  {["Cầu Giấy", "Thanh Xuân", "Nam Từ Liêm", "Đống Đa", "Hai Bà Trưng"].map((x) => (
                    <option key={x} value={x} />
                  ))}
                </datalist>
              </label>

              <label>
                Khoảng cách tới trường (km)
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  value={profile.distanceKm}
                  onChange={(e) => setProfile({ ...profile, distanceKm: e.target.value })}
                  placeholder="VD: 1.5 (dùng để lọc bán kính)"
                />
              </label>
            </>
          )}

          <label>
            Mô tả khu vực / địa điểm
            <input
              value={profile.locationDetail}
              onChange={(e) => setProfile({ ...profile, locationDetail: e.target.value })}
              placeholder={profile.campus === "HOA_LAC" ? "VD: Tòa A2 KTX Hòa Lạc" : "VD: Gần Xuân Thủy - Cầu Giấy"}
            />
          </label>

          <label>
            Số điện thoại (Ẩn đến khi ghép thành công)
            <input
              value={profile.phone}
              onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
              placeholder="VD: 0912345678"
            />
          </label>

          <label>
            Zalo (Ẩn đến khi ghép thành công)
            <input
              value={profile.zalo}
              onChange={(e) => setProfile({ ...profile, zalo: e.target.value })}
              placeholder="VD: 0912345678"
            />
          </label>

          <label>
            Ngân sách thuê phòng (VNĐ/tháng)
            <input
              type="number"
              step="100000"
              value={profile.budget}
              onChange={(e) =>
                setProfile({
                  ...profile,
                  budget: Number(e.target.value)
                })
              }
            />
          </label>

          <label>
            Lịch ngủ
            <select
              value={profile.sleepSchedule}
              onChange={(e) =>
                setProfile({
                  ...profile,
                  sleepSchedule: e.target.value as "EARLY" | "NIGHT_OWL"
                })
              }
            >
              <option value="EARLY">Ngủ sớm (trước 23:00)</option>
              <option value="NIGHT_OWL">Cú đêm (sau 00:00)</option>
            </select>
          </label>

          <label>
            Mức độ sạch sẽ: <b>{profile.cleanliness}/5</b>
            <input
              type="range"
              min="1"
              max="5"
              value={profile.cleanliness}
              onChange={(e) =>
                setProfile({
                  ...profile,
                  cleanliness: Number(e.target.value)
                })
              }
            />
          </label>

          <label>
            Môi trường âm thanh
            <select
              value={profile.noiseLevel}
              onChange={(e) =>
                setProfile({
                  ...profile,
                  noiseLevel: e.target.value as "QUIET" | "NORMAL"
                })
              }
            >
              <option value="QUIET">Yên tĩnh tuyệt đối</option>
              <option value="NORMAL">Bình thường</option>
            </select>
          </label>
        </div>

        <div className="checkbox-grid">
          <label className="check">
            <input
              type="checkbox"
              checked={profile.smoking}
              onChange={(e) =>
                setProfile({
                  ...profile,
                  smoking: e.target.checked
                })
              }
            />
            Có hút thuốc
          </label>

          <label className="check">
            <input
              type="checkbox"
              checked={profile.hasPet}
              onChange={(e) =>
                setProfile({
                  ...profile,
                  hasPet: e.target.checked
                })
              }
            />
            Có nuôi thú cưng
          </label>
        </div>

        <label style={{ marginTop: "12px" }}>
          Giới thiệu bản thân & mong muốn ở ghép
          <textarea
            rows={3}
            value={profile.bio}
            onChange={(e) =>
              setProfile({
                ...profile,
                bio: e.target.value
              })
            }
            placeholder="Chia sẻ thêm về bản thân, sở thích hoặc thói quen để tìm bạn dễ hơn..."
            style={{ width: "100%", marginTop: "6px", padding: "8px", borderRadius: "8px", border: "1px solid #ccc" }}
          />
        </label>

        <button className="btn btn-primary" type="submit" disabled={saving} style={{ marginTop: "16px" }}>
          {saving ? "Đang lưu vào DB..." : "Lưu vào Database"}
        </button>
      </form>

      <form
        id="payment-qr"
        className="card profile-form"
        onSubmit={submitPayment}
        style={{ marginTop: "20px" }}
      >
        <h3 style={{ marginTop: 0 }}>Thông tin thanh toán & Mã QR nhận tiền</h3>
        <p className="muted" style={{ marginTop: "4px", marginBottom: "16px" }}>
          Khi bạn ứng tiền phòng, bạn cùng phòng sẽ quét mã QR của bạn ở mục <strong>Chi phí</strong> để chuyển khoản. Bạn có thể cấu hình <strong>VietQR động</strong> (tự điền đúng số tiền nợ) và/hoặc tải lên <strong>ảnh QR cá nhân</strong> (ngân hàng / MoMo).
        </p>

        {paymentSaved && (
          <div className="alert success">
            ✅ Đã lưu thông tin thanh toán & mã QR thành công! Mục Chi phí của phòng đã được làm mới ngay lập tức.
          </div>
        )}

        {paymentError && (
          <div className="alert error">
            ❌ {paymentError}
          </div>
        )}

        <div className="form-grid">
          <label>
            Ngân hàng (VietQR động)
            <select
              value={payment.bankBin}
              onChange={(e) => setPayment({ ...payment, bankBin: e.target.value })}
            >
              {POPULAR_BANKS.map((b) => (
                <option key={b.bin || "none"} value={b.bin}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>

          <label>
            Số tài khoản ngân hàng
            <input
              value={payment.bankAccount}
              onChange={(e) => setPayment({ ...payment, bankAccount: e.target.value })}
              placeholder="VD: 0391234567 hoặc 190368..."
            />
          </label>

          <label>
            Tên chủ tài khoản
            <input
              value={payment.bankAccountName}
              onChange={(e) => setPayment({ ...payment, bankAccountName: e.target.value })}
              placeholder={profile.name ? profile.name.toUpperCase() : "NGUYEN VAN A"}
            />
          </label>

          <label>
            Tải lên ảnh QR cá nhân (PNG / JPG / WebP)
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleQrFileChange}
            />
          </label>
        </div>

        {(previewVietQrUrl || payment.qrImageUrl) && (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: "16px",
              marginTop: "16px",
            }}
          >
            {previewVietQrUrl && (
              <div
                style={{
                  border: "1px solid #e2e8f0",
                  borderRadius: "10px",
                  padding: "12px",
                  textAlign: "center",
                }}
              >
                <strong>Xem trước VietQR động</strong>
                <p className="muted" style={{ fontSize: "12px", margin: "4px 0 8px" }}>
                  Khi thanh toán thật sẽ tự điền đúng số tiền nợ
                </p>
                <img
                  src={previewVietQrUrl}
                  alt="Xem trước mã VietQR"
                  referrerPolicy="no-referrer"
                  style={{ maxWidth: "200px", width: "100%", borderRadius: "8px" }}
                />
              </div>
            )}

            {payment.qrImageUrl && (
              <div
                style={{
                  border: "1px solid #e2e8f0",
                  borderRadius: "10px",
                  padding: "12px",
                  textAlign: "center",
                }}
              >
                <strong>Ảnh QR cá nhân đã tải lên</strong>
                <p className="muted" style={{ fontSize: "12px", margin: "4px 0 8px" }}>
                  Ảnh QR tĩnh hiển thị khi đối soát
                </p>
                <img
                  src={payment.qrImageUrl}
                  alt="Ảnh QR cá nhân"
                  style={{ maxWidth: "200px", maxHeight: "240px", objectFit: "contain", borderRadius: "8px" }}
                />
                <div style={{ marginTop: "8px" }}>
                  <button
                    type="button"
                    className="btn btn-outline"
                    style={{ fontSize: "12px", padding: "4px 10px" }}
                    onClick={() => setPayment({ ...payment, qrImageUrl: "" })}
                  >
                    Xóa ảnh QR này
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <button className="btn btn-primary" type="submit" disabled={paymentSaving} style={{ marginTop: "16px" }}>
          {paymentSaving ? "Đang lưu mã QR..." : "Lưu thông tin thanh toán & mã QR"}
        </button>
      </form>
    </>
  );
}