import { keepPreviousData, useQuery } from '@tanstack/react-query'
import type { UserSummary } from '../../api'
import { apiClient } from '../../lib/api-client'
import type { QueueRecord } from '../../lib/api'
import type { ExportCell } from '../../lib/exportTable'
import { OUTCOMES } from '../../lib/outcomes'

export type Outcome = QueueRecord['outcome']

/** While someone is still in the queue there is a position but no outcome or end. */
export interface Visit {
  userId: string
  userName: string
  cohortName: string | null
  queueId: string
  queueName: string
  queueDate: string | null
  outcome: Outcome | null
  position: number | null
  joinedAt: string | null
  endedAt: string | null
}

export interface HistoryPage {
  inQueue: Visit[]
  finished: Visit[]
  totalFinished: number
  page: number
  totalPages: number
}

/** The person or queue is null once deleted. */
export interface VisitDetails {
  person: (UserSummary & { lastLoginAt?: string | null }) | null
  personVisits: Record<Outcome, number>
  queue: {
    id: string
    name: string
    queueDate: string | null
    open: boolean
    recurring: boolean
    maxCapacity: number
    waiting: number
    serviceTimeMinutes: number | null
    createdAt: string | null
    closedAt: string | null
  } | null
  queueVisits: Record<Outcome, number>
}

export interface HistoryFilter {
  q: string
  outcome: Outcome | ''
}

const BASE = '/api/queue/history'

function fetchPage({ q, outcome }: HistoryFilter, page: number, size: number): Promise<HistoryPage> {
  const params = new URLSearchParams({ q, page: String(page), size: String(size) })
  if (outcome) params.set('outcome', outcome)
  return apiClient.get<HistoryPage>(`${BASE}?${params}`, true)
}

export function useQueueHistory(filter: HistoryFilter, page: number) {
  return useQuery({
    queryKey: ['queue-history', filter, page],
    queryFn: () => fetchPage(filter, page, 25),
    placeholderData: keepPreviousData,
    refetchInterval: 15000,
  })
}

export function useVisitDetails(visit: Visit) {
  return useQuery({
    queryKey: ['queue-history', 'details', visit.userId, visit.queueId],
    queryFn: () =>
      apiClient.get<VisitDetails>(
        `${BASE}/details?${new URLSearchParams({ userId: visit.userId, queueId: visit.queueId })}`,
        true,
      ),
  })
}

/** Every visit that matches, not just the page on screen. */
export async function fetchAllVisits(filter: HistoryFilter): Promise<Visit[]> {
  const first = await fetchPage(filter, 0, 500)
  const visits = [...first.inQueue, ...first.finished]
  for (let page = 1; page < first.totalPages; page += 1) {
    visits.push(...(await fetchPage(filter, page, 500)).finished)
  }
  return visits
}

export function minutesSpent(visit: Visit): number | null {
  if (!visit.joinedAt || !visit.endedAt) return null
  return Math.max(0, Math.round((Date.parse(visit.endedAt) - Date.parse(visit.joinedAt)) / 60_000))
}

export const statusLabel = (visit: Visit): string =>
  visit.outcome ? OUTCOMES[visit.outcome].label : `In queue, #${visit.position}`

export const EXPORT_COLUMNS = ['Person', 'Cohort', 'Queue', 'Queue date', 'Status', 'Joined', 'Finished', 'Minutes']

export function exportRow(visit: Visit): ExportCell[] {
  return [
    visit.userName,
    visit.cohortName,
    visit.queueName,
    visit.queueDate,
    statusLabel(visit),
    visit.joinedAt ? new Date(visit.joinedAt) : null,
    visit.endedAt ? new Date(visit.endedAt) : null,
    minutesSpent(visit),
  ]
}
