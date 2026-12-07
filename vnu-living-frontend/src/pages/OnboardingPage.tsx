import { FormEvent, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { userApi } from "../services/api";

export default function OnboardingPage() {
  const navigate = useNavigate();
  const [profile, setProfile] = useState({
    faculty: "",
    cohort: "K68",
    campus: "HOA_LAC" as "HOA_LAC" | "NOI_THANH",
    dormBuilding: "",
    district: "",
    distanceKm: "",
    locationDetail: "",
    sleepSchedule: "NIGHT_OWL" as "EARLY" | "NIGHT_OWL",
    cleanliness: 4,
    noiseLevel: "QUIET" as "QUIET" | "NORMAL",
    smoking: false,
    hasPet: false,
    bio: "",
    budget: 1500000
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadCurrentProfile() {
      try {
        setLoading(true);
        const res = await userApi.getMe();
        if (!active) return;
        if (res.success && res.data?.profile) {
          const p = res.data.profile;
          const h = p.habits || {};
          setProfile({
            faculty: p.faculty || "",
            cohort: p.cohort || "K68",
            campus: p.campus === "NOI_THANH" ? "NOI_THANH" : "HOA_LAC",
            dormBuilding: p.dormBuilding || "",
            district: p.district || "",
            distanceKm: p.distanceKm !== null && p.distanceKm !== undefined ? String(p.distanceKm) : "",
            locationDetail: p.locationDetail || "",
            sleepSchedule: h.sleepSchedule === "EARLY" ? "EARLY" : "NIGHT_OWL",
            cleanliness: h.cleanliness || 4,
            noiseLevel: h.noiseLevel === "NORMAL" ? "NORMAL" : "QUIET",
            smoking: !!h.smoking,
            hasPet: !!h.hasPet,
            bio: p.bio || "",
            budget: p.budget || 1500000
          });
        }
      } catch (err: any) {
        if (active) setError(err.message || "Không thể tải hồ sơ hiện tại từ Database");
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadCurrentProfile();
    return () => { active = false; };
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();

    if (!profile.faculty.trim()) {
      setError("Vui lòng nhập khoa/trường.");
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

      navigate("/profile");
    } catch (err: any) {
      setError(err.message || "Lỗi lưu hồ sơ vào Database");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="center-page">
        <div className="card" style={{ padding: "40px", textAlign: "center" }}>
          Đang nạp hồ sơ ở ghép từ PostgreSQL Docker...
        </div>
      </div>
    );
  }

  return (
    <div className="center-page">
      <form className="form-card wide" onSubmit={submit}>
        <div className="step-label">
          BƯỚC 1 / 1 · PROFILE VECTOR
        </div>

        <h2>Thiết lập hồ sơ ở ghép</h2>

        <p className="muted">
          Thông tin đồng bộ trực tiếp với PostgreSQL Docker, trang Thông tin cá nhân và thuật toán Tìm bạn cùng phòng.
        </p>

        {error && (
          <div className="alert error">
            {error}
          </div>
        )}

        <div className="form-grid">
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
            Khóa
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
                list="onboarding-dorms"
                value={profile.dormBuilding}
                onChange={(e) => setProfile({ ...profile, dormBuilding: e.target.value })}
                placeholder="VD: A1, A2, Dom A..."
              />
              <datalist id="onboarding-dorms">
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
                  list="onboarding-districts"
                  value={profile.district}
                  onChange={(e) => setProfile({ ...profile, district: e.target.value })}
                  placeholder="VD: Cầu Giấy, Thanh Xuân..."
                />
                <datalist id="onboarding-districts">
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
            Ngân sách (VNĐ/tháng)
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
            Thói quen ngủ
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
            Độ sạch sẽ: <b>{profile.cleanliness}/5</b>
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
            Mức độ ồn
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
            Hút thuốc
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
            Có thú cưng
          </label>
        </div>

        <label style={{ marginTop: "12px" }}>
          Giới thiệu bản thân & mong muốn ở ghép
          <textarea
            rows={3}
            value={profile.bio}
            onChange={(e) => setProfile({ ...profile, bio: e.target.value })}
            placeholder="Chia sẻ thêm về thói quen, khu vực mong muốn..."
            style={{ width: "100%", marginTop: "6px", padding: "8px", borderRadius: "8px", border: "1px solid #ccc" }}
          />
        </label>

        <button className="btn btn-primary" type="submit" disabled={saving} style={{ marginTop: "16px" }}>
          {saving ? "Đang lưu vào DB..." : "Hoàn thành & Lưu hồ sơ"}
        </button>
      </form>
    </div>
  );
}
