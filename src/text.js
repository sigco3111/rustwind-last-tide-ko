// All UI text (English) and small storage helpers.
export const load = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
export const save = (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } };
export const T = {
  word: '러스트윈드', tag: '바다가 돌아온다', start: '질주 시작', again: '다시 질주', garage: '항구', resume: '계속하기', paused: '숨을 고르세요', fuel: '공기', kmh: 'km/h', score: '점수', kills: '익사자', hp: '보호 유리', depth: '수심',
  lowfuel: '공기가 부족합니다', noair: '공기 고갈', near: '파도가 코앞이다', surging: '달이 바다를 놓았다', diff: '난이도', easy: '쉬움', normal: '보통', hard: '어려움', scrap: '진주', best: '최고 기록',
  pop: { air: '공중 체류', flip: '뒤공중제비', near: '아슬아슬', takedown: '다시 바닥으로', hit: '발차기', drift: '드리프트', zone: '더 깊은 곳으로', valve: '아가미 명중', hauler: '레비아탄 격파', bounty: '현상금', slide: '슬라이드 가속', eye: '물기둥 한가운데', dodge: '회피 성공', surf: '파도 타기', sling: '새총 가속', pinball: '한 번에 둘' },
  win: '마지막 항구', winSub: '당신도, 등에 지고 온 불빛도 무사히 도착했습니다.', time: '시간', air: '최장 체공', record: '신기록', rank: '등급', dist: '거리', earned: '획득 진주',
};
