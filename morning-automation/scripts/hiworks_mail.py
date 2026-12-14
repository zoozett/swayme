"""하이웍스 메일을 IMAP으로 읽어 업무 분류별로 정리합니다.

- 받은편지함을 읽기 전용으로 엽니다 (읽음 표시가 바뀌지 않음).
- 외부 패키지 없이 Python 표준 라이브러리만 씁니다.

사용법:
    python scripts/hiworks_mail.py --hours 24
    python scripts/hiworks_mail.py --hours 72 --json   # 결과를 reports/mail_YYYY-MM-DD.json 으로도 저장
"""

from __future__ import annotations

import argparse
import email
import imaplib
import json
import os
import re
import sys
from datetime import datetime, timedelta, timezone
from email.header import decode_header, make_header
from email.utils import parsedate_to_datetime, parseaddr
from html import unescape
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SNIPPET_LEN = 600


def load_env(path: Path) -> None:
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def load_config() -> dict:
    for name in ("config.json", "config.example.json"):
        path = ROOT / name
        if path.exists():
            return json.loads(path.read_text(encoding="utf-8"))
    raise SystemExit("config.json 이 없습니다. config.example.json 을 복사해 만드세요.")


def decode(value: str | None) -> str:
    if not value:
        return ""
    try:
        return str(make_header(decode_header(value)))
    except Exception:
        return value


def html_to_text(html: str) -> str:
    html = re.sub(r"(?is)<(script|style).*?</\1>", " ", html)
    html = re.sub(r"(?i)<br\s*/?>|</p>|</div>|</tr>", "\n", html)
    return unescape(re.sub(r"<[^>]+>", " ", html))


def extract_body(msg: email.message.Message) -> tuple[str, list[str]]:
    plain, html, attachments = "", "", []
    for part in msg.walk() if msg.is_multipart() else [msg]:
        if part.get_content_maintype() == "multipart":
            continue
        filename = part.get_filename()
        if filename or "attachment" in str(part.get("Content-Disposition", "")).lower():
            attachments.append(decode(filename) or "(이름 없음)")
            continue
        payload = part.get_payload(decode=True)
        if payload is None:
            continue
        charset = part.get_content_charset() or "utf-8"
        try:
            text = payload.decode(charset, errors="replace")
        except LookupError:
            text = payload.decode("cp949", errors="replace")
        if part.get_content_type() == "text/plain" and not plain:
            plain = text
        elif part.get_content_type() == "text/html" and not html:
            html = text
    body = plain or html_to_text(html)
    body = re.sub(r"[ \t\r\f\v]+", " ", body)
    body = re.sub(r"\n\s*\n+", "\n", body).strip()
    return body, attachments


def classify(subject: str, body: str, sender: str, config: dict) -> list[str]:
    text = f"{subject}\n{body[:2000]}".lower()
    found = []
    for category, keywords in config.get("mail_categories", {}).items():
        for kw in keywords:
            kw_l = kw.lower()
            # 짧은 영문 약어(PO, BL, PI, CY 등)는 단어 단위로만 매칭
            if re.fullmatch(r"[a-z/]{1,3}", kw_l):
                if re.search(rf"(?<![a-z]){re.escape(kw_l)}(?![a-z])", text):
                    found.append(category)
                    break
            elif kw_l in text:
                found.append(category)
                break
    if not found and any(s.lower() in sender.lower() for s in config.get("ignore_senders", [])):
        found.append("광고·알림")
    return found or ["기타"]


def fetch(hours: int, config: dict) -> list[dict]:
    user = os.environ.get("HIWORKS_USER")
    password = os.environ.get("HIWORKS_PASSWORD")
    if not user or not password:
        raise SystemExit(".env 에 HIWORKS_USER, HIWORKS_PASSWORD 를 입력하세요.")

    imap_cfg = config.get("imap", {})
    since_dt = datetime.now(timezone.utc) - timedelta(hours=hours)
    # IMAP SINCE 는 날짜 단위라 하루 여유를 두고 받은 뒤 시간으로 다시 거릅니다.
    since_str = (since_dt - timedelta(days=1)).strftime("%d-%b-%Y")

    results = []
    with imaplib.IMAP4_SSL(imap_cfg.get("host", "imaps.hiworks.com"), int(imap_cfg.get("port", 993))) as conn:
        try:
            conn.login(user, password)
        except imaplib.IMAP4.error as exc:
            raise SystemExit(
                f"IMAP 로그인 실패: {exc}\n"
                "하이웍스 웹메일 > 환경설정 > POP3/IMAP 에서 IMAP 사용을 켰는지, 서버 주소가 맞는지 확인하세요."
            )
        status, _ = conn.select(imap_cfg.get("mailbox", "INBOX"), readonly=True)
        if status != "OK":
            raise SystemExit("받은편지함을 열 수 없습니다.")
        _, data = conn.search(None, "SINCE", since_str)
        ids = data[0].split()
        for msg_id in reversed(ids):
            _, msg_data = conn.fetch(msg_id, "(BODY.PEEK[])")
            raw = next((p[1] for p in msg_data if isinstance(p, tuple)), None)
            if raw is None:
                continue
            msg = email.message_from_bytes(raw)
            try:
                received = parsedate_to_datetime(msg.get("Date"))
                if received.tzinfo is None:
                    received = received.replace(tzinfo=timezone.utc)
            except Exception:
                received = None
            if received and received < since_dt:
                continue
            name, addr = parseaddr(decode(msg.get("From")))
            subject = decode(msg.get("Subject"))
            body, attachments = extract_body(msg)
            results.append(
                {
                    "received_at": received.astimezone().strftime("%Y-%m-%d %H:%M") if received else "",
                    "from_name": name,
                    "from_addr": addr,
                    "subject": subject,
                    "categories": classify(subject, body, addr, config),
                    "attachments": attachments,
                    "snippet": body[:SNIPPET_LEN],
                }
            )
    return results


def print_summary(mails: list[dict]) -> None:
    groups: dict[str, list[dict]] = {}
    for m in mails:
        cat = "사기 의심" if "사기 의심" in m["categories"] else m["categories"][0]
        groups.setdefault(cat, []).append(m)
    order = ["사기 의심", "자재 발주 승인", "선박 부킹", "견적", "결재 요청", "기타", "광고·알림"]
    print(f"총 {len(mails)}통")
    for cat in order + [c for c in groups if c not in order]:
        if cat not in groups:
            continue
        print(f"\n## {cat} ({len(groups[cat])})")
        for m in groups[cat]:
            att = f"  [첨부 {len(m['attachments'])}]" if m["attachments"] else ""
            print(f"- {m['received_at']} | {m['from_name'] or m['from_addr']} | {m['subject']}{att}")


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description="하이웍스 메일 아침 점검")
    parser.add_argument("--hours", type=int, default=24, help="최근 몇 시간 메일을 볼지 (기본 24)")
    parser.add_argument("--json", action="store_true", help="reports/mail_YYYY-MM-DD.json 으로 저장")
    args = parser.parse_args()

    load_env(ROOT / ".env")
    config = load_config()
    mails = fetch(args.hours, config)
    print_summary(mails)

    if args.json:
        out = ROOT / "reports" / f"mail_{datetime.now():%Y-%m-%d}.json"
        out.parent.mkdir(exist_ok=True)
        out.write_text(json.dumps(mails, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"\n저장: {out}")


if __name__ == "__main__":
    main()
