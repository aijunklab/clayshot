// link.mjs가 쓰는 signal 모양을 Firebase Realtime Database로. 로그인 없이 방 코드가 열쇠다 (database.rules.clayshot.json)
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js'
import { getDatabase, ref, set, push, remove, onValue } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js'
import { firebaseConfig } from './firebase-config.mjs'

export function createFirebaseSignal() {
  const db = getDatabase(initializeApp(firebaseConfig))
  return {
    write: (p, v) => set(ref(db, p), v),
    push: (p, v) => push(ref(db, p), v),
    remove: (p) => remove(ref(db, p)),
    watch: (p, cb) => onValue(ref(db, p), (s) => cb(s.val())),
  }
}
