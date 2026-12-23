// 효과음을 파일 없이 합성한다: 산탄총 발사(낮은 쿵 + 짧은 잡음), 클레이 깨짐(높은 파열음)
export function createSound() {
  const open = () => new (window.AudioContext || window.webkitAudioContext)()
  let ctx = open(), seen = null   // seen: 지난번 누를 때의 소리 시계
  const noise = (sec) => {
    const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate), d = b.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    return b
  }
  const burst = ({ sec, filter, freq, gain, decay, delay = 0 }) => {
    const t = ctx.currentTime + delay
    const src = ctx.createBufferSource(); src.buffer = noise(sec)
    const f = ctx.createBiquadFilter(); f.type = filter; f.frequency.value = freq
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + decay)
    src.connect(f).connect(g).connect(ctx.destination); src.start(t)
  }
  // 짧은 음 몇 개: 단계 통과는 올라가고, 멈춤은 내려간다
  const tones = (fs, gap = 0.11) => fs.forEach((f, i) => {
    const t = ctx.currentTime + i * gap, o = ctx.createOscillator(), g = ctx.createGain()
    o.type = 'triangle'; o.frequency.value = f
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.4)
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.45)
  })
  return {
    clear: () => tones([523, 659, 784, 1047]),
    stop: () => tones([392, 330, 262], 0.16),
    // 아이폰은 무음 스위치를 켜 두면 웹 소리를 막는다: 음악처럼 '재생'으로 알리면 난다(iOS 17+).
    // 센서 허용 창·전화·화면 꺼짐 뒤엔 소리가 멈춘 채로 남아서 누를 때마다 다시 깨운다.
    // 깨워도 시계가 그대로면(running인데 안 나는 경우도 있다) 새로 만든다. 새 소리는 손을 뗀 탭에서만 켜지므로 tap일 때만
    unlock(tap = false) {
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback' } catch {}
      const now = performance.now()
      if (tap && seen && now - seen.at > 500) {
        if (ctx.currentTime === seen.t) { ctx.close().catch(() => {}); ctx = open() }
        seen = null
      }
      if (tap) seen ||= { at: now, t: ctx.currentTime }
      if (ctx.state !== 'running') ctx.resume().catch(() => {})
    },
    ok: () => ctx.state === 'running',
    shot() {
      // 핸드폰 스피커는 낮은 소리를 거의 못 낸다: 잘 들리는 중간 소리를 더해 크게, 180Hz로 폰 몸통이 울리게
      burst({ sec: 0.3, filter: 'bandpass', freq: 1300, gain: 3, decay: 0.22 })
      const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain()
      o.type = 'square'; o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(110, t + 0.35)
      g.gain.setValueAtTime(1, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.38)
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.4)
      burst({ sec: 0.6, filter: 'lowpass', freq: 900, gain: 1.4, decay: 0.45 })
      burst({ sec: 0.1, filter: 'highpass', freq: 2500, gain: 0.6, decay: 0.06 })
    },
    // 트랩 기계가 장전되는 철컥 소리 (풀! 신호)
    pull() {
      burst({ sec: 0.05, filter: 'highpass', freq: 1800, gain: 0.8, decay: 0.04 })
      burst({ sec: 0.05, filter: 'bandpass', freq: 900, gain: 0.6, decay: 0.05, delay: 0.07 })
    },
    // 연속 명중: 이어 맞힐수록 높아지는 세 음
    combo: (n) => { const k = 2 ** (Math.min(n - 2, 8) / 12); tones([523 * k, 659 * k, 784 * k], 0.07) },
    // 총을 꺾어 여는 철컥, 이어서 빈 탄피가 바닥에 떨어지는 팅
    eject(n = 1) {
      burst({ sec: 0.05, filter: 'bandpass', freq: 1500, gain: 1, decay: 0.05 })
      for (let i = 0; i < n; i++) [0, 0.16, 0.25].forEach((d, j) => {
        const t = ctx.currentTime + 0.28 + i * 0.13 + d, o = ctx.createOscillator(), g = ctx.createGain()
        o.frequency.value = 3100 + i * 420
        g.gain.setValueAtTime(0.35 / (j + 1), t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12)
        o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.13)
      })
    },
    // 탄이 약실에 들어가는 딸깍
    load: () => burst({ sec: 0.06, filter: 'bandpass', freq: 2600, gain: 0.6, decay: 0.05 }),
    // 클레이가 던져지는 휙 소리
    toss() {
      const t = ctx.currentTime
      const src = ctx.createBufferSource(); src.buffer = noise(0.4)
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 2
      f.frequency.setValueAtTime(600, t); f.frequency.exponentialRampToValueAtTime(2400, t + 0.3)
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.08); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35)
      src.connect(f).connect(g).connect(ctx.destination); src.start(t)
    },
    smash(big = false) {
      // 낮게 울리는 '펑': 높은 깨짐 소리만으론 가볍다
      const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain()
      o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.25)
      g.gain.setValueAtTime(big ? 0.9 : 0.7, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35)
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.4)
      burst({ sec: 0.3, filter: 'bandpass', freq: 3200, gain: big ? 1 : 0.7, decay: 0.18 })
      burst({ sec: 1.2, filter: 'lowpass', freq: 500, gain: 0.25, decay: 1.0, delay: 0.25 })   // 멀리서 돌아오는 메아리
    },
  }
}
