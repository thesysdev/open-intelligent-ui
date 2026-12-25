import requests

api_key = "sk-4db3edf0e3aa41cc831d0b515b6b9c4e"
url = "https://api.deepseek.com/files"

# 注意：purpose 必须放在 file 之前（用 data 和 files 分开传即可满足）
with open("result.pdf", "rb") as f:
    resp = requests.post(
        url,
        headers={"Authorization": f"Bearer {api_key}"},
        data={"purpose": "text_recognition"},   # 文档用 text_recognition 或 rich_layout_recognition
        files={"file": f}
    )

resp.raise_for_status()
file_id = resp.json()["id"]
print(file_id)  # 类似 file-api-xxxxxxxx