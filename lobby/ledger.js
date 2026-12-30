// 전시용 기록부야. 보이는 글자와 그림만 두고 실제 대화는 읽지 않아.
const folder = `<svg class="ld-folder" viewBox="0 0 42 36" stroke-width="1.65">
  <path fill="var(--lit)" d="M3 30V7Q3 5 5 5H15L19 9H35Q37 9 37 11V30Z"/>
  <path fill="var(--card)" d="M7 24L8 10L31 5L34 24ZM8 25L7 13L33 10L35 25"/>
  <path fill="currentColor" d="M2.8 31L6 16Q6.4 14.8 8 14.8H38Q40 14.8 39.4 17L36 31Z"/>
  <path stroke="var(--card)" d="M10 20H17"/>
  <path stroke="none" fill="var(--blue)" d="M22 8L29 6L30 11L23 12Z"/>
  <path stroke="none" fill="var(--ld-star)" d="M29 17Q29.8 21 33.8 22Q29.8 23 29 27Q28.2 23 24.2 22Q28.2 21 29 17Z"/>
</svg>`;

export function mountLedger(container) {
  container.inert = true;
  container.setAttribute('aria-hidden', 'true');
  container.innerHTML = `
    <div class="ld-tabs"><span>최근</span><span>책갈피</span><span>휴지통</span></div>
    <div class="ld-sheet">
      <div class="ld-bar">
        ${folder}<strong>대화 기록부</strong><span class="ld-total">총 1개</span>
        <span class="ld-group">묶기</span>
        <b class="ld-sort">
          <svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l3.4 2"/></svg>
          최근
          <svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>
        </b>
        <span class="ld-rule"></span>
        <svg class="ld-window" viewBox="0 0 22 22" stroke-width="1.7"><path d="M4 16H18"/></svg>
        <svg class="ld-window" viewBox="0 0 22 22" stroke-width="1.7"><path d="M4 4H18V18H4ZM5 7H17"/></svg>
      </div>
      <div class="ld-tools">
        <span class="ld-find">
          <svg viewBox="0 0 24 24"><path d="M17.5 10a7.4 7.4 0 1 1-14.8 0 7.4 7.4 0 1 1 14.8 0ZM15.6 15.2l5.6 5.6"/>
            <path fill="var(--blue)" stroke="none" d="M10 5.2Q10.9 9 14.6 10 11 10.9 10 14.6 9 10.9 5.4 10 9 9 10 5.2Z"/></svg>
          제목·인물·본문 찾기
        </span>
        <b class="ld-new">
          <svg viewBox="0 0 24 24"><path d="M3 12h18M12 3v18"/><path fill="#87d3ff" stroke="none" d="m12 8.2 3.8 3.8-3.8 3.8-3.8-3.8Z"/></svg>
          새 대화!
        </b>
      </div>
      <div class="ld-entry">
        ${folder}<b>H.A.L.O</b><span>01:25</span>
        <svg viewBox="0 0 24 24" fill="currentColor" stroke="none">
          <circle cx="4.5" cy="12" r="2.3"/><circle cx="19.5" cy="12" r="2.3"/>
          <path fill="var(--blue)" d="M12 8.8 15.2 12 12 15.2 8.8 12Z"/>
        </svg>
      </div>
    </div>`;
}
