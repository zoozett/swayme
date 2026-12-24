import { render } from 'preact';
import { useEffect } from 'preact/hooks';
import { AdminPage } from './Admin.tsx';
import { JoinPage, LoginPage, RecoverPage } from './Auth.tsx';
import { DailyPage } from './Daily.tsx';
import { AboutPage, ContactPage, PrivacyPage, TermsPage } from './Info.tsx';
import { catchLinks, useWhere } from './lib.ts';
import { MinePage } from './Mine.tsx';
import { NewPage } from './New.tsx';
import { PlazaPage } from './Plaza.tsx';
import { QuestionPage } from './Question.tsx';
import { Care, Gone, Toasts } from './ui.tsx';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import '@fontsource-variable/hahmlet/index.css';
import './fonts/ui.css'; // 나중에 적은 것이 먼저 쓰인다
import './style.css';

function Route({ path }: { path: string }) {
  const q = /^\/q\/(\w{4,20})$/.exec(path);
  if (q) return <QuestionPage key={q[1]} id={q[1]!} />;
  const d = /^\/d\/(\d{1,5})$/.exec(path);
  if (d) return <DailyPage key={d[1]} no={Number(d[1])} />;
  switch (path) {
    case '/':
      return <DailyPage key="today" no={null} />;
    case '/new':
      return <NewPage />;
    case '/plaza':
      return <PlazaPage />;
    case '/mine':
      return <MinePage />;
    case '/login':
      return <LoginPage />;
    case '/join':
      return <JoinPage />;
    case '/recover':
      return <RecoverPage />;
    case '/about':
      return <AboutPage />;
    case '/terms':
      return <TermsPage />;
    case '/privacy':
      return <PrivacyPage />;
    case '/contact':
      return <ContactPage />;
    case '/admin':
      return <AdminPage />;
    default:
      return <Gone message="주소가 바뀌었거나 없는 페이지예요." />;
  }
}

function App() {
  const path = useWhere().split('?')[0]!.replace(/(.)\/+$/, '$1');
  useEffect(() => {
    document.addEventListener('click', catchLinks);
    return () => document.removeEventListener('click', catchLinks);
  }, []);
  return (
    <>
      <a class="skip" href="#main">
        본문으로 건너뛰기
      </a>
      <Route path={path} />
      <Toasts />
      <Care />
    </>
  );
}

const root = document.getElementById('app')!;
root.textContent = '';
render(<App />, root);
