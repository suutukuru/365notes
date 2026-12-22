/**
 * 本文の編集履歴（元に戻す・やり直す）。
 * しおり（siori）の lib/history.ts を持ってきたもの。
 * 入力欄に備わっている取り消しは、置換や字下げなどプログラムからの変更で途切れるため、自前で持つ。
 */

export type Snapshot = { text: string; start: number; end: number }

/** "type" は普通の入力（続けて打った分はひとまとめにする）、"edit" は置換など 1 回ごとに独立した操作。 */
export type EditKind = "type" | "edit"

const MAX_STATES = 300
const MAX_TOTAL_CHARS = 8_000_000
const GROUP_MS = 1000
const GROUP_DISTANCE = 20

function countNewlines(text: string) {
  let count = 0
  for (let i = text.indexOf("\n"); i !== -1; i = text.indexOf("\n", i + 1)) count += 1
  return count
}

export class TextHistory {
  private states: Snapshot[]
  private index = 0
  private lastTime = 0
  private lastKind: EditKind = "edit"
  private lastDirection = 0
  private total: number

  constructor(initial: Snapshot) {
    this.states = [initial]
    this.total = initial.text.length
  }

  get current() { return this.states[this.index]! }
  get canUndo() { return this.index > 0 }
  get canRedo() { return this.index < this.states.length - 1 }

  reset(snapshot: Snapshot) {
    this.states = [snapshot]
    this.index = 0
    this.total = snapshot.text.length
    this.lastKind = "edit"
    this.lastDirection = 0
  }

  /** 戻したり進めたりしたときに、元の位置へ戻れるよう、いまのカーソル位置を覚えておく。 */
  updateSelection(start: number, end: number) {
    const current = this.states[this.index]!
    current.start = start
    current.end = end
  }

  push(next: Snapshot, kind: EditKind, now = Date.now()) {
    const current = this.states[this.index]!
    if (next.text === current.text) { this.updateSelection(next.start, next.end); return }

    const direction = Math.sign(next.text.length - current.text.length)
    const newlineAdded = countNewlines(next.text) !== countNewlines(current.text)
    const groupable =
      kind === "type" && this.lastKind === "type" && this.index > 0 &&
      now - this.lastTime < GROUP_MS && direction === this.lastDirection &&
      Math.abs(next.start - current.start) <= GROUP_DISTANCE && !newlineAdded

    // やり直しの履歴は、新しい編集をした時点で捨てる
    for (const dropped of this.states.splice(this.index + 1)) this.total -= dropped.text.length
    if (groupable) {
      this.total += next.text.length - current.text.length
      this.states[this.index] = next
    } else {
      this.states.push(next)
      this.index += 1
      this.total += next.text.length
    }
    this.lastTime = now
    // 改行を入れたら、そこで一区切りにする
    this.lastKind = newlineAdded ? "edit" : kind
    this.lastDirection = direction

    while (this.index > 0 && (this.states.length > MAX_STATES || this.total > MAX_TOTAL_CHARS)) {
      this.total -= this.states[0]!.text.length
      this.states.shift()
      this.index -= 1
    }
  }

  undo(): Snapshot | null {
    if (!this.canUndo) return null
    this.index -= 1
    this.lastKind = "edit"
    return this.states[this.index]!
  }

  redo(): Snapshot | null {
    if (!this.canRedo) return null
    this.index += 1
    this.lastKind = "edit"
    return this.states[this.index]!
  }
}
