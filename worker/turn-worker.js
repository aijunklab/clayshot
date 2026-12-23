// Cloudflare Worker: 클레이샷 페이지에만 TURN 접속 정보(24시간짜리)를 발급한다.
// Worker 설정 → 변수에 TURN_KEY_ID(텍스트), TURN_KEY_TOKEN(비밀)을 넣는다.
const ALLOW = ['https://aijunklab.github.io', 'http://127.0.0.1:8765']

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || ''
    if (!ALLOW.includes(origin)) return new Response('forbidden', { status: 403 })
    // 붙여넣을 때 섞인 빈칸·줄바꿈은 떼어 낸다
    const id = (env.TURN_KEY_ID || '').trim(), token = (env.TURN_KEY_TOKEN || '').trim()
    if (!id || !token) return Response.json({ error: 'missing', id: !!id, token: !!token }, { status: 500, headers: { 'Access-Control-Allow-Origin': origin } })
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${id}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: 86400 }),
    })
    return new Response(await r.text(), { status: r.status, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': origin, 'Cache-Control': 'no-store' } })
  },
}
