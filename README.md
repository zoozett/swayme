# SwayMe

나 좀 설득해 줘. 고민을 오뚝이로 세워 두면 친구들이 한마디로 밀고, 정하는 건 나.

- 서비스: https://swayme.pages.dev
- 기획서: [docs/PLAN.md](docs/PLAN.md)

## 구조

| 폴더 | 내용 |
|---|---|
| `app/` | 화면 (Preact, Vite). `Stage.tsx`가 오뚝이 무대, `toy.ts`가 모양과 움직임 |
| `server/` | 서버 (Cloudflare Pages Functions). `index.ts`에 주소 목록이 있음 |
| `shared/` | 화면과 서버가 함께 쓰는 규칙과 글자 수 제한, 금지어 |
| `content/daily.md` | 오늘의 고민. 글만 고치면 됨 |
| `migrations/` | 데이터베이스(D1) 구조 |
| `index.html` | 예전 주소(zoozett.github.io/swayme)에서 새 주소로 보내는 안내. GitHub Pages가 꺼져 있어 지금은 쓰이지 않음 |

## 내 컴퓨터에서 보기

```bash
npm install
```

```bash
npm run dev
```

http://localhost:8788 에서 열립니다. AI는 정해진 말을 돌려주는 가짜로 돕니다.

```bash
npm test
```

```bash
npm run test:e2e
```

브라우저 테스트와 `npm run og`는 [Playwright](https://playwright.dev)가 설치된 곳에서 돕니다.

화면 문구를 많이 바꿨으면 `npm run fonts`, 오뚝이 모양을 바꿨으면 `npm run og`로 글꼴과 공유 그림을 다시 만듭니다.

## 배포

Cloudflare Pages 프로젝트 `swayme`에 `dist` 폴더를 올립니다. 필요한 값은 `wrangler.jsonc`에 있고, 비밀 키 `PEPPER`만 Cloudflare 프로젝트 설정에 들어 있습니다. **`PEPPER`를 바꾸거나 지우면 모든 회원이 로그인할 수 없게 됩니다.**

GitHub에 올릴 때마다 자동으로 배포하려면 Cloudflare 대시보드의 Workers & Pages > swayme > Settings > Build에서 이 저장소를 연결합니다. 빌드 명령은 `npm run build`, 결과 폴더는 `dist`입니다.

데이터베이스 구조를 바꿀 때는 `migrations/`에 새 파일을 더하고, 배포하기 전에 적용합니다.

```bash
npx wrangler d1 migrations apply swayme --remote
```

## 운영

`/admin`은 운영자 권한이 있는 계정에만 열립니다. 가입한 뒤 D1 콘솔에서 권한을 줍니다.

```sql
UPDATE users SET role = 'admin' WHERE handle = '가입한 아이디';
```

## 글꼴

[Hahmlet](https://github.com/hyper-type/hahmlet)과 [Pretendard](https://github.com/orioncactus/pretendard)를 씁니다. 둘 다 SIL Open Font License 1.1입니다.
