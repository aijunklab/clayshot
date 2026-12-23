// 핸드폰 화면에 무엇을 쓸지. 화면 하나에 제목·설명·큰 버튼 하나
// 빗나간 쪽: 큰 화면엔 짧게(SHORT), 폰엔 고칠 점까지
// 빗나간 쪽을 '내가 무엇을 쐈는지'로: 쏘고 1초 안에 읽혀야 한다
export const MISS_SHORT = { behind: '늦었어요', ahead: '너무 앞을 쐈어요', high: '위를 쐈어요', low: '아래를 쐈어요', left: '왼쪽을 쐈어요', right: '오른쪽을 쐈어요' }
export const MISS_TIP = {
  behind: '더 앞을 쏴요', ahead: '조금 덜 앞서요', high: '조금 아래로', low: '조금 위로', left: '조금 오른쪽으로', right: '조금 왼쪽으로',
}

// 총 그림: 열린 각도-탄 수. 닫을 때는 손가락을 쓸어 올린 만큼 넘긴다
export const GUN = ['g52-0', 'g52-1', 'g52-2', 'g39-2', 'g26-2', 'g13-2', 'g0-2']
export const gunFrame = (load) => (!load ? 6 : load.shells < 2 ? load.shells : 2 + Math.round(load.close * 4))

const TINT_KO = { blue: '파랑', red: '빨강' }

export function phoneView({ phase, shotsLeft = 2, result, seat, lv, coach, tint, asking, guess, gres, load } = {}) {
  if (phase === 'guess' && guess) return { title: `${guess.pad}번 ${guess.name}, 맞힐까?`, body: guess.closed ? (guess.v === undefined ? '클레이가 날아갔어요. 이번엔 못 골랐어요.' : '날아가요! 결과를 기다려요.') : guess.v === undefined ? '클레이가 나가기 전에 골라요. 맞히면 +10점.' : '골랐어요. 클레이가 나가기 전엔 바꿀 수 있어요.' }
  if (phase === 'gres' && gres) return { title: gres.ok === true ? '예측 성공! +10' : gres.ok === false ? '아쉬워요' : '이번엔 안 골랐어요', body: `${gres.name} ${gres.hit ? '명중' : '실중'}. ${gres.n}명 중 ${gres.right}명이 맞혔어요.` }
  if (phase === 'pick' && asking) return { title: '허락 기다리는 중', body: '큰 화면에서 선생님이 [허락]을 누르면 이어서 쏠 수 있어요.' }
  // 1대1: 내 조준점 색을 먼저 알려 준다
  if (tint && phase === 'pull') return { title: `내 조준점은 ${TINT_KO[tint]}`, body: '곧 클레이가 나가요. 먼저 맞히면 1점, 1발이에요.' }
  if (tint && phase === 'flying') return { title: '쏘세요', body: `${TINT_KO[tint]} 조준점이 나예요. ${shotsLeft}발 남았어요.` }
  switch (phase) {
    case 'pick': return { title: '내 이름 고르기', body: '이 반 명단이에요. 내 번호와 이름을 누르세요.' }
    case 'wait': return { title: `${seat?.squad ?? ''}조 대기 중`, body: seat?.note || '차례가 오면 알려 줘요. 화면은 켜 두세요.' }
    case 'turn': return { title: `${seat?.pad}번 사대로 가세요`, body: '사대에 서서 영점을 짧게 다시 맞춰요.', button: '사대에 섰어요' }
    case 'perm': return { title: '핸드폰이 총이 됩니다', body: '기울이면 큰 화면의 조준점이 움직여요. 먼저 센서를 켜 주세요.', button: '센서 켜기' }
    case 'nosensor': return { title: '조준 센서가 없어요', body: '이 기기는 조준 센서를 쓸 수 없어요. 선생님께 말하고 예비 기기를 쓰세요.' }
    case 'calib': return { title: '영점 맞추기', body: '핸드폰과 큰 화면 속 총의 방향을 맞춰요. 총처럼 들고 큰 화면 가운데 네모난 트랩하우스 위를 겨눈 채로 누르세요.', button: '트랩하우스 위를 겨눴어요' }
    case 'zero': return shotsLeft === 0 ? { title: '영점사격 3발 다 쐈어요', body: '큰 화면에서 결과를 확인하세요.' } : { title: `영점사격 ${4 - (shotsLeft ?? 3)}/3`, body: '큰 화면을 보세요. 핸드폰을 움직이면 총이 따라와요. 밝은 표적을 겨누고 화면을 누르세요.' }
    case 'aim':
      if (load && load.shells < 2) return { title: '탄 두 발을 넣어요', body: '탄을 누르면 들어가요.' }
      if (load) return load.close ? { title: '', body: '' } : { title: '총을 닫아요', body: '위로 쓸어 올려요.' }
      return { title: '누르면 풀!', body: '네모난 트랩하우스 위를 겨누고 누르세요. 조준점이 옆으로 틀어졌어도 누르면 다시 맞아요.' }
    case 'pull': return { title: '풀!', body: '곧 클레이가 나가요. 그대로 겨누고 기다리세요.' }
    case 'flying': return { title: '쏘세요', body: `화면 아무 데나 누르면 발사. ${shotsLeft}발 남았어요.` }
    case 'result': {
      // 스테이지 단계가 바뀐 클레이: 명중·실중보다 단계 소식이 먼저
      if (lv?.ok && lv.n >= 10) return { title: '10단계 완주!', body: '마지막 단계까지 다 깼어요.' }
      if (lv?.ok) return { title: `${lv.n}단계 통과!`, body: `다음은 ${lv.n + 1}단계. 더 빠르고 더 빡빡해요.` }
      if (lv) return { title: `${lv.n}단계에서 멈춤`, body: '내 기록은 큰 화면과 다음 화면에서 확인해요.' }
      if (result?.hit) return { title: result.smoke ? '스모크볼' : '명중', body: '다음 클레이를 준비하세요.' }
      return MISS_SHORT[result?.miss] ? { title: MISS_SHORT[result.miss], body: `${MISS_TIP[result.miss]}.` } : { title: '실중', body: '클레이가 그대로 날아갔어요.' }
    }
    case 'me': return { title: '', body: '' }
    case 'coach': return { title: `${coach?.name ?? ''} 코치하기`, body: '친구가 쏘는 걸 보고, 고칠 점만 [다시]를 누르세요.' }
    default: return { title: '연결 중', body: '큰 화면과 연결하고 있어요.' }
  }
}
