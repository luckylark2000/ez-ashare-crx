import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { HistoryKline } from 'stock-sdk'
import { analyzeIndexLevels, clusterPriceLevels, createIndexLevelBasis, indexSessionDate } from './indexLevels.ts'

function historyFixture(count = 120): HistoryKline[] {
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10)
    return {
      date, timestamp: Date.parse(`${date}T00:00:00+08:00`), tz: 'Asia/Shanghai', code: '000001',
      open: 99, high: 110, low: 90, close: 100, volume: 1000,
      amount: null, amplitude: null, changePercent: null, change: null, turnoverRate: null,
    }
  })
}

const sessionDate = '2026-06-01'
const quote = { time: '20260601103500', price: 105, prevClose: 100, open: 102, high: 109, low: 101, volume: 1000 }

test('枢轴、均线、布林与 ATR 可用已知数据复算；当日及未来日线不参与', () => {
  const history = historyFixture()
  const today = { ...history[0]!, date: sessionDate, high: 9999, low: 1, close: 9000 }
  const basis = createIndexLevelBasis([...history, today, { ...today, date: '2026-06-02' }], sessionDate, 100)
  assert.deepEqual(basis.pivot, { p: 100, s1: 90, s2: 80, r1: 110, r2: 120 })
  assert.equal(basis.atr, 20)
  assert.equal(basis.tolerance, 5)
  assert.equal(basis.barCount, 120)
  assert.equal(basis.candidates.find(item => item.label === 'MA60')?.price, 100)
  assert.equal(basis.candidates.find(item => item.label === '布林上轨')?.price, 100)
  assert.ok(basis.candidates.every(item => item.price < 9999))
})

test('聚类限制整组宽度，不能沿相邻价位无限串接；距离使用最近边界', () => {
  const zones = clusterPriceLevels([100, 104, 108].map(price => ({ price, label: String(price) })), 5, 106)
  assert.deepEqual(zones.map(zone => [zone.low, zone.high]), [[100, 104], [108, 108]])
  assert.ok(Math.abs(zones[0]!.distancePercent - (104 / 106 - 1) * 100) < 1e-9)
})

test('区域按现价重新分类；进入区域后单列争夺区；零成交不使用当日高低点', () => {
  const basis = createIndexLevelBasis(historyFixture(), sessionDate, 100)
  const original = JSON.stringify(basis)
  const analysis = analyzeIndexLevels(basis, { ...quote, volume: 0 })
  assert.deepEqual(analysis.supports.map(zone => zone.high), [100, 90])
  assert.deepEqual(analysis.resistances.map(zone => zone.low), [110, 120])
  assert.ok(analysis.supports.every(zone => zone.distancePercent < 0))
  assert.ok(analysis.resistances.every(zone => zone.distancePercent > 0))
  const active = analyzeIndexLevels(basis, { ...quote, price: 100, volume: 0 })
  assert.equal(active.activeZones.length, 1)
  assert.equal(active.activeZones[0]!.distancePercent, 0)
  const crossed = analyzeIndexLevels(basis, { ...quote, price: 115, volume: 0 })
  assert.equal(crossed.supports[0]!.high, 110)
  assert.equal(JSON.stringify(basis), original)
})

test('实时高低点参与聚类，未成交及无效范围不注入候选点', () => {
  const basis = createIndexLevelBasis(historyFixture(), sessionDate, 100)
  const analysis = analyzeIndexLevels(basis, quote)
  assert.equal(analysis.supports[0]!.high, 101)
  assert.equal(analysis.resistances[0]!.low, 109)
  const invalid = analyzeIndexLevels(basis, { ...quote, high: 100 })
  assert.ok([...invalid.supports, ...invalid.resistances].every(zone => zone.evidence.every(item => !item.label.startsWith('当日'))))
})

test('局部极值必须经过右侧 3 根完整日线确认，最新极值不能提前进入', () => {
  const history = historyFixture()
  history[110] = { ...history[110]!, high: 130 }
  history[118] = { ...history[118]!, high: 150 }
  const basis = createIndexLevelBasis(history, sessionDate, 100)
  assert.ok(basis.candidates.some(item => item.label.endsWith('前高') && item.price === 130))
  assert.ok(!basis.candidates.some(item => item.label.endsWith('前高') && item.price === 150))
})

test('历史乱序、重复日期不影响结果；观察窗口最多 120 根', () => {
  const history = historyFixture(140)
  const expected = createIndexLevelBasis(history, sessionDate, 100)
  const actual = createIndexLevelBasis([...history].reverse().concat(history[0]!), sessionDate, 100)
  assert.deepEqual(actual, expected)
  assert.equal(actual.barCount, 120)
})

test('拒绝日线不足、缺失价格、昨收不一致和跨日混算', () => {
  assert.throws(() => createIndexLevelBasis(historyFixture(59), sessionDate, 100), /不足 60/)
  assert.throws(() => createIndexLevelBasis(historyFixture(), sessionDate, 101), /昨收不一致/)
  const invalid = historyFixture()
  invalid[119] = { ...invalid[119]!, high: null }
  assert.throws(() => createIndexLevelBasis(invalid, sessionDate, 100), /无效价格/)
  const basis = createIndexLevelBasis(historyFixture(), sessionDate, 100)
  assert.throws(() => analyzeIndexLevels(basis, { ...quote, time: '20260602103500' }), /日期已变化/)
  assert.throws(() => analyzeIndexLevels(basis, { ...quote, prevClose: 101 }), /昨收已变化/)
  assert.throws(() => analyzeIndexLevels(basis, { ...quote, price: 0 }), /有效指数/)
  assert.equal(indexSessionDate({ time: '20260230103500' }), '')
  assert.equal(indexSessionDate({ time: '20260601103500' }), sessionDate)
})
