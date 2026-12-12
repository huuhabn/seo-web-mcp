Để đặt biến môi trường `WP_MCP_AUTH_TOKEN` trên **macOS** (và dùng được cho Codex, Antigravity, Cursor hoặc CI/CD), bạn làm theo 3 bước sau:

---

### Bước 1: Mã hóa Base64 đúng chuẩn (tránh dính ký tự xuống dòng)

Dùng `printf '%s'` thay vì `echo` (vì `echo` tự thêm `\n` ở cuối sẽ khiến WordPress báo lỗi `401 Unauthorized`).

```bash
# Thay chuỗi mật khẩu WordPress cấp cho user seo_agent (giữ hay bỏ dấu cách đều được)
printf '%s' 'seo_agent:xxxx xxxx xxxx xxxx xxxx xxxx' | base64
```

Bạn sẽ nhận được một chuỗi dạng: `c2VvX2FnZW50Onh4eHggeHh4eCAuLi4=`

---

### Bước 2: Đặt biến môi trường `WP_MCP_AUTH_TOKEN`

#### Cách 1: Đặt vĩnh viễn cho máy macOS (`zsh`) — Khuyên dùng

Mở Terminal và chạy:

```bash
# 1. Ghi biến vào file cấu hình zsh (nên lưu trực tiếp dạng "Basic <base64>" nếu dùng Application Password)
echo 'export WP_MCP_AUTH_TOKEN="Basic c2VvX2FnZW50Onh4eHggeHh4eCAuLi4="' >> ~/.zshrc

# 2. Nạp lại cấu hình cho terminal hiện tại
source ~/.zshrc

# 3. Kiểm tra lại biến đã có giá trị chưa
echo "$WP_MCP_AUTH_TOKEN"
```

*(Lưu ý: Nếu dùng app giao diện như **Cursor**, **Codex Desktop** hoặc **Antigravity IDE**, hãy thoát hẳn app bằng `Cmd + Q` rồi mở lại để app nhận biến mới từ `~/.zshrc`.)*

#### Cách 2: Đặt tạm thời cho 1 phiên Terminal duy nhất (khi test nhanh)

```bash
export WP_MCP_AUTH_TOKEN="Basic $(printf '%s' 'seo_agent:xxxx xxxx xxxx xxxx xxxx xxxx' | base64)"
```

#### Cách 3: Dùng trên GitHub Actions (CI/CD)

Vào **GitHub Repo → Settings → Secrets and variables → Actions → New repository secret**:

- **Name:** `WP_MCP_AUTH_TOKEN`
- **Secret:** `Basic c2VvX2FnZW50Onh4eHggeHh4eCAuLi4=`

---

### Bước 3: Khớp đúng chuẩn `Basic` vs `Bearer` trong cấu hình MCP

WordPress **Application Passwords** bắt buộc dùng header **`Authorization: Basic <base64>`** (chỉ dùng `Bearer` khi site WordPress của bạn cài plugin JWT / OAuth Token riêng).

- **Trong OpenAI Codex (`~/.codex/config.toml`):**
Nếu dùng **Application Password**, hãy dùng `env_http_headers` thay cho `bearer_token_env_var`:

```toml
[mcp_servers.wordpress]
url = "https://your-wp-site.com/wp-json/mcp/mcp-adapter-default-server"
env_http_headers = { Authorization = "WP_MCP_AUTH_TOKEN" }
```

*(Vì `WP_MCP_AUTH_TOKEN` đã chứa sẵn tiền tố `Basic ...` ở Bước 2.)*

- **Trong Cursor (`~/.cursor/mcp.json`):**

```json
{
  "mcpServers": {
    "wordpress": {
      "url": "https://your-wp-site.com/wp-json/mcp/mcp-adapter-default-server",
      "headers": {
        "Authorization": "${env:WP_MCP_AUTH_TOKEN}"
      }
    }
  }
}
```

---

### Kiểm tra nhanh bằng `curl` trước khi chạy AI Agent

```bash
# Nạp biến từ .env vào shell trước (nếu chưa export)
set -a && source .env && set +a

curl -i -H "Authorization: $WP_MCP_AUTH_TOKEN"  https://ecocoir.vn/wp-json/wp/v2/users/me
```

- Nếu trả về **`HTTP 200`** kèm thông tin user `seo_agent` → Biến môi trường và quyền xác thực đã sẵn sàng.
- Nếu trả về **`HTTP 401`** dù mật khẩu đúng → Server Apache/LiteSpeed/cPanel (`lsphp`) đang chặn header `Authorization` (hoặc bạn chưa `source .env`). Hãy thêm 2 dòng sau vào đầu file `.htaccess` của WordPress:
  ```apache
  CGIPassAuth On
  SetEnvIf Authorization "(.*)" HTTP_AUTHORIZATION=$1
  ```
