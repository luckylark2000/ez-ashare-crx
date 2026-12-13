export type AuctionStage = 'live' | 'final'

export interface AuctionSymbol {
  thscode: string
  name: string
}

export interface AuctionItem extends AuctionSymbol {
  ticker: string
  auction_price: number | null
  auction_pct: number | null
  auction_volume: number | null
  auction_amount: number | null
  auction_unmatched: number | null
  auction_turnover_pct: number | null
  auction_yesterday_ratio_pct: number | null
  auction_volume_ratio: number | null
  pre_close_price: number | null
  open_price: number | null
  last_price: number | null
  float_market_cap: number | null
}

export interface AuctionSnapshot {
  /** 接口响应组装时间，不是上游行情时间。 */
  timestamp: number
  auction_phase: string
  data_status: string
  total: number
  item: AuctionItem[]
}

export interface AuctionBenchmark {
  timestamp: number
  date: string
  date_ms: number
  item: (AuctionSymbol & { ticker: string; auction_pct: number | null; tags: string[] })[]
}
