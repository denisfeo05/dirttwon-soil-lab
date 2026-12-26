import {N} from './soil.js'

const fields = ['native', 'fill', 'wet', 'pack', 'print', 'scar', 'crust', 'knifeHeading', 'depositHeading', 'looseSand', 'looseClay', 'soilType', 'water', 'h']

// The two modes share a single full-size physics grid. Keep only the edited
// spans of the construction terrain when visiting the test pad.
export function roadSession(sim) {
  const left = new Uint16Array(N).fill(N)
  const right = new Uint16Array(N)
  let saved

  const session={
    get suspended() { return Boolean(saved) },
    record() {
      const dirty = sim.dirty
      if (!dirty.size) return
      for (let row = 0; row < N; row++) {
        if (dirty.left[row] === N) continue
        left[row] = Math.min(left[row], dirty.left[row])
        right[row] = Math.max(right[row], dirty.right[row])
      }
    },
    suspend(plan) {
      session.record()
      const rows = []
      for (let row = 0; row < N; row++) {
        if (left[row] === N) continue
        const start = row * N + left[row]
        const end = row * N + right[row] + 1
        rows.push({start, values: fields.map(field => sim[field].slice(start, end))})
      }
      saved = {
        plan, rows, pavement: sim.pavement, active: sim.active.slice(), waterActive: Array.from(sim.drainage.active),
        soaked: sim.drainage.soaked, dryingTime: sim.drainage.time,
        stamps: sim.stamps, settlement: sim.settlement, detail: sim.detail, strata: sim.strata, ticks: sim.ticks,
        vehicle: {...sim.p, speed: 0, turn: 0, slip: 0}
      }
    },
    resume() {
      // The caller has regenerated the construction terrain with its original seed.
      sim.pavement=saved.pavement
      sim.settlement=saved.settlement
      sim.stamps=saved.stamps
      sim.strata=saved.strata
      sim.detail=saved.detail
      sim.ticks=saved.ticks
      for (const {start, values} of saved.rows) {
        fields.forEach((field, i) => sim[field].set(values[i], start))
      }
      for (const i of saved.active) sim.wake(i)
      for (const i of saved.waterActive) sim.drainage.active.add(i)
      sim.drainage.soaked=saved.soaked
      sim.drainage.time=saved.dryingTime
      Object.assign(sim.p, saved.vehicle)
      const plan = saved.plan
      saved = null
      return plan
    }
  }
  return session
}
