# VNU Living & Expense Hub

**Hệ thống Hỗ trợ Đời sống & Quản lý Chi phí Phòng trọ Sinh viên ĐHQGHN**  
Bài tập lớn môn **Kiến trúc Phần mềm** — Giảng viên: **Võ Đình Hiếu** (UET - VNU)

---

## 1. Thông tin nhóm (Nhóm 13)

| Họ và tên | MSSV | Vai trò & Phạm vi triển khai |
| :--- | :--- | :--- |
| **Lê Quyết Chiến** | `22028083` | Back-End 1: Auth, Profile, Matching Algorithm, Mutual Privacy Gate, Rate Limiting Middleware (Pipes & Filters), tích hợp & hạ tầng Docker |
| **Phương Danh Duy** | `22025540` | Back-End 2: Expense Engine, Strategy Pattern (`Equal`/`Custom`/`Metered`), Min-Cash-Flow & VietQR động, Redis Cache-Aside, Optimistic Locking |
| **Nguyễn Thanh Hưng** | `22025534` | Front-End & QA/Benchmark: UI Phase 1–2 (React + TypeScript), hợp đồng dữ liệu FE-BE, kịch bản kiểm thử kiến trúc tự động & Benchmark Kaggle CPU |

---

## 2. Giới thiệu & Tính năng cốt lõi

Hệ thống giải quyết hai bài toán xuyên suốt đời sống sinh viên ĐHQGHN (tại cả cơ sở **Hòa Lạc** và **Nội thành Hà Nội**):

1. **Ghép bạn cùng phòng thông minh (Roommate Matching Domain):**
   - Hồ sơ thói quen sinh hoạt đa chiều (cơ sở, tòa KTX/quận, giờ giấc, độ sạch sẽ, độ nhạy tiếng ồn, ngân sách, hút thuốc, thú cưng).
   - Chấm điểm tương thích `0–100%` theo mô hình có trọng số và tự động xếp hạng ứng viên giảm dần; hỗ trợ lọc theo cơ sở, tòa KTX, quận và bán kính (`radiusKm`).
   - **Mutual Privacy Gate:** Che số điện thoại (`0912***671`) và ẩn Zalo (`isUnlocked: false`) cho đến khi hai bên chấp nhận kết nối (`ACCEPTED`).
   - Vòng đời lời mời đầy đủ (`NONE` → `PENDING` → `ACCEPTED` / `REJECTED`), chặn trùng lời mời 2 chiều khi đang chờ hoặc đã kết nối, và cho phép gửi lại lời mời sau khi bị từ chối.

2. **Quản lý phòng & Chia chi phí thông minh (Room & Expense Engine):**
   - Quản lý tạo phòng, mời/duyệt thành viên, chỉnh sửa, rời phòng, xóa phòng.
   - Ghi nhận, chỉnh sửa (có kiểm soát xung đột đồng thời) và xóa hóa đơn theo 3 chiến lược phân chia:
     - `EQUAL`: Chia đều tất cả thành viên, xử lý làm tròn không lệch `1đ`.
     - `CUSTOM`: Chia tùy chỉnh theo danh sách thành viên tham gia (`participantIds`) hoặc số tiền cụ thể (`splits`).
     - `METERED`: Tính tiền điện/nước theo chỉ số đồng hồ (`meterDetails` hoặc từng thành viên `meters`), có xác thực tổng tiền phía server.
   - **Min-Cash-Flow & VietQR động:** Rút gọn đồ thị công nợ chéo xuống tối đa `(N - 1)` giao dịch chuyển khoản và tự động sinh URL mã VietQR chuẩn Napas 247 (`img.vietqr.io`) kèm giao diện Ví cá nhân trên Front-End.

---

## 3. Kiến trúc hệ thống (System & Software Architecture)

### Sơ đồ kiến trúc triển khai & phân tầng (Phase 2)

![Kiến trúc hệ thống VNU Living & Expense Hub - Phase 2](./docs/architecture.svg)

### Các mẫu thiết kế & ánh xạ Thuộc tính chất lượng (Quality Attributes)

| Mẫu kiến trúc / Cơ chế | Vị trí cài đặt | Thuộc tính chất lượng & Mục tiêu |
| :--- | :--- | :--- |
| **3-Tier Clean Architecture** | `controllers/` → `services/` → `repositories/` | **Modifiability & Testability:** Tách biệt hoàn toàn HTTP, Business Logic thuần và SQL. Tầng Service không import Express hay `pg`. |
| **Repository Pattern** | `backend/src/repositories/*.js` | **Maintainability & Testability:** Đóng gói truy vấn SQL, quản lý Transaction (`BEGIN / COMMIT / ROLLBACK`), gom truy vấn tránh N+1 (`findAllRelationshipsForUser`). |
| **Strategy + Factory Pattern** | `backend/src/strategies/splitStrategy.js` | **Modifiability (Open/Closed):** Interface `ISplitStrategy` & `SplitStrategyFactory` tách riêng `EqualSplitStrategy`, `CustomSplitStrategy`, `MeteredSplitStrategy`. |
| **Cache-Aside Pattern (Redis)** | `backend/src/config/redis.js`, `expenseService.js` | **Performance & Scalability:** Cache bảng công nợ `room:{roomId}:balances` (`TTL = 300s`), tự động invalidate khi tạo/sửa/xóa hóa đơn, fallback an toàn về PostgreSQL khi Redis tắt. |
| **Optimistic Locking** | `expenses.version`, `expenseRepository.js` | **Data Integrity:** Kiểm tra cột `version` trong câu lệnh `UPDATE ... WHERE version = $7`, trả HTTP `409 OPTIMISTIC_LOCK_CONFLICT` khi có ghi đè đồng thời. |
| **Pipes & Filters (Middleware Pipeline)** | `backend/src/middlewares/rateLimiter.js`, `authMiddleware.js` | **Security & Availability:** Distributed Rate Limiter dùng Redis (`INCR` + `EXPIRE`, fallback an toàn về RAM) chặn brute-force đăng nhập (`10 req/phút`) và chống spam ghép phòng (`40 req/phút`) với HTTP `429` & chuẩn header `RateLimit-*`, kết hợp JWT Auth. |
| **Observability Metrics** | `backend/src/utils/metrics.js`, `GET /api/metrics` | **Monitorability & Operability:** Theo dõi tổng request, độ trễ trung bình, tỷ lệ Redis Cache Hit/Miss, số lần chặn `429` / `409`, trạng thái Redis và RAM tiến trình. |
| **Observer Pattern (Event Bus)** | `backend/src/utils/eventBus.js`, `notificationService.js` | **Loose Coupling & Modifiability:** Tách rời các Service nghiệp vụ khỏi luồng ghi thông báo (`notifications`) khi có lời mời, thay đổi thành viên phòng hoặc hóa đơn mới. |
| **Mutual Privacy Gate** | `backend/src/services/roommateService.js` | **Security & Privacy:** Ẩn thông tin liên hệ nhạy cảm ở tầng nghiệp vụ cho tới khi trạng thái kết nối là `ACCEPTED`. |

---

## 4. Công nghệ & Hạ tầng triển khai

Hệ thống được đóng gói qua Docker Compose gồm **4 container** độc lập kèm `healthcheck`:

- **Frontend (`vnu_living_frontend` — Port `80`):** React 19, TypeScript, Vite 7 (build trên Node 22 Alpine), phục vụ qua Nginx và Reverse Proxy `/api/*` sang Backend.
- **Backend (`vnu_living_backend` — Port `5000` → container `3000`):** Node.js, Express, `pg`, `redis`, `jsonwebtoken`, `bcryptjs`, Swagger UI (`swagger-ui-express`).
- **Database (`vnu_living_postgres` — Port `5433` → container `5432`):** PostgreSQL 15 Alpine, tự động khởi tạo schema và migration Phase 2 (`init.sql`).
- **Cache (`vnu_living_redis` — Port `6379`):** Redis 7 Alpine.

---

## 5. Cấu trúc thư mục

```text
phongtroproject/
├── backend/
│   ├── src/
│   │   ├── config/                # PostgreSQL Pool (retry), JWT, Redis Client (graceful fallback)
│   │   ├── controllers/           # [Layer 1] Auth, User, Roommate, Room, Expense Controllers
│   │   ├── services/              # [Layer 2] Pure Business Logic & matchingAlgorithm.js
│   │   ├── strategies/            # Strategy Pattern (ISplitStrategy: Equal, Custom, Metered)
│   │   ├── repositories/          # [Layer 3] PostgreSQL Data Access Layer (Repository Pattern)
│   │   ├── middlewares/           # JWT Auth (authenticate/optional), Rate Limiter, Error Handler
│   │   ├── routes/                # RESTful Routes (/auth, /users, /roommates, /matching, /rooms)
│   │   ├── utils/                 # Min-Cash-Flow & VietQR (debtSimplifier.js), AppError
│   │   ├── database/              # Schema migration (init.sql) & Seed Data (seed.js)
│   │   └── docs/                  # Đặc tả OpenAPI 3.0 (swagger.json)
│   ├── Dockerfile
│   └── .dockerignore
├── vnu-living-frontend/
│   ├── src/
│   │   ├── pages/                 # Baseline pages (Auth, Onboarding, Profile, Room, Dashboard)
│   │   ├── phase2/                # Phase 2 UI (MatchingPage, ExpensesPage, VietQR, Mock/Real API)
│   │   └── services/              # HTTP API client
│   ├── scripts/test-phase2.mjs    # Automated Phase 2 Frontend & Contract tests
│   ├── Dockerfile                 # Multi-stage build (Node 22 -> Nginx, VITE_PHASE2_MODE=real)
│   ├── nginx.conf
│   └── .dockerignore
├── load_tests/
│   ├── load_test.py               # Phase 1 baseline load tester
│   └── phase2/                    # Phase 2 architecture tests, Kaggle notebook, CSV/JSON & charts
├── docs/
│   ├── architecture.svg           # Sơ đồ kiến trúc hệ thống Phase 2
│   ├── PHASE2_PLAN.md             # Kế hoạch nâng cấp & phân công Phase 2
│   ├── PHASE2_TEST_REPORT.md      # Báo cáo kiểm thử kiến trúc & benchmark Kaggle CPU Phase 2
│   └── db-schema-phase1.sql       # Schema SQL khởi tạo ban đầu cho PostgreSQL container
├── docker-compose.yml             # Triển khai 4 container (Postgres, Redis, Backend, Frontend)
├── API_CONTRACT.md                # Đặc tả chi tiết hợp đồng REST API
└── README.md
```

---

## 6. Hướng dẫn khởi chạy hệ thống

### Cách 1: Chạy Full-Stack bằng Docker Compose (Khuyên dùng)

Yêu cầu đã bật **Docker Desktop**.

1. **Build và khởi động cả 4 container (`postgres_db`, `redis`, `backend`, `frontend`):**
   ```bash
   docker compose up --build -d
   ```
2. **Nạp dữ liệu mẫu (Seed Data — tài khoản, hồ sơ, thông tin ngân hàng VietQR, phòng mẫu):**
   ```bash
   docker exec -it vnu_living_backend npm run seed
   ```
3. **Truy cập ứng dụng:**
   - **Ứng dụng Web (Front-End):** `http://localhost`
   - **Tài liệu API tương tác (Swagger UI):** `http://localhost:5000/api/docs`
   - **OpenAPI JSON:** `http://localhost:5000/api/docs.json`
   - **Health Check:** `http://localhost:5000/api/health`
   - **Observability Metrics:** `http://localhost:5000/api/metrics`
4. **Dừng hệ thống:**
   ```bash
   docker compose down
   ```

### Cách 2: Chạy phát triển cục bộ (Local Development)

- **Chạy hạ tầng DB + Redis:**
  ```bash
  docker compose up -d postgres_db redis
  ```
- **Chạy Back-End:**
  ```bash
  cd backend
  npm install
  npm run seed
  npm run dev
  ```
- **Chạy Front-End (kết nối API thật):**
  ```bash
  cd vnu-living-frontend
  npm install
  npm run dev:phase2:real
  ```
- **Chạy nhanh Front-End chế độ Mock (không cần Backend/DB):**
  ```bash
  cd vnu-living-frontend
  npm run dev:phase2
  ```

---

## 7. Kiểm thử kiến trúc & Kết quả Benchmark (Kaggle CPU)

Toàn bộ báo cáo chi tiết, phương pháp đo và dữ liệu tái lập được lưu tại **[docs/PHASE2_TEST_REPORT.md](./docs/PHASE2_TEST_REPORT.md)** và thư mục **[load_tests/phase2/](./load_tests/phase2/)**.

### Tóm tắt kết quả thực nghiệm (Commit baseline Phase 2: `127df76`)

| Hạng mục kiểm thử | Kết quả đạt được |
| :--- | :--- |
| **Kiểm thử tự động kiến trúc (`phase2-architecture-test.mjs`)** | **10/10 PASS** (Rate Limit Login/Matching, Min-Cash-Flow, VietQR URL, Cache Hit/Miss/Invalidate trên Create–Update–Delete, Optimistic Lock `200`/`409`) |
| **Benchmark tải chính (Kaggle CPU — 4 vCPU, 30 GiB RAM)** | **135 lượt đo**, **125.285 requests** (`125.250` HTTP `200`, `35` HTTP `429` chủ đích, **0 lỗi 5xx / lỗi kết nối**) |
| **Hiệu quả Redis Cache-Aside (Goodput trên 10 cấu hình)** | Tăng **+16,75% đến +101,15%** ở mọi mức đồng thời (1 → 100 worker) |
| **Cấu hình tiêu biểu (1.000 hóa đơn, 25 worker)** | Goodput tăng `442,45 → 773,94 RPS` (**+74,92%**); P50 giảm **52,03%** (`54,47 → 26,13 ms`); P95 giảm **17,93%** (`79,89 → 65,57 ms`) |
| **Đo riêng Cold Miss vs. Next Hit (1.000 hóa đơn)** | Độ trễ trung vị giảm `9,11 ms → 3,60 ms` (**−60,52%**) |
| **Rút gọn công nợ Min-Cash-Flow (dữ liệu tổng hợp)** | Rút gọn `4 → 1` giao dịch (**−75%** số lần chuyển khoản) |

> **Cập nhật cải tiến sau báo cáo (Post-Testing Hardening):** Đã khắc phục lỗi `BUG-01` (cho phép gửi lại lời mời sau `REJECTED`, kiểm tra trùng 2 chiều khi `PENDING`/`ACCEPTED`), xác thực tổng tiền `METERED` phía server, đồng bộ `package-lock.json`, bỏ fallback SĐT giả, nâng cấp Rate Limiter sang bộ đếm phân tán Redis (`INCR` + `EXPIRE`) và bổ sung endpoint `GET /api/metrics` phục vụ Observability.

### Biểu đồ đối chứng Redis ON vs. OFF (1.000 hóa đơn — Kaggle CPU)

| Goodput (RPS) | Độ trễ P95 (ms) |
| :---: | :---: |
| ![Goodput 1000 expenses](./load_tests/phase2/results/charts/goodput_1000.png) | ![P95 Latency 1000 expenses](./load_tests/phase2/results/charts/p95_ms_1000.png) |

---

## 8. Tài khoản kiểm thử mẫu (Seed Data)

Mật khẩu chung cho toàn bộ tài khoản mẫu: **`Password123@`**

| Email sinh viên | Họ và tên | Cơ sở | Khu vực / Tòa | Trạng thái phòng mẫu |
| :--- | :--- | :--- | :--- | :--- |
| `student1@vnu.edu.vn` | Nguyễn Văn A | Hòa Lạc | Dom A | Phòng 301 (ADMIN) |
| `student2@vnu.edu.vn` | Trần Văn B | Hòa Lạc | Tòa A2 | Phòng 301 (MEMBER) |
| `student3@vnu.edu.vn` | Lê Thị C | Hòa Lạc | Tòa A1 | Chưa vào phòng |
| `student4@vnu.edu.vn` | Phạm Văn D | Nội thành | Cầu Giấy | Chưa vào phòng |
| `student5@vnu.edu.vn` | Hoàng Minh E | Nội thành | Nam Từ Liêm | Chưa vào phòng |

---

## 9. Danh mục REST API chính

Chi tiết payload và schema xem tại **[API_CONTRACT.md](./API_CONTRACT.md)** hoặc Swagger UI tại `http://localhost:5000/api/docs`.

- **Xác thực (Auth):**
  - `POST /api/auth/register` — Đăng ký tài khoản email `@vnu.edu.vn`
  - `POST /api/auth/login` — Đăng nhập nhận JWT *(Rate Limit: 10 req/phút)*
- **Người dùng & Hồ sơ (Users & Profile):**
  - `GET /api/users/me` — Lấy thông tin tài khoản, hồ sơ thói quen và thông tin thanh toán/QR
  - `PUT /api/users/profile` — Cập nhật hồ sơ lối sống, tòa KTX/quận, liên hệ
  - `PUT /api/users/payment-qr` — Cập nhật ngân hàng/STK (VietQR động) và/hoặc ảnh QR cá nhân (tự xóa Redis cache công nợ phòng)
- **Ghép bạn cùng phòng (Matching — Rate Limit: 40 req/phút):**
  - `GET /api/roommates` *(hoặc `/api/matching`)* — Danh sách ứng viên xếp hạng theo điểm tương thích, lọc theo `campus`, `dormBuilding`, `district`, `radiusKm`, áp dụng Mutual Privacy Gate
  - `POST /api/matching/requests` *(hoặc `/api/roommates/requests`)* — Gửi / gửi lại lời mời kết nối
  - `GET /api/matching/requests` — Danh sách lời mời đã nhận (`received`) và đã gửi (`sent`)
  - `PUT /api/matching/requests/:id` — Phản hồi lời mời (`ACCEPT` / `REJECT`)
- **Quản lý phòng (Rooms):**
  - `POST /api/rooms` | `GET /api/rooms/my-room` | `PUT /api/rooms/:roomId` | `DELETE /api/rooms/:roomId`
  - `POST /api/rooms/:roomId/members` | `DELETE /api/rooms/:roomId/members/:userId` | `GET /api/rooms/:roomId/invitations` | `POST /api/rooms/:roomId/leave`
- **Chi tiêu & Công nợ (Expenses):**
  - `POST /api/rooms/:roomId/expenses` — Tạo hóa đơn theo Strategy Pattern (`EQUAL`, `CUSTOM`, `METERED`) & xóa Redis cache
  - `GET /api/rooms/:roomId/expenses` — Danh sách hóa đơn kèm `splitStrategy` và `version`
  - `PUT /api/rooms/:roomId/expenses/:expenseId` — Cập nhật hóa đơn với Optimistic Locking (`version` → `409 Conflict` nếu xung đột)
  - `DELETE /api/rooms/:roomId/expenses/:expenseId` — Xóa hóa đơn & xóa Redis cache
  - `GET /api/rooms/:roomId/balances` — Bảng cân đối công nợ (Redis Cache-Aside + Min-Cash-Flow + VietQR `settlementTransactions`)
  - `GET / POST /api/rooms/:roomId/settlements` | `PUT /api/rooms/:roomId/settlements/:settlementId` — Xác nhận thanh toán 2 bước (`CONFIRM` quyết toán công nợ / `REJECT` báo chưa nhận và yêu cầu thanh toán lại)
- **Thông báo (Notifications — Observer Pattern):**
  - `GET /api/notifications` — Lấy danh sách thông báo và số chưa đọc (`unreadCount`)
  - `PUT /api/notifications/:id/read` | `PUT /api/notifications/read-all` — Đánh dấu thông báo đã đọc
- **Giám sát hệ thống:**
  - `GET /api/health` — Kiểm tra trạng thái hoạt động API
  - `GET /api/metrics` — Xem chỉ số Observability (HTTP, Redis Cache Hit/Miss, Rate Limit 429, Optimistic Lock 409)
