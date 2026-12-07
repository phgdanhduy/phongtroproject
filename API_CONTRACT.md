# VNU Living & Expense Hub - API Specification
## Giai đoạn 1: Baseline (Kiến trúc nền tảng)

Tài liệu đặc tả chuẩn giao tiếp RESTful API giữa Front-End và Back-End.  
* **Công nghệ Back-End:** Node.js (Express / TypeScript)
* **Cơ sở dữ liệu:** PostgreSQL

---

## 1. Chuẩn giao tiếp chung

* **Base URL:** `http://localhost:5000/api`
* **Định dạng dữ liệu:** `application/json`
* **Xác thực:** Header HTTP `Authorization: Bearer <jwt_token>`
* **Cấu trúc phản hồi thành công (2xx):**
  ```json
  {
    "success": true,
    "message": "Thao tác thành công",
    "data": {}
  }
  ```
* **Cấu trúc phản hồi lỗi (4xx, 5xx):**
  ```json
  {
    "success": false,
    "message": "Mô tả lỗi dễ hiểu cho người dùng",
    "error": "ERROR_CODE"
  }
  ```

---

## 2. Xác thực tài khoản (Authentication)

### 2.1. Đăng ký
* **URL:** `POST /auth/register`
* **Mô tả:** Đăng ký tài khoản sinh viên. Hệ thống kiểm tra đuôi email phải là `@vnu.edu.vn`.
* **Body:**
  ```json
  {
    "email": "student1@vnu.edu.vn",
    "password": "Password123@",
    "fullName": "Nguyễn Văn A",
    "studentId": "22020001"
  }
  ```
* **Response (201 Created):**
  ```json
  {
    "success": true,
    "message": "Đăng ký thành công",
    "data": {
      "user": {
        "id": 1,
        "email": "student1@vnu.edu.vn",
        "fullName": "Nguyễn Văn A",
        "studentId": "22020001"
      },
      "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6..."
    }
  }
  ```

### 2.2. Đăng nhập
* **URL:** `POST /auth/login`
* **Body:**
  ```json
  {
    "email": "student1@vnu.edu.vn",
    "password": "Password123@"
  }
  ```
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "Đăng nhập thành công",
    "data": {
      "user": {
        "id": 1,
        "email": "student1@vnu.edu.vn",
        "fullName": "Nguyễn Văn A",
        "studentId": "22020001",
        "hasProfile": true
      },
      "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6..."
    }
  }
  ```

---

## 3. Hồ sơ người dùng & Thói quen (Profile Vector)

### 3.1. Lấy thông tin cá nhân
* **URL:** `GET /users/me`
* **Headers:** `Authorization: Bearer <token>`
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "data": {
      "id": 1,
      "email": "student1@vnu.edu.vn",
      "fullName": "Nguyễn Văn A",
      "studentId": "22020001",
      "profile": {
        "faculty": "Công nghệ Thông tin",
        "cohort": "K67",
        "campus": "HOA_LAC",
        "locationDetail": "Ký túc xá QGHN-01",
        "budget": 1500000,
        "habits": {
          "sleepSchedule": "NIGHT_OWL",
          "cleanliness": 4,
          "noiseLevel": "QUIET",
          "smoking": false,
          "hasPet": false
        },
        "bio": "Sinh viên năm 3, sống ngăn nắp, thích không gian yên tĩnh."
      },
      "roomId": 10
    }
  }
  ```

### 3.2. Cập nhật hồ sơ & thói quen sinh hoạt
* **URL:** `PUT /users/profile`
* **Headers:** `Authorization: Bearer <token>`
* **Quy ước tham số:**
  * `campus`: `"HOA_LAC"` | `"NOI_THANH"`
  * `sleepSchedule`: `"EARLY"` (ngủ sớm) | `"NIGHT_OWL"` (thức khuya)
  * `cleanliness`: thang điểm `1` đến `5`
  * `noiseLevel`: `"QUIET"` | `"NORMAL"`
* **Body:**
  ```json
  {
    "faculty": "Công nghệ Thông tin",
    "cohort": "K67",
    "campus": "HOA_LAC",
    "locationDetail": "Ký túc xá QGHN-01",
    "budget": 1500000,
    "habits": {
      "sleepSchedule": "NIGHT_OWL",
      "cleanliness": 4,
      "noiseLevel": "QUIET",
      "smoking": false,
      "hasPet": false
    },
    "bio": "Sinh viên năm 3, sống ngăn nắp, thích không gian yên tĩnh."
  }
  ```
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "Cập nhật hồ sơ thành công",
    "data": {
      "updatedAt": "2026-10-02T23:30:00.000Z"
    }
  }
  ```

---

## 4. Tìm bạn cùng phòng (Roommates)

### 4.1. Lấy danh sách bạn cùng phòng phù hợp
* **URL:** `GET /roommates`
* **Query Params (tuỳ chọn lọc):**
  * `campus`: `HOA_LAC` hoặc `NOI_THANH`
  * `faculty`: ví dụ `Công nghệ Thông tin`
  * `cohort`: ví dụ `K67`
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "data": [
      {
        "userId": 2,
        "fullName": "Trần Văn B",
        "studentId": "22020002",
        "faculty": "Công nghệ Thông tin",
        "cohort": "K67",
        "campus": "HOA_LAC",
        "locationDetail": "Tòa A2 KTX Hòa Lạc",
        "budget": 1500000,
        "habits": {
          "sleepSchedule": "NIGHT_OWL",
          "cleanliness": 4,
          "noiseLevel": "QUIET",
          "smoking": false,
          "hasPet": false
        },
        "bio": "Tìm bạn ở chung KTX Hòa Lạc, tôn trọng không gian học tập."
      },
      {
        "userId": 3,
        "fullName": "Lê Thị C",
        "studentId": "22020003",
        "faculty": "Kinh tế",
        "cohort": "K68",
        "campus": "HOA_LAC",
        "locationDetail": "Tòa A1 KTX Hòa Lạc",
        "budget": 1200000,
        "habits": {
          "sleepSchedule": "EARLY",
          "cleanliness": 5,
          "noiseLevel": "NORMAL",
          "smoking": false,
          "hasPet": false
        },
        "bio": "Thói quen sinh hoạt điều độ, vui vẻ."
      }
    ]
  }
  ```

---

## 5. Quản lý phòng trọ (Rooms)

### 5.1. Tạo phòng mới
* **URL:** `POST /rooms`
* **Headers:** `Authorization: Bearer <token>`
* **Mô tả:** Người tạo phòng tự động được gán vai trò `ADMIN`.
* **Body:**
  ```json
  {
    "name": "Phòng 402 KTX QGHN",
    "campus": "HOA_LAC",
    "addressOrBlock": "Tòa A2, KTX Hòa Lạc"
  }
  ```
* **Response (201 Created):**
  ```json
  {
    "success": true,
    "message": "Tạo phòng thành công",
    "data": {
      "id": 10,
      "name": "Phòng 402 KTX QGHN",
      "campus": "HOA_LAC",
      "addressOrBlock": "Tòa A2, KTX Hòa Lạc",
      "members": [
        {
          "userId": 1,
          "fullName": "Nguyễn Văn A",
          "studentId": "22020001",
          "role": "ADMIN"
        }
      ]
    }
  }
  ```

### 5.2. Lấy thông tin phòng hiện tại
* **URL:** `GET /rooms/my-room`
* **Headers:** `Authorization: Bearer <token>`
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "data": {
      "id": 10,
      "name": "Phòng 402 KTX QGHN",
      "campus": "HOA_LAC",
      "addressOrBlock": "Tòa A2, KTX Hòa Lạc",
      "members": [
        { "userId": 1, "fullName": "Nguyễn Văn A", "studentId": "22020001", "role": "ADMIN" },
        { "userId": 2, "fullName": "Trần Văn B", "studentId": "22020002", "role": "MEMBER" },
        { "userId": 3, "fullName": "Lê Thị C", "studentId": "22020003", "role": "MEMBER" }
      ]
    }
  }
  ```

### 5.3. Thêm thành viên vào phòng
* **URL:** `POST /rooms/:roomId/members`
* **Headers:** `Authorization: Bearer <token>`
* **Body:**
  ```json
  {
    "studentEmail": "student2@vnu.edu.vn"
  }
  ```
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "Đã thêm thành viên vào phòng",
    "data": {
      "userId": 2,
      "fullName": "Trần Văn B",
      "studentId": "22020002",
      "role": "MEMBER"
    }
  }
  ```

---

## 6. Chi tiêu phòng & Chia đều (Expenses)

### 6.1. Tạo hóa đơn chi tiêu mới
* **URL:** `POST /rooms/:roomId/expenses`
* **Headers:** `Authorization: Bearer <token>`
* **Phân loại (`category`):**
  * `RENT` (Tiền phòng/KTX)
  * `ELECTRICITY` (Tiền điện)
  * `WATER` (Tiền nước)
  * `INTERNET` (Tiền mạng)
  * `LIVING` (Sinh hoạt chung)
* **Body:**
  ```json
  {
    "title": "Tiền mạng Internet tháng 10",
    "amount": 300000,
    "category": "INTERNET",
    "payerId": 1
  }
  ```
* **Response (201 Created):**
  * *Hệ thống tự động chia đều cho số lượng thành viên trong phòng.*
  ```json
  {
    "success": true,
    "message": "Thêm khoản chi tiêu thành công",
    "data": {
      "id": 101,
      "title": "Tiền mạng Internet tháng 10",
      "amount": 300000,
      "category": "INTERNET",
      "payerId": 1,
      "splitPerMember": 100000,
      "createdAt": "2026-10-02T23:35:00.000Z"
    }
  }
  ```

### 6.2. Danh sách các khoản chi tiêu của phòng
* **URL:** `GET /rooms/:roomId/expenses`
* **Headers:** `Authorization: Bearer <token>`
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "data": [
      {
        "id": 101,
        "title": "Tiền mạng Internet tháng 10",
        "amount": 300000,
        "category": "INTERNET",
        "payer": {
          "id": 1,
          "fullName": "Nguyễn Văn A"
        },
        "createdAt": "2026-10-02T23:35:00.000Z"
      },
      {
        "id": 102,
        "title": "Nước uống đóng bình",
        "amount": 150000,
        "category": "LIVING",
        "payer": {
          "id": 2,
          "fullName": "Trần Văn B"
        },
        "createdAt": "2026-10-02T23:40:00.000Z"
      }
    ]
  }
  ```

### 6.3. Bảng cân đối công nợ phòng (Balances Summary)
* **URL:** `GET /rooms/:roomId/balances`
* **Headers:** `Authorization: Bearer <token>`
* **Ý nghĩa:**
  * `totalPaid`: Số tiền thành viên đã thanh toán trước.
  * `totalOwed`: Số tiền thành viên có trách nhiệm chi trả (sau khi chia đều).
  * `netBalance`: `totalPaid - totalOwed`
    * Giá trị dương: Thành viên được nhận lại tiền (phòng nợ người này).
    * Giá trị âm: Thành viên cần chuyển khoản trả lại (người này nợ phòng).
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "data": {
      "totalRoomExpense": 450000,
      "memberBalances": [
        {
          "userId": 1,
          "fullName": "Nguyễn Văn A",
          "totalPaid": 300000,
          "totalOwed": 150000,
          "netBalance": 150000
        },
        {
          "userId": 2,
          "fullName": "Trần Văn B",
          "totalPaid": 150000,
          "totalOwed": 150000,
          "netBalance": 0
        },
        {
          "userId": 3,
          "fullName": "Lê Thị C",
          "totalPaid": 0,
          "totalOwed": 150000,
          "netBalance": -150000
        }
      ]
    }
  }
  ```

---

## 7. Bảng mã lỗi chuẩn (Error Codes)

| Mã HTTP | Mã lỗi | Ý nghĩa |
| :--- | :--- | :--- |
| `400` | `INVALID_VNU_EMAIL` | Email không hợp lệ (yêu cầu đuôi `@vnu.edu.vn`) |
| `400` | `EMAIL_ALREADY_EXISTS` | Email đã tồn tại trong hệ thống |
| `400` | `USER_ALREADY_IN_ROOM` | Người dùng đã thuộc một phòng khác |
| `401` | `UNAUTHORIZED` | Phiên đăng nhập hết hạn hoặc token không hợp lệ |
| `403` | `FORBIDDEN_NOT_ADMIN` | Quyền hạn yêu cầu vai trò Trưởng phòng (ADMIN) |
| `404` | `ROOM_NOT_FOUND` | Không tìm thấy phòng trọ |
| `404` | `USER_NOT_FOUND` | Không tìm thấy thông tin người dùng |


---

## 8. Đặc tả mở rộng Giai đoạn 2: Cải tiến Kiến trúc & Các tính năng mới

Phần này bổ sung các trường dữ liệu và endpoint mới phục vụ cho **Giai đoạn 2 (Cải tiến 1)** theo các mẫu thiết kế: **Strategy Pattern, Cache-Aside (Redis), Min-Cash-Flow, VietQR, Weighted Cosine Similarity và Mutual Privacy Gate**.

### 8.1. Cập nhật API Tìm bạn cùng phòng (`GET /roommates`)
* **Bổ sung:**
  * `compatibilityScore`: Điểm tương thích % tính từ thuật toán Weighted Cosine Similarity (0 - 100).
  * `matchStatus`: Trạng thái kết nối (`NONE`, `PENDING`, `ACCEPTED`, `REJECTED`).
  * `contact`: Bảo vệ thông tin cá nhân (chỉ hiển thị khi `isUnlocked = true`).
* **Ví dụ Data mở rộng:**
  ```json
  {
    "userId": 2,
    "fullName": "Trần Văn B",
    "faculty": "Công nghệ Thông tin",
    "cohort": "K67",
    "campus": "HOA_LAC",
    "locationDetail": "Tòa A2 KTX Hòa Lạc",
    "budget": 1500000,
    "habits": {
      "sleepSchedule": "NIGHT_OWL",
      "cleanliness": 4,
      "noiseLevel": "QUIET"
    },
    "compatibilityScore": 88,
    "matchStatus": "PENDING",
    "contact": {
      "phone": "0987*** (Chấp nhận ghép để xem)",
      "zalo": null,
      "isUnlocked": false
    }
  }
  ```

### 8.2. Yêu cầu kết nối ghép phòng (Mutual Privacy Gate)
* **Gửi lời mời ghép phòng:** `POST /matching/requests`
  * Body: `{ "targetUserId": 2, "message": "Chào bạn, mình cũng học K67 CNTT muốn ở ghép..." }`
  * Response: `{ "success": true, "message": "Đã gửi lời mời ghép phòng", "data": { "id": 5, "status": "PENDING" } }`
* **Phản hồi lời mời:** `PUT /matching/requests/:requestId`
  * Body: `{ "action": "ACCEPT" }` hoặc `{ "action": "REJECT" }`
  * Response: Khi cả 2 cùng ACCEPT, hệ thống trả về thông tin liên lạc mở khóa (SĐT/Zalo).

### 8.3. Tạo hóa đơn chi tiêu đa chiến lược (`POST /rooms/:roomId/expenses`)
* **Áp dụng Strategy Pattern:** Hỗ trợ 3 chiến lược chia tiền:
  1. `EQUAL`: Chia đều cho tất cả thành viên trong phòng.
  2. `CUSTOM`: Chỉ chia cho danh sách thành viên thực tế tham gia (`participantIds`).
  3. `METERED`: Tính tiền điện/nước theo chỉ số công tơ (`meterDetails`).
* **Khóa lạc quan (Optimistic Locking):** Trường `version` trong hóa đơn.
* **Body mẫu (Chia tiền điện nước):**
  ```json
  {
    "title": "Tiền điện tháng 11",
    "amount": 450000,
    "category": "ELECTRICITY",
    "payerId": 1,
    "splitStrategy": "METERED",
    "meterDetails": {
      "oldReading": 120,
      "newReading": 220,
      "unitPrice": 4500
    }
  }
  ```
* **Body mẫu (Chia theo người tham gia):**
  ```json
  {
    "title": "Tiền ăn lẩu liên hoan phòng",
    "amount": 600000,
    "category": "LIVING",
    "payerId": 1,
    "splitStrategy": "CUSTOM",
    "participantIds": [1, 2]
  }
  ```

### 8.4. Bảng công nợ rút gọn (Min-Cash-Flow) & VietQR (`GET /rooms/:roomId/balances`)
* **Bổ sung:** Danh sách giao dịch rút gọn tối thiểu `settlementTransactions` kèm mã VietQR tự động sinh:
  ```json
  {
    "success": true,
    "data": {
      "totalRoomExpense": 450000,
      "memberBalances": [ ... ],
      "settlementTransactions": [
        {
          "fromUserId": 3,
          "fromName": "Lê Thị C",
          "toUserId": 1,
          "toName": "Nguyễn Văn A",
          "amount": 150000,
          "vietQrUrl": "https://img.vietqr.io/image/970422-0123456789-compact2.png?amount=150000&addInfo=PHONG402_LETHIC_TRA_TIEN"
        }
      ]
    }
  }
  ```

### 8.5. Cập nhật hóa đơn với Khóa lạc quan (`PUT /rooms/:roomId/expenses/:expenseId`)
* **Mục đích:** Chống ghi đè đồng thời (Lost Update) bằng cột `version`. Tự động xóa cache Redis công nợ phòng sau khi cập nhật thành công.
* **Request Body:**
  ```json
  {
    "title": "Tiền điện tháng 11 (cập nhật)",
    "amount": 450000,
    "category": "ELECTRICITY",
    "splitStrategy": "EQUAL",
    "version": 1
  }
  ```
* **Response (200 OK):** Trả về hóa đơn đã cập nhật kèm `version` mới (`version + 1`).
* **Response (409 Conflict):** Trả về khi `version` không khớp bản ghi hiện tại:
  ```json
  {
    "success": false,
    "message": "Dữ liệu hóa đơn đã bị thành viên khác chỉnh sửa trước đó. Vui lòng tải lại trang và thử lại.",
    "error": "OPTIMISTIC_LOCK_CONFLICT"
  }
  ```

### 8.6. Xóa hóa đơn (`DELETE /rooms/:roomId/expenses/:expenseId`)
* **Mục đích:** Xóa khoản chi tiêu thuộc phòng và tự động vô hiệu hóa (invalidate) cache công nợ Redis (`room:{roomId}:balances`).
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "Xóa khoản chi tiêu thành công",
    "data": { "deletedId": 2 }
  }
  ```

### 8.7. Giám sát vận hành — Observability Metrics (`GET /metrics`)
* **Mục đích:** Cung cấp chỉ số runtime phục vụ giám sát kiến trúc (HTTP traffic, tỷ lệ Redis Cache Hit/Miss, số lần chặn `429 Rate Limit`, số lần chặn `409 Optimistic Lock`, trạng thái kết nối Redis và bộ nhớ tiến trình).
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "data": {
      "startedAt": "2026-12-06T10:00:00.000Z",
      "uptimeSeconds": 124,
      "redisConnected": true,
      "http": {
        "totalRequests": 58,
        "avgLatencyMs": 4.21,
        "statusCounts": { "2xx": 55, "3xx": 0, "4xx": 3, "5xx": 0 }
      },
      "cache": {
        "hits": 20,
        "misses": 4,
        "invalidations": 2,
        "hitRatePercent": 83.33
      },
      "security": {
        "rateLimitBlocked": 2,
        "rateLimitRedisHits": 12,
        "rateLimitMemoryFallbacks": 0
      },
      "integrity": {
        "optimisticLockConflicts": 1
      },
      "process": {
        "memoryRssMB": 68.5,
        "heapUsedMB": 24.12
      }
    }
  }
  ```
* **Lưu ý Distributed Rate Limiting:** Các endpoint `/auth/login` (`10 req/phút`) và `/roommates`, `/matching/*` (`40 req/phút`) sử dụng bộ đếm phân tán Redis (`INCR` + `EXPIRE`) kèm fallback tự động về RAM khi Redis tắt; response trả kèm header `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset` và `X-RateLimit-Store: redis | memory`.

### 8.8. Trưởng phòng xóa thành viên & Thành viên tự rời phòng (`DELETE /rooms/:roomId/members/:userId`, `POST /rooms/:roomId/leave`)
* **Quyền hạn:** Chỉ Trưởng phòng (`ADMIN`) mới được xóa thành viên khác (`403 FORBIDDEN_NOT_ADMIN` nếu là `MEMBER`; `400 CANNOT_REMOVE_SELF` nếu tự xóa chính mình).
* **Bảo toàn công nợ (Data Integrity):** Cả `removeMember` và `leaveRoom` (khi phòng có > 1 thành viên) đều chặn bằng `409 PENDING_SETTLEMENT` nếu đang có yêu cầu xác nhận thanh toán `PENDING`, hoặc `409 UNSETTLED_BALANCE` nếu còn số dư ròng chưa quyết toán (`netBalance != 0`). Khi rời/xóa thành công, tự động xóa cache Redis công nợ phòng, dọn yêu cầu đối soát chưa xác nhận và chuyển trạng thái `roommate_requests` liên quan sang `LEFT` để có thể mời ghép lại.
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "Đã xóa thành viên khỏi phòng thành công",
    "data": { "roomId": 1, "removedUserId": 3 }
  }
  ```

### 8.9. Thông báo hệ thống — Observer Pattern (`GET /notifications`, `PUT /notifications/:id/read`, `PUT /notifications/read-all`)
* **Kiến trúc:** Áp dụng **Observer Pattern** qua `eventBus` nội bộ (`backend/src/utils/eventBus.js`). Các Service nghiệp vụ (`roommateService`, `roomService`, `expenseService`) chỉ phát Domain Events (lời mời mới, chấp nhận/từ chối, thành viên rời/bị xóa khỏi phòng, thêm/sửa/xóa hóa đơn); `notificationService` lắng nghe và ghi thông báo vào bảng `notifications`.
* **`GET /notifications?limit=20`** (Yêu cầu JWT):
  ```json
  {
    "success": true,
    "data": {
      "unreadCount": 2,
      "items": [
        {
          "id": 1,
          "userId": 2,
          "type": "EXPENSE_CREATED",
          "title": "Có khoản chi tiêu mới",
          "message": "Nguyễn Văn A vừa thêm khoản \"Tiền điện\" (450.000đ · METERED).",
          "link": "/expenses",
          "isRead": false,
          "createdAt": "2026-12-06T17:15:00.000Z"
        }
      ]
    }
  }
  ```
* **`PUT /notifications/:id/read`** & **`PUT /notifications/read-all`**: Đánh dấu 1 hoặc toàn bộ thông báo đã đọc.

### 8.10. Xác nhận thanh toán công nợ 2 bước (`GET/POST /rooms/:roomId/settlements`, `PUT /rooms/:roomId/settlements/:settlementId`)
* **Luồng nghiệp vụ:**
  1. Người nợ chuyển khoản qua VietQR và gọi `POST /rooms/:roomId/settlements` (`{ toUserId, amount, note }`) → trạng thái `PENDING`, hệ thống gửi thông báo cho người nhận đối soát.
  2. Người nhận tiền gọi `PUT /rooms/:roomId/settlements/:settlementId`:
     - `{ "action": "CONFIRM" }`: Xác nhận đã nhận tiền → tự động tạo bút toán quyết toán (`category: "SETTLEMENT"`) trong Transaction để triệt tiêu công nợ, xóa cache Redis và gửi thông báo đã quyết toán cho người trả.
     - `{ "action": "REJECT", "note": "..." }`: Báo chưa nhận được tiền → giữ nguyên công nợ và gửi thông báo yêu cầu người trả kiểm tra/thanh toán lại.

### 8.11. Cập nhật thông tin thanh toán & ảnh QR cá nhân (`PUT /users/payment-qr`) & Đồng bộ hồ sơ (`distanceKm`)
* **Mục đích:** Cho phép sinh viên cập nhật tài khoản ngân hàng (`bankBin`, `bankAccount`, `bankAccountName`) để tự động sinh **VietQR động** kèm đúng số tiền nợ và nội dung `<Ten nguoi tra> tra tien <don 1> va <don 2>`, và/hoặc tải lên **ảnh QR cá nhân** (`qrImageUrl` dạng `data:image/(png|jpeg|webp);base64,...` hoặc `https://`).
* **Đồng bộ Hồ sơ & Bán kính:** `GET /users/me` và `PUT /users/profile` hỗ trợ đầy đủ `dormBuilding`, `district`, `distanceKm`, `phone`, `zalo` — đồng bộ trực tiếp giữa trang Hồ sơ ở ghép, Thông tin cá nhân và bộ lọc bán kính (`radiusKm`) ở trang Tìm bạn cùng phòng.
* **Đồng bộ Cache:** Khi cập nhật thành công, backend tự động xóa cache Redis công nợ phòng (`room:{roomId}:balances`) để thành viên khác nhìn thấy mã QR mới ngay lập tức trên `/expenses` (cả `vietQrUrl` và `customQrUrl`).
* **Request Body:**
  ```json
  {
    "bankBin": "970422",
    "bankAccount": "0391234567",
    "bankAccountName": "NGUYEN VAN A",
    "qrImageUrl": "data:image/png;base64,..."
  }
  ```
