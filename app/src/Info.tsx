import { useState } from 'preact/hooks';
import { LIMITS } from '../../shared/rules.ts';
import { api, tell, useTitle } from './lib.ts';
import { Act, Counter, Page } from './ui.tsx';

export function AboutPage() {
  useTitle('SwayMe는 이런 곳이에요 - SwayMe');
  return (
    <Page title="고민에는 점수보다 한마디가 필요해요" lead="SwayMe는 ‘나 좀 설득해 줘’라는 뜻이에요. 고민을 오뚝이로 세워 두면, 사람들이 한마디로 밀고, 정하는 건 나예요." narrow>
      <div class="prose">
        <h2>각도는 무슨 뜻인가요?</h2>
        <p>
          지금 내 마음이 한쪽으로 기운 정도예요. 0°는 딱 반반, 45°는 거의 정한 상태예요. 누군가의 말을 듣고 오뚝이를 다시 기울이면 그 차이가 ‘흔들린 만큼’으로 기록돼요.
        </p>
        <h2>투표랑 뭐가 달라요?</h2>
        <p>투표는 남들이 어느 쪽을 고르는지 알려 줘요. SwayMe는 어떤 말이 내 마음을 움직였는지 알려 줘요. 백 명이 밀어도 내가 안 흔들리면 0°예요.</p>
        <h2>AI가 대신 정해 주나요?</h2>
        <p>
          아니요. AI 변호인은 내가 기운 쪽의 반대편에서 한두 마디를 할 뿐이에요. 점수도 추천도 하지 않아요. AI가 쓴 말에는 언제나 ‘AI 변호인’이라고 적혀 있고, 사실과 다를 수 있어요.
        </p>
        <h2>누가 내 고민을 볼 수 있나요?</h2>
        <p>
          따로 고르지 않으면 링크를 받은 사람만 볼 수 있고, 검색에도 나오지 않아요. 다만 링크를 받은 사람이 다른 사람에게 다시 보낼 수는 있어요. 광장에도 올리기를 고르면 누구나 볼 수 있어요.
        </p>
        <h2>오늘의 고민은 누가 쓰나요?</h2>
        <p>SwayMe가 하루에 하나씩 준비해요. ‘SwayMe’라고 적힌 한마디도 저희가 써 둔 말이고, 나머지는 다녀간 사람들이 보탠 말이에요.</p>
        <h2>링크 하나로 고민을 시작할 수 있어요</h2>
        <p>
          주소 뒤에 고민과 선택지를 붙이면 채워진 채로 열려요. 블로그나 다른 서비스에서 버튼으로 걸어 둘 수 있어요.
          <code>{`${location.origin}/new?q=고민&a=왼쪽&b=오른쪽`}</code>
        </p>
      </div>
      <div class="row">
        <a class="btn" href="/new">
          고민 올리기
        </a>
        <a class="btn soft" href="/">
          오늘의 고민
        </a>
      </div>
    </Page>
  );
}

export function TermsPage() {
  useTitle('이용약관 - SwayMe');
  return (
    <Page title="이용약관" lead="2026년 12월 25일부터 적용돼요." narrow>
      <div class="prose">
        <h2>1. SwayMe가 하는 일</h2>
        <p>고민을 올리고, 다른 사람의 한마디를 듣고, 마음이 움직인 정도를 기록하는 서비스예요. 지금은 모두 무료예요.</p>
        <h2>2. 결정은 이용자의 몫이에요</h2>
        <p>
          한마디는 다른 이용자와 AI의 의견일 뿐, 전문가의 조언이 아니에요. 건강, 법률, 투자처럼 중요한 일은 꼭 전문가와 상의해 주세요. 여기서 본 말을 따라 내린 결정과 그 결과는 이용자의 책임이에요.
        </p>
        <h2>3. 올리면 안 되는 것</h2>
        <ul>
          <li>욕설, 혐오, 따돌림, 성적인 내용</li>
          <li>다른 사람을 알아볼 수 있는 정보나 연락처</li>
          <li>자해나 범죄를 부추기는 말</li>
          <li>투자 권유, 광고, 도배</li>
          <li>다른 사람의 권리를 해치는 내용</li>
        </ul>
        <p>이런 글은 알리지 않고 가리거나 지울 수 있고, 되풀이되면 이용을 막을 수 있어요. 여러 사람이 신고한 글은 확인하기 전에 먼저 가려져요.</p>
        <h2>4. 내가 쓴 글</h2>
        <p>
          글의 권리는 쓴 사람에게 있어요. SwayMe는 서비스 안에서 보여 주는 데에만 써요. 언제든 직접 지울 수 있고, 탈퇴하면 모두 지워져요. 고민을 지우면 거기 달린 다른 사람의 한마디도 함께 지워져요.
        </p>
        <h2>5. 계정</h2>
        <p>만 14세 이상만 가입할 수 있어요. 비밀번호와 복구 코드는 스스로 지켜 주세요. 이메일을 받지 않아서, 둘 다 잃어버리면 계정을 되찾을 수 없어요.</p>
        <h2>6. 서비스가 멈추거나 바뀔 때</h2>
        <p>
          점검이나 장애로 잠시 멈출 수 있고, 기능이 바뀌거나 서비스를 끝낼 수도 있어요. 서비스를 끝낼 때는 30일 전에 첫 화면에서 알릴게요. 무료 서비스라서, 고의나 큰 잘못이 아니라면 멈춤으로 생긴 손해는 책임지기 어려워요.
        </p>
        <h2>7. 다툼이 생기면</h2>
        <p>대한민국 법을 따르고, 먼저 문의하기로 이야기를 나눠 풀려고 노력할게요.</p>
      </div>
    </Page>
  );
}

export function PrivacyPage() {
  useTitle('개인정보 처리방침 - SwayMe');
  return (
    <Page title="개인정보 처리방침" lead="2026년 12월 25일부터 적용돼요. 필요한 것만 받고, 떠나면 지워요." narrow>
      <div class="prose">
        <h2>1. 무엇을 저장하나요?</h2>
        <table>
          <thead>
            <tr>
              <th>언제</th>
              <th>무엇을</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>구경만 할 때</td>
              <td>저장하지 않아요. 쿠키도 만들지 않아요.</td>
            </tr>
            <tr>
              <td>기울이거나 글을 남길 때</td>
              <td>자동으로 만든 별명, 남긴 내용과 시각, 이 기기를 알아보는 쿠키 1개</td>
            </tr>
            <tr>
              <td>가입할 때</td>
              <td>아이디, 별명, 비밀번호와 복구 코드의 확인값. 원래 비밀번호와 복구 코드는 서버로 보내지 않아요.</td>
            </tr>
            <tr>
              <td>문의할 때</td>
              <td>문의 내용, 답장받을 연락처(적은 경우에만)</td>
            </tr>
            <tr>
              <td>글을 남기거나 로그인할 때</td>
              <td>IP 주소를 되돌릴 수 없는 값으로 바꿔서 저장해요. 이 값은 날마다 달라져요.</td>
            </tr>
          </tbody>
        </table>
        <h2>2. 어디에 쓰나요?</h2>
        <p>고민과 한마디를 보여 주고, 다시 왔을 때 내 기록을 이어 주고, 도배와 부정 이용을 막고, 문의에 답하는 데에만 써요. 광고에 쓰지 않아요.</p>
        <h2>3. 언제 지우나요?</h2>
        <ul>
          <li>회원: 탈퇴하는 즉시 지워요. 직접 지운 글도 바로 지워요.</li>
          <li>가입하지 않은 사람: 마지막으로 쓴 뒤 180일 정도가 지나면 남긴 글까지 지워요. ‘내 기록’에서 바로 지울 수도 있어요.</li>
          <li>IP 주소를 바꾼 값: 하루가 지나면 쓸모가 없어지고 곧 지워요. 신고할 때 함께 저장된 값은 신고 기록과 함께 남아요.</li>
          <li>장애에 대비한 데이터베이스 백업에는 지운 내용이 최대 30일 더 남아 있을 수 있어요.</li>
        </ul>
        <h2>4. 다른 곳에 주나요?</h2>
        <p>법에 따라 요구받은 경우가 아니면 누구에게도 주지 않아요. 다만 서비스를 돌리기 위해 아래 회사의 서버를 이용해요.</p>
        <table>
          <tbody>
            <tr>
              <th>맡기는 곳</th>
              <td>Cloudflare, Inc. (미국, privacyquestions@cloudflare.com)</td>
            </tr>
            <tr>
              <th>맡기는 일</th>
              <td>서버 운영, 데이터 저장, AI 처리</td>
            </tr>
            <tr>
              <th>옮겨지는 정보</th>
              <td>위 1번의 모든 항목</td>
            </tr>
            <tr>
              <th>언제, 어떻게</th>
              <td>서비스를 이용할 때마다 암호화된 통신으로 미국을 비롯한 Cloudflare의 데이터 센터로 보내져요.</td>
            </tr>
            <tr>
              <th>보관 기간</th>
              <td>위 3번과 같아요.</td>
            </tr>
          </tbody>
        </table>
        <p>정보가 나라 밖으로 옮겨지는 것을 원하지 않으면 글을 남기거나 가입하지 않으면 돼요. 구경은 그대로 할 수 있어요.</p>
        <h2>5. AI는 무엇을 보나요?</h2>
        <p>
          ‘AI 변호인 부르기’를 누르면 그 고민의 제목, 사정, 선택지가 Cloudflare의 AI로 보내져요. 오늘의 고민에 보탠 한마디와 광장에 올리는 글은 공개해도 되는 내용인지 AI로 먼저 확인해요. 별명이나 아이디는 보내지 않아요.
        </p>
        <h2>6. 내 정보를 보고, 고치고, 지우려면</h2>
        <p>
          <a href="/mine">내 기록</a>에서 직접 할 수 있어요. 어려우면 <a href="/contact">문의하기</a>로 알려 주세요. 만 14세 미만은 가입할 수 없고, 가입한 사실을 알게 되면 계정을 지워요.
        </p>
        <h2>7. 개인정보 보호책임자</h2>
        <p>
          SwayMe 운영자. <a href="/contact">문의하기</a>로 연락해 주세요.
        </p>
        <p>
          다른 기관의 도움이 필요하면 개인정보침해 신고센터(국번 없이 118), 개인정보 분쟁조정위원회(1833-6972)에 문의할 수 있어요.
        </p>
        <h2>8. 내용이 바뀌면</h2>
        <p>바뀌기 7일 전에, 이용자에게 불리하게 바뀔 때는 30일 전에 첫 화면에서 알릴게요.</p>
      </div>
    </Page>
  );
}

export function ContactPage() {
  useTitle('문의하기 - SwayMe');
  const [body, setBody] = useState('');
  const [replyTo, setReplyTo] = useState('');
  const [sent, setSent] = useState(false);
  if (sent)
    return (
      <Page title="잘 받았어요" lead={replyTo ? '확인하고 적어 주신 곳으로 답장할게요.' : '확인할게요. 알려 주셔서 고마워요.'} narrow>
        <a class="btn" href="/">
          첫 화면으로
        </a>
      </Page>
    );
  return (
    <Page title="문의하기" lead="불편한 점, 신고할 일, 하고 싶은 말 모두 좋아요." narrow>
      <div class="form">
        <label class="field">
          <span class="label">내용</span>
          <textarea rows={7} maxLength={LIMITS.letter} value={body} onInput={(e) => setBody(e.currentTarget.value)} />
          <Counter value={body} max={LIMITS.letter} />
        </label>
        <label class="field">
          <span class="label">
            답장받을 이메일 <i>답장이 필요할 때만</i>
          </span>
          <input type="email" autocomplete="email" maxLength={LIMITS.replyTo} value={replyTo} onInput={(e) => setReplyTo(e.currentTarget.value)} />
        </label>
        <Act
          class="btn big"
          disabled={[...body.trim()].length < 5}
          run={async () => {
            await api('POST', '/letter', { body, replyTo });
            tell('보냈어요.');
            setSent(true);
          }}
        >
          보내기
        </Act>
      </div>
    </Page>
  );
}
