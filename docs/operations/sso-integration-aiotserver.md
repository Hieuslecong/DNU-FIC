# Hướng dẫn Tích hợp SSO Token (Phương án 1): `aiotserver.fitdnu.id.vn` → `DNU-FIC`

Tài liệu này hướng dẫn cấu hình cổng đăng nhập chung tại `https://aiotserver.fitdnu.id.vn` để tự động chuyển hướng người dùng quản lý Khoa CNTT sang hệ thống **DNU-FIC** qua subdomain riêng (ví dụ `https://fic.fitdnu.id.vn`) bằng token dùng 1 lần ký HMAC-SHA256.

---

## 1. Cấu trúc Subdomain & Reverse Proxy

- **Hệ thống hiện tại**: `https://aiotserver.fitdnu.id.vn` (giữ nguyên không thay đổi hạ tầng).
- **Hệ thống quản lý Khoa CNTT (DNU-FIC)**: `https://fic.fitdnu.id.vn` → trỏ về `http://127.0.0.1:3001`.

### Mẫu cấu hình Nginx (HTTPS)
```nginx
server {
    listen 443 ssl http2;
    server_name fic.fitdnu.id.vn;

    # Đường dẫn chứng chỉ SSL của tên miền fitdnu.id.vn
    ssl_certificate     /etc/letsencrypt/live/fitdnu.id.vn/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/fitdnu.id.vn/privkey.pem;

    client_max_body_size 35M;

    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
```

### Nếu dùng Cloudflare Tunnel (`cloudflared`)
Thêm 1 dòng ingress trước dòng catch-all:
```yaml
ingress:
  - hostname: fic.fitdnu.id.vn
    service: http://127.0.0.1:3001
  - hostname: aiotserver.fitdnu.id.vn
    service: http://127.0.0.1:<PORT_AIOTSERVER>
  - service: http_status:404
```

---

## 2. Biến môi trường cần đồng bộ giữa 2 hệ thống

Trong tệp `.env` của **DNU-FIC** (`/home/aiot-ws1/DNU-FIC/.env`) và `.env` của **`aiotserver`**:
```env
SSO_SHARED_SECRET=<CHUỖI_BÍ_MẬT_NGẪU_NHIÊN_TỐI_THIỂU_32_KÝ_TỰ_GIỐNG_NHAU_Ở_CẢ_2_BÊN>
SSO_ALLOWED_ISSUER=aiotserver.fitdnu.id.vn
APP_PUBLIC_URL=https://fic.fitdnu.id.vn
```

> Lưu ý: Tuyệt đối không đưa `SSO_SHARED_SECRET` lên Git.

---

## 3. Code tạo Token & Chuyển hướng bên `aiotserver.fitdnu.id.vn`

Khi người dùng đăng nhập thành công trên `aiotserver.fitdnu.id.vn`, nếu tài khoản thuộc nhóm chuyển sang DNU-FIC (ví dụ `admin.fic` hoặc `dean.cntt`), backend tạo token có hạn **60 giây** và chuyển trình duyệt sang `https://fic.fitdnu.id.vn/api/v1/auth/sso?token=...`.

### Mẫu Node.js / TypeScript (Express / Next.js)
```ts
import crypto from "crypto";

export function buildDnuFicSsoRedirectUrl(username: string): string {
  const secret = process.env.SSO_SHARED_SECRET!;
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    sub: username,
    iss: "aiotserver.fitdnu.id.vn",
    aud: "dnu-fic",
    jti: crypto.randomUUID(),
    iat: now,
    exp: now + 60, // Tối đa 60 giây, chỉ dùng 1 lần
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sigB64 = crypto.createHmac("sha256", secret).update(payloadB64).digest("base64url");
  const token = `${payloadB64}.${sigB64}`;
  return `https://fic.fitdnu.id.vn/api/v1/auth/sso?token=${encodeURIComponent(token)}`;
}
```

### Mẫu Python (FastAPI / Flask / Django)
```python
import base64
import hashlib
import hmac
import json
import os
import time
import uuid
from urllib.parse import quote

def build_dnu_fic_sso_redirect_url(username: str) -> str:
    secret = os.environ["SSO_SHARED_SECRET"].encode("utf-8")
    now = int(time.time())
    payload = {
        "sub": username,
        "iss": "aiotserver.fitdnu.id.vn",
        "aud": "dnu-fic",
        "jti": str(uuid.uuid4()),
        "iat": now,
        "exp": now + 60,
    }
    raw_json = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    payload_b64 = base64.urlsafe_b64encode(raw_json).rstrip(b"=").decode("ascii")
    sig_digest = hmac.new(secret, payload_b64.encode("ascii"), hashlib.sha256).digest()
    sig_b64 = base64.urlsafe_b64encode(sig_digest).rstrip(b"=").decode("ascii")
    token = f"{payload_b64}.{sig_b64}"
    return f"https://fic.fitdnu.id.vn/api/v1/auth/sso?token={quote(token)}"
```

---

## 4. Cơ chế bảo mật áp dụng ở đầu nhận (`/api/v1/auth/sso`)
1. Xác thực chữ ký `HMAC-SHA256` bằng `crypto.timingSafeEqual`.
2. Kiểm tra `iss === "aiotserver.fitdnu.id.vn"` và `aud === "dnu-fic"`.
3. Kiểm tra thời hạn token tối đa `60–120s` (chống dùng link cũ).
4. Mỗi `jti` chỉ được phép tiêu thụ **đúng 1 lần** (chặn replay attack nếu bị lộ URL).
5. Kiểm tra tài khoản `sub` tồn tại và đang `isActive = true` trong PostgreSQL `dnu_fic`, sau đó cấp `dnu_fic_session` (`HttpOnly`, `SameSite=Lax`, `Secure` trên HTTPS) và ghi `AuditLog` (`AUTH_SSO_LOGIN`).
