import { useEffect, useRef, useState } from 'preact/hooks';
import type { Me } from '../../shared/rules.ts';

// --- 서버와 주고받기 ---

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(method: string, path: string, data?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: data === undefined ? {} : { 'content-type': 'application/json' },
      body: data === undefined ? null : JSON.stringify(data),
    });
  } catch {
    throw new ApiError(0, 'offline', '인터넷 연결을 확인해 주세요.');
  }
  const out = (await res.json().catch(() => null)) as (T & { error?: string; message?: string }) | null;
  if (res.ok && !res.headers.get('content-type')?.includes('json')) throw new ApiError(503, 'busy', '지금 이용하는 사람이 너무 많아요. 잠시 뒤에 다시 와 주세요.');
  if (!res.ok) throw new ApiError(res.status, out?.error ?? 'server', out?.message ?? '서버에 문제가 생겼어요. 잠시 뒤에 다시 해 주세요.');
  return out as T;
}

export const say = (e: unknown) => (e instanceof ApiError ? e.message : '문제가 생겼어요. 다시 해 주세요.');

// --- 처음 화면에 함께 온 자료 ---

interface Boot {
  me?: Me | null;
  data?: unknown;
  error?: { code: string; message: string };
}
const boot: Boot = JSON.parse(document.getElementById('boot')?.textContent || '{}');
const bootPath = location.pathname;

/** 주소에 맞는 자료를 읽는다. 첫 화면은 HTML에 담겨 온 자료를 바로 쓴다 */
export function useLoad<T>(path: string | null) {
  const first = useRef(true);
  const [state, set] = useState<{ data: T | null; error: ApiError | null }>(() => {
    if (location.pathname === bootPath && (boot.data || boot.error)) {
      const { data, error } = boot;
      delete boot.data;
      delete boot.error;
      return { data: (data as T) ?? null, error: error ? new ApiError(404, error.code, error.message) : null };
    }
    return { data: null, error: null };
  });
  const load = () => {
    if (!path) return;
    api<T>('GET', path).then(
      (data) => set({ data, error: null }),
      (error: ApiError) => set((s) => ({ data: s.data, error })),
    );
  };
  useEffect(() => {
    if (first.current && (state.data || state.error)) {
      first.current = false;
      return;
    }
    first.current = false;
    set({ data: null, error: null });
    load();
  }, [path]);
  return { ...state, put: (data: T) => set({ data, error: null }), reload: load };
}

// --- 여러 화면이 함께 보는 값 ---

function store<T>(value: T) {
  const subs = new Set<(v: T) => void>();
  return {
    get: () => value,
    set(v: T) {
      value = v;
      subs.forEach((f) => f(v));
    },
    use() {
      const [v, set] = useState(value);
      useEffect(() => {
        set(value);
        subs.add(set);
        return () => void subs.delete(set);
      }, []);
      return v;
    },
  };
}

export const me = store<Me | null>(boot.me ?? null);
/** 무언가를 남기면 손님 계정이 생기므로 다시 확인한다 */
export const refreshMe = () => api<Me | null>('GET', '/me').then(me.set, () => {});
if (!('me' in boot)) void refreshMe();

export const toast = store<{ text: string; n: number } | null>(null);
let toastN = 0;
export const tell = (text: string) => toast.set({ text, n: ++toastN });

export const care = store(false);
/** 오류를 알린다. 많이 힘들어 보이는 글이면 도움받을 곳을 보여 준다 */
export const fail = (e: unknown) => {
  if (e instanceof ApiError && e.code === 'care') care.set(true);
  else tell(say(e));
};

// --- 주소 이동 ---

const where = store(location.pathname + location.search);
addEventListener('popstate', () => where.set(location.pathname + location.search));
export const useWhere = () => where.use();
export function go(to: string, replace = false) {
  const move = () => {
    history[replace ? 'replaceState' : 'pushState'](null, '', to);
    where.set(to);
    if (!replace) scrollTo(0, 0);
  };
  move();
}
/** 우리 사이트 안의 링크는 새로 불러오지 않고 화면만 바꾼다 */
export function catchLinks(e: MouseEvent) {
  if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = (e.target as Element).closest?.('a');
  if (!a || a.target || a.hasAttribute('download') || a.origin !== location.origin || a.getAttribute('href')?.startsWith('#')) return;
  e.preventDefault();
  if (a.pathname + a.search !== location.pathname + location.search) go(a.pathname + a.search);
  else scrollTo({ top: 0, behavior: 'smooth' });
}
export const useTitle = (t: string) =>
  useEffect(() => {
    document.title = t;
  }, [t]);

// --- 비밀번호 ---
// 비밀번호와 복구 코드는 이 기기에서 오래 걸리는 계산(PBKDF2)으로 바꾼 뒤 그 값만 보낸다.

const b64 = (b: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(b)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
async function derive(kind: string, handle: string, secret: string) {
  const enc = new TextEncoder();
  const raw = await crypto.subtle.importKey('raw', enc.encode(secret.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  return b64(
    await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(`swayme:v1:${kind}:${handle.trim().toLowerCase()}`), iterations: 310_000 },
      raw,
      256,
    ),
  );
}
export const passwordKey = (handle: string, password: string) => derive('pw', handle, password);
export const recoveryKey = (handle: string, code: string) => derive('rc', handle, code.toUpperCase().replace(/[^A-Z0-9]/g, ''));

const CODE = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32자, 헷갈리는 글자 제외
export const newRecoveryCode = () =>
  [...crypto.getRandomValues(new Uint8Array(16))]
    .map((b) => CODE[b % 32])
    .join('')
    .replace(/(.{4})(?=.)/g, '$1-');

// --- 말 다듬기 ---

export function ago(at: number, now = Date.now()) {
  const m = Math.floor((now - at) / 60_000);
  if (m < 1) return '방금';
  if (m < 60) return `${m}분 전`;
  if (m < 60 * 24) return `${Math.floor(m / 60)}시간 전`;
  if (m < 60 * 24 * 7) return `${Math.floor(m / 1440)}일 전`;
  const d = new Date(at);
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}
export function left(at: number, now = Date.now()) {
  const m = Math.ceil((at - now) / 60_000);
  if (m <= 0) return null;
  if (m < 60) return `${m}분 남음`;
  if (m < 60 * 48) return `${Math.floor(m / 60)}시간 남음`;
  return `${Math.floor(m / 1440)}일 남음`;
}
export const lean = (deg: number, a: string, b: string) =>
  deg === 0 ? '딱 반반' : `‘${deg < 0 ? a : b}’ 쪽으로 ${Math.abs(deg)}°`;

/** 긴 제목은 조금 작게 */
export const fit = (title: string) => {
  const n = [...title].length;
  return { '--fit': n <= 20 ? 1 : n <= 30 ? 0.86 : 0.74 };
};

/** 평균 흔들림으로 보는 유형 */
export function swayType(avg: number) {
  if (avg < 4) return { name: '돌부처', line: '웬만한 말로는 꿈쩍하지 않아요.' };
  if (avg < 11) return { name: '대나무', line: '들을 건 듣고, 금방 제자리로 돌아와요.' };
  if (avg < 22) return { name: '갈대', line: '좋은 말을 들으면 기꺼이 흔들려요.' };
  return { name: '팔랑귀', line: '한마디면 마음이 반대편까지 다녀와요.' };
}

// --- 나누기 ---

export async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const t = document.createElement('textarea');
    t.value = text;
    t.style.position = 'fixed';
    t.style.opacity = '0';
    document.body.append(t);
    t.select();
    const ok = document.execCommand('copy');
    t.remove();
    return ok;
  }
}

export async function shareLink(text: string, path: string) {
  const url = location.origin + path;
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ text, url });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  tell((await copy(`${text}\n${url}`)) ? '링크를 복사했어요. 붙여넣어 보내 주세요.' : '복사하지 못했어요. 주소창의 주소를 보내 주세요.');
}

export async function shareImage(blob: Blob, name: string, text: string, path: string) {
  const file = new File([blob], name, { type: 'image/png' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text: `${text}\n${location.origin}${path}` });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  tell('그림을 저장했어요.');
}
