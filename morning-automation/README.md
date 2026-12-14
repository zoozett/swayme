# 아침 업무 자동 점검 (Morning Automation)

매일 아침 Claude Code가 아래를 점검하고 **오늘의 브리핑**을 만들어 줍니다.

| 대상 | 방식 | 하는 일 |
|---|---|---|
| 하이웍스 메일 | IMAP 스크립트 (안 되면 웹메일) | 자재 발주 승인 / 선박 부킹 / 견적 메일 분류 |
| 플로우(Flow) | 크롬 (Claude in Chrome) | 팀원 메시지 중 답장할 것 정리, **제품별 프로젝트방 현황**(단계·변화·마감·정체) 추적 |
| 알리바바 | 크롬 | 업체 답변, 견적(단가·MOQ·납기) 정리 |
| WeChat | Claude 데스크톱 앱의 컴퓨터 사용 | 업체 답변 **읽기만** 함 |
| 회사 SCM / ERP / 결재 | 크롬 | 결재 대기 확인, **승인한 견적만** SCM에 등록 |

> 원칙: **읽기와 정리는 자동, 등록·답장·승인처럼 무언가를 바꾸는 작업은 반드시 사람이 확인한 뒤**에 합니다.

---

## 1. 설치 (처음 한 번, 약 20분)

### 1-1. 프로그램 설치
1. **Git for Windows**: https://git-scm.com/download/win (Claude Code에 필요)
2. **Python 3.11 이상**: https://www.python.org/downloads/ (설치 시 "Add python.exe to PATH" 체크)
3. **Claude Code**: PowerShell을 열고
   ```powershell
   irm https://claude.ai/install.ps1 | iex
   ```
   설치 후 `claude` 를 실행해 로그인합니다.
4. **Claude 데스크톱 앱** (WeChat 화면 확인용): https://claude.ai/download
5. **Claude in Chrome 확장 프로그램**: 크롬 웹스토어에서 "Claude" 검색 후 설치하고 로그인합니다.

### 1-2. 이 폴더 받기
```powershell
cd $HOME\Documents
git clone -b claude/practical-feynman-g1yxbk https://github.com/zoozett/swayme.git
cd swayme\morning-automation
```

### 1-3. 설정 파일 만들기
```powershell
copy config.example.json config.json
copy .env.example .env
notepad .env
```
`.env` 에 하이웍스 메일 주소와 비밀번호를 넣습니다. 이 파일은 git에 올라가지 않습니다 (`.gitignore` 처리).

### 1-4. 크롬에 미리 로그인
크롬에서 아래 사이트에 **로그인 상태를 유지**해 둡니다. Claude는 로그인된 크롬을 그대로 씁니다.
- 플로우 웹 (https://flow.team/main.act) — 메신저와 제품별 프로젝트방을 모두 확인
- 알리바바 (message.alibaba.com)
- 하이웍스 웹메일
- 회사 SCM, ERP, 결재 시스템

그다음 `config.json` 의 `web_urls` 에 SCM/ERP/결재 주소를 적어 넣습니다.

---

## 2. 하이웍스 IMAP 확인

```powershell
python scripts\hiworks_mail.py --hours 24
```

- **성공**: 메일 목록이 분류되어 나오면 끝입니다.
- **로그인 실패**: 하이웍스 웹메일 → 환경설정 → POP3/IMAP 설정에서 IMAP 사용을 켭니다. 메뉴가 없거나 막혀 있으면 회사 관리자가 차단한 것입니다. 이 경우 Claude가 **크롬으로 웹메일을 직접 읽도록** 자동으로 바뀌니 그대로 써도 됩니다.
- **서버 주소 오류**: 하이웍스 IMAP 설정 화면에 나오는 서버 주소를 `config.json` 의 `imap.host` 에 넣습니다.

---

## 3. 처음 하루: SCM 견적 등록 화면 학습

SCM 등록 항목은 Claude가 직접 화면을 보고 파악합니다. 처음 한 번만:

```powershell
claude --chrome
```
실행 후 입력:
```
/scm-learn
```
Claude가 SCM의 견적 등록 화면을 열어 항목을 읽고 `docs/scm-fields.md` 에 정리합니다. **실제 등록은 하지 않습니다.** 정리된 내용이 맞는지 확인해 주세요.

---

## 4. 매일 아침 실행

### 수동 실행 (처음 1~2주 권장)
`run_morning.bat` 를 더블클릭하거나:
```powershell
claude --chrome "/morning-check"
```
결과는 화면과 `reports\브리핑_YYYY-MM-DD.md` 에 저장됩니다.

WeChat은 **Claude 데스크톱 앱**에서 아래처럼 요청합니다 (컴퓨터 사용 기능):
```
WeChat을 열어서 어제 이후 업체들이 보낸 답변을 읽기만 하고 정리해 줘.
견적이 있으면 업체명/품목/단가/통화/MOQ/납기를 표로 만들어
morning-automation\data\quotes\wechat_오늘날짜.json 으로 저장해 줘. 답장은 하지 마.
```

### 견적 SCM 등록 (확인 후)
브리핑의 견적 표를 확인하고:
```
/scm-register
```
Claude가 등록할 내용을 한 건씩 보여주고, **"승인"이라고 답한 건만** 등록합니다.

### 매일 자동 실행 (익숙해지면)
1. Windows 검색 → "작업 스케줄러" 열기
2. **기본 작업 만들기** → 이름: `아침 업무 점검`
3. 트리거: 매일, 오전 8:30
4. 동작: 프로그램 시작 → `run_morning.bat` 의 전체 경로 선택
5. 마침

PC가 켜져 있고 Windows에 로그인된 상태여야 합니다. 출근해서 열려 있는 창의 브리핑을 확인하면 됩니다.

---

## 5. 파일 구성

```
morning-automation/
├─ README.md                 ← 이 가이드
├─ CLAUDE.md                 ← Claude가 지키는 규칙 (자동으로 읽음)
├─ config.example.json       ← 키워드, 주소 설정 (복사해서 config.json)
├─ .env.example              ← 하이웍스 계정 (복사해서 .env)
├─ run_morning.bat           ← 아침 실행 파일
├─ scripts/hiworks_mail.py   ← 하이웍스 메일 읽기 (읽음 표시 안 함)
├─ .claude/commands/
│   ├─ morning-check.md      ← /morning-check : 아침 점검
│   ├─ scm-learn.md          ← /scm-learn     : SCM 등록 화면 학습 (처음 한 번)
│   └─ scm-register.md       ← /scm-register  : 승인한 견적 SCM 등록
├─ docs/scm-fields.md        ← SCM 등록 항목 (Claude가 작성)
├─ data/quotes/              ← 수집한 견적 (git에 안 올라감)
├─ data/flow/products.json   ← 플로우 제품별 현황 (매일 갱신, git에 안 올라감)
└─ reports/                  ← 매일 브리핑 (git에 안 올라감)
```

## 6. 주의사항
- 회사 데이터를 외부 AI 서비스로 보내는 것이 사내 규정상 괜찮은지 IT팀에 확인하세요.
- WeChat은 자동 발송 시 계정 제재 위험이 있어 **읽기만** 합니다.
- 비밀번호는 `.env` 에만 두고 채팅창에 붙여 넣지 마세요.
- 화면이 잠기거나 절전 모드면 크롬·화면 조작이 동작하지 않습니다.
