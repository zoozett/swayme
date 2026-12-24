import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { HANDLE, PASSWORD_MIN, type Me } from '../../shared/rules.ts';
import { api, copy, fail, go, me, newRecoveryCode, passwordKey, recoveryKey, tell, useTitle } from './lib.ts';
import { Toy } from './Stage.tsx';
import { Footer, Header } from './ui.tsx';

/** 로그인한 다음 돌아갈 곳. 우리 사이트 안의 주소만 받는다 */
const next = () => {
  const n = new URLSearchParams(location.search).get('next') ?? '/mine';
  return /^\/(?![/\\])/.test(n) ? n : '/mine';
};
const keep = (path: string) => (location.search ? `${path}${location.search}` : path);

/** 비밀번호를 쓰는 동안 오뚝이는 눈을 감는다 */
function Door({ title, lead, shut, children }: { title: string; lead?: ComponentChildren; shut?: boolean; children: ComponentChildren }) {
  return (
    <>
      <Header on="page" />
      <main class="page door" id="main">
        <svg class="door-toy" viewBox="-130 -296 260 180" width="150" aria-hidden="true">
          <Toy deg={-6} belly="" mood={shut ? 'shut' : 'smile'} />
        </svg>
        <div class="door-in">
          <h1>{title}</h1>
          {lead && <p class="lead">{lead}</p>}
          {children}
        </div>
      </main>
      <Footer />
    </>
  );
}

interface SecretProps {
  label: string;
  value: string;
  set: (v: string) => void;
  auto: 'current-password' | 'new-password';
  focus: (on: boolean) => void;
  hint?: string;
}
function Secret({ label, value, set, auto, focus, hint }: SecretProps) {
  const [show, setShow] = useState(false);
  return (
    <label class="field">
      <span class="label">
        {label} {hint && <i>{hint}</i>}
      </span>
      <span class="secret">
        <input
          {...(show ? { type: 'text' as const } : { type: 'password' as const })}
          name="password"
          autocomplete={auto}
          required
          value={value}
          onInput={(e) => set(e.currentTarget.value)}
          onFocus={() => focus(!show)}
          onBlur={() => focus(false)}
        />
        <button
          type="button"
          class="link"
          onClick={() => {
            setShow(!show);
            focus(false);
          }}
        >
          {show ? '가리기' : '보기'}
        </button>
      </span>
    </label>
  );
}

function Handle({ value, set, fresh }: { value: string; set: (v: string) => void; fresh?: boolean }) {
  const bad = fresh && value.length > 0 && !HANDLE.test(value);
  return (
    <label class="field">
      <span class="label">아이디 {fresh && <i>영문 소문자, 숫자, 밑줄 4~16자</i>}</span>
      <input
        name="username"
        autocomplete="username"
        autocapitalize="none"
        spellcheck={false}
        required
        maxLength={16}
        value={value}
        aria-invalid={bad || undefined}
        onInput={(e) => set(e.currentTarget.value.toLowerCase().trim())}
      />
    </label>
  );
}

function useSubmit(run: () => Promise<void>) {
  const [busy, set] = useState(false);
  return {
    busy,
    submit: async (e: Event) => {
      e.preventDefault();
      if (busy) return;
      set(true);
      try {
        await run();
      } catch (err) {
        fail(err);
      }
      set(false);
    },
  };
}

export function LoginPage() {
  useTitle('로그인 - SwayMe');
  const [handle, setHandle] = useState('');
  const [pw, setPw] = useState('');
  const [shut, setShut] = useState(false);
  const { busy, submit } = useSubmit(async () => {
    me.set(await api<Me>('POST', '/login', { handle, key: await passwordKey(handle, pw) }));
    tell('어서 오세요.');
    go(next(), true);
  });
  return (
    <Door title="로그인" shut={shut} lead={me.use() ? '이 기기에 남긴 기록은 로그인한 아이디로 합쳐져요.' : undefined}>
      <form class="form" onSubmit={submit}>
        <Handle value={handle} set={setHandle} />
        <Secret label="비밀번호" value={pw} set={setPw} auto="current-password" focus={setShut} />
        <button class="btn big" disabled={busy || !handle || !pw} aria-busy={busy}>
          로그인
        </button>
      </form>
      <p class="tail">
        <a href={keep('/join')}>아이디 만들기</a>
        <a href={keep('/recover')}>비밀번호를 잊었어요</a>
      </p>
    </Door>
  );
}

export function JoinPage() {
  useTitle('가입하기 - SwayMe');
  const [handle, setHandle] = useState('');
  const [pw, setPw] = useState('');
  const [ok, setOk] = useState(false);
  const [shut, setShut] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const { busy, submit } = useSubmit(async () => {
    const fresh = newRecoveryCode();
    const [key, recovery] = await Promise.all([passwordKey(handle, pw), recoveryKey(handle, fresh)]);
    me.set(await api<Me>('POST', '/signup', { handle, key, recovery }));
    setCode(fresh);
    scrollTo(0, 0);
  });
  if (code)
    return (
      <Door title="가입했어요" lead="마지막으로 하나만요.">
        <RecoveryCode handle={handle} code={code} done={() => go(next(), true)} />
      </Door>
    );
  return (
    <Door title="아이디 만들기" shut={shut} lead="이메일도 전화번호도 묻지 않아요. 지금까지 남긴 기록은 그대로 이어져요.">
      <form class="form" onSubmit={submit}>
        <Handle value={handle} set={setHandle} fresh />
        <Secret label="비밀번호" hint={`${PASSWORD_MIN}자 이상`} value={pw} set={setPw} auto="new-password" focus={setShut} />
        <label class="check">
          <input type="checkbox" checked={ok} onChange={(e) => setOk(e.currentTarget.checked)} />
          <span>
            만 14세 이상이고, <a href="/terms" target="_blank">이용약관</a>과{' '}
            <a href="/privacy" target="_blank">
              개인정보 처리방침
            </a>
            에 동의해요
          </span>
        </label>
        <button class="btn big" disabled={busy || !ok || !HANDLE.test(handle) || [...pw].length < PASSWORD_MIN} aria-busy={busy}>
          가입하기
        </button>
      </form>
      <p class="tail">
        <a href={keep('/login')}>이미 아이디가 있어요</a>
      </p>
    </Door>
  );
}

export function RecoverPage() {
  useTitle('비밀번호 찾기 - SwayMe');
  const [handle, setHandle] = useState('');
  const [old, setOld] = useState('');
  const [pw, setPw] = useState('');
  const [shut, setShut] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const { busy, submit } = useSubmit(async () => {
    const fresh = newRecoveryCode();
    const [recovery, key, nextRecovery] = await Promise.all([recoveryKey(handle, old), passwordKey(handle, pw), recoveryKey(handle, fresh)]);
    me.set(await api<Me>('POST', '/recover', { handle, recovery, key, nextRecovery }));
    setCode(fresh);
    scrollTo(0, 0);
  });
  if (code)
    return (
      <Door title="비밀번호를 바꿨어요" lead="쓴 코드는 사라졌어요. 새 복구 코드를 저장해 주세요.">
        <RecoveryCode handle={handle} code={code} done={() => go(next(), true)} />
      </Door>
    );
  return (
    <Door title="비밀번호 찾기" shut={shut} lead="가입할 때 저장한 복구 코드로 새 비밀번호를 정해요.">
      <form class="form" onSubmit={submit}>
        <Handle value={handle} set={setHandle} />
        <label class="field">
          <span class="label">복구 코드</span>
          <input
            autocomplete="off"
            autocapitalize="characters"
            spellcheck={false}
            required
            placeholder="ABCD-EFGH-JKLM-NPQR"
            value={old}
            onInput={(e) => setOld(e.currentTarget.value)}
          />
        </label>
        <Secret label="새 비밀번호" hint={`${PASSWORD_MIN}자 이상`} value={pw} set={setPw} auto="new-password" focus={setShut} />
        <button class="btn big" disabled={busy || !handle || old.replace(/[^a-z0-9]/gi, '').length !== 16 || [...pw].length < PASSWORD_MIN} aria-busy={busy}>
          새 비밀번호로 바꾸기
        </button>
      </form>
      <p class="fine">이메일을 받지 않기 때문에, 복구 코드도 잃어버리면 저희도 되찾아 드릴 방법이 없어요.</p>
    </Door>
  );
}

export function RecoveryCode({ handle, code, done }: { handle: string; code: string; done: () => void }) {
  const [saved, setSaved] = useState(false);
  const text = `SwayMe 복구 코드\n아이디: ${handle}\n코드: ${code}\n주소: ${location.origin}/recover\n`;
  return (
    <div class="form">
      <p>
        비밀번호를 잊었을 때 쓰는 <b>복구 코드</b>예요. 이메일을 받지 않아서 이 코드로만 되찾을 수 있어요. 다시 보여 드리지 않으니 지금 저장해 주세요.
      </p>
      <output class="code">{code}</output>
      <div class="row">
        <button
          type="button"
          class="btn soft"
          onClick={async () => {
            tell((await copy(text)) ? '복사했어요. 메모장에 붙여넣어 두세요.' : '복사하지 못했어요. 직접 적어 주세요.');
          }}
        >
          복사하기
        </button>
        <a class="btn soft" download={`swayme-${handle}.txt`} href={`data:text/plain;charset=utf-8,${encodeURIComponent(text)}`}>
          파일로 저장
        </a>
      </div>
      <label class="check">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.currentTarget.checked)} />
        <span>안전한 곳에 저장했어요</span>
      </label>
      <button type="button" class="btn big" disabled={!saved} onClick={done}>
        계속하기
      </button>
    </div>
  );
}
