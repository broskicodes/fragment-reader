// Public feed contract. Only the private author endpoint ever sees a journal UUID.
export interface Fragment {
  id: string
  revision: number
  text: string
  writtenOn?: string | null // YYYY-MM-DD on the Mac, independent of the reader's time zone
  publishedAt: number // epoch ms, used for recency
  updatedAt: number
  words: number
}
export interface Similarity {
  subject: number
  theme: number
  tone: number
  style: number
  length: number
}
export type RelationIndex = Record<string, Record<string, Similarity>>
export type Variant = 'personalized' | 'semantic'
export interface Feed {
  fragments: Fragment[]
  index: RelationIndex
  catalog: string
  experiment: string
  controlPercent: number
}
export interface Reading {
  liked: boolean
  shared: boolean
  reads: number // qualified reads (not just views)
  views: number
  lastSeen: number // epoch ms
  engagement: number // strongest observed reading confidence 0..1
  skips: number // quick skips in this session
}
export interface RankInput {
  fragments: Fragment[]
  index: RelationIndex
  history: Record<string, Reading>
  shown: string[] // chronological IDs already in feed, exclude these
  seed: string
  variant: Variant
  now: number // epoch ms
}
export interface PickResult {
  id: string
  reason: string // short machine token for grouping
  score: number
  anchor: string | null
  scores: Similarity // relationship to anchor, 0..1
}
export interface Impression extends PickResult {
  impressionId: string
  readerId: string
  sessionId: string
  revision: number
  catalog: string
  algorithm: string
  experiment: string
  variant: Variant
  position: number // 1-based
  timestamp: number // impression start epoch ms
  sequence: number // rising snapshot number for this impression
  activeMs: number
  coverage: number // fraction 0..1
  completed: boolean
  skipped: boolean
  liked: boolean // newly liked on this impression and still liked at checkpoint
  shared: boolean // handoff or copy succeeded
  reread: boolean // previously read & completed again
}
