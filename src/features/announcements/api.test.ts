import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '../../lib/api-client'
import { saveAnnouncement } from './api'

vi.mock('../../lib/api-client', () => ({ apiClient: { post: vi.fn(), put: vi.fn() } }))

const input = { title: 'Closed Friday', message: 'Public holiday', category: 'IMPORTANT' as const }

describe('saveAnnouncement', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('posts a new announcement', async () => {
    await saveAnnouncement(input)
    expect(apiClient.post).toHaveBeenCalledWith('/api/announcements', input)
    expect(apiClient.put).not.toHaveBeenCalled()
  })

  it('saves changes to an existing one', async () => {
    await saveAnnouncement({ id: 'a-1', ...input })
    expect(apiClient.put).toHaveBeenCalledWith('/api/announcements/a-1', input)
    expect(apiClient.post).not.toHaveBeenCalled()
  })
})
