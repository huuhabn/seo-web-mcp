# Thiết lập `WP_MCP_AUTH_TOKEN`

Hướng dẫn cấu hình biến môi trường `WP_MCP_AUTH_TOKEN` trên macOS cho Codex, Antigravity, Cursor và CI/CD.

---

## Bước 1: Mã hóa Base64

Dùng `printf '%s'` thay cho `echo` để tránh ký tự xuống dòng `\n` gây lỗi `401 Unauthorized`:

```bash
printf '%s' 'seo_agent:xxxx xxxx xxxx xxxx xxxx xxxx' | base64
```

Kết quả có dạng: `c2VvX2FnZW50Onh4eHggeHh4eCAuLi4=`

---

## Bước 2: Đặt biến môi trường

### Cách 1: Đặt vĩnh viễn trong `~/.zshrc` (khuyên dùng)

```bash
echo 'export WP_MCP_AUTH_TOKEN="Basic c2VvX2FnZW50Onh4eHggeHh4eCAuLi4="' >> ~/.zshrc
source ~/.zshrc
echo "$WP_MCP_AUTH_TOKEN"
```

Lưu ý: Nếu dùng app giao diện (Cursor, Codex Desktop, Antigravity IDE), hãy thoát hẳn (`Cmd + Q`) rồi mở lại để nạp biến mới.

### Cách 2: Đặt tạm cho phiên Terminal hiện tại

```bash
export WP_MCP_AUTH_TOKEN="Basic $(printf '%s' 'seo_agent:xxxx xxxx xxxx xxxx xxxx xxxx' | base64)"
```

### Cách 3: Trên GitHub Actions

Vào GitHub Repo → Settings → Secrets and variables → Actions → New repository secret:

- Name: `WP_MCP_AUTH_TOKEN`
- Secret: `Basic c2VvX2FnZW50Onh4eHggeHh4eCAuLi4=`

---

## Bước 3: Khớp `Basic` vs `Bearer` trong cấu hình MCP

WordPress Application Passwords dùng header `Authorization: Basic <base64>` (chỉ dùng `Bearer` khi site cài plugin JWT/OAuth riêng).

OpenAI Codex (`~/.codex/config.toml`): dùng `env_http_headers` vì `WP_MCP_AUTH_TOKEN` đã có sẵn tiền tố `Basic`:

```toml
[mcp_servers.wordpress]
url = "https://your-wp-site.com/wp-json/mcp/mcp-adapter-default-server"
env_http_headers = { Authorization = "WP_MCP_AUTH_TOKEN" }
```

Cursor (`~/.cursor/mcp.json`):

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

## Kiểm tra nhanh bằng `curl`

```bash
set -a && source .env && set +a
curl -i -H "Authorization: $WP_MCP_AUTH_TOKEN" https://ecocoir.vn/wp-json/wp/v2/users/me
```

- `HTTP 200` kèm thông tin user `seo_agent`: cấu hình hợp lệ.
- `HTTP 401` dù mật khẩu đúng: Apache/LiteSpeed (`lsphp`) đang chặn header `Authorization`. Thêm 2 dòng sau vào đầu file `.htaccess`:
  ```apache
  CGIPassAuth On
  SetEnvIf Authorization "(.*)" HTTP_AUTHORIZATION=$1
  ```
